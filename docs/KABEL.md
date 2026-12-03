# Unterseekabel (Gruppe „Kommunikation“)

Stand: 02.12.2026. Ebene **„Unterseekabel“** im Menü „Handels- und Verkehrsnetze“, Gruppe **Kommunikation**. Sie zeigt Telegrafen-, Telefon- und Glasfaserkabel von 1851 bis heute: 275 Kabel. Davon sind 35 Schlüsselkabel aus der eigenen Zusammenstellung (schematische Verläufe) und 240 Kabel aus OpenStreetMap (echte Verläufe): 70 mit Jahr, 170 ohne bekanntes Jahr, die nur im heutigen Bestand grau erscheinen. Dieselbe Ebene nutzen der freie Modus und das Tafelbild „Kommunikations-Entwicklung“. Lizenz der Ebene: ODbL (© OpenStreetMap-Mitwirkende); die eigene Zusammenstellung ist CC0.

## Dateien

| Datei | Inhalt |
|---|---|
| `kuratiert/kabel.json` | eigene Zusammenstellung: Kabel (Name, Jahre, Typ, Landepunkte, Beleg-Artikel, Prüfwörter, Meilenstein, `uncertain`, Notiz) und Orte (Landepunkte, Wegpunkte im Meer mit `weg: true`) |
| `kuratiert/kabel_ergaenzungen.json` | grobe, ausdrücklich unsichere Großkreis-Brücken zu drei benannten OSM-Kabeln; keine kopierten Kartenverläufe |
| `tools/kabel_pruefen.py` | Abgleich mit den Belegen → `kuratiert/kabel_pruefung.json` |
| `kuratiert/kabel_jahre_osm.json` | Baujahre für OpenStreetMap-Kabel ohne Jahr, von Hand nach Wikipedia geprüft (je Kabel Artikel und Belegstelle) |
| `build_kabel.py` | erzeugt `data/netze/kabel.json` und den Registereintrag in `data/netze/index.json` |
| `data/netze/kabel.json` | veröffentlichte Ebene (Netzformat, `docs/HANDELSNETZE.md`) |
| `rohdaten/kabel/` | nur lokal (`.gitignore`): Rohdaten von map.kmcd.dev, OpenStreetMap (`osm/`), EMODnet (`emodnet/`) und Zwischenspeicher der Prüfung |
| `tafelbilder/kommunikations-entwicklung/` | Tafelbild mit Fokuspunkten und Lehrerhinweisen |

## Quellenregister

Alle Quellen der Ebene stehen in `data/sources.json`, Kategorie **„Kommunikationsnetze“** (Quellenseite `quellen.html`):

