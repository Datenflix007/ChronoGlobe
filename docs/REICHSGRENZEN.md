# Reichsgrenzen: Referenzdaten, Atlasprüfung, Belege

Stand: 28.12.2026 (Umrisse aus gescannten Atlanten) · Issue #20 · Branch `daten/atlaskarten-rom-seidenstrasse`

## Worum es geht

Die Reichsflächen waren von Hand gezeichnet und ohne nachprüfbare Herkunft. Jetzt gilt für die antiken Reiche in `data/reiche.json`:

1. **Außengrenze aus offenen Daten:** für Rom AWMC/Barrington (siehe unten), für die übrigen antiken Reiche Cliopatria v0.2.2 (Bennett u. a. 2025, CC BY 4.0). Der Datensatz enthält Umrisse politischer Gebilde mit Jahresspannen.
2. **Prüfung am Fachatlas:** Brill’s Historical Atlas of the Ancient World (Wittke/Olshausen/Szydlak 2010; dt. 2007 als Supplement 3 zum Neuen Pauly). Abweichungen werden nach dem Atlas korrigiert.
3. **Beleg je Fläche:** Jede Fläche trägt `source_ids` und `beleg`. Der Tooltip auf dem Globus zeigt den Beleg („Grenzen: …“).

Die benannten Regionen (Provinzen, Erwerbungen) mit Erwerbs- und Verlustjahr bleiben erhalten. Nur ihre Umrisse werden angepasst.

## Dateien

| Datei | Inhalt |
|---|---|
| `tools/reichsgrenzen_referenz.py` | wählt die Cliopatria-Gebilde je ChronoGlobe-Reich aus (Tabelle `REFERENZ`), vereinfacht sie (0,03°) und schreibt `kuratiert/reichsgrenzen_referenz.json` |
| `kuratiert/reichsgrenzen_referenz.json` | Referenzumrisse (Auszug aus Cliopatria, CC BY 4.0) |
| `kuratiert/reichsgrenzen_atlas.json` | Atlasprüfung: je Reich `pruefungen` (Zeitraum, Karte, Befund) und `korrekturen` (`plus`/`minus` als GeoJSON, Zeitraum, Grund) |
| `kuratiert/atlas_umrisse.json` | aus gescannten Atlanten georeferenzierte Umrisse: Karten (Quelle, Seite, Passpunkte, Lagefehler), Umrisse je Reich und Zeitraum, Einflussgebiete, Teilung römischer Regionen |
| `tools/atlas_karten/` | Digitalisierung der Atlaskarten (Ablauf siehe unten) |
| `reichsabgleich.py` | Abgleich (von `build_reiche.py` aufgerufen) |
| `rohdaten/cliopatria/` | nur lokal (`.gitignore`): `cliopatria.geojson` aus Release v0.2.2 |
| `tools/rom_provinzen.py` | zeichnet die römischen Regionen aus AWMC-Daten und Brill-Atlas S. 141/177 → `kuratiert/rom_regionen.json` (ODbL) |
| `rohdaten/atlaskarten/` | nur lokal: Scans der Kartenseiten und Zwischenstände |
| `rohdaten/awmc/` | nur lokal: `Cultural-Data/political_shading/roman_empire_*` aus github.com/AWMC/geodata (Commit 7ecf8bc) |

Die Atlas-PDF liegt nur lokal beim Autor und nicht im Repository.

## Ablauf des Abgleichs (`reichsabgleich.py`)

Für jedes Reich und jeden Zeitabschnitt:

1. **Referenzumriss:** Vereinigung der Cliopatria-Umrisse des Reichs, die den Abschnitt abdecken.
   - Aufeinanderfolgende Stände, die sich um weniger als 4 % unterscheiden, gelten als ein Stand. Das unterdrückt Zeichenrauschen.
   - Danach werden die Atlaskorrekturen angewandt.
