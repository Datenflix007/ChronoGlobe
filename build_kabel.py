# -*- coding: utf-8 -*-
"""Ebene „Unterseekabel“ erzeugen (Gruppe „Kommunikation“ der Handels- und Verkehrsnetze).

    python build_kabel.py --osm-laden             # OpenStreetMap-Seekabel und Wikidata-Jahre nach rohdaten/kabel/osm/ laden
    python build_kabel.py                         # kuratiert/kabel.json + rohdaten/kabel/osm/ → data/netze/kabel.json
    python build_kabel.py --kmcd rohdaten/kabel   # zusätzlich: kmcd-Rohdaten → rohdaten/kabel/kabel_kmcd_lokal.json

Zwei veröffentlichte Quellen:
1. Eigene Zusammenstellung aus kuratiert/kabel.json (Schlüsselkabel 1851 bis heute; Fakten mit Belegen, Ortslagen,
   schematische Verläufe als Großkreise zwischen Landepunkten und Wegpunkten im Meer). Belegstatus aus
   kuratiert/kabel_pruefung.json (tools/kabel_pruefen.py): Was dort nicht belegt ist, wird als unsicher markiert.
2. OpenStreetMap (ODbL): Seekabel für Nachrichten mit echtem Verlauf. Übernommen werden nur datierte Kabel
   (start_date oder Inbetriebnahme/Gründung in Wikidata, CC0); undatierte und Stromkabel werden aussortiert und gezählt.
   Kabel, die schon in der eigenen Zusammenstellung stehen, werden nicht doppelt übernommen.
Die Ebene steht damit unter ODbL (Namensnennung: © OpenStreetMap-Mitwirkende).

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
        if k.get('kurz'): l['kurz'] = k['kurz']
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
                              'hinweis': 'Nachrichtenwege, keine Handelsrouten. Farbe nach Technik.'})
    for g in ix['gruppen']:
        if g['id'] == 'kommunikation': g['hinweis'] = 'Nachrichtenwege, keine Handelsrouten. Farbe nach Technik; Schlüsselkabel schematisch, Glasfaserkabel ab 1991 mit Verlauf aus OpenStreetMap.'
    eintrag = {'id': 'kabel', 'status': 'verfuegbar', 'gruppe': 'kommunikation', 'name': 'Unterseekabel',
               'von': 1851, 'bis': HEUTE, 'datierung': 'jahrgenau', 'farbe': '#c48cff',
               'kurz': 'Seekabel für Telegrafie, Telefon und Internet von 1851 bis heute: ' + str(len(netz['linien'])) + ' Kabel',
               'lizenz': netz['quelle']['lizenz'], 'quelle': 'Eigene Zusammenstellung nach Wikipedia und Wikidata' + (' · Kabelverläufe © OpenStreetMap-Mitwirkende' if netz['quelle']['lizenz'] == 'ODbL' else ''),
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
    k = Counter(l['von'] // 10 * 10 for l in netz['linien'] if not l.get('osm'))
    o = Counter(l['von'] // 10 * 10 for l in netz['linien'] if l.get('osm'))
    print('Veröffentlicht: %d Kabel (%d eigene, %d OpenStreetMap), %d Landepunkte → %s (%.0f KB)' % (len(netz['linien']), sum(k.values()), sum(o.values()),
          len(netz['orte']), os.path.relpath(ZIEL, ROOT), os.path.getsize(ZIEL) / 1e3))
    print('Eigene Auswahl je Jahrzehnt:', ', '.join('%ds: %d' % x for x in sorted(k.items())))
    print('OpenStreetMap je Jahrzehnt: ', ', '.join('%ds: %d' % x for x in sorted(o.items())))
    if kmcd:
        m = Counter(x['start_year'] // 10 * 10 for x in kmcd)
        print('Zum Vergleich kmcd je Jahrzehnt:   ', ', '.join('%ds: %d' % x for x in sorted(m.items())))
    print('Unsicher markiert: %d · ohne vollständigen Beleg: %s' % (sum(1 for l in netz['linien'] if l.get('unsicher')), ', '.join(nicht_belegt) or '–'))
    print('Strecke: eigene %.0f km (schematisch), OpenStreetMap %.0f km' % (sum(l['km'] for l in netz['linien'] if not l.get('osm')), sum(l['km'] for l in netz['linien'] if l.get('osm'))))


OSM_DIR = os.path.join(ROOT, 'rohdaten', 'kabel', 'osm')
OVERPASS = 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'   # öffentliche Overpass-Instanz (overpass-api.de war überlastet)
OSM_ABFRAGE = ('[out:json][timeout:170];(way["communication"="line"]["location"~"underwater|submarine"];'
               'way["telecom"="line"]["location"~"underwater|submarine"];way["submarine"="yes"]["communication"="line"];'
               'way["submarine"="yes"]["telecom"="line"];);out tags geom;')


def osm_laden():
    """Rohdaten holen (nur beim Bauen; die Seite lädt nie von fremden Servern)."""
    import urllib.parse, urllib.request, re
    os.makedirs(OSM_DIR, exist_ok=True)
    ua = {'User-Agent': 'ChronoGlobe-Datenpruefung/1.0 (Bildungsprojekt)'}
    roh = urllib.request.urlopen(urllib.request.Request(OVERPASS, data=urllib.parse.urlencode({'data': OSM_ABFRAGE}).encode(), headers=ua), timeout=260).read()
    io.open(os.path.join(OSM_DIR, 'seekabel_ways.json'), 'wb').write(roh)
    ways = json.loads(roh)['elements']
    qids = sorted({w['tags']['wikidata'].strip() for w in ways if re.match(r'^Q\d+$', w.get('tags', {}).get('wikidata', '').strip())})
    q = ('SELECT ?k ?kLabel ?typLabel (YEAR(MIN(?s)) AS ?von) (YEAR(MIN(?i)) AS ?gegr) (YEAR(MIN(?e)) AS ?bis) WHERE { VALUES ?k { %s } '
         'OPTIONAL { ?k wdt:P729 ?s } OPTIONAL { ?k wdt:P571 ?i } OPTIONAL { ?k wdt:P730|wdt:P576 ?e } OPTIONAL { ?k wdt:P31 ?typ } '
         'SERVICE wikibase:label { bd:serviceParam wikibase:language "de,en". } } GROUP BY ?k ?kLabel ?typLabel') % ' '.join('wd:' + x for x in qids)
    r = json.loads(urllib.request.urlopen(urllib.request.Request('https://query.wikidata.org/sparql', data=urllib.parse.urlencode({'query': q}).encode(),
                                                                 headers=dict(ua, Accept='application/sparql-results+json')), timeout=120).read())['results']['bindings']
    info = {}
    for x in r:
        k = x['k']['value'].rsplit('/', 1)[1]; e = info.setdefault(k, {'name': x['kLabel']['value'], 'typen': []})
        t = x.get('typLabel', {}).get('value')
        if t and t not in e['typen']: e['typen'].append(t)
        for f in ('von', 'gegr', 'bis'):
            if f in x: e[f] = min(int(x[f]['value']), e.get(f, 9999))
    io.open(os.path.join(OSM_DIR, 'wikidata_jahre.json'), 'w', encoding='utf-8').write(json.dumps(info, ensure_ascii=False, indent=1))
    print('OSM geladen: %d Abschnitte, %d Wikidata-Einträge' % (len(ways), len(info)))


def _norm(n):
    import re, unicodedata
    n = unicodedata.normalize('NFKD', n or '').encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]', '', n)


def osm_kabel(kuratierte_namen):
    """Datierte Nachrichten-Seekabel aus OpenStreetMap; Abschnitte je Kabel (Wikidata-Eintrag bzw. Name) zusammengefasst."""
    import re
    from collections import Counter, defaultdict
    pfad = os.path.join(OSM_DIR, 'seekabel_ways.json')
    if not os.path.exists(pfad):
        print('OpenStreetMap: keine Rohdaten (python build_kabel.py --osm-laden)'); return [], {}
    ways = json.load(io.open(pfad, encoding='utf-8'))['elements']
    wd = json.load(io.open(os.path.join(OSM_DIR, 'wikidata_jahre.json'), encoding='utf-8'))
    z = Counter(); gruppen = defaultdict(list)
    for w in ways:
        t = w.get('tags', {})
        kat = t.get('seamark:cable_submarine:category', '')
        if t.get('power') or 'power' in kat or re.search(r'power|strom|hvdc|kv\b', t.get('name', ''), re.I): z['Stromkabel aussortiert'] += 1; continue
        qid = t.get('wikidata', '').strip(); w_info = wd.get(qid, {})
        m = re.match(r'(\d{4})', t.get('start_date', ''))
        jahr = int(m.group(1)) if m else (w_info.get('von') or w_info.get('gegr'))
        if not jahr or jahr < 1851 or jahr > HEUTE: z['ohne Jahr aussortiert'] += 1; continue
        name = w_info.get('name') if qid in wd else (t.get('name') or t.get('seamark:cable_submarine:name') or t.get('seamark:name'))
        if not name or re.match(r'^Q\d+$', name): z['ohne Namen aussortiert'] += 1; continue
        if any(_norm(name).startswith(k) for k in kuratierte_namen): z['schon in der eigenen Auswahl'] += 1; continue
        schluessel = qid or _norm(re.sub(r'\s*(seg(ment)?\.?\s*[\w.]+|[-–]?\s*s\d[\w.]*|f\d+.*|\(.*\))$', '', name, flags=re.I))
        gruppen[schluessel].append((w, name, jahr, w_info, t))
        z['übernommen (Abschnitte)'] += 1
    linien, punkte_vor, punkte_nach = [], 0, 0
    for schluessel, teile in gruppen.items():
        namen = Counter(n for _, n, _, _, _ in teile)
        name = re.sub(r'\s*(Seg(ment)?\.?\s*[\w.]+)$', '', namen.most_common(1)[0][0]).strip()
        name = re.sub(r'\s*\((Kabel|Seekabel|Unterseekabel|cable( system)?|submarine (communications )?cable)\)$', '', name, flags=re.I)   # Begriffsklärung aus Wikidata
        von = min(j for _, _, j, _, _ in teile)
        info = teile[0][3]
        bis = info.get('bis') if info.get('bis') and info['bis'] >= von else None
        medium = ' '.join(t.get('telecom:medium', '') for _, _, _, _, t in teile).lower()
        typen = ' '.join(info.get('typen', [])).lower()
        # Typ: ab 1988 werden Seekabel in Glasfaser gebaut (TAT-8); Wikidata nennt auch Glasfaserkabel oft allgemein „Telefonkabel“
        typ = 'fiber' if ('fib' in medium or 'glasfaser' in typen or von >= 1988) else 'telephone' if ('telefon' in typen or von >= 1956) else 'telegraph'
        geo = []
        for w, _, _, _, _ in teile:
            pts = [[round(g['lon'], 3), round(g['lat'], 3)] for g in w['geometry']]
            punkte_vor += len(pts); v = douglas_peucker(pts, 0.02); punkte_nach += len(v)
            if len(v) >= 2: geo.append(v)
        if not geo: continue
        km = sum(gross_kreis(a, b, 90)[1] for t in geo for a, b in zip(t, t[1:]))
        qids = sorted({t.get('wikidata', '').strip() for _, _, _, _, t in teile if t.get('wikidata')})
        wiki = sorted({t['wikipedia'] for _, _, _, _, t in teile if t.get('wikipedia')})
        osm_links = ['https://www.openstreetmap.org/way/%d' % w['id'] for w, _, _, _, _ in teile][:3]   # Abschnitte in OpenStreetMap
        belege = osm_links + ['https://www.wikidata.org/wiki/' + q for q in qids] + ['https://' + (w.split(':', 1)[0] + '.wikipedia.org/wiki/' + w.split(':', 1)[1].replace(' ', '_')) for w in wiki if ':' in w]
        l = {'id': 'osm-' + (qids[0].lower() if qids else _norm(name)[:40]), 'name': name, 'von': von, 'bis': bis or HEUTE, 'typ': typ,
             'teile': geo, 'km': int(round(km / 10.0) * 10), 'landepunkte': [], 'belege': belege, 'osm': True,
             'quelle': '© OpenStreetMap-Mitwirkende (ODbL); Jahr: ' + ('OpenStreetMap (start_date)' if any(t.get('start_date') for _, _, _, _, t in teile) else 'Wikidata')}
        if not bis: l['ende_offen'] = True
        if not ('fib' in medium or 'glasfaser' in typen): l['typ_abgeleitet'] = True   # Typ aus dem Jahr abgeleitet
        linien.append(l)
    ids = Counter(l['id'] for l in linien)
    for l in linien:   # gleiche ids (z. B. gleicher Name) eindeutig machen
        if ids[l['id']] > 1: l['id'] += '-' + str(l['von'])
    z['Kabel'] = len(linien); z['Punkte vorher'] = punkte_vor; z['Punkte nachher'] = punkte_nach
    return linien, z


if __name__ == '__main__':
    if '--osm-laden' in sys.argv: osm_laden()
    netz, nb = kuratiert()
    kur = [_norm(k['name']) for k in json.load(io.open(QUELLE, encoding='utf-8'))['kabel']]
    kur = [k for k in kur if len(k) >= 4] + ['tat8', 'tat14', 'marea', 'dunant', 'seamewe4', 'eassy', 'equiano', 'southerncross', 'tat1']
    osm, oz = osm_kabel(kur)
    if osm:
        netz['linien'].extend(osm)
        netz['hinweis'] = ('Auswahl. Schlüsselkabel mit Meilenstein: Verläufe schematisch (Großkreise zwischen den Landepunkten). '
                           'Weitere Kabel ab 1988 aus OpenStreetMap mit echtem Verlauf, soweit dort erfasst; viele Kabel fehlen dort noch.')
        netz['quelle'] = {'zitat': 'Eigene Zusammenstellung (ChronoGlobe) nach Wikipedia-Artikeln je Kabel; Kabelverläufe ab 1988 © OpenStreetMap-Mitwirkende; Jahre nach OpenStreetMap und Wikidata',
                          'url': 'https://www.openstreetmap.org/copyright', 'lizenz': 'ODbL', 'lizenz_url': 'https://opendatacommons.org/licenses/odbl/1-0/',
                          'geaendert': 'Eigene Auswahl schematisch (Großkreise); OpenStreetMap-Abschnitte je Kabel zusammengefasst, vereinfacht (Douglas-Peucker 0,02°), nur datierte Nachrichtenkabel'}
        io.open(ZIEL, 'w', encoding='utf-8', newline='\n').write(json.dumps(netz, ensure_ascii=False, separators=(',', ':')) + '\n')
        print('OpenStreetMap:', ', '.join('%s: %d' % x for x in oz.items()))
    register(netz)
    km = kmcd_lokal(sys.argv[sys.argv.index('--kmcd') + 1]) if '--kmcd' in sys.argv else None
    bericht(netz, nb, km)