- **Verwendet:** eigene Zusammenstellung der Schlüsselkabel, OpenStreetMap-Seekabel (ODbL), Wikidata (CC0).
- **Literatur:** 31 Wikipedia-Artikel (en) als Belege der Schlüsselkabel und 5 als Belege der Baujahre von OpenStreetMap-Kabeln, je Artikel ein Eintrag mit den belegten Kabeln. Dazu die Wikipedia-Liste der internationalen Seekabel als Nachschlagewerk und die Infografik „Das Nervensystem der modernen Welt“ (Kleine Zeitung, 14.09.2025): Nach ihr sind 2Africa, SEA-ME-WE 5, PEACE und FASTER in die Auswahl gekommen, belegt nach Wikipedia. Das dort ebenfalls genannte Jupiter fehlt, weil es weder in Wikipedia noch in Wikidata belegt ist. Aus der Grafik selbst werden keine Linien oder Zahlen übernommen (Karte nach TeleGeography, nicht frei lizenziert).
- **Geprüft, nicht übernommen:** [Internet Infrastructure Map von kmcd.dev](https://map.kmcd.dev/?year=1858), [TeleGeography Submarine Cable Map](https://www.submarinecablemap.com/), EMODnet (actual routes), Hotham (Zenodo), lintaojlu (GitHub); dazu der Beitrag „Internet Map 2026“ von kmcd.dev als Beleg der Lizenzprüfung. Deren Kartenverläufe werden nicht nachgebildet. Der freie Modus und das Tafelbild verwenden stattdessen die lizenzierten OpenStreetMap-Kabel.
- **Schematische Ergänzungen und Bereinigungen:** AC-1 verbindet zwei offshore endende OSM-Teilstücke per Großkreis. Hibernia 'A' und 'D' erhalten gestrichelte Fortsetzungen zu dokumentierten Hibernia-Landestellen; ihre genaue Zuordnung bleibt unsicher. Bei SAm-1 und PAN-AM ersetzen gestrichelte Verbindungen grobe, kreuzende OSM-Stücke durch eine schematische Folge belegter Landepunkte. Beim Southeast Asia-Japan Cable wird ein 2.300-km-Sprung durch eine gestrichelte Verbindung mit groben Zwischenpunkten ersetzt. Die Quellen belegen Landepunkte, nicht die genaue Trasse oder Reihenfolge; deshalb bleiben alle Ergänzungen als unsicher gekennzeichnet. FLAG Atlantic South bleibt mangels belastbarer Landepunkt-Zuordnung unverändert. Keine Verläufe von kmcd.dev oder TeleGeography übernommen.

## Neu erzeugen

```
python tools/kabel_pruefen.py                 # Belege prüfen (ruft Wikipedia und Wikidata ab, mit Zwischenspeicher)
python build_kabel.py --osm-laden             # OpenStreetMap-Seekabel (Overpass), Wikidata-Jahre und alle Seekabel in Wikidata laden
python build_kabel.py                         # Ebene bauen (eigene Auswahl + OpenStreetMap)
python build_kabel.py --kmcd rohdaten/kabel   # zusätzlich die kmcd-Rohdaten lokal ins Schema überführen
python tools/version_setzen.py
```

## Datenschema (`data/netze/kabel.json`)

Netzformat wie bei den Handelsnetzen, dazu:

- `legende`: Typen mit `id`, `name`, `farbe`, `text` und `blass_ab`:
  - `telegraph` (Telegrafie, gelb), `telephone` (Telefon, türkis), `fiber` (Glasfaser, violett), `unbekannt` (Jahr unbekannt, grau).
- je Linie:
  - `von` (= start_year), `bis` (= end_year, sonst das aktuelle Jahr), `typ`.
  - `ende_offen`: Nutzungsende nicht belegt bzw. in Betrieb.
  - `landepunkte`, `km`, `meilenstein` (Begleittext), `kurz` (Infoschild auf dem Globus), `belege` (Links), `unsicher`, `notiz`, `quelle`.
  - OpenStreetMap-Kabel: `osm: true`, Verlauf aus OpenStreetMap (mehrere `teile`), `belege` mit Links auf die OSM-Abschnitte, Wikidata und Wikipedia, `typ_abgeleitet` (ab 1988 Glasfaser), `quelle` nennt die Herkunft des Jahres.
  - `jahr_unbekannt`: OpenStreetMap-Kabel ohne Jahr. `von` = `bis` = heute, Typ `unbekannt`; die Infokarte zeigt „Jahr unbekannt“.
  - `teile_schematisch`: Indizes von Großkreis-Teilstücken, die nur eine unsichere Lücke überbrücken; diese Abschnitte werden gestrichelt gezeichnet.
- `orte`: Landepunkte (`typ: Landepunkt`), sichtbar vom ersten bis zum letzten Kabel an diesem Ort.

**Darstellungsregel:** Kabel ohne belegtes Ende werden ab dem Wechsel der Technik blass gezeichnet: Telegrafie ab 1960, Telefon ab 1990. Das ist kein belegtes Datum, sondern macht sichtbar, dass die alte Technik abgelöst wurde.

## Darstellung

- Im freien Modus und im Tafelbild „Kommunikations-Entwicklung“ erscheint die Kabel-Ebene im Globus zeitlich passend. Sie enthält eigene historische Schlüsselkabel und lizenzierte OpenStreetMap-Verläufe; die aktuellen OSM-Kabel sind im heutigen Bestand sichtbar. Der Tafelbild-Fokus „Welt heute“ springt auf 2026, damit auch die Kabel ohne bekanntes Baujahr sichtbar sind. Die Startseite zeigt keine Kabel-Ebene.
- **Federstrich:** Kabel, die beim Vorrücken der Zeitleiste neu erscheinen, zeichnet eine Feder (wie bei der Kolonisation). An der Spitze fährt ein Schild mit Jahr und Name mit. Bei mehr als 15 neuen Kabeln auf einmal (große Sprünge) und bei „weniger Bewegung“ erscheinen sie sofort. Beim Abspielen wartet die Zeitleiste auf die Feder (`NETZFEDER` in `js/app.js`).
- **Infoschilder** wie die Waren an der Seidenstraße: die neuesten Schritte mit Kurztext (`kurz`), Kabel der letzten fünf Jahre, höchstens vier, Meilensteine zuerst. Ein Klick öffnet die Infokarte (`netzSchilder` in `js/app.js`).
- **Jahr unbekannt:** Die meisten Kabel in OpenStreetMap haben kein Baujahr. Damit trotzdem alle erfassten Kabel zu sehen sind, erscheinen sie im heutigen Jahr grau. Kürzer als 20 km werden sie nicht übernommen (meist Fluss- und Hafenquerungen, auf dem Globus ohnehin nicht sichtbar).
- **Vollständigkeit:** `tests/test_kabel_browser.py` prüft in 15 Jahren, dass jedes Kabel der Datei mit allen Teilstücken gezeichnet ist und keins zu viel.
- **Unsichere Ergänzungen:** Ergänzungen und ersetzte grobe Teilstücke sind in `kuratiert/kabel_ergaenzungen.json` festgehalten. Sie werden im Globus gestrichelt gezeichnet und in der Infokarte erklärt.
- **Küstenbetonung und Internetimpulse:** Die vorhandenen Glasfaser-Verläufe erhalten eine weiche Lichtspur, die besonders die Linienführung bis zu den Landepunkten hervorhebt; es werden keine neuen Trassen erfunden. Kleine, helle Lichtimpulse (weißer Kopf mit drei Schweifpunkten) laufen ein aktives Glasfaserkabel jeweils von Landepunkt zu Landepunkt ganz durch, auch über den 180-Grad-Meridian. Bis zu 14 Impulse sind gleichzeitig unterwegs, alle 0,12 bis 0,5 Sekunden startet ein neuer. Lange Ozeankabel werden nach Länge gewichtet häufiger gewählt, die Geschwindigkeit ist fest (Atlantik etwa 1,4 s). Bei aktivierter Systemeinstellung für reduzierte Bewegung bleiben sie aus (`KABELBLITZ` in `js/app.js`).
- **Namensnennung:** Solange die Kabel-Ebene an ist, nennt die Legende über der Zeitleiste „Verläufe © OpenStreetMap-Mitwirkende (ODbL)“ mit Link (ODbL verlangt die Namensnennung sichtbar an der Karte).
- **180-Grad-Meridian:** Kabelstücke werden am Datumswechsel getrennt, damit ein kurzer Pazifikabschnitt nicht als weltumspannender Sprung erscheint.
- **Keine Übergänge:** Linien „fliegen“ in Neuzeit und Moderne nicht mehr aus ihrem ersten Punkt heraus (`pathTransitionDuration` nur in der Antike).

## Prüfung der Angaben

- `tools/kabel_pruefen.py` lädt für jedes Kabel den Text der angegebenen englischen Wikipedia-Artikel.
  - Belegt ist ein Kabel, wenn Start- und Endjahr und die Prüfwörter (meist Landepunkte) darin vorkommen.
  - Sonst gilt es auch als belegt, wenn ein Überblicksartikel sie im selben Absatz wie das Startjahr nennt.
  - Der Abgleich ist eine Plausibilitätsprüfung, keine Quellenkritik. Er hat einen Fehler aus der Zusammenstellung gefunden: Dunant ging 2020 in Betrieb, nicht 2021.
- Nicht vollständig belegte Kabel bekommen `unsicher` mit einer Notiz; die Infokarte zeigt sie als „Unsicher“.
- Ortslagen werden per Wikidata-Suche abgeglichen. Alle liegen innerhalb weniger Kilometer des nächsten Treffers. Ausnahmen: Trinity Bay (Bull Arm liegt 60 km vom Mittelpunkt der Bucht) und Gallanach Bay (kein Wikidata-Treffer mit Koordinate).
- Übernommen werden nur Fakten (Jahre, Orte). Es werden keine Texte aus Wikipedia übernommen; die Begleittexte sind eigene Formulierungen.

## Geprüfte Quelle: [map.kmcd.dev](https://map.kmcd.dev/?year=1858)

- Daten: `https://data.map.kmcd.dev/all_cables.json` und `year-summaries.json`. Die Adressen `map.kmcd.dev/data/…` liefern nur die Startseite der Anwendung.
- **Struktur:** 728 Kabel als GeoJSON-MultiLineString, alle mit `rfs_year` (1858–2026), 119 mit Stilllegungsjahr, rund 92 000 Punkte. Felder u. a. `owners` und `landing_points` mit Koordinaten. Es gibt keinen Typ (Telegrafie/Telefon/Glasfaser).
- **Herkunft** laut Autor: moderne Kabel von TeleGeography, historische aus verschiedenen Quellen (u. a. submarinenetworks.com, archivierte Karten).
- **Lizenz:** keine angegeben. TeleGeography gibt seine Rohdaten nur gegen Lizenz ab; Bilder und Verweise auf die Karte stehen unter CC BY-SA 4.0. Die Jahrestexte (`year-summaries.json`) sind eigene Texte des Autors.
- **Folge:** nicht veröffentlicht (Grundsatz „Lizenz vor Import“, `docs/HANDELSNETZE.md`). `build_kabel.py --kmcd` überführt die Daten nur lokal ins Schema:
  - Typ aus dem Jahr abgeleitet, kein Kabel ohne Jahr.
  - Linien vereinfacht mit Douglas-Peucker (0,05°): 92 395 → 17 524 Punkte, 0,4 MB.
  - Die Datei dient nur dem Vergleich der Abdeckung.
- Im Register steht die Quelle als „geprüft – keine passende Lizenz“.
## Weitere geprüfte Quellen

| Quelle | Ergebnis |
|---|---|
| **OpenStreetMap** (ODbL), Overpass-Abfrage auf Nachrichten-Seekabel (communication/telecom line unter Wasser und seamark:type=cable_submarine mit Kategorie Telefon/Glasfaser) | **übernommen:** 1 466 Abschnitte. 262 mit Jahr (start_date, Wikidata oder Wikipedia) → 70 Kabel; ohne Jahr 170 Kabel ab 20 km. Aussortiert: 28 Stromkabel, 58 außer Betrieb ohne Jahr, 790 kurze Kabel ohne Jahr, 18 schon in der eigenen Auswahl. Linien vereinfacht (33 098 → 5 373 Punkte). Weitere 5 625 Abschnitte mit seamark:type=cable_submarine ohne Kategorie (fast alle aus finnischen Seekarten, Väylä) und 1 370 Stromkabel nicht abgefragt. |
| **Wikidata** (CC0) | Jahre für die OpenStreetMap-Kabel (Inbetriebnahme P729, sonst Gründung P571; Ende P730/P576): über das Tag `wikidata` oder einen eindeutigen Namensabgleich mit allen 218 Seekabeln in Wikidata (37 Abschnitte). Fast keine Landepunkte. |
| **Wikipedia** (en) | Für die großen OpenStreetMap-Kabel ohne Jahr Artikel gesucht (über die Liste der internationalen Seekabel und die Suche). Nur ausdrückliche Angaben übernommen: SJC 2013, Amitié 2023, Havfrue/AEC-2 2020, Pacific Caribbean Cable System 2015, Tasman Global Access 2017 (`kuratiert/kabel_jahre_osm.json`). Falsche Treffer (z. B. Länderartikel) und unklare Angaben verworfen. |
| **EMODnet Human Activities**, Kabel „actual routes“ | Nachnutzung mit Quellenangabe frei, aber nur europäische Gewässer und nur nationale Teilstücke (z. B. der deutsche Abschnitt von Atlantic Crossing 1); nur Italien mit Verlegejahren. Nicht übernommen. Die „schematic routes“ brauchen die schriftliche Zustimmung von PriMetrica (TeleGeography). |
| Tristan Hotham, „The Internet's Seabed“ (Zenodo/GitHub) | nach TeleGeography, CC BY-NC-SA 4.0 (nicht-kommerziell): nicht übernommen |
| lintaojlu/submarine_cable_information (GitHub) | Abzug der TeleGeography-Website, CC BY-NC-SA 3.0: nicht übernommen |

## Abdeckung

| Zeitraum | eigene Auswahl | kmcd (nur zum Vergleich) | Bewertung |
|---|---|---|---|
| 1850–1879 | 16 Kabel | 6 | gut: die großen Telegrafenverbindungen nach Amerika, Indien, Australien und Ostasien |
| 1880–1909 | 3 | 6 | Meilensteine (Pazifik 1902/1903), sonst lückenhaft |
| 1910–1949 | 0 | 19 | Lücke |
| 1950–1989 | 5 | 33 | nur Wendepunkte (TAT-1, COMPAC, TPC-1, TAT-8) |
| 1990–heute | 7 + 70 aus OpenStreetMap mit Jahr, dazu 170 ohne Jahr im heutigen Bestand | 664 | Nordatlantik, Europa, Ostsee und Mittelmeer gut; Pazifik, Asien, Afrika und Südamerika lückenhaft |

## Ausbau

- Weitere historische Kabel nach dem gleichen Muster in `kuratiert/kabel.json` ergänzen, dann prüfen und bauen.
- Moderne Kabel: Undatierte OpenStreetMap-Kabel lassen sich datieren, indem man dort `start_date` oder `wikidata` ergänzt (und in Wikidata P729), oder mit Beleg in `kuratiert/kabel_jahre_osm.json`; dann neu laden und bauen.
- Weitere Ebenen in der Gruppe „Kommunikation“, nur mit belegbaren Daten: Landtelegrafie (z. B. Indo-Europäische Linie 1870, Australische Überlandleitung 1872), Funk, Satelliten.