2. **Zuschnitt:** Jede aktive Region wird auf den Referenzumriss zugeschnitten.
3. **Lücken:** Gebiet im Umriss ohne Region bekommt die nächstgelegene Region (Aufteilung nach Abstand). Reste weiter als 2,5° von jeder Region werden eine eigene Fläche „Weitere Gebiete“.
4. **Ohne Referenz:** Abschnitte ohne Referenzumriss behalten die Handfläche. Der Beleg sagt das.
5. **Ausnahmen:** Einflussgebiete (`art: einfluss`) bleiben unverändert. Abschnitte, in denen das Skript keine Region des Reichs zeichnet, bleiben leer (z. B. Byzanz 481–1400 in `mittelalter_reiche.json`).
6. **Zusammenfassen:** Gleiche Flächen in aufeinanderfolgenden Abschnitten werden zusammengefasst (Unterschied unter 0,05 Grad² oder 6 %).

Danach laufen wie bisher die Überlappungsauflösung in `build_reiche.py` und `build_grenzen.py`.

## Umrisse aus gescannten Atlanten

Für die Karten zu Rom und zur Seidenstraße aus Putzger 1992, Duby 1987 und Bryce 2016 (Zotero: ChronoGlobe / Historische Atlanten; die Quellen-IDs in `data/sources.json` entsprechen dort dem Feld „ChronoGlobe-ID“) sind die Reichsgrenzen direkt von der Karte abgegriffen. Sie ersetzen Cliopatria für den Zeitraum, den die Karte abdeckt.

**Übernommen sind nur die Grenzverläufe**, nicht das Kartenbild. Küsten kommen immer aus `data/land.json`.

### Karten und Lagefehler

Der Lagefehler ist eine Auslassprobe: Jeder Passpunkt (antiker Ort mit bekannter Lage) wird einmal weggelassen und aus den übrigen berechnet. Er beschreibt die Genauigkeit der Karte samt Scan, nicht die historische Sicherheit der Grenze.

| Karte | Stand der Karte | Passpunkte | Lagefehler Median | Lagefehler RMS |
|---|---|---|---|---|
| Putzger, S. 29: Karte I: Weltreiche in römischer Zeit | undatiert (römische Zeit) | 18 | 22 km | 31 km |
| Putzger, S. 14: Karte II: Diadochenreiche um 301 v. Chr. nach der Schlacht bei Ipsos | 301 v. Chr. | 30 | 12 km | 16 km |
| Putzger, S. 15: Karte III: Diadochenreiche um 200 v. Chr. | um 200 v. Chr. | 31 | 12 km | 16 km |
| Putzger, S. 24: Das Römische Weltreich von 200 v. Chr. bis 117 n. Chr. | 200 v. Chr. bis 117 n. Chr. in fünf Stufen | 42 | 14 km | 17 km |
| Duby, Atlas historique, S. 220: La Chine des Han | 206 v. Chr., Eroberungen bis 8 n. Chr., Protektorat 73–94 | 15 | 30 km | 51 km |
| Duby, Atlas historique, S. 194: L’Iran à l’époque sassanide (extension maximale) | größte Ausdehnung, ohne Jahr | 25 | 23 km | 33 km |
| Bryce, S. 246 f.: The Seleucid and Ptolemaic empires c. 260 BC | um 260 v. Chr. | 29 | 54 km | 80 km |
| Bryce, S. 270: The Parthian empire (early 2nd cent. AD) | frühes 2. Jh. n. Chr. | 29 | 7 km | 12 km |
| Bryce, S. 280 f.: The Sasanian empire (mid 3rd cent. AD) | Mitte 3. Jh. n. Chr. | 34 | 16 km | 25 km |

Bei Bryce S. 246 f. gilt der höhere Wert für die rechte Buchseite, die nur zehn Passpunkte hat (linke Seite: 11 km). Weggelassen sind Passpunkte, die der Atlas selbst deutlich versetzt zeichnet, z. B. Hekatompylos bei Putzger (rund 100 km) und Dunhuang bei Duby (rund 250 km).

### Zeiträume

Eine Karte zeigt einen Stand, der Globus braucht Spannen. Was über den Stand der Karte hinausgeht, ist eine Annahme und steht im Beleg der Fläche.

