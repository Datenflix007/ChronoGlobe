# -*- coding: utf-8 -*-
"""Europäische Kolonialreiche 1492–1990 für den freien Modus und die Startseite (data/kolonialreiche.json).

Bewusst nur ANGEDEUTET wie build_mittelalter.py:
- Flächen nach HEUTIGEN Staatsgrenzen (data/staaten_heute.json, Natural Earth, gemeinfrei). Wo heutige Grenzen
  stark täuschen würden, grobe eigene Umrisse, an die Küsten angepasst: dreizehn britische Kolonien,
  Neufrankreich, Kapkolonie.
- Jahre: gerundete Eckdaten der Handbuchliteratur (Beginn der Kolonialherrschaft über den Großteil des heutigen
  Staatsgebiets bzw. Gründung der Kolonie; Ende = Unabhängigkeit, Abtretung oder Verlust). Viele Kolonien waren lange
  nur Küstenstützpunkte; die Fläche zeigt das spätere Kolonialgebiet. Die Notiz je Fläche nennt solche Fälle.
- Protektorate und Mandate sind wie Kolonien eingezeichnet; „Art“ steht im Namen der Fläche.
Nicht enthalten: Russische Expansion über Land (Sibirien), Siedlerstaaten nach der Unabhängigkeit, kleine Inseln und
Stützpunkte (Goa, Macau, Hongkong, Karibik-Inseln ohne eigene Fläche in Natural Earth 1:110 Mio.).

Format wie data/mittelalter_reiche.json (meta, reihen, regionen, ereignisse); abschnitt = "neuzeit".

    python build_kolonialreiche.py
"""
import io, json, os
from shapely.geometry import MultiPolygon, Polygon, mapping, shape
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
ZIEL = os.path.join(HERE, 'data', 'kolonialreiche.json')
STAATEN = os.path.join(HERE, 'data', 'staaten_heute.json')

META = {
    'spanien_kol': dict(name='Spanisches Kolonialreich', von=1492, bis=1976, farbe='#e3a72f',
                        kurz='Ab 1492 Eroberung der Karibik, Mexikos (1521) und Perus (1533); Vizekönigreiche in Amerika, dazu die Philippinen. Die Festlandkolonien werden 1810–1825 unabhängig, Kuba, Puerto Rico und die Philippinen gehen 1898 verloren.'),
    'portugal_kol': dict(name='Portugiesisches Kolonialreich', von=1500, bis=1976, farbe='#3aa35b',
                         kurz='Seefahrt entlang Afrikas, 1498 Seeweg nach Indien, ab 1500 Brasilien (unabhängig 1822). In Afrika lange nur Küstenstützpunkte; Angola, Mosambik und Guinea-Bissau werden erst nach der Nelkenrevolution 1974/75 unabhängig.'),
    'britisch_kol': dict(name='Britisches Empire', von=1607, bis=1985, farbe='#d0312d',
                         kurz='Von den nordamerikanischen Kolonien (ab 1607) über Indien (ab 1757) bis zu großen Teilen Afrikas und Ozeaniens; um 1920 das größte Reich der Geschichte. Dekolonisation vor allem 1947–1970.'),
    'frankreich_kol': dict(name='Französisches Kolonialreich', von=1608, bis=1978, farbe='#3c6fd6',
                           kurz='Neufrankreich in Nordamerika (bis 1763) und Saint-Domingue (Haiti, bis 1804); im 19. Jahrhundert großes Kolonialreich in Nord-, West- und Zentralafrika, auf Madagaskar und in Indochina.'),
    'niederlande_kol': dict(name='Niederländisches Kolonialreich', von=1616, bis=1976, farbe='#f07f2a',
                            kurz='Ab 1602 Handelsstützpunkte der Ostindien-Kompanie (VOC); Niederländisch-Ostindien (Indonesien, unabhängig 1949), Kapkolonie (bis 1806), Ceylon (bis 1796), Suriname (bis 1975).'),
    'belgien_kol': dict(name='Belgische Kolonien', von=1885, bis=1963, farbe='#c9a83a',
                        kurz='Kongo ab 1885 als Privatbesitz König Leopolds II. mit Zwangsarbeit und Millionen Toten („Kongogräuel“), ab 1908 belgische Kolonie; dazu ab 1916 Ruanda und Burundi.'),
    'deutsch_kol': dict(name='Deutsche Kolonien', von=1884, bis=1920, farbe='#7d8593',
                        kurz='1884/85 Erwerb von Kolonien in Afrika und im Pazifik; Krieg gegen Herero und Nama 1904–1908 (Völkermord, von der Bundesregierung 2021 als solcher anerkannt); nach dem Ersten Weltkrieg abgetreten.'),
    'italien_kol': dict(name='Italienische Kolonien', von=1889, bis=1947, farbe='#2a9d8f',
                        kurz='Eritrea und Somalia ab 1889/90, Libyen ab 1911, Äthiopien 1936–1941; im Zweiten Weltkrieg verloren.'),
    'usa_kol': dict(name='Kolonien der USA', von=1898, bis=1947, farbe='#7b68d8',
                    kurz='Nach dem Krieg gegen Spanien 1898 übernehmen die USA die Philippinen (unabhängig 1946), Puerto Rico und Guam.'),
    'japan_kol': dict(name='Japanisches Kolonialreich', von=1895, bis=1946, farbe='#e0609c',
                      kurz='Taiwan ab 1895, Korea ab 1910; mit der Niederlage 1945 aufgelöst.'),
}
REIHEN = ['spanien_kol', 'portugal_kol', 'niederlande_kol', 'britisch_kol', 'frankreich_kol', 'belgien_kol', 'deutsch_kol', 'italien_kol', 'usa_kol', 'japan_kol']

