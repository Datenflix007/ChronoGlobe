# -*- coding: utf-8 -*-
"""Römische Provinzen und Erwerbungen nach Fachatlas und Barrington-Daten (Issue #20).

Ersetzt die von Hand gezeichneten römischen Regionen in build_reiche.py (Republik und Kaiserzeit bis 481; Byzanz um 1400
bleibt in build_reiche.py). Ergebnis: kuratiert/rom_regionen.json (je Region Name, Jahre, Seite, Geometrie, Beleg).

Geometrie:
- Provinzgrenzen um 200 n. Chr.: AWMC geodata „roman_empire_ce_200_provinces“ (Linien) innerhalb von
  „roman_empire_ce_200_extent“ (Ancient World Mapping Center nach dem Barrington Atlas, ODbL 1.0).
  Wo AWMC keine Grenzlinie hat (Hellespont/Bosporus, Asia–Bithynia, Galatia–Cappadocia), sind Schnittlinien nach dem
  Brill-Atlas S. 177 (Provinzen von Augustus bis Septimius Severus) gesetzt (SCHNITTE unten).
- Stand der Republik um 60 v. Chr.: AWMC „roman_empire_bce_60“.
- Trajans Ostprovinzen (114–117): AWMC „roman_empire_ce_117_extent“ abzüglich des Umfangs um 200.
- Erwerbungen 206 und bis 133 v. Chr. in Hispanien: nach dem Brill-Atlas S. 141 („The territorial development of the Imperium
  Romanum in the Republican period“), georeferenziert über 33 Orte (Passpunkte unten, Lagefehler im Mittel etwa 0,15°).
Jahre: Erwerbs- und Verlustjahre wie bisher in build_reiche.py (Ereignisjahre), geprüft an Brill-Atlas S. 141 und 176f.

    python tools/rom_provinzen.py     # braucht rohdaten/awmc/ (siehe Kopf von docs/REICHSGRENZEN.md)
"""
import io, json, math, os
import numpy as np
from shapely.geometry import shape, mapping, Point, Polygon, LineString
from shapely.ops import unary_union, linemerge
from shapely import set_precision

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AWMC = os.path.join(HERE, 'rohdaten', 'awmc')
ZIEL = os.path.join(HERE, 'kuratiert', 'rom_regionen.json')
LAND = shape(json.load(io.open(os.path.join(HERE, 'data', 'land.json'), encoding='utf-8'))['geometry']).buffer(0)


def lade(name):
    p = os.path.join(AWMC, name, name + '.geojson')
    return [shape(f['geometry']) for f in json.load(io.open(p, encoding='utf-8'))['features'] if f['geometry']]


def flaeche(name): return unary_union([g.buffer(0) for g in lade(name)]).buffer(0)


def poly(*pts): return Polygon(pts)


# ---------------------------------------------------------------- Georeferenz Brill-Atlas S. 141 (150 dpi, PDF-Seite 165)
P141 = [('Narbo', 556, 693, 3.00, 43.18), ('Massilia', 616, 696, 5.37, 43.30), ('Tarraco', 484, 760, 1.25, 41.12),
        ('Saguntum', 440, 800, -0.27, 39.68), ('Carthago Nova', 403, 870, -0.99, 37.60), ('Corduba', 298, 834, -4.78, 37.88),
        ('Aleria', 727, 750, 9.51, 42.11), ('Carales', 706, 860, 9.11, 39.22), ('Roma', 809, 765, 12.49, 41.89),
        ('Messana', 894, 905, 15.55, 38.19), ('Syracusae', 889, 948, 15.29, 37.07), ('Lilybaeum', 806, 915, 12.44, 37.80),
        ('Carthago', 739, 946, 10.32, 36.85), ('Cirta', 622, 954, 6.61, 36.37), ('Thapsus', 760, 1009, 11.05, 35.62),
        ('Leptis Magna', 862, 1117, 14.29, 32.64), ('Pharos', 926, 720, 16.65, 43.17), ('Dyrrhachion', 1006, 786, 19.45, 41.32),
        ('Apollonia', 1010, 806, 19.43, 40.73), ('Pydna', 1096, 818, 22.60, 40.37), ('Thessalonike', 1108, 800, 22.94, 40.64),
        ('Korinthos', 1112, 905, 22.88, 37.91), ('Aktion', 1055, 875, 20.77, 38.95), ('Ephesos', 1248, 885, 27.34, 37.94),
        ('Nikomedeia', 1310, 765, 29.92, 40.77), ('Sinope', 1443, 690, 35.15, 42.03), ('Rhodos', 1283, 937, 28.23, 36.44),
        ('Tarsos', 1478, 878, 34.90, 36.92), ('Antiocheia', 1525, 890, 36.16, 36.20), ('Paphos', 1427, 970, 32.41, 34.76),
        ('Gortyna', 1190, 1000, 24.95, 35.06), ('Kyrene', 1101, 1100, 21.86, 32.82), ('Alexandreia', 1375, 1118, 29.92, 31.20)]


