# -*- coding: utf-8 -*-
"""Ebene „Rechenzentren“ erzeugen (Gruppe „Kommunikation“ der Handels- und Verkehrsnetze).

    python build_rechenzentren.py --laden   # OpenStreetMap (Overpass) und Wikidata nach rohdaten/rechenzentren/ laden
    python build_rechenzentren.py           # rohdaten/rechenzentren/ → data/netze/rechenzentren.json

Quellen:
1. OpenStreetMap (ODbL): alle als Rechenzentrum erfassten Objekte (telecom=data_center, building=data_center,
   man_made=data_center). Gebäude im Bau werden nicht übernommen.
2. Wikidata (CC0): Rechenzentren (Q671224 und Unterklassen) mit Koordinate, die nicht schon in OpenStreetMap stehen
   (weder über die Wikidata-Verknüpfung noch innerhalb von DOPPELT_M Metern).

Zeit: Die Ebene zeigt den heutigen Bestand (Stand des Abrufs). OpenStreetMap hat nur bei wenigen Einträgen ein
start_date, und das ist oft das Baujahr des Gebäudes, nicht der Beginn als Rechenzentrum. Deshalb kein Zeitverlauf;
die Infokarte nennt das Jahr nur als Angabe aus dem Datensatz.

Darstellung: Auf dem Globus wären Tausende Einzelpunkte unlesbar (und langsam). Rechenzentren innerhalb von
BUENDEL_KM werden zu einem Ort gebündelt; die Säule wächst mit der Anzahl. Die Infokarte nennt Namen und Betreiber.
"""
import io, json, math, os, sys, time
from collections import Counter

ROOT = os.path.dirname(os.path.abspath(__file__))
HEUTE = max(2026, time.localtime().tm_year)
ROH = os.path.join(ROOT, 'rohdaten', 'rechenzentren')
OSM = os.path.join(ROH, 'osm_rechenzentren.json')
WD = os.path.join(ROH, 'wikidata_rechenzentren.json')
ZIEL = os.path.join(ROOT, 'data', 'netze', 'rechenzentren.json')
INDEX = os.path.join(ROOT, 'data', 'netze', 'index.json')
BUENDEL_KM = 40
DOPPELT_M = 1000
MAX_NAMEN = 12

OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter',
            'https://maps.mail.ru/osm/tools/overpass/api/interpreter']   # öffentliche Instanzen, nacheinander versucht
OSM_ABFRAGE = ('[out:json][timeout:280];(nwr["telecom"="data_center"];nwr["building"="data_center"];nwr["man_made"="data_center"];'
               'nwr["telecom"="datacenter"];nwr["building"="datacenter"];);out tags center;')
WD_ABFRAGE = ('SELECT ?dc ?dcLabel ?coord ?inc ?open ?end ?opLabel ?landLabel WHERE { ?dc wdt:P31/wdt:P279* wd:Q671224 ; wdt:P625 ?coord . '
              'OPTIONAL { ?dc wdt:P571 ?inc } OPTIONAL { ?dc wdt:P1619 ?open } OPTIONAL { ?dc wdt:P576|wdt:P3999 ?end } '
              'OPTIONAL { ?dc wdt:P137 ?op } OPTIONAL { ?dc wdt:P17 ?land } SERVICE wikibase:label { bd:serviceParam wikibase:language "de,en". } }')
UA = {'User-Agent': 'ChronoGlobe-Datenpruefung/1.0 (Bildungsprojekt)'}