| Reich | Zeitraum | Karte | Begründung |
|---|---|---|---|
| Seleukiden | 300 v. Chr. bis 281 v. Chr. | Putzger S. 14 | Karte 301 v. Chr.; gilt bis zur Schlacht bei Kurupedion 281 v. Chr. |
| Maurya | 300 v. Chr. bis 280 v. Chr. | Putzger S. 14 | Grenze nach dem Vertrag von 304 v. Chr. |
| Ptolemäer | 300 v. Chr. bis 280 v. Chr. | Putzger S. 14 | Karte 301 v. Chr.; gilt bis zum Anschluss an die Karte um 260 v. Chr. |
| Seleukiden | 280 v. Chr. bis 247 v. Chr. | Bryce S. 246 f. | Karte um 260 v. Chr.; gilt ab dem Gewinn Kleinasiens 281 v. Chr. bis zum Abfall Parthiens um 247 v. Chr. |
| Ptolemäer | 280 v. Chr. bis 246 v. Chr. | Bryce S. 246 f. | Karte um 260 v. Chr.; gilt bis zum Dritten Syrischen Krieg 246 v. Chr. |
| Maurya | 280 v. Chr. bis 232 v. Chr. | Bryce S. 246 f. | Karte um 260 v. Chr.; gilt bis zum Tod Ashokas um 232 v. Chr. |
| Seleukiden | 200 v. Chr. bis 188 v. Chr. | Putzger S. 15 | Karte um 200 v. Chr.; gilt bis zum Frieden von Apameia 188 v. Chr. |
| Seleukiden | 188 v. Chr. bis 171 v. Chr. | Putzger S. 15 | Karte um 200 v. Chr., ohne das im Frieden von Apameia 188 v. Chr. abgetretene Kleinasien (Schnittlinie am Tauros vereinfacht); Endjahr wie bei den Parthern (Annahme) |
| Ptolemäer | 200 v. Chr. bis 96 v. Chr. | Putzger S. 15 | Karte um 200 v. Chr.; gilt bis zum Verlust der Kyrenaika 96 v. Chr. (Annahme: Umfang unverändert) |
| Parther | 200 v. Chr. bis 171 v. Chr. | Putzger S. 15 | Karte um 200 v. Chr.; gilt bis zum Regierungsantritt Mithradates’ I. um 171 v. Chr. |
| Griechisch-Baktrien | 200 v. Chr. bis 171 v. Chr. | Putzger S. 15 | Karte um 200 v. Chr.; Endjahr ist eine Annahme |
| Parther | 100 n. Chr. bis 165 n. Chr. | Bryce S. 270 | Karte frühes 2. Jh. n. Chr.; gilt bis zum Partherkrieg des Lucius Verus (Annahme) |
| Sasaniden | 240 n. Chr. bis 298 n. Chr. | Bryce S. 280 f. | Karte Mitte 3. Jh. n. Chr.; gilt bis zum Frieden von Nisibis 298 n. Chr. (Annahme) |
| Sasaniden | 570 n. Chr. bis 602 n. Chr. | Duby, Atlas historique S. 194 | Karte größte Ausdehnung ohne Jahr; nach dem Kartentext angesetzt ab 570 n. Chr. (Eingriff im Jemen, Sieg über die Hephthaliten) bis zum Krieg von 602 |
| Han | 206 v. Chr. bis 127 v. Chr. | Duby, Atlas historique S. 220 | Karte: Reich 206 v. Chr. und Eroberungen bis 8 n. Chr. |
| Han | 127 v. Chr. bis 121 v. Chr. | Duby, Atlas historique S. 220 | Karte: Reich 206 v. Chr. und Eroberungen bis 8 n. Chr.; Zwischenstufen nach den Erwerbsjahren (Duby S. 220: Nanyue 111, Lelang 108/107 v. Chr.; übrige nach den Ereignisdaten) |
| Han | 121 v. Chr. bis 111 v. Chr. | Duby, Atlas historique S. 220 | Karte: Reich 206 v. Chr. und Eroberungen bis 8 n. Chr.; Zwischenstufen nach den Erwerbsjahren (Duby S. 220: Nanyue 111, Lelang 108/107 v. Chr.; übrige nach den Ereignisdaten) |
| Han | 111 v. Chr. bis 110 v. Chr. | Duby, Atlas historique S. 220 | Karte: Reich 206 v. Chr. und Eroberungen bis 8 n. Chr.; Zwischenstufen nach den Erwerbsjahren (Duby S. 220: Nanyue 111, Lelang 108/107 v. Chr.; übrige nach den Ereignisdaten) |
| Han | 110 v. Chr. bis 109 v. Chr. | Duby, Atlas historique S. 220 | Karte: Reich 206 v. Chr. und Eroberungen bis 8 n. Chr.; Zwischenstufen nach den Erwerbsjahren (Duby S. 220: Nanyue 111, Lelang 108/107 v. Chr.; übrige nach den Ereignisdaten) |
| Han | 109 v. Chr. bis 108 v. Chr. | Duby, Atlas historique S. 220 | Karte: Reich 206 v. Chr. und Eroberungen bis 8 n. Chr.; Zwischenstufen nach den Erwerbsjahren (Duby S. 220: Nanyue 111, Lelang 108/107 v. Chr.; übrige nach den Ereignisdaten) |
| Han | 108 v. Chr. bis 30 n. Chr. | Duby, Atlas historique S. 220 | Karte: Reich 206 v. Chr. und Eroberungen bis 8 n. Chr.; Zwischenstufen nach den Erwerbsjahren (Duby S. 220: Nanyue 111, Lelang 108/107 v. Chr.; übrige nach den Ereignisdaten); bis 30 n. Chr. fortgeschrieben (Annahme) |
| Kuschan | 127 n. Chr. bis 230 n. Chr. | Putzger S. 29 | Karte ohne Jahr; angesetzt auf die Zeit von Kanischka (um 127) bis zum Vordringen der Sasaniden um 230 n. Chr. (Annahme) |
| Xiongnu | 60 v. Chr. bis 48 n. Chr. | Putzger S. 29 | Karte ohne Jahr; angesetzt auf die Zeit zwischen dem Han-Protektorat im Tarimbecken (60 v. Chr.) und der Teilung der Xiongnu 48 n. Chr. (Annahme) |