# (Reich, Staat(en) nach Natural Earth oder eigener Umriss, von, bis, Name der Fläche, Notiz)
K = 'Küstenstützpunkte früher, das ganze heutige Staatsgebiet erst später'
FLAECHEN = [
    # Spanien
    ('spanien_kol', ['Dominican Rep.'], 1496, 1821, 'Santo Domingo (Hispaniola)', ''),
    ('spanien_kol', ['Haiti'], 1496, 1697, 'Westen Hispaniolas', 'ab 1697 französisch'),
    ('spanien_kol', ['Puerto Rico'], 1508, 1898, 'Puerto Rico', ''),
    ('spanien_kol', ['Cuba'], 1511, 1898, 'Kuba', ''),
    ('spanien_kol', ['Jamaica'], 1509, 1655, 'Jamaika', 'ab 1655 britisch'),
    ('spanien_kol', ['Panama'], 1519, 1821, 'Panama', ''),
    ('spanien_kol', ['Mexico'], 1521, 1821, 'Neuspanien (Mexiko)', 'Norden erst später unter spanischer Kontrolle'),
    ('spanien_kol', ['Guatemala', 'Honduras', 'El Salvador', 'Nicaragua', 'Costa Rica'], 1524, 1821, 'Generalkapitanat Guatemala', ''),
    ('spanien_kol', ['Venezuela'], 1522, 1821, 'Venezuela', ''),
    ('spanien_kol', ['Peru'], 1533, 1824, 'Vizekönigreich Peru', ''),
    ('spanien_kol', ['Ecuador'], 1534, 1822, 'Quito', ''),
    ('spanien_kol', ['Colombia'], 1538, 1819, 'Neugranada', ''),
    ('spanien_kol', ['Bolivia'], 1538, 1825, 'Oberperu (Charcas)', ''),
    ('spanien_kol', ['Paraguay'], 1537, 1811, 'Paraguay', ''),
    ('spanien_kol', ['Chile'], 1541, 1818, 'Chile', 'der Süden (Mapuche) nicht unterworfen'),
    ('spanien_kol', ['Argentina'], 1580, 1816, 'Río de la Plata', 'Pampa und Patagonien nicht unter spanischer Kontrolle'),
    ('spanien_kol', ['Uruguay'], 1726, 1817, 'Banda Oriental (Montevideo)', ''),
    ('spanien_kol', ['Trinidad and Tobago'], 1592, 1797, 'Trinidad', 'ab 1797 britisch'),
    ('spanien_kol', ['Philippines'], 1565, 1898, 'Philippinen', 'der muslimische Süden nur teilweise'),
    ('spanien_kol', ['Eq. Guinea'], 1778, 1968, 'Spanisch-Guinea', ''),
    ('spanien_kol', ['W. Sahara'], 1884, 1976, 'Spanische Sahara', 'heute umstritten (Marokko, Polisario)'),
    # Portugal
    ('portugal_kol', ['Brazil'], 1532, 1822, 'Brasilien', 'Inneres erst im 17./18. Jahrhundert erschlossen'),
    ('portugal_kol', ['Angola'], 1575, 1975, 'Angola', K + ' (Luanda 1575, Grenzen 1891)'),
    ('portugal_kol', ['Mozambique'], 1505, 1975, 'Mosambik', K + ' (Sofala 1505, Grenzen 1891)'),
    ('portugal_kol', ['Guinea-Bissau'], 1879, 1974, 'Portugiesisch-Guinea', ''),
    ('portugal_kol', ['Timor-Leste'], 1702, 1975, 'Portugiesisch-Timor', ''),
    # Niederlande
    ('niederlande_kol', ['Guyana'], 1616, 1814, 'Essequibo und Demerara', 'ab 1814 britisch'),
    ('niederlande_kol', ['Suriname'], 1667, 1975, 'Suriname', ''),
    ('niederlande_kol', ['__kap'], 1652, 1806, 'Kapkolonie', 'ab 1806 britisch'),
    ('niederlande_kol', ['Sri Lanka'], 1658, 1796, 'Ceylon', 'nur die Küsten; ab 1796 britisch'),
    ('niederlande_kol', ['Indonesia'], 1800, 1949, 'Niederländisch-Ostindien', 'zuvor Stützpunkte der VOC (ab 1602); ganzer Archipel erst um 1910'),
    # Großbritannien
    ('britisch_kol', ['__13kol'], 1607, 1783, 'Dreizehn Kolonien', 'ab 1776 Unabhängigkeitskrieg'),
    ('britisch_kol', ['Bahamas'], 1718, 1973, 'Bahamas', ''),
    ('britisch_kol', ['Jamaica'], 1655, 1962, 'Jamaika', ''),
    ('britisch_kol', ['Belize'], 1862, 1981, 'Britisch-Honduras', 'Siedlungen schon im 17. Jahrhundert'),
    ('britisch_kol', ['Trinidad and Tobago'], 1797, 1962, 'Trinidad und Tobago', ''),
    ('britisch_kol', ['Guyana'], 1814, 1966, 'Britisch-Guayana', ''),
    ('britisch_kol', ['Canada'], 1763, 1867, 'Britisch-Nordamerika', 'Norden zuvor Gebiet der Hudson’s Bay Company; 1867 Dominion Kanada'),
    ('britisch_kol', ['Bangladesh'], 1757, 1947, 'Bengalen', ''),
    ('britisch_kol', ['India'], 1818, 1947, 'Britisch-Indien', 'Bengalen ab 1757; ab 1858 direkte Herrschaft der Krone; Fürstenstaaten mittelbar'),
    ('britisch_kol', ['Pakistan'], 1849, 1947, 'Britisch-Indien (Sindh, Punjab)', ''),
    ('britisch_kol', ['Sri Lanka'], 1796, 1948, 'Ceylon', ''),
    ('britisch_kol', ['Myanmar'], 1885, 1948, 'Birma', 'Unterbirma schon 1824/1852'),
    ('britisch_kol', ['Malaysia'], 1824, 1957, 'Britisch-Malaya', ''),
    ('britisch_kol', ['Brunei'], 1888, 1984, 'Brunei (Protektorat)', ''),
    ('britisch_kol', ['Australia'], 1788, 1901, 'Australische Kolonien', '1901 Australischer Bund'),
    ('britisch_kol', ['New Zealand'], 1840, 1907, 'Neuseeland', '1907 Dominion'),
    ('britisch_kol', ['Fiji'], 1874, 1970, 'Fidschi', ''),
    ('britisch_kol', ['Solomon Is.'], 1893, 1978, 'Salomonen', ''),
    ('britisch_kol', ['South Africa'], 1806, 1910, 'Kapkolonie und Natal', K + '; 1910 Südafrikanische Union'),
    ('britisch_kol', ['Lesotho'], 1868, 1966, 'Basutoland', ''),
    ('britisch_kol', ['Botswana'], 1885, 1966, 'Betschuanaland', ''),
    ('britisch_kol', ['eSwatini'], 1903, 1968, 'Swasiland', ''),
    ('britisch_kol', ['Zimbabwe'], 1890, 1980, 'Südrhodesien', '1965 einseitige Unabhängigkeit der weißen Minderheit'),
    ('britisch_kol', ['Zambia'], 1891, 1964, 'Nordrhodesien', ''),
    ('britisch_kol', ['Malawi'], 1891, 1964, 'Njassaland', ''),
    ('britisch_kol', ['Sierra Leone'], 1808, 1961, 'Sierra Leone', ''),
    ('britisch_kol', ['Gambia'], 1816, 1965, 'Gambia', ''),
    ('britisch_kol', ['Ghana'], 1874, 1957, 'Goldküste', ''),
    ('britisch_kol', ['Nigeria'], 1900, 1960, 'Nigeria', 'Lagos schon 1861'),
    ('britisch_kol', ['Egypt'], 1882, 1922, 'Ägypten (Besetzung, ab 1914 Protektorat)', ''),
    ('britisch_kol', ['Sudan', 'S. Sudan'], 1899, 1956, 'Anglo-Ägyptischer Sudan', ''),
    ('britisch_kol', ['Kenya'], 1895, 1963, 'Kenia', ''),
    ('britisch_kol', ['Uganda'], 1894, 1962, 'Uganda', ''),
    ('britisch_kol', ['Tanzania'], 1919, 1961, 'Tanganjika (Mandat)', 'zuvor deutsch'),
    ('britisch_kol', ['Somaliland'], 1884, 1960, 'Britisch-Somaliland', ''),
    ('britisch_kol', ['Cyprus', 'N. Cyprus'], 1878, 1960, 'Zypern', ''),
    ('britisch_kol', ['Iraq'], 1920, 1932, 'Irak (Mandat)', ''),
    ('britisch_kol', ['Jordan'], 1921, 1946, 'Transjordanien (Mandat)', ''),
    ('britisch_kol', ['Israel', 'Palestine'], 1920, 1948, 'Palästina (Mandat)', ''),
    ('britisch_kol', ['Kuwait'], 1899, 1961, 'Kuwait (Protektorat)', ''),
    ('britisch_kol', ['Qatar'], 1916, 1971, 'Katar (Protektorat)', ''),
    ('britisch_kol', ['United Arab Emirates'], 1820, 1971, 'Vertragsstaaten (Trucial States)', ''),
    # Frankreich
    ('frankreich_kol', ['__neufrankreich'], 1608, 1763, 'Neufrankreich', 'Kanada und Louisiana; dünn besiedelt, vor allem Handelsposten'),
    ('frankreich_kol', ['Haiti'], 1697, 1804, 'Saint-Domingue', '1791–1804 Haitianische Revolution'),
    ('frankreich_kol', ['Algeria'], 1830, 1962, 'Algerien', 'Süden erst später erobert'),
    ('frankreich_kol', ['Tunisia'], 1881, 1956, 'Tunesien (Protektorat)', ''),
    ('frankreich_kol', ['Morocco'], 1912, 1956, 'Marokko (Protektorat)', 'Norden spanisches Protektorat'),
    ('frankreich_kol', ['Senegal'], 1854, 1960, 'Senegal', 'Saint-Louis schon 1659'),
    ('frankreich_kol', ['Mauritania'], 1903, 1960, 'Mauretanien', ''),
    ('frankreich_kol', ['Mali'], 1892, 1960, 'Französisch-Sudan', ''),
    ('frankreich_kol', ['Guinea'], 1891, 1958, 'Französisch-Guinea', ''),
    ('frankreich_kol', ["Côte d'Ivoire"], 1893, 1960, 'Elfenbeinküste', ''),
    ('frankreich_kol', ['Burkina Faso'], 1896, 1960, 'Obervolta', ''),
    ('frankreich_kol', ['Niger'], 1900, 1960, 'Niger', ''),
    ('frankreich_kol', ['Benin'], 1894, 1960, 'Dahomey', ''),
    ('frankreich_kol', ['Togo'], 1919, 1960, 'Togo (Mandat)', 'zuvor deutsch'),
    ('frankreich_kol', ['Cameroon'], 1919, 1960, 'Kamerun (Mandat)', 'zuvor deutsch; ein Teil im Westen britisch'),
    ('frankreich_kol', ['Chad'], 1900, 1960, 'Tschad', ''),
    ('frankreich_kol', ['Central African Rep.'], 1903, 1960, 'Ubangi-Schari', ''),
    ('frankreich_kol', ['Gabon'], 1885, 1960, 'Gabun', ''),
    ('frankreich_kol', ['Congo'], 1880, 1960, 'Mittelkongo', ''),
    ('frankreich_kol', ['Madagascar'], 1896, 1960, 'Madagaskar', ''),
    ('frankreich_kol', ['Djibouti'], 1896, 1977, 'Französisch-Somaliland', ''),
    ('frankreich_kol', ['Vietnam'], 1887, 1954, 'Indochina: Vietnam', 'Cochinchina schon 1862'),
    ('frankreich_kol', ['Cambodia'], 1863, 1953, 'Indochina: Kambodscha (Protektorat)', ''),
    ('frankreich_kol', ['Laos'], 1893, 1953, 'Indochina: Laos', ''),
    ('frankreich_kol', ['Syria'], 1920, 1946, 'Syrien (Mandat)', ''),
    ('frankreich_kol', ['Lebanon'], 1920, 1943, 'Libanon (Mandat)', ''),
    # Belgien
    ('belgien_kol', ['Dem. Rep. Congo'], 1885, 1960, 'Kongo-Freistaat, ab 1908 Belgisch-Kongo', ''),
    ('belgien_kol', ['Rwanda', 'Burundi'], 1916, 1962, 'Ruanda-Urundi (Mandat)', 'zuvor deutsch'),
    # Deutschland
    ('deutsch_kol', ['Namibia'], 1884, 1915, 'Deutsch-Südwestafrika', '1904–1908 Völkermord an Herero und Nama'),
    ('deutsch_kol', ['Cameroon'], 1884, 1916, 'Kamerun', ''),
    ('deutsch_kol', ['Togo'], 1884, 1914, 'Togo', ''),
    ('deutsch_kol', ['Tanzania', 'Rwanda', 'Burundi'], 1885, 1916, 'Deutsch-Ostafrika', '1905–1907 Maji-Maji-Krieg'),
    # Italien
    ('italien_kol', ['Eritrea'], 1890, 1941, 'Eritrea', ''),
    ('italien_kol', ['Somalia'], 1889, 1941, 'Italienisch-Somaliland', '1950–1960 noch einmal Treuhandgebiet'),
    ('italien_kol', ['Libya'], 1911, 1943, 'Libyen', ''),
    ('italien_kol', ['Ethiopia'], 1936, 1941, 'Äthiopien (besetzt)', ''),
    # USA, Japan
    ('usa_kol', ['Philippines'], 1898, 1946, 'Philippinen', ''),
    ('japan_kol', ['Taiwan'], 1895, 1945, 'Taiwan', ''),
    ('japan_kol', ['North Korea', 'South Korea'], 1910, 1945, 'Korea', ''),
]
MUTTERLAND = {'spanien_kol': 'Spain', 'portugal_kol': 'Portugal', 'niederlande_kol': 'Netherlands', 'britisch_kol': 'United Kingdom', 'frankreich_kol': 'France',
              'belgien_kol': 'Belgium', 'deutsch_kol': 'Germany', 'italien_kol': 'Italy', 'usa_kol': 'United States of America', 'japan_kol': 'Japan'}
