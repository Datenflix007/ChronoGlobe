# -*- coding: utf-8 -*-
"""Abgleich der von Hand gezeichneten Reichsflächen mit belegten Referenzumrissen (Issue #20).

Ausgangslage: Die Build-Skripte (build_reiche.py u. a.) zeichnen je Reich benannte Regionen (Provinzen, Erwerbungen)
mit Erwerbs- und Verlustjahr. Die Umrisse sind grob von Hand gesetzt.

Abgleich je Reich und Zeitabschnitt:
1. Referenzumriss E: Vereinigung aller Cliopatria-Umrisse des Reichs, die den Abschnitt ganz abdecken
   (kuratiert/reichsgrenzen_referenz.json), danach die Korrekturen nach dem Brill-Atlas (kuratiert/reichsgrenzen_atlas.json:
   „plus“ wird hinzugefügt, „minus“ abgezogen).
2. Jede aktive Region wird auf E zugeschnitten. Was in E von keiner Region bedeckt ist, bekommt die nächstgelegene Region
   (Aufteilung nach kürzestem Abstand). Liegt ein Rest weiter als FERN Grad von jeder Region entfernt, wird er eine eigene
   Fläche „Weitere Gebiete“.
3. Regionen, die in einem Abschnitt außerhalb von E liegen, fallen für diesen Abschnitt weg. Ausnahme (Vorlauf): Liegt das
   Erwerbsjahr der Region höchstens VORLAUF Jahre vor dem Referenzstand, der sie enthält, gilt schon ab dem Erwerbsjahr
   der Umriss dieses Stands (die Ereignisjahre im Build-Skript sind belegt, Cliopatria datiert gröber).
   Vorrang hat ein aus einem gescannten Fachatlas georeferenzierter Umriss (kuratiert/atlas_umrisse.json), wenn es für den
   Abschnitt einen gibt: Er ersetzt E innerhalb des Kartenfelds; außerhalb gilt weiter die Referenz (siehe _atlas_umriss).
4. Abschnitte, in denen das Build-Skript keine Region des Reichs zeichnet, bleiben leer (andere Datei zuständig).
   Gibt es für einen Abschnitt keinen Referenzumriss, bleiben die Handflächen unverändert (Beleg sagt das).
5. Regionen der Art „einfluss“ (Tribut, Protektorat) bleiben unverändert.

Jede erzeugte Region trägt:
- source_ids: Referenzdatensatz, Prüfatlas, eigene Rekonstruktion (Namen und Jahre der Regionen)
- beleg: kurzer Text mit Gemeinwesen und Stand des Referenzumrisses und der Atlaskarte, an der geprüft wurde
  (der ausführliche Befund steht in kuratiert/reichsgrenzen_atlas.json und docs/REICHSGRENZEN.md).

Zeitabschnitte mit (fast) gleicher Fläche werden wieder zusammengefasst.
"""
import io, json, os
from collections import OrderedDict
from shapely.geometry import shape, MultiPoint, Polygon, MultiPolygon, GeometryCollection
from shapely.ops import unary_union
from shapely import set_precision, voronoi_polygons

HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(HERE, 'kuratiert', 'reichsgrenzen_referenz.json')
ATLAS = os.path.join(HERE, 'kuratiert', 'reichsgrenzen_atlas.json')
ATLASKARTEN = os.path.join(HERE, 'kuratiert', 'atlas_umrisse.json')
VORLAUF = 30        # Jahre: so weit darf ein Erwerbsjahr dem Referenzstand vorausgehen (siehe Vorlauf)
FERN = 2.5          # Grad: Reste weiter weg werden eigene Fläche „Weitere Gebiete“
MIN_FLAECHE = 0.01  # Grad²: kleinere Splitter verwerfen
GLEICH = 0.05       # Grad²: Flächen zweier Abschnitte gelten als gleich, wenn sie sich um weniger unterscheiden …
REF_ANTEIL = 0.04    # Referenzumrisse aufeinanderfolgender Stände: unter 4 % Unterschied gilt der frühere weiter
GLEICH_ANTEIL = 0.06  # … oder um weniger als diesen Anteil der Fläche (Rauschen zwischen den Cliopatria-Ständen)
WEITERE = 'Weitere Gebiete'

