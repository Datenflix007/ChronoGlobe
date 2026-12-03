# -*- coding: utf-8 -*-
"""Ebene „Unterseekabel“ erzeugen (Gruppe „Kommunikation“ der Handels- und Verkehrsnetze).

    python build_kabel.py --osm-laden             # OpenStreetMap-Seekabel und Wikidata-Jahre nach rohdaten/kabel/osm/ laden
    python build_kabel.py                         # kuratiert/kabel.json + rohdaten/kabel/osm/ → data/netze/kabel.json
    python build_kabel.py --kmcd rohdaten/kabel   # zusätzlich: kmcd-Rohdaten → rohdaten/kabel/kabel_kmcd_lokal.json

Zwei veröffentlichte Quellen:
1. Eigene Zusammenstellung aus kuratiert/kabel.json (Schlüsselkabel 1851 bis heute; Fakten mit Belegen, Ortslagen,
   schematische Verläufe als Großkreise zwischen Landepunkten und Wegpunkten im Meer). Belegstatus aus
   kuratiert/kabel_pruefung.json (tools/kabel_pruefen.py): Was dort nicht belegt ist, wird als unsicher markiert.
2. OpenStreetMap (ODbL): alle Seekabel für Nachrichten mit echtem Verlauf (Tags communication/telecom=line unter
   Wasser und seamark:type=cable_submarine mit Kategorie Telefon/Glasfaser). Das Jahr kommt aus start_date, aus dem
   verknüpften Wikidata-Eintrag oder aus einem eindeutigen Namensabgleich mit den Seekabeln in Wikidata (CC0).
   Kabel ohne Jahr erscheinen als „Jahr unbekannt“ (Typ unbekannt) nur im heutigen Jahr, sofern sie mindestens
   MIN_KM_OHNE_JAHR lang sind (kürzere sind meist Fluss- und Hafenquerungen). Stromkabel werden aussortiert.
   Kabel, die schon in der eigenen Zusammenstellung stehen, werden nicht doppelt übernommen.
Die Ebene steht damit unter ODbL (Namensnennung: © OpenStreetMap-Mitwirkende).

Die Rohdaten von map.kmcd.dev (moderne Kabel nach TeleGeography, historische aus verschiedenen Quellen) haben keine
offene Lizenz. Sie werden nur lokal in dasselbe Schema überführt (zum Vergleich und zur Abdeckungsprüfung) und
nie unter data/ geschrieben. Siehe docs/KABEL.md.

Schema einer Linie (Netzformat, docs/HANDELSNETZE.md):
  { id, name, von (= start_year), bis (= end_year bzw. heute), typ: telegraph | telephone | fiber | unbekannt,
    jahr_unbekannt? (OpenStreetMap-Kabel ohne Jahr: von = bis = heute),
    ende_offen (Nutzungsende nicht belegt bzw. in Betrieb), teile, km, landepunkte, meilenstein?, belege, unsicher?, notiz?,
    quelle (Kurzbeleg) }
"""
import io, json, math, os, sys, time

ROOT = os.path.dirname(os.path.abspath(__file__))
HEUTE = max(2026, time.localtime().tm_year)
QUELLE = os.path.join(ROOT, 'kuratiert', 'kabel.json')
PRUEF = os.path.join(ROOT, 'kuratiert', 'kabel_pruefung.json')
ERGAENZUNGEN = os.path.join(ROOT, 'kuratiert', 'kabel_ergaenzungen.json')
ZIEL = os.path.join(ROOT, 'data', 'netze', 'kabel.json')
INDEX = os.path.join(ROOT, 'data', 'netze', 'index.json')

