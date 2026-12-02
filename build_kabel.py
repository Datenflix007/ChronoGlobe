# -*- coding: utf-8 -*-
"""Ebene „Unterseekabel“ erzeugen (Gruppe „Kommunikation“ der Handels- und Verkehrsnetze).

    python build_kabel.py                         # kuratiert/kabel.json → data/netze/kabel.json (veröffentlicht)
    python build_kabel.py --kmcd rohdaten/kabel   # zusätzlich: kmcd-Rohdaten → rohdaten/kabel/kabel_kmcd_lokal.json

Veröffentlicht wird nur die eigene Zusammenstellung aus kuratiert/kabel.json (Fakten mit Belegen, Ortslagen,
schematische Verläufe als Großkreise zwischen Landepunkten und Wegpunkten im Meer). Belegstatus aus
kuratiert/kabel_pruefung.json (tools/kabel_pruefen.py): Was dort nicht belegt ist, wird als unsicher markiert.

Die Rohdaten von map.kmcd.dev (moderne Kabel nach TeleGeography, historische aus verschiedenen Quellen) haben keine
offene Lizenz. Sie werden nur lokal in dasselbe Schema überführt (zum Vergleich und zur Abdeckungsprüfung) und
nie unter data/ geschrieben. Siehe docs/KABEL.md.

Schema einer Linie (Netzformat, docs/HANDELSNETZE.md):
  { id, name, von (= start_year), bis (= end_year bzw. heute), typ: telegraph | telephone | fiber,
    ende_offen (Nutzungsende nicht belegt bzw. in Betrieb), teile, km, landepunkte, meilenstein?, belege, unsicher?, notiz?,
    quelle (Kurzbeleg) }
"""
import io, json, math, os, sys, time

ROOT = os.path.dirname(os.path.abspath(__file__))
HEUTE = max(2026, time.localtime().tm_year)
QUELLE = os.path.join(ROOT, 'kuratiert', 'kabel.json')
PRUEF = os.path.join(ROOT, 'kuratiert', 'kabel_pruefung.json')
ZIEL = os.path.join(ROOT, 'data', 'netze', 'kabel.json')
INDEX = os.path.join(ROOT, 'data', 'netze', 'index.json')

LEGENDE = [
    {'id': 'telegraph', 'name': 'Telegrafie', 'farbe': '#f0b44c', 'blass_ab': 1960,
     'text': 'Kupferkabel für Morsezeichen (ab 1851)'},
    {'id': 'telephone', 'name': 'Telefon', 'farbe': '#5fd0c4', 'blass_ab': 1990,
     'text': 'Koaxialkabel mit Verstärkern für Telefongespräche (ab 1956)'},
    {'id': 'fiber', 'name': 'Glasfaser', 'farbe': '#c48cff', 'blass_ab': None,
     'text': 'Lichtsignale in Glasfasern, Rückgrat des Internets (ab 1988)'},
]


def gross_kreis(a, b, schritt_grad=1.5):
    """Punkte auf dem Großkreis von a nach b (lng, lat), etwa alle schritt_grad Grad."""
    l1, p1, l2, p2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    d = 2 * math.asin(math.sqrt(math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin((l2 - l1) / 2) ** 2))
    n = max(1, int(math.degrees(d) / schritt_grad))
    out = []
    for i in range(n + 1):
        f = i / n
        if d < 1e-9: out.append(a); continue
        A, B = math.sin((1 - f) * d) / math.sin(d), math.sin(f * d) / math.sin(d)
        x = A * math.cos(p1) * math.cos(l1) + B * math.cos(p2) * math.cos(l2)
        y = A * math.cos(p1) * math.sin(l1) + B * math.cos(p2) * math.sin(l2)
        z = A * math.sin(p1) + B * math.sin(p2)
        out.append([round(math.degrees(math.atan2(y, x)), 3), round(math.degrees(math.atan2(z, math.hypot(x, y))), 3)])
    return out, d * 6371


def douglas_peucker(pts, tol):
    if len(pts) < 3: return pts
    a, b = pts[0], pts[-1]
    def abst(p):
        dx, dy = b[0] - a[0], b[1] - a[1]
        if dx == dy == 0: return math.hypot(p[0] - a[0], p[1] - a[1])
        return abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / math.hypot(dx, dy)
    i, m = max(((i, abst(p)) for i, p in enumerate(pts[1:-1], 1)), key=lambda x: x[1])
    if m <= tol: return [a, b]
    return douglas_peucker(pts[:i + 1], tol)[:-1] + douglas_peucker(pts[i:], tol)