_REF = None
_ATLAS = None
_KARTEN = None


def atlaskarten():
    """Georeferenzierte Umrisse aus gescannten Fachatlanten (Karten, Umrisse, Einflussgebiete, Teilung römischer Regionen)."""
    global _KARTEN
    if _KARTEN is None:
        d = json.load(io.open(ATLASKARTEN, encoding='utf-8'))
        for k in d['karten'].values(): k['g_feld'] = shape(k['feld']).buffer(0)
        for u in d['umrisse'] + d['einfluss']: u['g'] = shape(u['geometry']).buffer(0)
        for x in d['rom_teilung']:
            for t in x['teile']: t['g'] = shape(t['geometry']).buffer(0)
        _KARTEN = d
    return _KARTEN


def _atlas_umriss(reich, a, b, E):
    """Umriss nach der Atlaskarte für den Abschnitt [a, b): im Kartenfeld nach der Karte, außerhalb nach der Referenz E.
    Liefert (Fläche, Eintrag, außerhalb_ergänzt) oder None."""
    d = atlaskarten()
    u = next((u for u in d['umrisse'] if u['reich'] == reich and u['von'] <= a and u['bis'] >= b), None)
    if u is None: return None
    if not u['feld'] or E is None: return u['g'], u, False
    aussen = _sauber(E.difference(d['karten'][u['karte']]['g_feld'].buffer(0.05)))
    return (u['g'] if aussen is None else u['g'].union(aussen)), u, aussen is not None


def beleg_karte(kid, art='Außengrenze'):
    """Belegtext und Quellen-ID für eine georeferenzierte Atlaskarte."""
    d = atlaskarten(); k = d['karten'][kid]
    return k['quelle'], '%s: %s %s (georeferenziert, Lagefehler im Mittel etwa %d km)' % (art, d['quellen'][k['quelle']]['kurz'], k['karte'], k['lagefehler_median_km'])


def _lade():
    global _REF, _ATLAS
    if _REF is None:
        d = json.load(io.open(REF, encoding='utf-8'))
        _REF = {r: [dict(s, g=shape(s['geometry']).buffer(0)) for s in v] for r, v in d['reiche'].items()}
        _ATLAS = json.load(io.open(ATLAS, encoding='utf-8')) if os.path.exists(ATLAS) else {'reiche': {}, 'quellen': {}}
        for r, a in _ATLAS['reiche'].items():
            for k in a.get('korrekturen', []):
                k['g_plus'] = unary_union([shape(x) for x in k.get('plus', [])]) if k.get('plus') else None
                k['g_minus'] = unary_union([shape(x) for x in k.get('minus', [])]) if k.get('minus') else None
    return _REF, _ATLAS


def _jahr(j): return '%d v. Chr.' % -j if j < 0 else '%d n. Chr.' % j


def _spanne(a, b): return '%s–%s' % (_jahr(a), _jahr(b - 1))


def _kid(info):
    """Atlaseintrag eines Abschnitts (Karte und Zeitraum); Abschnitte verschiedener Karten werden nicht zusammengefasst."""
    k = info.get('karte')
    return (k[0]['karte'], k[0]['von']) if k else None


def _polys(g):
    if g is None or g.is_empty: return []
    if isinstance(g, Polygon): return [g]
    if isinstance(g, (MultiPolygon, GeometryCollection)): return [p for x in g.geoms for p in _polys(x)]
    return []


def _sauber(g):
    ps = [p for p in _polys(g.buffer(0)) if p.area >= MIN_FLAECHE]
    return unary_union(ps) if ps else None