def laden():
    """Rohdaten holen (nur beim Bauen; die Seite lädt nie von fremden Servern)."""
    import urllib.parse, urllib.request
    os.makedirs(ROH, exist_ok=True)
    roh = None
    for url in OVERPASS:
        try:
            r = urllib.request.urlopen(urllib.request.Request(url, data=urllib.parse.urlencode({'data': OSM_ABFRAGE}).encode(), headers=UA), timeout=320).read()
            if r.lstrip()[:1] == b'{': roh = r; break
            print('Overpass', url, 'keine JSON-Antwort')
        except Exception as e: print('Overpass', url, e)
    if roh is None: sys.exit('Overpass nicht erreichbar')
    io.open(OSM, 'wb').write(roh)
    r = urllib.request.urlopen(urllib.request.Request('https://query.wikidata.org/sparql', data=urllib.parse.urlencode({'query': WD_ABFRAGE}).encode(),
                                                      headers=dict(UA, Accept='application/sparql-results+json')), timeout=200).read()
    io.open(WD, 'wb').write(r)
    print('Geladen: OpenStreetMap %.1f MB, Wikidata %.0f KB' % (len(roh) / 1e6, len(r) / 1e3))


def km(a, b):
    p1, p2 = math.radians(a[1]), math.radians(b[1]); dl = math.radians(b[0] - a[0])
    return 6371 * math.acos(max(-1, min(1, math.sin(p1) * math.sin(p2) + math.cos(p1) * math.cos(p2) * math.cos(dl))))


def jahr(s):
    s = (s or '').strip().lstrip('+')
    return int(s[:4]) if len(s) >= 4 and s[:4].isdigit() else None


def eintraege():
    osm = json.load(io.open(OSM, encoding='utf-8'))
    stand = (osm.get('osm3s') or {}).get('timestamp_osm_base', '')[:10]
    out, im_bau, osm_qids = [], 0, set()
    for e in osm['elements']:
        t = e.get('tags', {})
        if 'construction' in t or t.get('building') == 'construction' or t.get('disused') == 'yes' or 'abandoned' in t: im_bau += 1; continue
        lat, lng = (e['lat'], e['lon']) if 'lat' in e else (e['center']['lat'], e['center']['lon'])
        if t.get('wikidata'): osm_qids.add(t['wikidata'].strip())
        out.append({'lng': round(lng, 4), 'lat': round(lat, 4), 'name': t.get('name') or t.get('name:en') or '', 'betreiber': t.get('operator') or '',
                    'stadt': t.get('addr:city') or '', 'jahr': jahr(t.get('start_date')), 'quelle': 'osm',
                    'beleg': 'https://www.openstreetmap.org/%s/%d' % (e['type'], e['id'])})
    wd, wd_neu = {}, 0
    for x in json.load(io.open(WD, encoding='utf-8'))['results']['bindings']:
        q = x['dc']['value'].rsplit('/', 1)[1]
        c = x['coord']['value']
        if not c.startswith('Point('): continue
        lng, lat = (float(v) for v in c[6:-1].split())
        e = wd.setdefault(q, {'lng': round(lng, 4), 'lat': round(lat, 4), 'name': x['dcLabel']['value'], 'betreiber': x.get('opLabel', {}).get('value', ''),
                              'stadt': '', 'jahr': None, 'ende': None, 'quelle': 'wikidata', 'beleg': 'https://www.wikidata.org/wiki/' + q})
        j = jahr((x.get('open') or x.get('inc') or {}).get('value'))
        if j and (e['jahr'] is None or j < e['jahr']): e['jahr'] = j
        if x.get('end'): e['ende'] = jahr(x['end']['value'])
    for q, e in wd.items():
        if e['name'] == q: e['name'] = ''   # kein Label
        if q in osm_qids or (e['ende'] and e['ende'] <= HEUTE): continue
        if any(km((e['lng'], e['lat']), (o['lng'], o['lat'])) * 1000 < DOPPELT_M for o in out if abs(o['lat'] - e['lat']) < 0.05): continue
        out.append(e); wd_neu += 1
    return out, stand, im_bau, wd_neu


