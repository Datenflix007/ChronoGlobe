# -*- coding: utf-8 -*-
"""Ebene „Satelliten im Erdorbit“ erzeugen (Gruppe „Kommunikation“ der Handels- und Verkehrsnetze).

    python build_satelliten.py --laden   # GCAT-Katalog (satcat.tsv) nach rohdaten/satelliten/ laden
    python build_satelliten.py           # rohdaten/satelliten/satcat.tsv → data/netze/satelliten.json

Quelle: GCAT – General Catalog of Artificial Space Objects von Jonathan C. McDowell (planet4589.org/space/gcat),
Lizenz CC BY 4.0 („data from GCAT (J. McDowell, planet4589.org/space/gcat)“). Übernommen werden je Objekt nur
Fakten: Art (Nutzlast, Raketenstufe, Trümmer), Startjahr, Jahr des Endes im Erdorbit, Perigäum, Apogäum, Bahnneigung.

Die Seite lädt zur Laufzeit nichts von fremden Servern: Die Datei ist ein Stand des Katalogs (Datum in „stand“).

Zeitregel: Ein Objekt zählt im Jahr y als „im Orbit“, wenn Anfangsjahr ≤ y ≤ Endjahr. Das Anfangsjahr ist der Beginn
der Phase (SDate, Trennung vom Mutterobjekt; bei Trümmern der Zerfall, nicht der Start des Mutterobjekts). Das Endjahr ist das Jahr, in dem
die Phase endet und das Objekt den Erdorbit als eigenes Objekt verlässt (Status R, D, L, S, F, AR, DSO, C, E, DK, …).
Status, bei denen es weiter frei im Orbit ist (O, OX, N „umbenannt“, LEASE, REL, UDK), gelten als „noch im Orbit“.
Angedockte bzw. angehängte Teile (AO, NA, TOA) werden nicht eigens gezählt, Fehleinträge (ERR) nicht übernommen.

Format (Netzformat, docs/HANDELSNETZE.md, art „orbit“): linien und orte leer, dazu
  objekte: { typ: Zeichenkette je Objekt (P Nutzlast, S Starlink, R Raketenstufe, D Trümmer),
             von: Startjahr − 1957, bis: Endjahr − 1957 oder −1 (noch im Orbit),
             hp: Perigäum in 10 km, ha: Apogäum in 10 km, inc: Bahnneigung in Zehntelgrad }
  meilensteine: [{ id, name, von, typ, satcat, meilenstein, belege }]
"""
import csv, io, json, os, sys, time

ROOT = os.path.dirname(os.path.abspath(__file__))
HEUTE = max(2026, time.localtime().tm_year)
ROH = os.path.join(ROOT, 'rohdaten', 'satelliten')
SATCAT = os.path.join(ROH, 'satcat.tsv')
ZIEL = os.path.join(ROOT, 'data', 'netze', 'satelliten.json')
INDEX = os.path.join(ROOT, 'data', 'netze', 'index.json')
URL = 'https://planet4589.org/space/gcat/tsv/cat/satcat.tsv'
START = 1957
MAX_APOGAEUM = 60000   # km: darüber Mond-, Transfer- und Tiefraumbahnen, nicht mehr „Erdorbit“ im Sinn der Ebene

LEGENDE = [
    {'id': 'P', 'name': 'Satelliten', 'farbe': '#fff1c2', 'text': 'Nutzlasten: Nachrichten-, Navigations-, Wetter-, Erdbeobachtungs- und Forschungssatelliten, Raumstationen (auch ausgediente)'},
    {'id': 'S', 'name': 'davon Starlink', 'farbe': '#6fe3ff', 'text': 'Satelliten des Starlink-Netzes (SpaceX), ab 2019'},
    {'id': 'R', 'name': 'Raketenstufen', 'farbe': '#ffaa55', 'text': 'Ausgebrannte Oberstufen, die mit in die Umlaufbahn gelangt sind'},
    {'id': 'D', 'name': 'Trümmerteile', 'farbe': '#ff5f73', 'text': 'Erfasste Trümmer und Bauteile, z. B. aus Explosionen, Kollisionen und Waffentests'},
]

# Status, mit denen die Phase im Erdorbit endet (Jahr aus DDate = Endjahr). Nach GCAT „Phases and Status values“.
ENDE = {'R', 'D', 'L', 'LF', 'S', 'F', 'AF', 'AS', 'AR', 'AR IN', 'AL', 'AL IN', 'DSO', 'DSA', 'DSA IN', 'C', 'E',
        'DK', 'GRP', 'ATT', 'TFR', 'TFR E', 'TFR IN', 'EVA DP', 'EVA RP', 'REFLT', 'LO', 'LOA', 'TX', 'EO', 'EAO', 'OI', 'OE'}