def _zonen(kerne, rahmen):
    """Teilt die Ebene nach kürzestem Abstand zu den Kernflächen (Voronoi über Randpunkte). Liefert je Kern eine Zone."""
    pts, lab = [], []
    for i, k in enumerate(kerne):
        for p in _polys(k):
            ring = p.exterior
            n = max(8, int(ring.length / 0.15))
            for t in range(n):
                q = ring.interpolate(t / n, normalized=True); pts.append((q.x, q.y)); lab.append(i)
    if len(set(lab)) < 2:
        return [rahmen if i == (lab[0] if lab else 0) else Polygon() for i in range(len(kerne))]
    # doppelte Punkte entfernen (Voronoi braucht eindeutige Punkte)
    seen, P, L = set(), [], []
    for (x, y), l in zip(pts, lab):
        k = (round(x, 4), round(y, 4))
        if k in seen: continue
        seen.add(k); P.append(k); L.append(l)
    from shapely.strtree import STRtree
    from shapely.geometry import Point
    zellen = list(voronoi_polygons(MultiPoint(P), extend_to=rahmen.buffer(5)).geoms)
    baum = STRtree([Point(p) for p in P])
    teile = [[] for _ in kerne]
    for z in zellen:
        idx = baum.query(z, predicate='intersects')
        if len(idx): teile[L[int(idx[0])]].append(z)
    return [unary_union(t).buffer(0) if t else Polygon() for t in teile]


def _gleich(g1, g2, anteil=None):
    d = g1.symmetric_difference(g2).area
    return d < GLEICH or d < (anteil or GLEICH_ANTEIL) * max(g1.area, g2.area)


def _atlas_abschnitt(atlas, reich, a, b):
    """Atlasprüfungen, die den Abschnitt [a, b) berühren."""
    out = []
    for p in atlas['reiche'].get(reich, {}).get('pruefungen', []):
        if p['von'] < b and p['bis'] > a: out.append(p)
    return out


def _korrekturen(atlas, reich, a, b):
    return [k for k in atlas['reiche'].get(reich, {}).get('korrekturen', []) if k['von'] <= a and k['bis'] >= b]