def buendeln(liste):
    """Gierig bündeln: jeder Eintrag zum nächsten Bündel innerhalb von BUENDEL_KM (Gitter für die Nachbarsuche)."""
    g = BUENDEL_KM / 111.0
    netz, buendel = {}, []
    for e in sorted(liste, key=lambda e: (e['lat'], e['lng'])):
        zx, zy = int(math.floor(e['lng'] / g)), int(math.floor(e['lat'] / g))
        best, bd = None, BUENDEL_KM
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for b in netz.get((zx + dx, zy + dy), []):
                    d = km((e['lng'], e['lat']), (b['lng'], b['lat']))
                    if d < bd: best, bd = b, d
        if best is None:
            best = {'lng': e['lng'], 'lat': e['lat'], 'm': []}; buendel.append(best); netz.setdefault((zx, zy), []).append(best)
        best['m'].append(e)
        n = len(best['m']); best['lng'] += (e['lng'] - best['lng']) / n; best['lat'] += (e['lat'] - best['lat']) / n
    return buendel


def ortname(b):
    st = Counter(e['stadt'].strip() for e in b['m'] if e['stadt'].strip())
    if st: return st.most_common(1)[0][0]
    return '%.1f° %s, %.1f° %s' % (abs(b['lat']), 'N' if b['lat'] >= 0 else 'S', abs(b['lng']), 'O' if b['lng'] >= 0 else 'W')


def bauen():
    for p in (OSM, WD):
        if not os.path.exists(p): sys.exit('Fehlt: %s – zuerst „python build_rechenzentren.py --laden“' % os.path.relpath(p, ROOT))
    liste, stand, im_bau, wd_neu = eintraege()
    buendel = sorted(buendeln(liste), key=lambda b: -len(b['m']))
    orte = []
    for k, b in enumerate(buendel):
        m = b['m']
        namen = sorted({e['name'] for e in m if e['name']}, key=lambda s: s.lower())
        betr = Counter(e['betreiber'] for e in m if e['betreiber']).most_common(6)
        jahre = sorted(e['jahr'] for e in m if e['jahr'])
        o = {'id': 'rz-%d' % (k + 1), 'name': ortname(b), 'lng': round(b['lng'], 3), 'lat': round(b['lat'], 3), 'typ': 'Rechenzentren',
             'von': HEUTE, 'bis': HEUTE, 'anzahl': len(m), 'namen': namen[:MAX_NAMEN], 'namen_weitere': max(0, len(namen) - MAX_NAMEN),
             'ohne_namen': sum(1 for e in m if not e['name']), 'betreiber': [[n, c] for n, c in betr],
             'belege': [e['beleg'] for e in m][:5]}
        if jahre: o['jahre'] = [jahre[0], jahre[-1]]
        if any(e['quelle'] == 'wikidata' for e in m): o['wikidata'] = sum(1 for e in m if e['quelle'] == 'wikidata')
        orte.append(o)
    netz = {
        'id': 'rechenzentren', 'name': 'Rechenzentren', 'gruppe': 'kommunikation', 'art': 'infrastruktur',
        'datierung': {'typ': 'jahrgenau', 'von': HEUTE, 'bis': HEUTE,
                      'text': 'Heutiger Bestand (OpenStreetMap, Stand %s). Ein Zeitverlauf ist nicht belegt: Das Baujahr fehlt meist oder gilt dem Gebäude, nicht dem Rechenzentrum.' % stand},
        'hinweis': 'Rechenzentren im Umkreis von etwa %d km zu einem Ort gebündelt; die Säule wächst mit der Anzahl. Erfasst ist, was in OpenStreetMap und Wikidata eingetragen ist: In Nordamerika und Europa dicht, anderswo lückenhaft. Gezählt werden Gebäude bzw. Anlagen, nicht ihre Rechenleistung.' % BUENDEL_KM,
        'quelle': {'zitat': 'Rechenzentren © OpenStreetMap-Mitwirkende; ergänzt aus Wikidata', 'url': 'https://www.openstreetmap.org/copyright',
                   'lizenz': 'ODbL', 'lizenz_url': 'https://opendatacommons.org/licenses/odbl/1-0/',
                   'geaendert': 'Je Objekt nur Lage, Name, Betreiber, Ort und start_date übernommen; im Umkreis von %d km gebündelt; Gebäude im Bau nicht übernommen; Wikidata-Einträge nur, wenn nicht schon in OpenStreetMap' % BUENDEL_KM},
        'stand': stand,
        'linien': [], 'orte': orte,
    }
    io.open(ZIEL, 'w', encoding='utf-8', newline='\n').write(json.dumps(netz, ensure_ascii=False, separators=(',', ':')) + '\n')
    return netz, len(liste), im_bau, wd_neu