FREI = {'O', 'OX', 'N', 'LEASE', 'REL', 'UDK', 'DEP', 'TO'}   # weiter frei im Orbit
ANGEHAENGT = {'AO', 'AO IN', 'NA', 'TOA'}                     # Teil eines anderen Objekts: nicht eigens zählen

# Meilensteine: Fakten (Datum, Bahn) aus GCAT; Begleittexte eigene Formulierungen; Belege je Eintrag.
MEILENSTEINE = [
    ('sputnik-1', '00002', 'Sputnik 1', 'P', 'Der erste künstliche Satellit: eine Metallkugel mit vier Antennen, die 92 Tage lang die Erde umkreiste und Funksignale sendete. Der „Sputnik-Schock“ löste den Wettlauf ins All aus.', ['https://en.wikipedia.org/wiki/Sputnik_1']),
    ('telstar-1', '00340', 'Telstar 1', 'P', 'Der erste aktive Nachrichtensatellit: Er empfing Fernseh- und Telefonsignale und sandte sie verstärkt zurück. Zum ersten Mal ging ein Fernsehbild live über den Atlantik.', ['https://en.wikipedia.org/wiki/Telstar_1']),
    ('early-bird', '01317', 'Intelsat I „Early Bird“', 'P', 'Der erste kommerzielle Nachrichtensatellit auf einer geostationären Bahn: In 35 786 km Höhe kreist er so schnell, wie sich die Erde dreht, und steht scheinbar still über einem Punkt.', ['https://en.wikipedia.org/wiki/Intelsat_I']),
    ('navstar-1', '10684', 'Navstar 1 (GPS)', 'P', 'Der erste Satellit des GPS-Systems. Heute bestimmen Navigationssatelliten in rund 20 000 km Höhe überall auf der Erde die Position eines Empfängers.', ['https://en.wikipedia.org/wiki/Global_Positioning_System']),
    ('iss-zarya', '25544', 'ISS: Modul Sarja', 'P', 'Das erste Modul der Internationalen Raumstation. Seit 2000 leben ständig Menschen an Bord, in rund 400 km Höhe.', ['https://en.wikipedia.org/wiki/Zarya_(ISS_module)']),
    ('fengyun-1c', '25730', 'Fengyun 1C (Waffentest)', 'D', 'China zerstörte 2007 den eigenen Wettersatelliten mit einer Rakete. Es entstanden über 3 000 erfasste Trümmerteile, die bis heute die Erde umkreisen.', ['https://en.wikipedia.org/wiki/2007_Chinese_anti-satellite_missile_test']),
    ('iridium-kosmos', '24946', 'Kollision Iridium 33 – Kosmos 2251', 'D', 'Erstmals stießen zwei Satelliten zufällig zusammen. Beide zerbrachen in Tausende Trümmerteile; seitdem gilt Weltraumschrott als ernstes Risiko.', ['https://en.wikipedia.org/wiki/2009_satellite_collision']),
    ('starlink', '44235', 'Starlink', 'S', 'SpaceX startete die ersten 60 Satelliten seines Internet-Netzes. Wenige Jahre später kreisen mehr Starlink-Satelliten um die Erde als alle übrigen aktiven Satelliten zusammen.', ['https://en.wikipedia.org/wiki/Starlink']),
]


def laden():
    import urllib.request
    os.makedirs(ROH, exist_ok=True)
    roh = urllib.request.urlopen(urllib.request.Request(URL, headers={'User-Agent': 'ChronoGlobe-Datenpruefung/1.0 (Bildungsprojekt)'}), timeout=300).read()
    io.open(SATCAT, 'wb').write(roh)
    print('GCAT geladen: %.1f MB → %s' % (len(roh) / 1e6, os.path.relpath(SATCAT, ROOT)))


def jahr(s):
    s = (s or '').strip()
    return int(s[:4]) if len(s) >= 4 and s[:4].isdigit() else None


def zahl(s):
    s = (s or '').strip().rstrip('?')
    try: return float(s)
    except ValueError: return None