### Bewusste Abweichungen von der Karte

- **Seleukiden, 300 v. Chr.:** Ohne das 304 v. Chr. an Sandrakottos (Maurya) abgetretene Gebiet (rote Linie der Karte). Hell getönte Einflussgebiete (Armenien, Atropatene, Kappadokien) sind nicht übernommen.
- **Maurya, 300 v. Chr.:** Nur die Westgrenze (rote Linie) stammt aus der Karte, der Rest aus Cliopatria.
- **Ptolemäer, 300 v. Chr.:** Abweichung vom Atlas: Putzger färbt auch das ebene Kilikien ptolemäisch. Bryce (S. 244, Lage nach Ipsos 301 v. Chr.) zeigt Kilikien nicht als ptolemäisch; es ist deshalb weggelassen. Zypern ist nach Putzger übernommen, Bryce S. 244 lässt es ebenfalls frei.
- **Seleukiden, 280 v. Chr.:** Kappadokien wird nach dem Brill-Atlas (S. 115, 117) weiterhin abgezogen, obwohl Bryce es seleukidisch färbt.
- **Griechisch-Baktrien, 200 v. Chr.:** Nur der dunkel getönte Kernraum. Die hellen Stufen (Arachosien, Gedrosien, Indusland) meinen laut Legende das 2.–1. Jh. v. Chr.
- **Sasaniden, 240 n. Chr.:** Nordmesopotamien (Nisibis, Edessa) färbt Bryce sasanidisch; ChronoGlobe zeigt es bis 363 n. Chr. römisch (AWMC/Barrington), Rom hat bei Überlappung Vorrang.
- **Sasaniden, 570 n. Chr.:** Das schraffierte, zwischen Sasaniden und Byzanz umstrittene Gebiet (Armenien, Nordmesopotamien) ist nicht übernommen. Der Jemen liegt außerhalb der Karte.
- **Han, 127 v. Chr.:** Ordos-Bogen (innerhalb der auf der Karte gezeichneten Mauer) und Hexi-Korridor ergänzt (der Hexi-Korridor zusätzlich nach Cliopatria): Duby lässt den Ordos-Bogen ohne Farbe und färbt den Hexi-Korridor wie das spätere Protektorat; die Kommandanturen dort sind für die Zeit ab 127 bzw. 121 v. Chr. ergänzt.
- **Xiongnu, 60 v. Chr.:** Nur die volle Fläche. Die mit den Xianbei und den Han schraffierten Randzonen sind nicht übernommen.
- **Rangfolge bei Widersprüchen:** Korrekturen nach dem Brill-Atlas gelten weiter und gehen den Schulatlanten vor. Rom bleibt bei AWMC/Barrington.