UMRISS = {   # eigene grobe Umrisse (lng, lat), mit den heutigen Landflächen verschnitten
    '__13kol': (['United States of America'], [[-67.0, 45.2], [-71.0, 45.1], [-75.0, 45.1], [-79.8, 42.3], [-80.6, 39.6], [-82.5, 37.0], [-84.5, 34.9], [-82.2, 31.0], [-80.5, 30.5],
                                               [-75.0, 34.5], [-75.0, 38.5], [-73.5, 40.5], [-69.5, 41.2], [-69.6, 43.6], [-66.8, 44.8]]),
    '__neufrankreich': (['United States of America', 'Canada'], [[-58.0, 51.5], [-66.0, 50.4], [-71.0, 48.9], [-77.0, 47.8], [-84.0, 48.5], [-91.0, 48.8], [-93.5, 45.0],
                                                                 [-95.5, 40.0], [-95.0, 33.0], [-93.5, 29.6], [-89.0, 29.0], [-88.3, 30.6], [-90.8, 35.0], [-89.5, 38.5],
                                                                 [-86.0, 41.5], [-81.0, 42.7], [-79.0, 43.3], [-75.5, 44.9], [-72.0, 45.6], [-68.5, 47.5], [-64.0, 48.5]]),
    '__kap': (['South Africa'], [[17.8, -34.6], [18.1, -31.3], [20.5, -31.0], [24.0, -31.6], [26.6, -33.6], [22.0, -34.6]]),
}
EREIGNISSE = [
    ('spanien_kol', 1492, 'Kolumbus erreicht Amerika', 'Kolumbus landet in der Karibik. Es beginnt die spanische Eroberung Amerikas; Millionen Menschen sterben an Gewalt, Zwangsarbeit und eingeschleppten Krankheiten.'),
    ('portugal_kol', 1498, 'Seeweg nach Indien', 'Vasco da Gama erreicht Calicut. Portugal baut ein Netz befestigter Handelsstützpunkte um den Indischen Ozean auf.'),
    ('portugal_kol', 1500, 'Cabral in Brasilien', 'Eine portugiesische Flotte unter Pedro Álvares Cabral erreicht Brasilien.'),
    ('spanien_kol', 1521, 'Eroberung Tenochtitlans', 'Cortés und indigene Verbündete erobern die Hauptstadt der Azteken; Neuspanien entsteht.'),
    ('spanien_kol', 1533, 'Eroberung des Inkareichs', 'Pizarro lässt Atahualpa hinrichten und erobert Cusco.'),
    ('niederlande_kol', 1602, 'Gründung der VOC', 'Die Niederländische Ostindien-Kompanie erhält das Handelsmonopol für Asien.'),
    ('britisch_kol', 1607, 'Jamestown', 'Erste dauerhafte englische Siedlung in Nordamerika (Virginia).'),
    ('britisch_kol', 1757, 'Schlacht bei Plassey', 'Die Britische Ostindien-Kompanie gewinnt die Kontrolle über Bengalen.'),
    ('frankreich_kol', 1763, 'Frieden von Paris', 'Frankreich verliert Neufrankreich an Großbritannien (Kanada) und Spanien (Louisiana).'),
    ('britisch_kol', 1776, 'Unabhängigkeitserklärung der USA', 'Dreizehn Kolonien erklären ihre Unabhängigkeit; 1783 erkennt Großbritannien sie an.'),
    ('frankreich_kol', 1804, 'Haiti unabhängig', 'Nach der Revolution der Versklavten wird Haiti unabhängig.'),
    ('spanien_kol', 1824, 'Schlacht von Ayacucho', 'Die spanische Herrschaft in Südamerika endet; neue Republiken entstehen.'),
    ('britisch_kol', 1858, 'Indien unter der Krone', 'Nach dem Aufstand von 1857 übernimmt die britische Krone die Herrschaft über Indien.'),
    ('deutsch_kol', 1884, 'Berliner Konferenz', 'Europäische Mächte legen 1884/85 Regeln für die Aufteilung Afrikas fest; bis 1914 ist fast ganz Afrika kolonisiert.'),
    ('deutsch_kol', 1904, 'Krieg gegen Herero und Nama', 'Deutsche Truppen führen 1904–1908 einen Vernichtungskrieg; die Bundesregierung erkennt ihn 2021 als Völkermord an.'),
    ('belgien_kol', 1908, 'Belgisch-Kongo', 'Nach internationaler Kritik an den „Kongogräueln“ übernimmt Belgien den Kongo-Freistaat von Leopold II.'),
    ('britisch_kol', 1947, 'Indien und Pakistan unabhängig', 'Die Teilung Britisch-Indiens ist von Gewalt und Vertreibung begleitet.'),
    ('niederlande_kol', 1949, 'Indonesien unabhängig', 'Nach vier Jahren Krieg erkennen die Niederlande die Unabhängigkeit an.'),
    ('frankreich_kol', 1960, '„Afrikanisches Jahr“', '17 afrikanische Staaten werden unabhängig, die meisten bisher französische Kolonien.'),
    ('frankreich_kol', 1962, 'Algerien unabhängig', 'Nach dem Algerienkrieg (1954–1962) wird Algerien unabhängig.'),
    ('portugal_kol', 1975, 'Ende des portugiesischen Kolonialreichs', 'Nach der Nelkenrevolution werden Angola, Mosambik und weitere Kolonien unabhängig.'),
]