def kuratiert():
    d = json.load(io.open(QUELLE, encoding='utf-8'))
    pr = json.load(io.open(PRUEF, encoding='utf-8')) if os.path.exists(PRUEF) else {'kabel': {}, 'orte': {}}
    orte, linien, nicht_belegt = d['orte'], [], []
    nutzung = {}
    for k in d['kabel']:
        teile, km, pts = [], 0, [orte[p] for p in k['punkte']]
        linie = []
        for a, b in zip(pts, pts[1:]):
            seg, dist = gross_kreis((a['lng'], a['lat']), (b['lng'], b['lat']))
            linie.extend(seg if not linie else seg[1:]); km += dist
        teile.append(linie)
        lp = [p for p in k['punkte'] if not orte[p].get('weg')]
        bis = k['bis'] if k['bis'] is not None else HEUTE
        p = pr['kabel'].get(k['id'], {})
        belegt = p.get('belegt', False)
        if not belegt: nicht_belegt.append(k['id'])
        l = {'id': k['id'], 'name': k['name'], 'von': k['von'], 'bis': bis, 'typ': k['typ'],
             'teile': teile, 'km': int(round(km / 10.0) * 10), 'landepunkte': [orte[x]['name'] for x in lp],
             'belege': p.get('urls') or [], 'quelle': 'Eigene Zusammenstellung; Belege: ' + ('; '.join(p.get('artikel') or [k['wiki']])) + ' (Wikipedia, en)'}
        if k['bis'] is None: l['ende_offen'] = True
        if k.get('meilenstein'): l['meilenstein'] = k['meilenstein']
        if k.get('uncertain') or not belegt:
            l['unsicher'] = True
            l['notiz'] = ' '.join(x for x in [k.get('notiz', ''), '' if belegt else 'Automatischer Abgleich mit dem Beleg unvollständig (fehlt: %s).' % ', '.join(p.get('fehlt') or ['Artikel'])] if x)
        linien.append(l)
        for x in lp:
            v, b = nutzung.get(x, (9999, -9999)); nutzung[x] = (min(v, k['von']), max(b, bis))
    ortliste = [{'id': 'lp-' + x, 'name': orte[x]['name'], 'lng': orte[x]['lng'], 'lat': orte[x]['lat'], 'typ': 'Landepunkt',
                 'von': v, 'bis': b} for x, (v, b) in sorted(nutzung.items(), key=lambda t: t[1][0])]
    netz = {
        'id': 'kabel', 'name': 'Unterseekabel', 'gruppe': 'kommunikation', 'art': 'kommunikationsnetz',
        'datierung': {'typ': 'jahrgenau', 'von': 1851, 'bis': HEUTE,
                      'text': 'Jahr der Inbetriebnahme je Kabel; Ende, soweit belegt. Ohne belegtes Ende ab dem Wechsel der Technik blass (Telegrafie ab 1960, Telefon ab 1990; Darstellungsregel).'},
        'hinweis': 'Auswahl wichtiger Kabel. Verläufe schematisch: Großkreise zwischen den Landepunkten, nicht die echte Kabeltrasse.',
        'quelle': {'zitat': 'Eigene Zusammenstellung (ChronoGlobe) nach Wikipedia-Artikeln je Kabel; Ortslagen abgeglichen mit Wikidata',
                   'url': 'https://en.wikipedia.org/wiki/Submarine_communications_cable', 'lizenz': 'CC0',
                   'lizenz_url': 'https://creativecommons.org/publicdomain/zero/1.0/',
                   'geaendert': 'Verläufe schematisch (Großkreise), Jahre und Landepunkte aus den Belegen'},
        'legende': LEGENDE, 'linien': linien, 'orte': ortliste,
    }
    io.open(ZIEL, 'w', encoding='utf-8', newline='\n').write(json.dumps(netz, ensure_ascii=False, separators=(',', ':')) + '\n')
    return netz, nicht_belegt