### Ergebnis

Nach dem Lauf der gesamten Build-Kette stimmen die Flächen auf dem Globus zu 94–100 % (IoU) mit den Atlasumrissen überein. Ausnahme: Seleukiden 188–171 v. Chr. (83 %), weil dort Karmanien und Gedrosien nach dem Brill-Atlas abgezogen sind.

### Rom: Gegenprobe an Putzger S. 24

| Stichjahr | Übereinstimmung (IoU) vor der Änderung |
|---|---|
| 200 v. Chr. | 0,64 |
| 133 v. Chr. | 0,64 |
| 44 v. Chr. | 0,72 |
| 14 n. Chr. | 0,83 |
| 113 n. Chr. | 0,81 |

Die Werte für die Kaiserzeit sind eher zu niedrig: Die hellgelbe Stufe der Karte lässt sich am Rand schlecht vom Papierton trennen. Daraus übernommen:

- **Gallia cisalpina** geteilt: Ligurien erst ab 154 v. Chr., Alpentäler erst ab 15 v. Chr.
- **Tripolitanien und Kyrenaika** geteilt: Küste ab 46 bzw. 74 v. Chr., Hinterland erst ab 20 v. Chr. Das Jahr steht auf der Karte nur bei der Kyrenaika; für Tripolitanien ist es übertragen.

Nicht übernommen, weil Brill S. 141 bzw. AWMC widersprechen:

- Nordwesten Hispaniens bei Putzger schon bis 133 v. Chr. römisch, bei uns ab 61 bzw. 19 v. Chr.
- Phrygien bei Putzger erst bis 44 v. Chr. römisch, bei uns mit Asia ab 133 v. Chr.
- Lykaonien bei Putzger bis 44 v. Chr. römisch, bei uns mit Galatia ab 25 v. Chr.

### Ablauf der Digitalisierung

```
# Kartenseiten als JPEG nach rohdaten/atlaskarten/seiten/ (pdftoppm -r 300), reiche_alt.json nach arbeit/
cd tools/atlas_karten
python ausschneiden.py    # Karten aus den Buchseiten
python kontrolle.py       # Küste über die Karte legen (Sichtprüfung der Georeferenz)
python flaechen.py        # Reichsflächen nach Farbe abgreifen
python reichskarten.py    # bereinigen, bis zur Küste auffüllen
python schreiben.py       # kuratiert/atlas_umrisse.json
```

Passpunkte und Farbproben stehen in `passpunkte.py` und `flaechen.py`. `build_grenzen.py` legt Grenzen danach noch an nahe Flüsse und Gebirgskämme an (bis 0,35°).

## Rom: Provinzen nach AWMC/Barrington und Brill-Atlas

Für Rom passt Cliopatria schlechter als der Fachatlas. Vergleich mit den AWMC-Daten (Landfläche, Römisches Reich ohne Einflussgebiete, Übereinstimmung als IoU):

| Stichjahr | alte Handfläche | Cliopatria |
|---|---|---|
| 60 v. Chr. | 0,69 | 0,58 |
| 117 n. Chr. | 0,81 | 0,77 |
| 200 n. Chr. | 0,81 | 0,82 |

Seit dem 11.12.2026 werden die römischen Regionen (Republik und Kaiserzeit bis 481) mit `tools/rom_provinzen.py` neu gezeichnet (Ergebnis: `kuratiert/rom_regionen.json`, 63 Regionen):

- **Provinzgrenzen um 200 n. Chr.:** AWMC geodata (nach dem Barrington Atlas, ODbL). Die Linien werden zu Flächen geschlossen.
  - Wo AWMC keine Linie hat, sind Schnittlinien nach dem Brill-Atlas S. 177 gesetzt: Hellespont/Bosporus, Bithynia et Pontus, Galatia–Cappadocia, Cilicia–Syria (Amanos).