def abgleichen(R, META, reiche, land=None, eigene_id='reiche-eigene-rekonstruktion'):
    """R: Liste der Regionen (dict mit reich, name, g, von, bis, art, …). Gibt eine neue Liste zurück, in der die
    Kernregionen der genannten Reiche abgeglichen sind. land: optional Landfläche zum Zuschnitt der Referenz."""
    ref, atlas = _lade()
    aus = [r for r in R if r['reich'] not in reiche or r.get('art', 'kern') != 'kern']
    for reich in reiche:
        snaps = ref.get(reich, [])
        rv, rb = META[reich]['von'], META[reich]['bis']
        kern = [r for r in R if r['reich'] == reich and r.get('art', 'kern') == 'kern']
        for i, r in enumerate(kern): r['_i'] = i
        def ende(r): return r['bis'] if r['bis'] is not None else rb
        # Referenz-Zeitleiste: Umriss je Abschnitt; aufeinanderfolgende fast gleiche Umrisse zusammenfassen
        sj = sorted({s['von'] for s in snaps} | {s['bis'] for s in snaps})
        stufen = []   # [a, b, E, snaps]
        for a, b in zip(sj, sj[1:]):
            ss = [s for s in snaps if s['von'] <= a and s['bis'] >= b]
            if not ss: continue
            E = unary_union([s['g'] for s in ss]).buffer(0)
            if stufen and stufen[-1][1] == a and _gleich(stufen[-1][2], E, REF_ANTEIL):
                stufen[-1][1] = b; stufen[-1][3] = stufen[-1][3] + [x for x in ss if x not in stufen[-1][3]]
            else: stufen.append([a, b, E, ss])
        jahre = {rv, rb}
        for r in kern: jahre |= {max(r['von'], rv), min(ende(r), rb)}
        for st in stufen: jahre |= {st[0], st[1]}
        for k in atlas['reiche'].get(reich, {}).get('korrekturen', []): jahre |= {k['von'], k['bis']}
        for u in atlaskarten()['umrisse']:
            if u['reich'] == reich: jahre |= {u['von'], u['bis']}
        jahre = sorted(j for j in jahre if rv <= j <= rb)
        stuecke = []   # (schlüssel, name, g, a, b, beleg-info)
        for a, b in zip(jahre, jahre[1:]):
            akt = [r for r in kern if max(r['von'], rv) <= a and ende(r) >= b]
            if not akt: continue   # in diesem Abschnitt zeichnet dieses Skript das Reich nicht (z. B. andere Datei)
            st = next((x for x in stufen if x[0] <= a and x[1] >= b), None)
            ss = st[3] if st else []
            ks = _korrekturen(atlas, reich, a, b)
            E = st[2] if st else None
            karte = _atlas_umriss(reich, a, b, E)
            if karte is not None: E = karte[0]
            for k in ks:
                if E is None: continue
                if k['g_plus'] is not None: E = E.union(k['g_plus'])
                if k['g_minus'] is not None: E = E.difference(k['g_minus'])
            if E is not None and land is not None: E = E.intersection(land)
            E = _sauber(E) if E is not None else None
            info = {'ref': [(s['gemeinwesen'], s['von'], s['bis']) for s in ss], 'korr': [k.get('kurz', k['grund']) for k in ks], 'karte': karte and (karte[1], karte[2])}
            if E is None:
                for r in akt: stuecke.append((('h', r['_i']), r, r['g'], a, b, dict(info, ohne=True)))
                continue
            H = [(land.intersection(r['g']) if land is not None else r['g']).buffer(0) for r in akt]
            kerne = [h.intersection(E) for h in H]
            # Vorlauf: Liegt das Erwerbsjahr einer Region (Ereignisjahr im Build-Skript) vor dem Referenzstand, der sie
            # enthält, gilt bis dahin der Umriss des nächsten Stands (höchstens VORLAUF Jahre später).
            vorlauf = []
            for i, r in enumerate(akt if karte is None else []):   # Atlasumrisse sind selbst nach Jahren gestuft
                nxt = next((x for x in stufen if x[0] >= b and x[0] - a <= VORLAUF and H[i].intersection(x[2]).area > 0.3), None)
                if nxt is None: continue
                fut = H[i].intersection(nxt[2])
                if fut.area > max(0.3, 2 * kerne[i].area):
                    kerne[i] = kerne[i].union(fut); vorlauf.append(r['name'])
            info = dict(info, vorlauf=vorlauf)
            rest = E.difference(unary_union(H)) if H else E
            rest_teile = [p for p in _polys(rest.buffer(0)) if p.area >= MIN_FLAECHE]
            zuteilung = [[] for _ in akt]
            weitere = []
            basis = [k if not k.is_empty else h for k, h in zip(kerne, H)]
            nahe, fern = [], []
            for p in rest_teile:
                if basis and min(x.distance(p) for x in basis) <= FERN: nahe.append(p)
                else: fern.append(p)
            if nahe and akt:
                nahe_g = unary_union(nahe)
                zonen = _zonen(basis, E.envelope.buffer(1))
                for i, z in enumerate(zonen):
                    t = nahe_g.intersection(z)
                    if not t.is_empty: zuteilung[i].append(t)
            weitere += fern
            for i, r in enumerate(akt):
                g = _sauber(unary_union([kerne[i]] + zuteilung[i]))
                if g is None: continue
                stuecke.append((('h', r['_i']), r, g, a, b, info))
            if weitere:
                g = _sauber(unary_union(weitere))
                if g is not None:
                    stuecke.append((('w', 0), None, g, a, b, info))
        # gleiche Flächen in aufeinanderfolgenden Abschnitten zusammenfassen
        stuecke.sort(key=lambda s: (s[0], s[3]))
        zus = []
        for s in stuecke:
            if zus and zus[-1][0] == s[0] and zus[-1][4] == s[3] and _kid(zus[-1][5]) == _kid(s[5]) and _gleich(zus[-1][2], s[2]):
                z = zus[-1]
                zus[-1] = (z[0], z[1], z[2], z[3], s[4], {'ref': z[5]['ref'] + [x for x in s[5]['ref'] if x not in z[5]['ref']],
                                                          'korr': z[5]['korr'] + [x for x in s[5]['korr'] if x not in z[5]['korr']],
                                                          'ohne': z[5].get('ohne') and s[5].get('ohne'), 'karte': z[5].get('karte'),
                                                          'vorlauf': z[5].get('vorlauf', []) + [x for x in s[5].get('vorlauf', []) if x not in z[5].get('vorlauf', [])]})
            else: zus.append(s)
        for key, r, g, a, b, info in zus:
            basis = dict(r) if r else {'reich': reich, 'name': WEITERE, 'art': 'kern', 'seite': None}
            basis.pop('_i', None)
            basis.update(g=g, von=a, bis=None if (b == rb and (r is None or r['bis'] is None)) else b)
            if r is not None:   # Zeit der ganzen Region (für den Tooltip); von/bis gelten nur für diesen Abschnitt
                basis['gebiet_von'], basis['gebiet_bis'] = max(r['von'], rv), (r['bis'] if r['bis'] is not None else rb)
            if r is None and reich == 'rom' and a >= 395:   # Reichsteilung: West- oder Ostrom nach Lage
                basis['seite'] = 'w' if g.centroid.x < 19.3 else 'o'
            basis['source_ids'], basis['beleg'] = _beleg(atlas, reich, a, b, info, r is None, eigene_id, r['name'] if r else None)
            aus.append(basis)
    for r in R: r.pop('_i', None)
    return aus