def bauen():
    if not os.path.exists(SATCAT): sys.exit('Fehlt: %s – zuerst „python build_satelliten.py --laden“' % os.path.relpath(SATCAT, ROOT))
    kopf, zeilen, stand = None, [], ''
    for r in csv.reader(io.open(SATCAT, encoding='utf-8', errors='replace'), delimiter='\t'):
        if not r: continue
        if r[0].startswith('#'):
            if r[0].startswith('#JCAT'): kopf = [x.lstrip('#') for x in r]
            elif 'Updated' in r[0]: stand = r[0].replace('#', '').replace('Updated', '').strip()
            continue
        zeilen.append(r)
    if not kopf: sys.exit('Kopfzeile fehlt')
    i = {k: n for n, k in enumerate(kopf)}
    obj = {'typ': [], 'von': [], 'bis': [], 'hp': [], 'ha': [], 'inc': []}
    nr_index, weg = {}, {}
    for r in zeilen:
        def f(k): return r[i[k]].strip() if i[k] < len(r) else ''
        art, status, name = f('Type')[:1], f('Status').rstrip('?').strip(), f('Name')   # „R?“: Status unsicher, gilt trotzdem
        grund = None
        if art not in ('P', 'R', 'D', 'C'): grund = 'Art ' + (art or '?')
        elif f('Primary') != 'Earth': grund = 'nicht im Erdorbit'
        elif status == 'ERR': grund = 'Fehleintrag'
        elif status in ANGEHAENGT: grund = 'angehängt'
        elif status not in ENDE and status not in FREI: grund = 'Status ' + status
        # Beginn der Phase (SDate: Trennung vom Mutterobjekt) statt Startdatum (LDate): Trümmer entstehen oft Jahre
        # nach dem Start ihres Mutterobjekts (Fengyun 1C: Start 1999, Trümmer ab 2007)
        von, bis = jahr(f('SDate')) or jahr(f('LDate')), jahr(f('DDate'))
        hp, ha, inc = zahl(f('Perigee')), zahl(f('Apogee')), zahl(f('Inc'))
        if not grund and (von is None or von < START or von > HEUTE): grund = 'Startjahr'
        if not grund and (hp is None or ha is None or inc is None): grund = 'ohne Bahn'
        if not grund and (ha > MAX_APOGAEUM or hp < 80 or ha < hp): grund = 'keine Erdumlaufbahn'   # ha < 0: Fluchtbahn (hyperbolisch)
        if not grund and status in ENDE and bis is None: grund = 'Ende ohne Jahr'
        if grund: weg[grund] = weg.get(grund, 0) + 1; continue
        if status in FREI: bis = None
        if bis is not None and bis < von: bis = von
        typ = 'D' if art in ('D', 'C') else art
        if typ == 'P' and 'starlink' in name.lower(): typ = 'S'
        nr_index[f('Satcat')] = len(obj['typ'])
        obj['typ'].append(typ); obj['von'].append(von - START); obj['bis'].append(-1 if bis is None else min(bis, HEUTE) - START)
        obj['hp'].append(int(round(hp / 10))); obj['ha'].append(int(round(ha / 10))); obj['inc'].append(int(round(inc * 10)))
    obj['typ'] = ''.join(obj['typ'])
    ms = []
    zeile = {r[i['Satcat']].strip(): r for r in zeilen}
    for mid, nr, name, typ, text, belege in MEILENSTEINE:
        r = zeile.get(nr)
        if not r: sys.exit('Meilenstein %s: Katalognummer %s fehlt in GCAT' % (mid, nr))
        y = jahr(r[i['LDate']])
        if mid == 'fengyun-1c' or mid == 'iridium-kosmos': y = jahr(r[i['DDate']])   # Zeitpunkt der Zerstörung, nicht des Starts
        ms.append({'id': mid, 'name': name, 'von': y, 'bis': y, 'typ': typ, 'satcat': nr, 'datum': (r[i['DDate']] if mid in ('fengyun-1c', 'iridium-kosmos') else r[i['LDate']]).strip().rstrip('?'),
                   'meilenstein': text, 'belege': belege + ['https://planet4589.org/space/gcat/']})
    netz = {
        'id': 'satelliten', 'name': 'Satelliten im Erdorbit', 'gruppe': 'kommunikation', 'art': 'orbit',
        'datierung': {'typ': 'jahrgenau', 'von': START, 'bis': HEUTE,
                      'text': 'Je Objekt Startjahr und Jahr, in dem es den Erdorbit verließ (verglüht, gelandet, zerstört); Stand des Katalogs: ' + stand + '.'},
        'hinweis': 'Anzahl, Bahnhöhe und Bahnneigung je Objekt nach GCAT. Lage auf der Bahn und Lage der Bahnebene sind zufällig gewählt (schematisch), Bahnen als Kreise in mittlerer Höhe. Höhen gestaucht (nicht maßstäblich), Bewegung im Zeitraffer.',
        'quelle': {'zitat': 'Daten aus GCAT (J. McDowell, planet4589.org/space/gcat), Release-Stand ' + stand,
                   'url': 'https://planet4589.org/space/gcat/', 'lizenz': 'CC BY 4.0', 'lizenz_url': 'https://creativecommons.org/licenses/by/4.0/',
                   'geaendert': 'Nur Art, Start- und Endjahr, Perigäum, Apogäum und Bahnneigung übernommen; Bauteile (C) zu Trümmern gezählt; Starlink-Satelliten nach Namen gekennzeichnet; ohne Mond-, Transfer- und Tiefraumbahnen (Apogäum über 60 000 km)'},
        'stand': stand,
        'legende': [{k: t[k] for k in ('id', 'name', 'farbe', 'text')} for t in LEGENDE],
        'linien': [], 'orte': [],
        'objekte': obj, 'meilensteine': ms,
    }
    io.open(ZIEL, 'w', encoding='utf-8', newline='\n').write(json.dumps(netz, ensure_ascii=False, separators=(',', ':')) + '\n')
    return netz, weg