def _terme(x, y):
    x = np.asarray(x, float) / 1000; y = np.asarray(y, float) / 1000
    return np.stack([x ** i * y ** j for i in range(3) for j in range(3 - i)], -1)   # Polynom 2. Grades


_A = _terme([p[1] for p in P141], [p[2] for p in P141])
_CX = np.linalg.lstsq(_A, np.array([p[3] for p in P141]), rcond=None)[0]
_CY = np.linalg.lstsq(_A, np.array([p[4] for p in P141]), rcond=None)[0]


def atlas141(*px):
    A = _terme([p[0] for p in px], [p[1] for p in px])
    return Polygon(list(zip(A @ _CX, A @ _CY)))


# Erwerbungen bis 206 v. Chr. in Hispanien (grüne Fläche „206 BC“), Grenze landeinwärts abgegriffen; Meerseite geschlossen
ZONE_206 = atlas141((480, 709), (440, 714), (432.5, 729), (454, 751), (452.5, 767.5), (430, 790), (412.5, 805), (405, 822.5),
                    (395, 832.5), (345, 832.5), (295, 832.5), (245, 836.5), (234, 850), (230, 875), (230, 900), (530, 900), (560, 720))

# Hispania citerior und ulterior vor Caesar und Augustus (gelbe und grüne Flächen, Erwerbungen bis 133 v. Chr.)
ZONE_REP = atlas141((510, 700), (495, 700), (470, 675), (450, 671), (407.5, 680), (395, 697.5), (375, 720), (350, 742.5), (325, 760),
                    (300, 771), (265, 780), (235, 783.5), (210, 790), (187.5, 802.5), (167.5, 812.5), (150, 840), (180, 900),
                    (530, 900), (500, 790))