- **Republik:** Erwerbungszonen nach Brill-Atlas S. 141.
  - Die Karte ist über 33 Orte georeferenziert (Polynom 2. Grades, Lagefehler im Mittel etwa 0,15°).
  - Abgegriffen sind die Erwerbungen 206 v. Chr. und die Ausdehnung bis 133 v. Chr. in Hispanien.
  - Africa vetus folgt dem AWMC-Umfang von 60 v. Chr. (fossa regia).
- **Trajans Ostprovinzen** (Armenia, Mesopotamia, Assyria, 114–117): AWMC-Umfang 117 abzüglich Umfang 200.
- **Neu dazugekommen:** Baleares (123 v. Chr.), Hispania Baetica (oberes Baetis-Tal), Osrhoene (195), Mesopotamia (198–363). Die doppelte Fläche „Noricum und Ostalpen“ ist entfallen.
- **Jahre:** Erwerbs- und Verlustjahre wie bisher in `build_reiche.py`.
- **Nicht neu gezeichnet:** römische Einflussgebiete (Klientelstaaten) und Byzanz um 1400. Ebenfalls noch nicht abgebildet sind die Provinzgrenzen nach Diokletian (Brill S. 225, AWMC „post_diocletian“).

Jede römische Fläche nennt im Beleg die Herkunft (z. B. „Provinzgrenze um 200 n. Chr. nach AWMC/Barrington; Erwerbung 206 v. Chr. nach Brill S. 141 · geprüft: Brill-Atlas S. 141“).

## Seidenstraße: Prüfung der Reiche Richtung China

Geprüft am 11.12.2026 für Parther, Kuschan, Han, Xiongnu und Xianbei.

- **Parther:** Brill S. 117, 129, 133 und 215. Die Ostausdehnung nach Margiane, Areia und Drangiane erst nach 160 v. Chr. (S. 133) passt zum Referenzumriss ab 164 v. Chr.
- **Kuschan:** Brill S. 205. Baktrien bis Gandhara und Mathura stimmt.

  Nachprüfung am 28.12.2026 (online, Belege in `data/sources.json`):
  - **Sogdien** (Samarkand, Taschkent) ist für 30–127 und 230–240 abgezogen. Cliopatria zählte es mit; die Mauer am Eisernen Tor bei Derbent war die Grenze zu Kangju.
  - **Gujarat und Malwa** (mit Barygaza und Ujjain) sind 127–230 Einflussgebiet statt Kerngebiet. Putzger S. 29 färbt sie als Kuschan. Dort regierten aber die Westlichen Satrapen mit eigenen Münzen; ihre Abhängigkeit ist umstritten.
  - **Nicht geändert:** Die Rabatak-Inschrift beansprucht für Kanischka Städte bis Pataliputra und Campa. Der Atlas zeigt das nicht als Reichsgebiet.
- **Gupta:** nicht am Atlas geprüft. Abgezogen sind seit dem 28.12.2026 der Punjab westlich des Sutlej und Sindh (Taxila ging Ende des 4. Jh. von den Kuschan an die Kidariten) sowie der Dekkan südlich der Narmada (Samudragupta setzte die besiegten Könige wieder ein). Die Linien sind eigene Rekonstruktion.
- **Sasaniden 240–298:** Sogdien, Kuschanschahr und Peshawar beruhen auf der Liste Schapurs I. (Kaʿba-ye Zardoscht). Ob er alle diese Länder wirklich beherrschte, ist umstritten.
- **Han:** Bis 30 n. Chr. seit dem 28.12.2026 nach Duby S. 220 (siehe oben), danach nach Cliopatria. Der Brill-Atlas deckt China nicht ab. Cliopatria datiert einige Erwerbungen später als die Ereignisjahre im Build-Skript:
  - Hexi-Korridor erst ab 110 statt 121 v. Chr.;
  - Yunnan erst ab 91 statt 109 v. Chr.;
  - Korea erst ab 91 statt 108 v. Chr.

  `reichsabgleich.py` übernimmt deshalb das Erwerbsjahr aus dem Build-Skript, wenn der nächste Cliopatria-Stand höchstens 30 Jahre später folgt („Vorlauf“; im Beleg vermerkt). Für die Jahre 6–29 n. Chr. (Xin-Dynastie) liefert Cliopatria keinen brauchbaren Han-Umriss; dort bleibt die Handfläche.