def geojson(g):
    """Vereinfachen; Außenlinien im Uhrzeigersinn wie in den übrigen Reichsdaten (sonst deckt die Fläche den ganzen Globus)."""
    g = g.simplify(0.05, preserve_topology=True)
    polys = [orient(p, sign=-1.0) for p in (g.geoms if hasattr(g, 'geoms') else [g]) if p.geom_type == 'Polygon' and p.area > 0.02]
    geo = mapping(polys[0] if len(polys) == 1 else MultiPolygon(polys))
    geo = json.loads(json.dumps(geo), parse_float=lambda x: round(float(x), 2))
    # Ringe über die Datumsgrenze (z. B. Fidschi): westliche Punkte um 360° weiterzählen (−179,8° → 180,2°), damit der
    # Ring auf der Kugel nicht „alles außer dieser Fläche“ umschließt
    def ring(r):
        if not (any(c[0] > 170 for c in r) and any(c[0] < -170 for c in r)): return r
        r = [[c[0] + 360 if c[0] < 0 else c[0], c[1]] for c in r]
        flaeche = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(r, r[1:]))   # nach dem Weiterzählen neu ausrichten:
        return r if flaeche < 0 else r[::-1]                                  # Außenlinie im Uhrzeigersinn
    def tief(c): return ring(c) if not isinstance(c[0][0], list) else [tief(x) for x in c]
    geo['coordinates'] = tief(geo['coordinates'])
    return geo