# ---------------------------------------------------------------- Provinzen um 200 n. Chr. (AWMC) mit Ergänzungsschnitten
SCHNITTE = [  # nach Brill-Atlas S. 177 (Provinzgrenzen), wo AWMC keine Linie hat
    [(25.9, 39.8), (26.35, 40.2), (26.75, 40.45), (27.6, 40.62), (28.6, 40.9), (29.0, 41.05), (29.08, 41.3), (29.25, 41.6)],   # Thracia | Asia, Bithynia
    [(28.3, 40.45), (29.0, 40.1), (29.7, 39.9), (30.6, 39.95), (31.5, 40.4), (32.4, 40.9), (33.5, 41.3), (34.6, 41.4), (35.4, 41.35),
     (36.3, 41.1), (36.6, 41.7)],                                                                                                # Bithynia et Pontus | Asia, Galatia
    [(37.3, 41.4), (37.0, 40.6), (36.3, 40.1), (35.2, 39.6), (34.4, 39.0), (34.0, 38.2), (33.9, 37.5), (34.3, 37.0)],             # Galatia | Cappadocia
    [(35.9, 36.55), (36.2, 36.8), (36.45, 37.2), (36.6, 37.6), (36.9, 38.0)],                                                     # Cilicia | Syria (Amanos)
]
ORTE = {'Tingitana': (-5.55, 35.78), 'Caesariensis': (2.2, 36.6), 'Numidia': (6.25, 35.5), 'Africa': (10.32, 36.85),
        'Cyrenaica': (21.86, 32.82), 'Aegyptus': (29.92, 31.2), 'Arabia': (36.48, 32.52), 'Iudaea': (35.23, 31.78),
        'Syria Phoenice': (36.8, 34.0), 'Syria Coele': (36.16, 36.2), 'Osrhoene': (38.79, 37.16), 'Mesopotamia': (41.22, 37.07),
        'Cilicia': (34.9, 36.92), 'Cyprus': (33.2, 35.1), 'Lycia et Pamphylia': (30.7, 36.9), 'Asia': (27.34, 37.94),
        'Bithynia et Pontus': (30.4, 40.75), 'Galatia': (32.86, 39.93), 'Cappadocia': (35.48, 38.72), 'Thracia': (25.5, 42.3),
        'Moesia inferior': (28.0, 44.0), 'Moesia superior': (21.2, 44.6), 'Dacia': (23.0, 46.0), 'Macedonia': (22.94, 40.64),
        'Epirus': (20.8, 39.3), 'Achaia': (22.88, 37.91), 'Creta': (24.95, 35.06), 'Dalmatia': (16.48, 43.53),
        'Pannonia inferior': (18.4, 46.2), 'Pannonia superior': (16.9, 48.1), 'Noricum': (14.4, 46.6), 'Raetia': (10.9, 48.37),
        'Germania superior': (8.27, 50.0), 'Germania inferior': (6.96, 50.94), 'Belgica': (4.03, 49.26), 'Lugdunensis': (-0.5, 48.0),
        'Aquitania': (-0.58, 44.84), 'Narbonensis': (3.0, 43.18), 'Tarraconensis': (1.25, 41.12), 'Lusitania': (-6.34, 38.92),
        'Baetica': (-4.78, 37.88), 'Britannia': (-0.12, 51.5), 'Sardinia': (9.11, 39.22), 'Corsica': (9.2, 42.2), 'Sicilia': (14.5, 37.4),
        'Alpes Maritimae': (7.0, 44.1), 'Alpes Cottiae': (7.0, 45.13), 'Alpes Poeninae': (7.36, 46.1), 'Baleares': (2.9, 39.6),
        # Regionen Italiens (Augustus): Norditalien = Gallia cisalpina, sonst Mittel- und Süditalien
        'It:Venetia': (11.9, 45.8), 'It:Transpadana': (8.9, 45.9), 'It:Aemilia': (11.0, 44.5), 'It:Liguria': (8.7, 44.5),
        'It:Etruria': (11.5, 43.2), 'It:Umbria': (12.8, 43.3), 'It:Picenum': (13.5, 43.2), 'It:Samnium': (13.7, 42.1),
        'It:Latium': (14.1, 41.2), 'It:Apulia': (16.8, 40.9), 'It:Bruttium': (16.6, 39.4)}


def _verlaengern(l, d=0.5):
    c = list(l.coords)
    def ref(cs):
        for q in cs[1:]:
            if math.hypot(q[0] - cs[0][0], q[1] - cs[0][1]) > 0.05: return q
        return cs[-1]
    def ext(p, q):
        dx, dy = p[0] - q[0], p[1] - q[1]; n = math.hypot(dx, dy) or 1
        return (p[0] + dx / n * d, p[1] + dy / n * d)
    return LineString([ext(c[0], ref(c))] + c + [ext(c[-1], ref(c[::-1]))])