def _beleg(atlas, reich, a, b, info, weitere, eigene_id, r_name=None):
    """Kurzer Beleg für den Datenpunkt (Tooltip): Herkunft der Außengrenze und Atlasprüfung.
    Der ausführliche Befund steht in kuratiert/reichsgrenzen_atlas.json und docs/REICHSGRENZEN.md."""
    ids, teile = [], []
    if info.get('ohne'):
        teile.append('Umriss von Hand (kein Referenzumriss)')
        ids.append(eigene_id)
    elif info.get('karte'):
        u, aussen = info['karte']
        q, text = beleg_karte(u['karte'])
        ids.append(q); teile += [text, u['zeitraum']]
        if aussen or 'cliopatria-2025' in u.get('weitere_quellen', []):
            ids.append('cliopatria-2025')
            if aussen: teile.append('außerhalb der Karte: Cliopatria')
        if not weitere: ids.append(eigene_id)
    else:
        namen = sorted({n for n, _, _ in info['ref']})
        v, w = min(x for _, x, _ in info['ref']), max(x for _, _, x in info['ref'])
        teile.append('Außengrenze: Cliopatria (%s, Stand %s)' % (', '.join(namen), _spanne(v, w)))
        ids.append('cliopatria-2025')
        if not weitere: ids.append(eigene_id)
    if r_name and r_name in info.get('vorlauf', []):
        teile.append('Erwerbsjahr nach den Ereignisdaten, Umriss nach dem folgenden Cliopatria-Stand')
    for k in info.get('korr', []):
        if k not in teile: teile.append('Korrektur am Reich: ' + k)
    pr = _atlas_abschnitt(atlas, reich, a, b)
    karten = OrderedDict()
    for p in pr:
        q = atlas['quellen'].get(p['quelle'], {}).get('kurz', p['quelle'])
        for k in [x.strip() for x in p['karte'].replace('S.', '').split(',')]:
            if k and k not in karten.setdefault(q, []): karten[q].append(k)
        if p['quelle'] not in ids: ids.append(p['quelle'])
    teile.append(('geprüft: ' + '; '.join('%s S. %s' % (q, ', '.join(ks)) for q, ks in karten.items())) if karten else ('' if info.get('karte') else 'noch nicht am Atlas geprüft'))
    teile = [t for t in teile if t]
    return ids, ' · '.join(teile)