def register(netz):
    ix = json.load(io.open(INDEX, encoding='utf-8'))
    n = len(netz['objekte']['typ'])
    eintrag = {'id': 'satelliten', 'status': 'verfuegbar', 'gruppe': 'kommunikation', 'name': 'Satelliten im Erdorbit',
               'art': 'orbit', 'von': START, 'bis': HEUTE, 'datierung': 'jahrgenau', 'farbe': '#6fe3ff',
               'kurz': 'Alle erfassten Satelliten, Raketenstufen und Trümmer seit Sputnik 1957: %s Objekte' % format(n, ',').replace(',', '.'),
               'lizenz': 'CC BY 4.0', 'quelle': netz['quelle']['zitat'], 'datei': 'data/netze/satelliten.json',
               'legende': [{k: t[k] for k in ('id', 'name', 'farbe')} for t in LEGENDE]}
    alt = [x for x in ix['netze'] if x['id'] in ('satelliten', 'satelliten_live')]
    ix['netze'] = [x for x in ix['netze'] if x['id'] not in ('satelliten', 'satelliten_live')]
    pos = next((k + 1 for k, x in enumerate(ix['netze']) if x['id'] == 'kabel'), len(ix['netze']))
    ix['netze'][pos:pos] = [eintrag, {
        'id': 'satelliten_live', 'status': 'zurueckgestellt', 'gruppe': 'kommunikation', 'name': 'Satelliten live (CelesTrak, NASA/Space-Track)',
        'von': HEUTE, 'bis': HEUTE, 'quelle': 'CelesTrak (celestrak.org, Bahndaten alle 2 Stunden); Space-Track.org (US Space Force, Konto nötig)',
        'grund': 'Live-Abfragen würden zur Laufzeit fremde Server laden (Datenschutzregel: keine fremden Server im freien Modus und in Tafelbildern). CelesTrak nennt keine Lizenz, Space-Track verbietet die Weitergabe. Stattdessen GCAT (CC BY 4.0) als Stand des Katalogs.'}]
    io.open(INDEX, 'w', encoding='utf-8', newline='\n').write(json.dumps(ix, ensure_ascii=False, indent=2) + '\n')


def bericht(netz, weg):
    o = netz['objekte']
    print('Veröffentlicht: %d Objekte → %s (%.0f KB), Stand %s' % (len(o['typ']), os.path.relpath(ZIEL, ROOT), os.path.getsize(ZIEL) / 1e3, netz['stand']))
    print('Nicht übernommen:', ', '.join('%s %d' % kv for kv in sorted(weg.items(), key=lambda x: -x[1])))
    for y in (1957, 1960, 1970, 1990, 2000, 2010, 2020, HEUTE):
        z = {}
        for k, t in enumerate(o['typ']):
            if o['von'][k] + START <= y and (o['bis'][k] < 0 or o['bis'][k] + START >= y): z[t] = z.get(t, 0) + 1
        print('  %d: %s' % (y, ' · '.join('%s %d' % (t, z.get(t, 0)) for t in 'PSRD')))
    print('Meilensteine:', ', '.join('%s %d' % (m['name'], m['von']) for m in netz['meilensteine']))


if __name__ == '__main__':
    if '--laden' in sys.argv: laden()
    netz, weg = bauen()
    register(netz)
    bericht(netz, weg)
