# -*- coding: utf-8 -*-
"""Staaten und Großreiche 1453 bis heute, angedeutet nach heutigen Staatsgrenzen (data/neuzeit_staaten.json).

Für die Zeitreise der Startseite (js/landing-globus.js): Nach dem Mittelalter verschwinden die Reiche Europas und Asiens
nicht mehr, das Osmanische Reich ist zu sehen, und die heutige Staatenwelt baut sich Jahr für Jahr auf (Unabhängigkeit,
Staatsgründung), statt „heute“ auf einmal zu erscheinen.

Bewusst nur ANGEDEUTET wie build_kolonialreiche.py:
- Jeder heutige Staat (Natural Earth 1:110 Mio., gemeinfrei) bekommt Phasen (von, bis, Zugehörigkeit): ein Großreich
  (z. B. „osman“) oder „eigen“ (eigener Staat, Farbe wie „heute“ auf der Startseite). Zeiten als Kolonie stehen in
  data/kolonialreiche.json und werden hier nicht wiederholt; nach dem Ende der Kolonialzeit folgt automatisch „eigen“.
- Heutige Grenzen statt historischer: Großreiche erscheinen als Summe heutiger Staaten (z. B. das Osmanische Reich auf
  dem Balkan als Bulgarien, Serbien, Griechenland …), Gebietsgewinne und -verluste nur über die Jahre der Phasen.
- Jahre: gerundete Eckdaten (Eroberung, Unabhängigkeit, Staatsgründung). Umstrittene Staatlichkeit (Palästina,
  Westsahara, Somaliland, Kosovo, Taiwan, Nordzypern) ohne eigene „eigen“-Phase bzw. mit Hinweis.

    python build_neuzeit_staaten.py
"""
import io, json, os
from shapely.geometry import MultiPolygon, Polygon, mapping, shape
from shapely.geometry.polygon import orient

HERE = os.path.dirname(os.path.abspath(__file__))
STAATEN = os.path.join(HERE, 'data', 'staaten_heute.json')
KOLONIAL = os.path.join(HERE, 'data', 'kolonialreiche.json')
ZIEL = os.path.join(HERE, 'data', 'neuzeit_staaten.json')
HEUTE = 9999