- **Xiongnu, Xianbei:** Abfolge stimmt mit den Ereignisjahren überein (Ordos 127 v. Chr. an die Han, Hexi 121 v. Chr., Aufstieg der Xianbei nach 87/93 n. Chr.).
- **Lücke:** Zwischen Parthern und Han fehlen eigene Reiche in Mittelasien: griechisch-baktrische und indo-griechische Reiche (Brill S. 133), Yuezhi, Saken, Kangju, Wusun. Sie sind bisher nicht als Reiche in ChronoGlobe angelegt.
- **Zur Prüfung vorgesehen:** Tan Qixiang, *Zhongguo lishi ditu ji*, Bd. 2 (Qin, Han). CHGIS (Harvard) taugt nicht als Quelle: Die Flächen vor 1350 sind lückenhaft, und die Lizenz verbietet die Weitergabe.

## Weitere Reiche und Völker (Kontext)

Zwischen den großen Reichen blieben weite Flächen leer, z. B. in Kleinasien, Mittelasien, Indien, Arabien und Korea. Das Kontext-Reich `weitere` („Weitere Reiche und Völker“, 300 v. Chr. bis 650 n. Chr.) füllt sie:

- **Daten:** 179 Gebilde aus Cliopatria v0.2.2, die nicht schon als eigenes Reich in ChronoGlobe stehen.
  - Beispiele: Pontos, Kappadokien, Armenien, Pergamon, Griechisch-Baktrien, Indo-Griechen, Yuezhi, Wusun, Indo-Skythen, Satavahana, Shunga, Nabatäer, Himyar, Aksum, Goguryeo.
  - Datei: `kuratiert/reichsgrenzen_weitere.json`; deutsche Namen nach der Tabelle `DEUTSCH` in `tools/reichsgrenzen_referenz.py`.
- **Ausgeschlossen:**
  - Bündnisse und Oberhoheiten.
  - Gebilde, die andere Dateien zeigen: China nach den Han, Kalifat, Awaren, Langobarden, Makedonien, Achämeniden, chinesische Staaten bis 221 v. Chr.
- **Darstellung:**
  - Die Gebilde füllen nur Lücken, weil sie in der Überlappungsauflösung zuletzt kommen.
  - Benachbarte Gebilde haben verschiedene Töne der Kontextfarbe (Feld `ton`).
  - Keine Schriftrolle.
  - Farbe gedämpftes Mauve (`#b0788f`), damit die Flächen auf dem Satellitenbild sichtbar bleiben.
  - Im freien Modus eingeschaltet, in Tafelbildern aus (kann im Menü unter den Kontext-Reichen zugeschaltet werden).
- **Beleg:** „Umriss: Cliopatria (…, Stand …) · noch nicht am Atlas geprüft“.
- **Übersetzung:** Englisch, Französisch und Persisch zeigen den englischen Originalnamen.

**Was leer bleibt:** Gebiete ohne staatliche Gebilde im Datensatz, z. B. die Steppe Kasachstans, das tibetische Hochland vor dem 7. Jahrhundert und Mittel- und Nordeuropa außerhalb Roms. Dort lebten Völker ohne Staat (Kelten, Germanen, Sarmaten, Qiang …). Der Datensatz zeichnet sie nicht als Fläche, und eine eigene Ebene für Kulturen ohne Staat gibt es in ChronoGlobe noch nicht.

**Alpen 120 v. Chr.:** Auch der Brill-Atlas S. 141 lässt die Alpen zwischen Gallia transalpina und Italien frei. Die Alpenvölker wurden erst 25–14 v. Chr. unterworfen; die Alpenprovinzen erscheinen deshalb ab 15 v. Chr.

## Stand der Atlasprüfung