def main():
    st = {f['properties']['name']: shape(f['geometry']).buffer(0) for f in json.load(io.open(STAATEN, encoding='utf-8'))['features']}
    regionen, fehlt = [], []
    for i, (reich, staaten, von, bis, name, notiz) in enumerate(FLAECHEN):
        if staaten[0].startswith('__'):
            land, umriss = UMRISS[staaten[0]]
            g = Polygon(umriss).buffer(0).intersection(unary_union([st[x] for x in land]))
        else:
            for x in staaten:
                if x not in st: fehlt.append(x)
            g = unary_union([st[x] for x in staaten if x in st])
        if g.is_empty: continue
        geo = geojson(g)
        p = {'id': 7001 + i, 'reich': reich, 'name': name, 'von': von, 'bis': bis, 'art': 'kern', 'angedeutet': True}
        if notiz: p['notiz'] = notiz
        regionen.append({'type': 'Feature', 'properties': p, 'geometry': geo})
    if fehlt: raise SystemExit('Staaten nicht in data/staaten_heute.json: ' + ', '.join(sorted(set(fehlt))))
    for r, m in META.items():   # Lebenszeit aus den Flächen; Mutterland (heutige Grenzen) für die ganze Zeit
        fl = [x['properties'] for x in regionen if x['properties']['reich'] == r]
        m['von'], m['bis'] = min([x['von'] for x in fl] + [e[1] for e in EREIGNISSE if e[0] == r]), max(x['bis'] for x in fl)
        geo = geojson(st[MUTTERLAND[r]])
        regionen.append({'type': 'Feature', 'geometry': geo, 'properties': {'id': 7900 + REIHEN.index(r), 'reich': r, 'name': 'Mutterland (heutige Grenzen)',
                                                                            'von': m['von'], 'bis': m['bis'], 'art': 'kern', 'angedeutet': True, 'mutterland': True}})
    d = {
        '_hinweis': 'Europäische Kolonialreiche (dazu USA und Japan) 1492–1984, nur angedeutet: Flächen nach heutigen Staatsgrenzen '
                    '(Natural Earth, gemeinfrei) bzw. grobe eigene Umrisse, gerundete Eckdaten (Beginn der Kolonialherrschaft bis Unabhängigkeit). '
                    'Erzeugt mit build_kolonialreiche.py. Format wie data/reiche.json; nur im freien Modus und auf der Startseite.',
        'abschnitt': 'neuzeit',
        'meta': {r: dict(META[r], kontext=True) for r in REIHEN},   # kontext: ohne Schriftrolle (keine Vignetten)
        'reihen': REIHEN,
        'regionen': regionen,
        'ereignisse': [{'reich': r, 'jahr': j, 'label': str(j), 'titel': t, 'note': n} for r, j, t, n in EREIGNISSE],
        'schlachten': [], 'orte': [], 'grenzen': [],
    }
    io.open(ZIEL, 'w', encoding='utf-8', newline='\n').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')) + '\n')
    print('%d Flächen, %d Reiche, %d Ereignisse → %s (%.0f KB)' % (len(regionen), len(REIHEN), len(EREIGNISSE), os.path.relpath(ZIEL, HERE), os.path.getsize(ZIEL) / 1e3))


if __name__ == '__main__':
    main()