def register(netz):
    ix = json.load(io.open(INDEX, encoding='utf-8'))
    if not any(g['id'] == 'kommunikation' for g in ix['gruppen']):
        ix['gruppen'].append({'id': 'kommunikation', 'name': 'Kommunikation',
                              'hinweis': 'Nachrichtenwege, keine Handelsrouten. Farbe nach Technik; Verläufe schematisch.'})
    eintrag = {'id': 'kabel', 'status': 'verfuegbar', 'gruppe': 'kommunikation', 'name': 'Unterseekabel',
               'von': 1851, 'bis': HEUTE, 'datierung': 'jahrgenau', 'farbe': '#c48cff',
               'kurz': 'Seekabel für Telegrafie, Telefon und Internet, ' + str(len(netz['linien'])) + ' wichtige Kabel von 1851 bis heute',
               'lizenz': 'CC0', 'quelle': 'Eigene Zusammenstellung nach Wikipedia, Ortslagen nach Wikidata',
               'datei': 'data/netze/kabel.json', 'legende': [{k: t[k] for k in ('id', 'name', 'farbe')} for t in LEGENDE]}
    ix['netze'] = [n for n in ix['netze'] if n['id'] not in ('kabel', 'kabel_telegeography')] + [eintrag, {
        'id': 'kabel_telegeography', 'status': 'nicht_lizenziert', 'gruppe': 'kommunikation', 'name': 'Seekabel nach TeleGeography (map.kmcd.dev)',
        'von': 1858, 'bis': HEUTE, 'quelle': 'map.kmcd.dev (moderne Kabel nach TeleGeography, historische aus verschiedenen Quellen)',
        'grund': 'Keine offene Lizenz: Die Rohdaten von TeleGeography sind nur gegen Lizenz erhältlich, map.kmcd.dev nennt keine Lizenz. Nur lokal geprüft.'}]
    io.open(INDEX, 'w', encoding='utf-8', newline='\n').write(json.dumps(ix, ensure_ascii=False, indent=2) + '\n')


def kmcd_lokal(ordner):
    """kmcd-Rohdaten in das Schema überführen – nur lokal (rohdaten/), nie veröffentlichen."""
    roh = json.load(io.open(os.path.join(ordner, 'all_cables.json'), encoding='utf-8'))
    ohne_jahr, punkte_vor, punkte_nach, out = 0, 0, 0, []
    for f in roh:
        p = f['properties']
        if not isinstance(p.get('rfs_year'), int): ohne_jahr += 1; continue
        y = p['rfs_year']
        typ = 'telegraph' if y < 1956 else 'telephone' if y < 1988 else 'fiber'   # abgeleitet aus dem Jahr (die Daten haben keinen Typ)
        teile = []
        for t in f['geometry']['coordinates']:
            punkte_vor += len(t); v = douglas_peucker([[round(a, 3), round(b, 3)] for a, b in t], 0.05); punkte_nach += len(v); teile.append(v)
        out.append({'id': p['id'], 'name': p['name'], 'start_year': y, 'end_year': p.get('decommission_year'),
                    'type': typ, 'type_abgeleitet': True, 'teile': teile, 'source': 'map.kmcd.dev (TeleGeography u. a.), keine offene Lizenz'})
    ziel = os.path.join(ordner, 'kabel_kmcd_lokal.json')
    io.open(ziel, 'w', encoding='utf-8').write(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
    print('kmcd (nur lokal): %d Kabel übernommen, %d ohne Jahr aussortiert; Punkte %d → %d (Douglas-Peucker 0,05°); %s, %.1f MB'
          % (len(out), ohne_jahr, punkte_vor, punkte_nach, os.path.relpath(ziel, ROOT), os.path.getsize(ziel) / 1e6))
    return out


def bericht(netz, nicht_belegt, kmcd=None):
    from collections import Counter
    k = Counter(l['von'] // 10 * 10 for l in netz['linien'])
    print('Veröffentlicht: %d Kabel, %d Landepunkte → %s (%.0f KB)' % (len(netz['linien']), len(netz['orte']),
          os.path.relpath(ZIEL, ROOT), os.path.getsize(ZIEL) / 1e3))
    print('Kabel je Jahrzehnt (eigene Auswahl):', ', '.join('%ds: %d' % x for x in sorted(k.items())))
    if kmcd:
        m = Counter(x['start_year'] // 10 * 10 for x in kmcd)
        print('Zum Vergleich kmcd je Jahrzehnt:   ', ', '.join('%ds: %d' % x for x in sorted(m.items())))
    print('Unsicher markiert: %d · ohne vollständigen Beleg: %s' % (sum(1 for l in netz['linien'] if l.get('unsicher')), ', '.join(nicht_belegt) or '–'))


if __name__ == '__main__':
    netz, nb = kuratiert()
    register(netz)
    km = kmcd_lokal(sys.argv[sys.argv.index('--kmcd') + 1]) if '--kmcd' in sys.argv else None
    bericht(netz, nb, km)