META = {   # Farben wie in den mittelalterlichen Reichsdaten, damit die Übergänge 1453 ruhig bleiben
    'osman': dict(name='Osmanisches Reich', farbe='#8e6f50'),
    'russland': dict(name='Russland (Zarenreich, Sowjetunion)', farbe='#5f9ea0'),
    'china': dict(name='China (Ming, Qing)', farbe='#e09e0c'),
    'mogul': dict(name='Mogulreich', farbe='#b8860b'),
    'persien': dict(name='Persien (Safawiden, Kadscharen)', farbe='#4f7cac'),
    'hrr': dict(name='Heiliges Römisches Reich', farbe='#c9a227'),
    'habsburg': dict(name='Habsburgermonarchie', farbe='#b98f2f'),
    'polen_litauen': dict(name='Polen-Litauen', farbe='#dc6e6e'),
    'schweden': dict(name='Schweden', farbe='#4a78c2'),
    'daenemark': dict(name='Dänemark(-Norwegen)', farbe='#b03a48'),
    'italien_staaten': dict(name='Italienische Staaten', farbe='#8fa38a'),
    'jugoslawien': dict(name='Jugoslawien', farbe='#7a8fb0'),
    'britisch_kol': dict(name='Britische Krone', farbe='#d0312d'),   # Irland
}
E = 'eigen'
# Staat → Phasen (von, bis, Zugehörigkeit); bis None = heute. Kolonialzeiten fehlen hier (data/kolonialreiche.json).
PHASEN = {
    # Westeuropa
    'Portugal': [(1453, None, E)], 'Spain': [(1479, None, E)], 'France': [(1453, None, E)], 'United Kingdom': [(1453, None, E)],
    'Ireland': [(1541, 1922, 'britisch_kol'), (1922, None, E)],
    'Netherlands': [(1482, 1581, 'habsburg'), (1581, None, E)], 'Belgium': [(1482, 1794, 'habsburg'), (1830, None, E)],
    'Luxembourg': [(1482, 1794, 'habsburg'), (1839, None, E)], 'Switzerland': [(1499, None, E)],
    'Germany': [(1453, 1806, 'hrr'), (1815, None, E)], 'Austria': [(1453, 1806, 'hrr'), (1806, 1918, 'habsburg'), (1918, None, E)],
    'Czechia': [(1453, 1526, E), (1526, 1806, 'hrr'), (1806, 1918, 'habsburg'), (1918, None, E)],
    'Slovakia': [(1526, 1918, 'habsburg'), (1918, None, E)],
    'Hungary': [(1453, 1541, E), (1541, 1699, 'osman'), (1699, 1918, 'habsburg'), (1918, None, E)],
    'Slovenia': [(1453, 1918, 'habsburg'), (1918, 1991, 'jugoslawien'), (1991, None, E)],
    'Croatia': [(1527, 1918, 'habsburg'), (1918, 1991, 'jugoslawien'), (1991, None, E)],
    'Italy': [(1453, 1861, 'italien_staaten'), (1861, None, E)],
    # Skandinavien und Ostsee
    'Denmark': [(1453, None, E)], 'Iceland': [(1453, 1944, 'daenemark'), (1944, None, E)], 'Greenland': [(1721, None, 'daenemark')],
    'Norway': [(1453, 1814, 'daenemark'), (1814, 1905, 'schweden'), (1905, None, E)], 'Sweden': [(1453, 1523, 'daenemark'), (1523, None, E)],
    'Finland': [(1453, 1809, 'schweden'), (1809, 1917, 'russland'), (1917, None, E)],
    'Estonia': [(1561, 1721, 'schweden'), (1721, 1918, 'russland'), (1918, 1940, E), (1940, 1991, 'russland'), (1991, None, E)],
    'Latvia': [(1561, 1629, 'polen_litauen'), (1629, 1721, 'schweden'), (1721, 1918, 'russland'), (1918, 1940, E), (1940, 1991, 'russland'), (1991, None, E)],
    'Lithuania': [(1453, 1795, 'polen_litauen'), (1795, 1918, 'russland'), (1918, 1940, E), (1940, 1991, 'russland'), (1991, None, E)],
    'Poland': [(1453, 1795, 'polen_litauen'), (1815, 1918, 'russland'), (1918, None, E)],
    'Belarus': [(1453, 1795, 'polen_litauen'), (1795, 1991, 'russland'), (1991, None, E)],
    'Ukraine': [(1453, 1654, 'polen_litauen'), (1654, 1991, 'russland'), (1991, None, E)],
    'Moldova': [(1538, 1812, 'osman'), (1812, 1918, 'russland'), (1944, 1991, 'russland'), (1991, None, E)],
    'Russia': [(1453, None, 'russland')],
    # Balkan, Anatolien, Kaukasus
    'Turkey': [(1453, 1923, 'osman'), (1923, None, E)], 'Greece': [(1460, 1830, 'osman'), (1830, None, E)],
    'Bulgaria': [(1453, 1878, 'osman'), (1878, None, E)], 'Romania': [(1476, 1859, 'osman'), (1859, None, E)],
    'Serbia': [(1459, 1878, 'osman'), (1878, 1918, E), (1918, 2006, 'jugoslawien'), (2006, None, E)],
    'Montenegro': [(1496, 1878, 'osman'), (1878, 1918, E), (1918, 2006, 'jugoslawien'), (2006, None, E)],
    'Bosnia and Herz.': [(1463, 1878, 'osman'), (1878, 1918, 'habsburg'), (1918, 1992, 'jugoslawien'), (1992, None, E)],
    'Macedonia': [(1453, 1912, 'osman'), (1918, 1991, 'jugoslawien'), (1991, None, E)],
    'Kosovo': [(1455, 1912, 'osman'), (1918, 1999, 'jugoslawien')],   # Status umstritten
    'Albania': [(1479, 1912, 'osman'), (1912, None, E)],
    'Cyprus': [(1571, 1878, 'osman')], 'N. Cyprus': [(1571, 1878, 'osman')],
    'Georgia': [(1453, 1801, E), (1801, 1918, 'russland'), (1918, 1921, E), (1921, 1991, 'russland'), (1991, None, E)],
    'Armenia': [(1501, 1828, 'persien'), (1828, 1918, 'russland'), (1918, 1920, E), (1920, 1991, 'russland'), (1991, None, E)],
    'Azerbaijan': [(1501, 1813, 'persien'), (1813, 1918, 'russland'), (1918, 1920, E), (1920, 1991, 'russland'), (1991, None, E)],
    # Naher Osten, Nordafrika
    'Syria': [(1516, 1918, 'osman')], 'Lebanon': [(1516, 1918, 'osman')], 'Israel': [(1516, 1918, 'osman')], 'Palestine': [(1516, 1918, 'osman')],
    'Jordan': [(1516, 1918, 'osman')], 'Iraq': [(1534, 1918, 'osman')], 'Egypt': [(1517, 1882, 'osman')], 'Libya': [(1551, 1911, 'osman')],
    'Tunisia': [(1574, 1881, 'osman')], 'Algeria': [(1516, 1830, 'osman')], 'Sudan': [(1821, 1885, 'osman')],
    'Morocco': [(1453, 1912, E)], 'Saudi Arabia': [(1932, None, E)], 'Yemen': [(1918, None, E)], 'Oman': [(1650, None, E)],
    'Iran': [(1501, None, 'persien')], 'Afghanistan': [(1747, None, E)], 'Ethiopia': [(1453, 1936, E), (1941, None, E)], 'Liberia': [(1847, None, E)],
    # Süd-, Ost- und Südostasien
    'India': [(1526, 1818, 'mogul')], 'Pakistan': [(1526, 1849, 'mogul')], 'Bangladesh': [(1576, 1757, 'mogul')],
    'Nepal': [(1768, None, E)], 'Bhutan': [(1634, None, E)],
    'China': [(1453, None, 'china')], 'Mongolia': [(1453, 1691, E), (1691, 1911, 'china'), (1911, None, E)],
    'Taiwan': [(1683, 1895, 'china'), (1945, None, E)],   # Status umstritten; Natural Earth führt Taiwan als eigene Fläche
    'North Korea': [(1453, 1910, E), (1948, None, E)], 'South Korea': [(1453, 1910, E), (1948, None, E)], 'Japan': [(1453, None, E)],
    'Thailand': [(1453, None, E)], 'Myanmar': [(1453, 1885, E)], 'Cambodia': [(1453, 1863, E)], 'Laos': [(1453, 1893, E)], 'Vietnam': [(1453, 1887, E)],
    'Brunei': [(1453, 1888, E)], 'Timor-Leste': [(2002, None, E)], 'Papua New Guinea': [(1975, None, E)], 'Vanuatu': [(1980, None, E)],
    'Kazakhstan': [(1731, 1991, 'russland'), (1991, None, E)], 'Uzbekistan': [(1868, 1991, 'russland'), (1991, None, E)],
    'Turkmenistan': [(1881, 1991, 'russland'), (1991, None, E)], 'Kyrgyzstan': [(1876, 1991, 'russland'), (1991, None, E)],
    'Tajikistan': [(1868, 1991, 'russland'), (1991, None, E)],
    # Amerika (Kolonialzeit aus data/kolonialreiche.json; danach „eigen“ automatisch)
    'United States of America': [(1776, None, E)], 'Cuba': [(1902, None, E)], 'Dominican Rep.': [(1844, None, E)], 'Panama': [(1903, None, E)],
}
OHNE_EIGEN = {'W. Sahara', 'Somaliland', 'Palestine', 'Kosovo', 'N. Cyprus', 'Puerto Rico', 'Falkland Is.', 'New Caledonia', 'Antarctica',
              'Fr. S. Antarctic Lands', 'Greenland', 'Russia', 'Iran', 'China', 'S. Sudan'}   # umstritten, abhängig oder schon oben geregelt