def referenz_reiche():
    """Reiche, für die Referenzumrisse vorliegen."""
    ref, _ = _lade()
    return {r for r, v in ref.items() if v}


def nur_beleg(R, reiche, eigene_id='reiche-eigene-rekonstruktion'):
    """Regionen ohne Abgleich: Beleg sagt, dass der Umriss von Hand stammt und noch zu prüfen ist."""
    _, atlas = _lade()
    for r in R:
        if r['reich'] not in reiche or r.get('source_ids'): continue
        ende = r['bis'] if r['bis'] is not None else r['von'] + 1
        pr = _atlas_abschnitt(atlas, r['reich'], r['von'], ende)
        karten = ['%s %s' % (atlas['quellen'].get(p['quelle'], {}).get('kurz', p['quelle']), p['karte']) for p in pr]
        r['source_ids'] = [eigene_id] + sorted({p['quelle'] for p in pr})
        r['beleg'] = 'Umriss von Hand (noch nicht mit Referenzdaten abgeglichen)' + (' · verglichen: ' + ', '.join(dict.fromkeys(karten)) if karten else '')


WEITERE_DATEI = os.path.join(HERE, 'kuratiert', 'reichsgrenzen_weitere.json')


def weitere(reich):
    """Regionen des Kontext-Reichs „Weitere Reiche und Völker“: je Cliopatria-Gebilde eine Folge von Umrissen;
    aufeinanderfolgende fast gleiche Umrisse werden zusammengefasst. ton unterscheidet benachbarte Gebilde farblich."""
    d = json.load(io.open(WEITERE_DATEI, encoding='utf-8'))
    nach = OrderedDict()
    for s in d['gebilde']: nach.setdefault(s['gemeinwesen'], []).append(s)
    aus = []
    for nr, (n, ss) in enumerate(nach.items()):
        ss.sort(key=lambda s: s['von'])
        folge = []
        for s in ss:
            g = shape(s['geometry']).buffer(0)
            if folge and folge[-1]['bis'] >= s['von'] and _gleich(folge[-1]['g'], g, REF_ANTEIL * 2):
                folge[-1]['bis'] = max(folge[-1]['bis'], s['bis']); continue
            folge.append({'g': g, 'von': s['von'], 'bis': s['bis'], 'stand': s['von']})
        ku = next((u for u in atlaskarten()['umrisse'] if u['reich'] == reich and u.get('gebilde') == ss[0]['name']), None)
        if ku is not None:   # Zeitraum der Atlaskarte ausschneiden und durch deren Umriss ersetzen
            folge = [dict(f, von=x, bis=y) for f in folge for x, y in ((f['von'], min(f['bis'], ku['von'])), (max(f['von'], ku['bis']), f['bis'])) if y > x]
            q, text = beleg_karte(ku['karte'], 'Umriss')
            aus.append({'reich': reich, 'name': ss[0]['name'], 'g': ku['g'], 'von': ku['von'], 'bis': ku['bis'], 'art': 'kern', 'seite': None,
                        'ton': nr % 6, 'source_ids': [q], 'beleg': ' · '.join([text, ku['zeitraum']])})
        for f in folge:
            if f['bis'] <= f['von']: continue
            aus.append({'reich': reich, 'name': ss[0]['name'], 'g': f['g'], 'von': f['von'], 'bis': f['bis'], 'art': 'kern', 'seite': None,
                        'ton': nr % 6, 'source_ids': ['cliopatria-2025'],
                        'beleg': 'Umriss: Cliopatria (%s, Stand %s) · noch nicht am Atlas geprüft' % (n, _spanne(f['von'], f['bis']))})
    return aus