LEGENDE = [
    {'id': 'telegraph', 'name': 'Telegrafie', 'farbe': '#f0b44c', 'blass_ab': 1960,
     'text': 'Kupferkabel für Morsezeichen (ab 1851)'},
    {'id': 'telephone', 'name': 'Telefon', 'farbe': '#5fd0c4', 'blass_ab': 1990,
     'text': 'Koaxialkabel mit Verstärkern für Telefongespräche (ab 1956)'},
    {'id': 'fiber', 'name': 'Glasfaser', 'farbe': '#c48cff', 'blass_ab': None,
     'text': 'Lichtsignale in Glasfasern, Rückgrat des Internets (ab 1988)'},
    {'id': 'unbekannt', 'name': 'Jahr unbekannt', 'farbe': '#9aa7b8', 'blass_ab': None,
     'text': 'In OpenStreetMap als Nachrichten-Seekabel erfasst, aber ohne Baujahr; nur im heutigen Bestand gezeigt'},
]
MIN_KM_OHNE_JAHR = 20   # kürzere Kabel ohne Jahr sind meist Fluss-, See- und Hafenquerungen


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
        if g['id'] == 'kommunikation': g['hinweis'] = 'Nachrichtenwege und Infrastruktur des Netzes, keine Handelsrouten. Seekabel farbig nach Technik (Schlüsselkabel schematisch, alle übrigen mit Verlauf aus OpenStreetMap); Satelliten nach GCAT; Rechenzentren nach OpenStreetMap.'
    eintrag ={'id': 'kabel', 'status': 'verfuegbar', 'gruppe': 'kommunikation', 'name': 'Unterseekabel',
               'von': 1851, 'bis': HEUTE, 'datierung': 'jahrgenau', 'farbe': '#c48cff',
               'kurz': 'Seekabel für Telegrafie, Telefon und Internet von 1851 bis heute: ' + str(len(netz['linien'])) + ' Kabel',
               'lizenz': netz['quelle']['lizenz'], 'quelle': 'Eigene Zusammenstellung nach Wikipedia und Wikidata' + (' · Kabelverläufe © OpenStreetMap-Mitwirkende' if netz['quelle']['lizenz'] == 'ODbL' else ''),
               'datei': 'data/netze/kabel.json', 'legende': [{k: t[k] for k in ('id', 'name', 'farbe')} for t in LEGENDE]}
    tg = {'id': 'kabel_telegeography', 'status': 'nicht_lizenziert', 'gruppe': 'kommunikation', 'name': 'Seekabel nach TeleGeography (map.kmcd.dev)',
          'von': 1858, 'bis': HEUTE, 'quelle': 'map.kmcd.dev (moderne Kabel nach TeleGeography, historische aus verschiedenen Quellen)',
          'grund': 'Keine offene Lizenz: Die Rohdaten von TeleGeography sind nur gegen Lizenz erhältlich, map.kmcd.dev nennt keine Lizenz. Nur lokal geprüft.'}
    ids = [n['id'] for n in ix['netze']]   # vorhandene Einträge an ihrer Stelle ersetzen (Reihenfolge im Menü bleibt)
    if 'kabel' in ids: ix['netze'][ids.index('kabel')] = eintrag
    else: ix['netze'].append(eintrag)
    if 'kabel_telegeography' in ids: ix['netze'][ids.index('kabel_telegeography')] = tg
    else: ix['netze'].append(tg)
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
    o = Counter(l['von'] // 10 * 10 for l in netz['linien'] if l.get('osm') and not l.get('jahr_unbekannt'))
    o_ohne = sum(1 for l in netz['linien'] if l.get('jahr_unbekannt'))
    print('Veröffentlicht: %d Kabel (%d eigene, %d OpenStreetMap mit Jahr, %d ohne Jahr), %d Landepunkte → %s (%.0f KB)' % (len(netz['linien']), sum(k.values()), sum(o.values()), o_ohne,
          len(netz['orte']), os.path.relpath(ZIEL, ROOT), os.path.getsize(ZIEL) / 1e3))
    print('Eigene Auswahl je Jahrzehnt:', ', '.join('%ds: %d' % x for x in sorted(k.items())))
    print('OpenStreetMap je Jahrzehnt: ', ', '.join('%ds: %d' % x for x in sorted(o.items())))
    if kmcd:
        m = Counter(x['start_year'] // 10 * 10 for x in kmcd)
        print('Zum Vergleich kmcd je Jahrzehnt:   ', ', '.join('%ds: %d' % x for x in sorted(m.items())))
    print('Unsicher markiert: %d · ohne vollständigen Beleg: %s' % (sum(1 for l in netz['linien'] if l.get('unsicher')), ', '.join(nicht_belegt) or '–'))
    print('Strecke: eigene %.0f km (schematisch), OpenStreetMap %.0f km' % (sum(l['km'] for l in netz['linien'] if not l.get('osm')), sum(l['km'] for l in netz['linien'] if l.get('osm'))))


OSM_DIR = os.path.join(ROOT, 'rohdaten', 'kabel', 'osm')
OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter']   # öffentliche Instanzen, nacheinander versucht
OSM_ABFRAGE = ('[out:json][timeout:280];('
               'way["seamark:type"="cable_submarine"]["seamark:cable_submarine:category"~"telephone|fib|optical|telegraph|telefon|communication"];'
               'way["seamark:type"="cable_submarine"]["communication"];way["seamark:type"="cable_submarine"]["telecom"];'
               'way["communication"="line"]["location"~"underwater|submarine"];way["telecom"="line"]["location"~"underwater|submarine"];'
               'way["submarine"="yes"]["communication"="line"];way["submarine"="yes"]["telecom"="line"];);out tags geom;')
# Alle Seekabel in Wikidata (Klasse „submarine communications cable“ und Unterklassen) mit Namen, Aliasnamen und Jahren
WD_ALLE = ('SELECT ?k ?l ?von ?gegr ?bis WHERE { ?k wdt:P31/wdt:P279* wd:Q506572 . { ?k rdfs:label ?l } UNION { ?k skos:altLabel ?l } '
           'OPTIONAL { ?k wdt:P729 ?s } OPTIONAL { ?k wdt:P571 ?i } OPTIONAL { ?k wdt:P730|wdt:P576 ?e } '
           'BIND(YEAR(?s) AS ?von) BIND(YEAR(?i) AS ?gegr) BIND(YEAR(?e) AS ?bis) }')


def osm_laden():
    """Rohdaten holen (nur beim Bauen; die Seite lädt nie von fremden Servern)."""
    import urllib.parse, urllib.request, re
    os.makedirs(OSM_DIR, exist_ok=True)
    ua = {'User-Agent': 'ChronoGlobe-Datenpruefung/1.0 (Bildungsprojekt)'}
    roh = None
    for url in OVERPASS:
        try: roh = urllib.request.urlopen(urllib.request.Request(url, data=urllib.parse.urlencode({'data': OSM_ABFRAGE}).encode(), headers=ua), timeout=320).read(); break
        except Exception as e: print('Overpass', url, e)
    if roh is None: sys.exit('Overpass nicht erreichbar')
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
    r = json.loads(urllib.request.urlopen(urllib.request.Request('https://query.wikidata.org/sparql', data=urllib.parse.urlencode({'query': WD_ALLE}).encode(),
                                                                 headers=dict(ua, Accept='application/sparql-results+json')), timeout=200).read())['results']['bindings']
    alle = {}
    for x in r:
        k = x['k']['value'].rsplit('/', 1)[1]; e = alle.setdefault(k, {'namen': []})
        if x['l']['value'] not in e['namen']: e['namen'].append(x['l']['value'])
        for f in ('von', 'gegr', 'bis'):
            if f in x: e[f] = min(int(x[f]['value']), e.get(f, 9999))
    io.open(os.path.join(OSM_DIR, 'wikidata_alle_seekabel.json'), 'w', encoding='utf-8').write(json.dumps(alle, ensure_ascii=False, indent=1))
    print('OSM geladen: %d Abschnitte, %d Wikidata-Einträge, %d Seekabel in Wikidata' % (len(ways), len(info), len(alle)))


def _norm(n):
    import re, unicodedata
    n = unicodedata.normalize('NFKD', n or '').encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]', '', n)


def _kabelname(n):
    """Name für den Abgleich mit Wikidata: ohne Segment- und Abschnittsangaben, Klammern und Wörter wie „cable“."""
    import re, unicodedata
    n = unicodedata.normalize('NFKD', n or '').encode('ascii', 'ignore').decode().lower()
    n = re.sub(r'\s*(-\s*)?(seg(ment)?\.?\s*[\w.]+|phase\s*\d+|branch|east section|west section)$', '', n)
    n = re.sub(r'\(.*?\)', '', n)
    n = re.sub(r'\b(cable( system)?|submarine|kabel|seekabel|fibre|fiber)\b', '', n)
    return re.sub(r'[^a-z0-9]', '', n)


def _ausser_betrieb(t, kat):
    return t.get('disused') in ('yes', 'true') or t.get('seamark:cable_submarine:status') == 'not_in_use' or 'disused' in kat


def osm_kabel(kuratierte_namen):
    """Nachrichten-Seekabel aus OpenStreetMap; Abschnitte je Kabel (Wikidata-Eintrag bzw. Name) zusammengefasst.
    Jahr aus start_date, aus der Wikidata-Verknüpfung oder aus einem eindeutigen Namensabgleich mit Wikidata;
    sonst „Jahr unbekannt“ (nur im heutigen Bestand, ab MIN_KM_OHNE_JAHR)."""
    import re
    from collections import Counter, defaultdict
    pfad = os.path.join(OSM_DIR, 'seekabel_ways.json')
    if not os.path.exists(pfad):
        print('OpenStreetMap: keine Rohdaten (python build_kabel.py --osm-laden)'); return [], {}
    ways = json.load(io.open(pfad, encoding='utf-8'))['elements']
    wd = json.load(io.open(os.path.join(OSM_DIR, 'wikidata_jahre.json'), encoding='utf-8'))
    pa = os.path.join(OSM_DIR, 'wikidata_alle_seekabel.json')
    alle = json.load(io.open(pa, encoding='utf-8')) if os.path.exists(pa) else {}
    import urllib.parse
    pj = os.path.join(ROOT, 'kuratiert', 'kabel_jahre_osm.json')
    WP_JAHRE = {_kabelname(k): v for k, v in json.load(io.open(pj, encoding='utf-8'))['kabel'].items()} if os.path.exists(pj) else {}
    nach_name = defaultdict(set)   # Abgleichsname → Wikidata-Einträge mit Jahr
    for q, e in alle.items():
        if e.get('von') or e.get('gegr'):
            for n in e['namen']:
                if len(_kabelname(n)) >= 4: nach_name[_kabelname(n)].add(q)
    z = Counter(); gruppen = defaultdict(list)
    for w in ways:
        t = w.get('tags', {})
        kat = t.get('seamark:cable_submarine:category', '')
        if t.get('power') or 'power' in kat or re.search(r'power|strom|hvdc|kv\b', t.get('name', ''), re.I): z['Stromkabel aussortiert'] += 1; continue
        roh_name = (t.get('name') or t.get('seamark:cable_submarine:name') or t.get('seamark:name') or '').strip()
        qid = t.get('wikidata', '').strip(); info = dict(wd.get(qid, {})); abgleich = False
        if not qid and roh_name and len(nach_name.get(_kabelname(roh_name), ())) == 1:   # eindeutiger Namensabgleich
            qid = next(iter(nach_name[_kabelname(roh_name)])); e = alle[qid]; abgleich = True
            info = {'name': e['namen'][0], 'von': e.get('von'), 'gegr': e.get('gegr'), 'bis': e.get('bis'), 'typen': []}
        m = re.match(r'(\d{4})', t.get('start_date', ''))
        jahr = int(m.group(1)) if m else (info.get('von') or info.get('gegr'))
        if jahr and not 1851 <= jahr <= HEUTE: jahr = None
        wp = None
        for n in (roh_name, info.get('name') or ''):   # von Hand geprüft nach Wikipedia; Abgleich ohne Schreibvarianten
            if not jahr and n and _kabelname(n) in WP_JAHRE: wp = WP_JAHRE[_kabelname(n)]; jahr = wp['von']
        name = info.get('name') or roh_name
        if re.match(r'^Q\d+$', name or ''): name = roh_name
        if name and any(_norm(name).startswith(k) for k in kuratierte_namen): z['schon in der eigenen Auswahl'] += 1; continue
        if not jahr and _ausser_betrieb(t, kat): z['ohne Jahr und außer Betrieb aussortiert'] += 1; continue
        if name: schluessel = qid or _norm(re.sub(r'\s*(seg(ment)?\.?\s*[\w.]+|[-–]?\s*s\d[\w.]*|f\d+.*|\(.*\))$', '', name, flags=re.I)) or 'w%d' % w['id']
        else: schluessel = 'w%d' % w['id']
        gruppen[('mit' if jahr else 'ohne', schluessel)].append((w, name, jahr, info, t, abgleich, wp))
        if wp: z['davon nach Wikipedia datiert (kuratiert/kabel_jahre_osm.json)'] += 1
        z['Abschnitte mit Jahr' if jahr else 'Abschnitte ohne Jahr'] += 1
        if abgleich and jahr: z['davon per Namensabgleich mit Wikidata datiert'] += 1
    linien, punkte_vor, punkte_nach = [], 0, 0
    for (art, schluessel), teile in gruppen.items():
        ohne_jahr = art == 'ohne'
        namen = Counter(x[1] for x in teile if x[1])
        name = re.sub(r'\s*(Seg(ment)?\.?\s*[\w.]+)$', '', namen.most_common(1)[0][0]).strip() if namen else ''
        name = re.sub(r'\s*\((Kabel|Seekabel|Unterseekabel|cable( system)?|submarine (communications )?cable)\)$', '', name, flags=re.I)   # Begriffsklärung aus Wikidata
        if not name: name = 'Seekabel (in OpenStreetMap ohne Namen)'
        von = HEUTE if ohne_jahr else min(x[2] for x in teile)
        info = teile[0][3]
        bis = info.get('bis') if not ohne_jahr and info.get('bis') and info['bis'] >= von else None
        medium = ' '.join(x[4].get('telecom:medium', '') for x in teile).lower()
        typen = ' '.join(info.get('typen') or []).lower()
        # Typ: ab 1988 werden Seekabel in Glasfaser gebaut (TAT-8); Wikidata nennt auch Glasfaserkabel oft allgemein „Telefonkabel“
        if ohne_jahr: typ = 'unbekannt'
        else: typ = 'fiber' if ('fib' in medium or 'glasfaser' in typen or von >= 1988) else 'telephone' if ('telefon' in typen or von >= 1956) else 'telegraph'
        geo = []
        for x in teile:
            pts = [[round(g['lon'], 3), round(g['lat'], 3)] for g in x[0]['geometry']]
            v = douglas_peucker(pts, 0.02)
            if len(v) >= 2: geo.append(v); punkte_vor += len(pts); punkte_nach += len(v)
        if not geo: continue
        km = sum(gross_kreis(a, b, 90)[1] for g in geo for a, b in zip(g, g[1:]))
        if ohne_jahr and km < MIN_KM_OHNE_JAHR: z['ohne Jahr und kürzer als %d km aussortiert (Kabel)' % MIN_KM_OHNE_JAHR] += 1; continue
        abgl = any(x[5] for x in teile)
        qids = sorted({x[4].get('wikidata', '').strip() for x in teile if x[4].get('wikidata')})
        if abgl and not qids and re.match(r'^Q\d+$', schluessel): qids = [schluessel]
        wiki = sorted({x[4]['wikipedia'] for x in teile if x[4].get('wikipedia')})
        osm_links = ['https://www.openstreetmap.org/way/%d' % x[0]['id'] for x in teile][:3]   # Abschnitte in OpenStreetMap
        belege = osm_links + ['https://www.wikidata.org/wiki/' + q for q in qids] + ['https://' + (w.split(':', 1)[0] + '.wikipedia.org/wiki/' + w.split(':', 1)[1].replace(' ', '_')) for w in wiki if ':' in w]
        wps = [x[6] for x in teile if x[6]]
        if wps: belege += ['https://en.wikipedia.org/wiki/' + urllib.parse.quote(wps[0]['artikel'].replace(' ', '_'))]
        herkunft = ('unbekannt' if ohne_jahr else 'OpenStreetMap (start_date)' if any(x[4].get('start_date') for x in teile)
                    else 'Wikipedia (en), „%s“: %s' % (wps[0]['artikel'], wps[0]['beleg']) if wps
                    else 'Wikidata (Abgleich über den Namen)' if abgl else 'Wikidata')
        kennung = qids[0].lower() if qids else _norm(name)[:40] if namen else 'w%d' % teile[0][0]['id']
        l = {'id': 'osm-' + kennung + ('-u' if ohne_jahr and namen else ''), 'name': name, 'von': von, 'bis': bis or HEUTE, 'typ': typ,
             'teile': geo, 'km': int(round(km / 10.0) * 10), 'landepunkte': [], 'belege': belege, 'osm': True,
             'quelle': '© OpenStreetMap-Mitwirkende (ODbL); Jahr: ' + herkunft}
        if ohne_jahr: l['jahr_unbekannt'] = True
        elif not bis: l['ende_offen'] = True
        if not ohne_jahr and not ('fib' in medium or 'glasfaser' in typen): l['typ_abgeleitet'] = True   # Typ aus dem Jahr abgeleitet
        linien.append(l)
    ids = Counter(l['id'] for l in linien); n = Counter()
    for l in linien:   # gleiche ids (z. B. gleicher Name) eindeutig machen
        if ids[l['id']] > 1: n[l['id']] += 1; l['id'] += '-' + str(n[l['id']])
    z['Kabel mit Jahr'] = sum(1 for l in linien if not l.get('jahr_unbekannt'))
    z['Kabel ohne Jahr'] = sum(1 for l in linien if l.get('jahr_unbekannt'))
    z['Punkte vorher'] = punkte_vor; z['Punkte nachher'] = punkte_nach
    return linien, z


def osm_kabel_ergaenzen(linien):
    """Ersetzt grobe OSM-Sprünge oder ergänzt Lücken mit ausdrücklich schematischen Abschnitten."""
    d = json.load(io.open(ERGAENZUNGEN, encoding='utf-8'))
    nach_id = {l['id']: l for l in linien}
    def gleich(a, b):
        return len(a) == len(b) and all(abs(x - y) <= 0.001 for x, y in zip(a, b))
    for e in d['ergaenzungen']:
        l = nach_id.get(e['kabel'])
        if not l:
            sys.exit('Kabel-Ergänzung: OSM-Linie %s nicht gefunden' % e['kabel'])
        if e.get('teile_ersetzen'):
            entfernen = set()
            for enden in e['teile_ersetzen']:
                treffer = [i for i, p in enumerate(l['teile'])
                           if (gleich(p[0], enden[0]) and gleich(p[-1], enden[1]))
                           or (gleich(p[0], enden[1]) and gleich(p[-1], enden[0]))]
                if len(treffer) != 1:
                    sys.exit('Kabel-Ergänzung: OSM-Teilstück %s bei %s nicht eindeutig gefunden' % (enden, e['kabel']))
                entfernen.add(treffer[0])
            l['teile'] = [p for i, p in enumerate(l['teile']) if i not in entfernen]
        if e.get('kante_ersetzen'):
            a, b = e['kante_ersetzen']
            teile, gefunden = [], False
            for p in l['teile']:
                treffer = [i for i in range(len(p) - 1)
                           if (gleich(p[i], a) and gleich(p[i + 1], b))
                           or (gleich(p[i], b) and gleich(p[i + 1], a))]
                if treffer:
                    if len(treffer) != 1 or gefunden:
                        sys.exit('Kabel-Ergänzung: OSM-Kante %s bei %s nicht eindeutig' % (e['kante_ersetzen'], e['kabel']))
                    i = treffer[0]
                    teile.extend(x for x in (p[:i + 1], p[i + 1:]) if len(x) >= 2)
                    gefunden = True
                else:
                    teile.append(p)
            if not gefunden:
                sys.exit('Kabel-Ergänzung: OSM-Kante %s bei %s nicht gefunden' % (e['kante_ersetzen'], e['kabel']))
            l['teile'] = teile
        wegpunkte = e.get('wegpunkte') or [e.get('anschluss'), e.get('ziel')]
        if len(wegpunkte) < 2 or any(p is None for p in wegpunkte):
            sys.exit('Kabel-Ergänzung: Wegpunkte für %s fehlen' % e['kabel'])
        teil = []
        for a, b in zip(wegpunkte, wegpunkte[1:]):
            abschnitt, _ = gross_kreis(a, b)
            teil.extend(abschnitt if not teil else abschnitt[1:])
        l['teile'].append(teil)
        l.setdefault('teile_schematisch', []).append(len(l['teile']) - 1)
        l['km'] = int(round(sum(gross_kreis(a, b, 90)[1] for p in l['teile'] for a, b in zip(p, p[1:])) / 10.0) * 10)
        l['unsicher'] = True
        l['notiz'] = ' '.join(x for x in (l.get('notiz'), e['notiz']) if x)
        if e['beleg'] not in l['belege']: l['belege'].append(e['beleg'])
    return linien


if __name__ == '__main__':
    if '--osm-laden' in sys.argv: osm_laden()
    netz, nb = kuratiert()
    kur = [_norm(k['name']) for k in json.load(io.open(QUELLE, encoding='utf-8'))['kabel']]
    kur = [k for k in kur if len(k) >= 4] + ['tat8', 'tat14', 'marea', 'dunant', 'seamewe4', 'eassy', 'equiano', 'southerncross', 'tat1']
    osm, oz = osm_kabel(kur)
    if osm:
        osm_kabel_ergaenzen(osm)
        netz['linien'].extend(osm)
        netz['hinweis'] = ('Schlüsselkabel mit Meilenstein: Verläufe schematisch (Großkreise zwischen den Landepunkten). '
                           'OpenStreetMap-Verläufe, soweit erfasst; einzelne Lücken benannter Kabel schematisch ergänzt (gestrichelt). '
                           'Kabel ohne bekanntes Jahr nur im heutigen Bestand (grau).')
        netz['quelle'] = {'zitat': 'Eigene Zusammenstellung (ChronoGlobe) nach Wikipedia-Artikeln je Kabel; Kabelverläufe ab 1988 © OpenStreetMap-Mitwirkende; Jahre nach OpenStreetMap und Wikidata',
                          'url': 'https://www.openstreetmap.org/copyright', 'lizenz': 'ODbL', 'lizenz_url': 'https://opendatacommons.org/licenses/odbl/1-0/',
                          'geaendert': 'Eigene Auswahl schematisch (Großkreise); OpenStreetMap-Abschnitte je Kabel zusammengefasst, vereinfacht (Douglas-Peucker 0,02°); sechs benannte OSM-Kabel mit gestrichelten Großkreis-Ergänzungen oder Ersetzungen; nur Nachrichtenkabel, ohne bekanntes Jahr erst ab %d km Länge' % MIN_KM_OHNE_JAHR}
        io.open(ZIEL, 'w', encoding='utf-8', newline='\n').write(json.dumps(netz, ensure_ascii=False, separators=(',', ':')) + '\n')
        print('OpenStreetMap:', ', '.join('%s: %d' % x for x in oz.items()))
    register(netz)
    km = kmcd_lokal(sys.argv[sys.argv.index('--kmcd') + 1]) if '--kmcd' in sys.argv else None
    bericht(netz, nb, km)