ZUSATZ = {'S. Sudan': [(2011, None, E)]}


def an_datumsgrenze_teilen(g):
    """Teile, die über ±180° reichen (Russland, Fidschi), an der Datumsgrenze schneiden: Ostteil in 0…360° rechnen,
    mit [0,180] und [180,360] schneiden, den zweiten Teil um −360° zurückschieben."""
    from shapely.affinity import translate
    from shapely.geometry import box
    out = []
    for p in (g.geoms if hasattr(g, 'geoms') else [g]):
        x0, _, x1, _ = p.bounds
        xs = [c[0] for c in p.exterior.coords]
        if not (any(x > 170 for x in xs) and any(x < -170 for x in xs)): out.append(p); continue
        weiter = lambda r: [(x + 360 if x < 0 else x, y) for x, y in r.coords]
        q = Polygon(weiter(p.exterior), [weiter(i) for i in p.interiors]).buffer(0)
        for t in (q.intersection(box(0, -90, 180, 90)), translate(q.intersection(box(180, -90, 360, 90)), xoff=-360)):
            out.extend([x for x in (t.geoms if hasattr(t, 'geoms') else [t]) if x.geom_type == 'Polygon' and not x.is_empty])
    return MultiPolygon(out) if len(out) > 1 else out[0]


def geojson(g):
    g = an_datumsgrenze_teilen(g.simplify(0.05, preserve_topology=True))
    polys = [orient(p, sign=-1.0) for p in (g.geoms if hasattr(g, 'geoms') else [g]) if p.geom_type == 'Polygon' and p.area > 0.02]
    return json.loads(json.dumps(mapping(polys[0] if len(polys) == 1 else MultiPolygon(polys))), parse_float=lambda x: round(float(x), 2))