def register(netz, n):
    ix = json.load(io.open(INDEX, encoding='utf-8'))
    eintrag = {'id': 'rechenzentren', 'status': 'verfuegbar', 'gruppe': 'kommunikation', 'name': 'Rechenzentren',
               'art': 'infrastruktur', 'von': HEUTE, 'bis': HEUTE, 'datierung': 'jahrgenau', 'farbe': '#47e6c8',
               'kurz': 'Heutiger Bestand: %s Rechenzentren an %s Orten' % (format(n, ',').replace(',', '.'), format(len(netz['orte']), ',').replace(',', '.')),
               'lizenz': 'ODbL', 'quelle': netz['quelle']['zitat'], 'datei': 'data/netze/rechenzentren.json'}
    weitere = [
        {'id': 'rechenzentren_peeringdb', 'status': 'nicht_lizenziert', 'gruppe': 'kommunikation', 'name': 'Rechenzentren und Internetknoten (PeeringDB)',
         'von': HEUTE, 'bis': HEUTE, 'quelle': 'PeeringDB (peeringdb.com)',
         'grund': 'Lizenzangaben widersprüchlich; die Nutzungsbedingungen beschränken die Weitergabe der ganzen Datenbank. Nicht übernommen.'},
        {'id': 'ixp_weltbank', 'status': 'zurueckgestellt', 'gruppe': 'kommunikation', 'name': 'Internetknoten (Weltbank, nach PCH)',
         'von': HEUTE, 'bis': HEUTE, 'lizenz': 'CC BY 4.0', 'quelle': 'World Bank Data Catalog: Internet Exchange Points (aus PCH, geokodiert mit GeoNames)',
         'grund': 'Lizenz passt (CC BY 4.0), aber abgeleitet aus PCH-Daten, die selbst nur nicht-kommerziell lizenziert sind (CC BY-NC-SA). Vor einer Übernahme klären.'},
    ]
    ids = {'rechenzentren'} | {w['id'] for w in weitere}
    ix['netze'] = [x for x in ix['netze'] if x['id'] not in ids]
    pos = next((k + 1 for k, x in enumerate(ix['netze']) if x['id'] == 'satelliten'), None) or next((k + 1 for k, x in enumerate(ix['netze']) if x['id'] == 'kabel'), len(ix['netze']))
    ix['netze'][pos:pos] = [eintrag] + weitere
    io.open(INDEX, 'w', encoding='utf-8', newline='\n').write(json.dumps(ix, ensure_ascii=False, indent=2) + '\n')


if __name__ == '__main__':
    if '--laden' in sys.argv: laden()
    netz, n, im_bau, wd_neu = bauen()
    register(netz, n)
    gr = netz['orte'][:8]
    print('Veröffentlicht: %d Rechenzentren an %d Orten (davon %d nur aus Wikidata) → %s (%.0f KB), Stand %s; im Bau u. Ä. nicht übernommen: %d'
          % (n, len(netz['orte']), wd_neu, os.path.relpath(ZIEL, ROOT), os.path.getsize(ZIEL) / 1e3, netz['stand'], im_bau))
    print('Größte Orte:', ', '.join('%s %d' % (o['name'], o['anzahl']) for o in gr))