def provinzen200():
    ext = flaeche('roman_empire_ce_200_extent')
    m = linemerge(unary_union(lade('roman_empire_ce_200_provinces')))
    linien = [_verlaengern(l) for l in getattr(m, 'geoms', [m])] + [LineString(s) for s in SCHNITTE]
    teile = ext.difference(unary_union(linien).buffer(0.01))
    teile = [p for p in getattr(teile, 'geoms', [teile]) if p.area > 0.02]
    prov = {}
    for p in teile:
        n = next((n for n, xy in ORTE.items() if p.contains(Point(xy))), None)
        if n is None:   # kleine Inseln und Splitter: zur nächstgelegenen Provinz
            continue
        prov.setdefault(n, []).append(p)
    rest = [p for p in teile if not any(p.contains(Point(xy)) for xy in ORTE.values())]
    prov = {n: unary_union(v).buffer(0.012) for n, v in prov.items()}   # Schnittfugen schließen
    for p in rest:   # Splitter (Inseln) an die nächste Provinz
        n = min(prov, key=lambda k: prov[k].distance(p))
        if prov[n].distance(p) < 0.6: prov[n] = prov[n].union(p.buffer(0.012))
    return ext, prov


def main():
    ext200, P = provinzen200()
    e60 = flaeche('roman_empire_bce_60')
    e117 = flaeche('roman_empire_ce_117_extent')
    U = lambda *n: unary_union([P[x] for x in n])
    kueste = LAND.boundary.buffer(0.45)
    # Hilfsflächen
    syrakus = poly((14.55, 36.5), (14.55, 37.55), (14.95, 37.85), (15.35, 37.95), (15.8, 37.9), (15.8, 36.5))
    tripolis = poly((11.2, 33.6), (11.2, 27.0), (20.5, 27.0), (20.5, 33.6))
    agri_dec = poly((7.55, 47.55), (7.9, 48.4), (8.2, 48.95), (8.45, 49.45), (8.25, 50.0), (8.6, 50.6), (9.2, 50.3), (9.7, 49.5),
                    (10.5, 49.1), (11.4, 49.05), (12.1, 49.0), (11.5, 48.75), (10.3, 48.5), (9.5, 48.3), (8.6, 47.97), (8.2, 47.6))
    brit_nord = poly((-8, 53.3), (-3.0, 53.35), (-2.0, 53.3), (-0.8, 53.65), (0.6, 53.65), (2, 53.65), (2, 60), (-8, 60))
    wales = poly((-6, 53.4), (-3.0, 53.4), (-3.1, 52.8), (-2.9, 52.0), (-2.7, 51.6), (-3.0, 51.35), (-6, 51.35))
    pontus_pol = poly((37.0, 40.6), (38.5, 40.3), (40.0, 40.2), (42.0, 40.6), (42.0, 42.5), (37.0, 42.5))
    pontus_west = poly((32.2, 40.2), (32.2, 43.0), (38, 43.0), (38, 40.2))
    commagene = poly((37.0, 37.0), (37.0, 38.4), (39.0, 38.4), (39.0, 37.2), (38.0, 36.9))
    palmyrene = poly((37.6, 33.2), (37.4, 34.3), (37.8, 35.2), (38.6, 35.6), (41.5, 35.6), (41.5, 32.5), (37.6, 32.5))
    trajan = e117.difference(ext200.buffer(0.02))
    trajan = unary_union([p for p in getattr(trajan, 'geoms', [trajan]) if p.area > 1 and p.representative_point().x > 37])
    italia_c = U('It:Etruria', 'It:Umbria', 'It:Picenum', 'It:Samnium', 'It:Latium')
    italia_s = U('It:Apulia', 'It:Bruttium')
    cisalp = U('It:Venetia', 'It:Transpadana', 'It:Aemilia', 'It:Liguria')
    hisp = U('Tarraconensis', 'Baetica')

    B200 = 'Provinzgrenze um 200 n. Chr. nach AWMC/Barrington'
    B60 = 'Umfang um 60 v. Chr. nach AWMC/Barrington'
    K141, K177 = 'S. 141', 'S. 177'
    # (Name, von, bis, Seite, Geometrie, Beleg-Teile, Atlasseiten)
    T = [
        ('Italia (Mittelitalien)', -300, 476, 'w', italia_c, [B200 + ' (Regionen Italiens)'], [K141, K177]),
        ('Italia (Süditalien, nach dem Krieg gegen Pyrrhos)', -272, 476, 'w', italia_s, [B200 + ' (Regionen Italiens)'], [K141, K177]),
        ('Sicilia (erste Provinz, 241 v. Chr.)', -241, 476, 'w', P['Sicilia'].difference(syrakus), [B200, 'Reich Hierons II. nach Brill S. 141 ausgespart'], [K141]),
        ('Sicilia (Syrakus, ganz römisch ab 210 v. Chr.)', -212, 476, 'w', P['Sicilia'].intersection(syrakus), [B200], [K141]),
        ('Sardinia et Corsica (237 v. Chr. annektiert, Provinz 227 v. Chr.)', -237, 476, 'w', U('Sardinia', 'Corsica'), [B200], [K141]),
        ('Gallia cisalpina (Norditalien, ab 42 v. Chr. Teil Italiens)', -222, 476, 'w', cisalp, [B200 + ' (Regionen Italiens)'], [K141, K177]),
        ('Hispania Baetica (Hauptstadt Corduba)', -206, 476, 'w', P['Baetica'].intersection(ZONE_206), [B200, 'Erwerbung 206 v. Chr. nach Brill S. 141'], [K141]),
        ('Hispania Tarraconensis (Küste; Hauptstadt Tarraco)', -206, 476, 'w', P['Tarraconensis'].intersection(ZONE_206), [B200, 'Erwerbung 206 v. Chr. nach Brill S. 141'], [K141]),
        ('Baleares (123 v. Chr.)', -123, 476, 'w', P['Baleares'], [B200], [K141]),
        ('Illyricum / Dalmatia (Küste)', -167, 481, 'w', P['Dalmatia'].intersection(kueste), [B200, 'Küstenstreifen nach Brill S. 141 (168 v. Chr.)'], [K141]),
        ('Macedonia (Provinz 148 v. Chr.)', -148, 481, 'o', P['Macedonia'], [B200], [K141, K177]),
        ('Achaia (Hauptstadt Korinth, Provinz 27 v. Chr.)', -146, 481, 'o', P['Achaia'], [B200], [K141, K177]),
        ('Epirus (Hauptstadt Nikopolis, eigene Provinz vor 117)', -146, 481, 'o', P['Epirus'], [B200], [K141, K177]),
        ('Africa proconsularis (Africa vetus, Hauptstadt Karthago)', -146, 439, 'w', P['Africa'].intersection(e60).difference(tripolis), [B200, B60 + ' (Grenze: fossa regia)'], [K141]),
        ('Lusitania (Süden)', -138, 476, 'w', P['Lusitania'].intersection(ZONE_REP), [B200, 'Erwerbungen bis 133 v. Chr. nach Brill S. 141'], [K141]),
        ('Hispania Baetica (oberes Baetis-Tal)', -133, 476, 'w', P['Baetica'].intersection(ZONE_REP).difference(ZONE_206), [B200, 'Erwerbungen bis 133 v. Chr. nach Brill S. 141'], [K141]),
        ('Hispania Tarraconensis (Inneres)', -133, 476, 'w', P['Tarraconensis'].intersection(ZONE_REP).difference(ZONE_206), [B200, 'Erwerbungen bis 133 v. Chr. nach Brill S. 141'], [K141]),
        ('Asia (Erbe von Pergamon, Provinz 129 v. Chr.; Hauptstadt Ephesos)', -133, 481, 'o', P['Asia'], [B200], [K141, K177]),
        ('Gallia Narbonensis', -121, 476, 'w', P['Narbonensis'], [B200], [K141, K177]),
        ('Creta et Cyrenaica (Kyrenaika)', -74, 481, 'o', P['Cyrenaica'], [B200], [K141, K177]),
        ('Bithynia et Pontus (Hauptstadt Nikomedia)', -74, 481, 'o', P['Bithynia et Pontus'].difference(pontus_west), [B200, 'Grenze zu Asia und Galatia nach Brill S. 177'], [K141, K177]),
        ('Creta et Cyrenaica (Kreta; Hauptstadt Gortyn)', -67, 481, 'o', P['Creta'], [B200], [K141, K177]),
        ('Bithynia et Pontus (Pontus)', -64, 481, 'o', P['Bithynia et Pontus'].intersection(pontus_west), [B200, 'Grenze nach Brill S. 177'], [K141, K177]),
        ('Cilicia (Hauptort Tarsos)', -64, 481, 'o', P['Cilicia'], [B200], [K141, K177]),
        ('Syria (Hauptstadt Antiochia, Provinz 63 v. Chr.)', -64, 481, 'o', U('Syria Coele', 'Syria Phoenice').difference(commagene).difference(palmyrene), [B200, '(Syria Coele und Phoenice)'], [K141, K177]),
        ('Lusitania (Norden)', -61, 476, 'w', P['Lusitania'].difference(ZONE_REP), [B200], [K141, K177]),
        ('Cyprus', -58, 481, 'o', P['Cyprus'], [B200], [K141, K177]),
        ('Gallia Aquitania (Hauptstadt Burdigala, Provinz 16 v. Chr.)', -50, 476, 'w', P['Aquitania'], [B200], [K141, K177]),
        ('Gallia Lugdunensis (Hauptstadt Lugdunum)', -50, 476, 'w', P['Lugdunensis'], [B200], [K141, K177]),
        ('Gallia Belgica (Hauptstadt Durocortorum/Reims)', -50, 476, 'w', P['Belgica'], [B200], [K141, K177]),
        ('Germania inferior (eigene Provinz ab 90)', -50, 476, 'w', P['Germania inferior'], [B200], [K177]),
        ('Germania superior (eigene Provinz ab 90; mit Helvetiern)', -50, 476, 'w', P['Germania superior'].difference(agri_dec), [B200], [K177]),
        ('Numidia (Africa nova)', -46, 439, 'w', P['Numidia'], [B200], [K141, K177]),
        ('Africa proconsularis (Africa nova, Byzacena)', -46, 439, 'w', P['Africa'].difference(e60).difference(tripolis), [B200], [K141, K177]),
        ('Tripolitanien (zu Africa proconsularis)', -46, 455, 'w', P['Africa'].intersection(tripolis), [B200], [K141, K177]),
        ('Aegyptus (Hauptstadt Alexandria)', -30, 481, 'o', P['Aegyptus'], [B200], [K141, K177]),
        ('Galatia', -25, 481, 'o', P['Galatia'], [B200, 'Grenze zu Cappadocia nach Brill S. 177'], [K177]),
        ('Hispania Tarraconensis (Nordwesten: Gallaecia, Asturien, Kantabrien)', -19, 476, 'w', hisp.difference(ZONE_REP).difference(ZONE_206), [B200], [K141, K177]),
        ('Raetia', -15, 476, 'w', P['Raetia'].difference(agri_dec), [B200], [K177]),
        ('Noricum', -15, 476, 'w', P['Noricum'], [B200], [K177]),
        ('Alpenprovinzen (Alpes Maritimae, Cottiae, Graiae et Poeninae)', -15, 476, 'w', U('Alpes Maritimae', 'Alpes Cottiae', 'Alpes Poeninae'), [B200], [K177]),
        ('Iudaea', 6, 481, 'o', P['Iudaea'], [B200], [K177]),
        ('Moesia superior (Provinz Moesia, Teilung 86)', 6, 481, 'o', P['Moesia superior'], [B200], [K177]),
        ('Moesia inferior (Provinz Moesia, Teilung 86)', 6, 481, 'o', P['Moesia inferior'], [B200], [K177]),
        ('Pannonia superior', 9, 433, 'w', P['Pannonia superior'], [B200], [K177]),
        ('Pannonia inferior', 9, 433, 'w', P['Pannonia inferior'], [B200], [K177]),
        ('Dalmatia (Hinterland)', 9, 481, 'w', P['Dalmatia'].difference(kueste), [B200], [K177]),
        ('Palmyrene (zu Syria)', 17, 481, 'o', U('Syria Coele', 'Syria Phoenice').intersection(palmyrene), [B200], [K177]),
        ('Cappadocia (Hauptstadt Caesarea)', 18, 481, 'o', P['Cappadocia'].difference(pontus_pol), [B200, 'Grenze zu Galatia nach Brill S. 177'], [K177]),
        ('Mauretania Tingitana', 42, 429, 'w', P['Tingitana'], [B200], [K177]),
        ('Mauretania Caesariensis', 42, 429, 'w', P['Caesariensis'], [B200], [K177]),
        ('Britannia (Süden)', 43, 410, 'w', P['Britannia'].difference(brit_nord).difference(wales), [B200], [K177]),
        ('Lycia et Pamphylia', 43, 481, 'o', P['Lycia et Pamphylia'], [B200], [K177]),
        ('Thracia', 46, 481, 'o', P['Thracia'], [B200, 'Grenze am Hellespont nach Brill S. 177'], [K177]),
        ('Pontus Polemoniacus', 64, 481, 'o', P['Cappadocia'].intersection(pontus_pol), [B200], [K177]),
        ('Commagene (zu Syria)', 72, 481, 'o', P['Syria Coele'].intersection(commagene), [B200], [K177]),
        ('Agri decumates (zu Germania superior und Raetia)', 74, 260, 'w', U('Germania superior', 'Raetia').intersection(agri_dec), [B200, 'Rhein-Donau-Grenze nach Brill S. 177'], [K177]),
        ('Britannia (Norden und Wales)', 78, 410, 'w', P['Britannia'].intersection(unary_union([brit_nord, wales])), [B200], [K177]),
        ('Dacia', 106, 271, 'o', P['Dacia'], [B200], [K177]),
        ('Arabia Petraea (Hauptstadt Bostra)', 106, 481, 'o', P['Arabia'], [B200], [K177]),
        ('Armenia, Mesopotamia und Assyria (Provinzen Trajans)', 114, 117, 'o', trajan, ['Umfang 117 n. Chr. nach AWMC/Barrington'], [K177]),
        ('Osrhoene (Provinz 195)', 195, 481, 'o', P['Osrhoene'], [B200], [K177]),
        ('Mesopotamia (Provinz 198, Osten 363 an die Sasaniden)', 198, 363, 'o', P['Mesopotamia'], [B200], [K177]),
    ]
    regionen = []
    for name, von, bis, seite, g, beleg, karten in T:
        g = set_precision(g.intersection(LAND).buffer(0).simplify(0.01, preserve_topology=True), 0.005)
        if g.is_empty or g.area < 0.02:
            print('LEER:', name); continue
        regionen.append({'name': name, 'von': von, 'bis': bis, 'seite': seite,
                         'beleg': '; '.join(beleg) + ' · geprüft: Brill-Atlas ' + ', '.join(karten),
                         'source_ids': ['awmc-geodata', 'brill-atlas-2010'], 'geometry': mapping(g)})
        print('%-70s %6d %5d %6.1f' % (name[:70], von, bis, g.area))
    doc = {'_hinweis': 'Römische Regionen (Republik und Kaiserzeit bis 481) für build_reiche.py, erzeugt mit tools/rom_provinzen.py. '
                       'Geometrie nach AWMC geodata (Ancient World Mapping Center, ODbL 1.0; nach dem Barrington Atlas) und dem Brill-Atlas '
                       '(S. 141, 177); siehe docs/REICHSGRENZEN.md. Diese Datei ist eine abgeleitete Datenbank im Sinne der ODbL.',
           'lizenz': 'ODbL 1.0 (abgeleitet aus AWMC geodata)', 'regionen': regionen}
    with io.open(ZIEL, 'w', encoding='utf-8', newline='\n') as fh:
        json.dump(doc, fh, ensure_ascii=False, separators=(',', ':'))
    print(len(regionen), 'Regionen ->', ZIEL, os.path.getsize(ZIEL), 'Bytes')


if __name__ == '__main__':
    main()