def main():
    feats = json.load(io.open(STAATEN, encoding='utf-8'))['features']
    kol = json.load(io.open(KOLONIAL, encoding='utf-8'))
    # Kolonialzeiten je Staat (Name der Natural-Earth-Fläche steht nicht in kolonialreiche.json → über build_kolonialreiche.FLAECHEN)
    import build_kolonialreiche as BK
    kolonie_bis, mutter = {}, {}
    for reich, staaten, von, bis, name, notiz in BK.FLAECHEN:
        for s in staaten:
            if not s.startswith('__'): kolonie_bis[s] = max(kolonie_bis.get(s, 0), bis)
    for r, s in BK.MUTTERLAND.items():
        m = kol['meta'][r]; mutter[s] = (m['von'], m['bis'])
    staaten, fehlt = [], []
    for i, f in enumerate(feats):
        n = f['properties']['name']
        ph = list(PHASEN.get(n, [])) + ZUSATZ.get(n, [])
        if n in kolonie_bis and n not in OHNE_EIGEN and not any(p[2] == E and (p[1] is None) for p in ph):
            ph.append((kolonie_bis[n], None, E))   # nach der Kolonialzeit eigener Staat
        if n in mutter:   # Mutterland eines Kolonialreichs: in dessen Zeit zeigt data/kolonialreiche.json die Fläche
            mv, mb = mutter[n]; neu = []
            for v, b, z in ph:
                bb = HEUTE if b is None else b
                if v < mv: neu.append((v, min(bb, mv), z))
                if bb > mb: neu.append((max(v, mb), bb, z))
            ph = [(v, None if b == HEUTE else b, z) for v, b, z in neu if v < b]
        for v, b, z in ph:
            if z != E and z not in META: fehlt.append('%s: %s' % (n, z))
        if not ph: continue
        staaten.append({'name': n, 'nr': i, 'phasen': [{'von': v, 'bis': b, 'reich': z} for v, b, z in sorted(ph)], 'geometry': geojson(shape(f['geometry']).buffer(0))})
    unbekannt = sorted(set(PHASEN) - {f['properties']['name'] for f in feats})
    if fehlt or unbekannt: raise SystemExit('Fehler: ' + ', '.join(fehlt + ['Staat unbekannt: ' + u for u in unbekannt]))
    d = {'_hinweis': 'Staaten und Großreiche 1453 bis heute, angedeutet nach heutigen Staatsgrenzen (Natural Earth, gemeinfrei); gerundete Eckdaten. '
                     'Kolonialzeiten in data/kolonialreiche.json. „nr“ = Stelle in data/staaten_heute.json (gleiche Farbe wie „heute“). '
                     'Erzeugt mit build_neuzeit_staaten.py; genutzt von der Zeitreise der Startseite.',
         'meta': META, 'staaten': staaten}
    io.open(ZIEL, 'w', encoding='utf-8', newline='\n').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')) + '\n')
    print('%d Staaten mit %d Phasen → %s (%.0f KB)' % (len(staaten), sum(len(s['phasen']) for s in staaten), os.path.relpath(ZIEL, HERE), os.path.getsize(ZIEL) / 1e3))


if __name__ == '__main__':
    main()