Geprüft: Rom (S. 141, 177; siehe oben), Seleukiden, Ptolemäer, Parther (auch S. 133), Kuschan (S. 205), Karthago, Sasaniden und die germanischen Nachfolgestaaten (Westgoten, Vandalen, Burgunder, Sueben, Franken, Alamannen, Reich von Soissons, Ostgoten). Befunde und Korrekturen stehen in `kuratiert/reichsgrenzen_atlas.json`. Korrekturen:

| Reich | Zeitraum | Korrektur | Atlas |
|---|---|---|---|
| Seleukiden | 300–241 v. Chr. | Kappadokien abgezogen (eigenes Königreich) | S. 115, 117, Kommentar S. 116 |
| Seleukiden | 235–165 v. Chr. | Hyrkanien und Komisene abgezogen (parthisch) | S. 117 |
| Seleukiden | 187–64 v. Chr. | Karmanien und Gedrosien abgezogen (Zeitpunkt nicht datiert, Annahme) | S. 129 |
| Parther | 235–165 v. Chr. | Hyrkanien und Komisene mit Hekatompylos ergänzt | S. 117 |
| Parther | 141–101 v. Chr. | Persis, Karmanien, Gedrosien abgezogen | S. 129 |
| Ptolemäer | 300–292 v. Chr. | Kyrenaika ergänzt | S. 115 |
| Ptolemäer | 58–44 v. Chr. | Zypern abgezogen (römisch) | Kommentar S. 120 |
| Ptolemäer | 43–31 v. Chr. | Zypern ergänzt (Kleopatra VII.) | S. 120, Karte C |

Noch nicht am Atlas geprüft (abgeglichen mit Cliopatria, Beleg sagt „noch nicht am Atlas geprüft“): Han ab 30 n. Chr., Xiongnu vor 60 v. Chr. und nach 48 n. Chr., Xianbei, Maurya ab 232 v. Chr., Gupta, Hunnen, Angelsachsen, Osmanen um 1400. Für China und Südasien deckt der Brill-Atlas diese Reiche nicht ab. Vorgesehen sind Tan Qixiang (Hg.), *Zhongguo lishi ditu ji* (1982–1988), und Schwartzberg (Hg.), *A Historical Atlas of South Asia* (1978/1992, online bei der Digital South Asia Library).

Ebenfalls offen: `data/fruehe_reiche.json` (Brill-Atlas S. 10–59, 86f., 104f., 112f.) und `data/mittelalter_reiche.json` (Byzanz: S. 236–253; sonst Kennedy, *An Historical Atlas of Islam*, 2002).

## Grenzen der Methode

- Atlaskarten zeigen oft Zeiträume, nicht Stichjahre. Die Jahresgrenzen der Flächen kommen aus den Referenzdaten, den Kommentaren des Atlas und den Ereignisjahren in `build_reiche.py`.
- Cliopatria beruht für Europa laut der Veröffentlichung (Tabelle 1) teils auf älteren Atlanten (Droysen 1886, Shepherd 1926) neben neueren. Gerade deshalb wird am Brill-Atlas geprüft.
- Korrekturpolygone sind von Hand nach der Atlaskarte gesetzt (Genauigkeit etwa 0,2–0,5°). Sie sind in `kuratiert/reichsgrenzen_atlas.json` nachvollziehbar.
- Mehr Zeitabschnitte bedeuten mehr Flächen: `data/reiche.json` hat nach dem Abgleich rund 1300 statt 280 Flächen; `data/kern/reiche.json` wächst ungepackt von 123 auf rund 550 KB. Die App lädt die Flächen je Reich nach (`data/geo/`). Der Beleg steht in den Eigenschaften und damit auch in `data/kern/`.

## Neu erzeugen

```
# einmalig: Cliopatria v0.2.2 nach rohdaten/cliopatria/ entpacken (siehe Kopf von tools/reichsgrenzen_referenz.py)
python tools/reichsgrenzen_referenz.py
python tools/rom_provinzen.py
python build_reiche.py
python build_fruehe_kulturen.py
python build_mittelalter.py
python build_geographie.py
python build_grenzen.py
python build_buende.py
python tools/version_setzen.py
```
