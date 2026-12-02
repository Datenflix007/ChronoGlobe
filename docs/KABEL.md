# Unterseekabel (Gruppe „Kommunikation“)

Stand: 02.12.2026. Ebene **„Unterseekabel“** im Menü „Handels- und Verkehrsnetze“, Gruppe **Kommunikation**. Sie zeigt Telegrafen-, Telefon- und Glasfaserkabel von 1851 bis heute. Dieselbe Ebene nutzen der freie Modus und das Tafelbild „Kommunikations-Entwicklung“.

## Dateien

| Datei | Inhalt |
|---|---|
| `kuratiert/kabel.json` | eigene Zusammenstellung: Kabel (Name, Jahre, Typ, Landepunkte, Beleg-Artikel, Prüfwörter, Meilenstein, `uncertain`, Notiz) und Orte (Landepunkte, Wegpunkte im Meer mit `weg: true`) |
| `tools/kabel_pruefen.py` | Abgleich mit den Belegen → `kuratiert/kabel_pruefung.json` |
| `build_kabel.py` | erzeugt `data/netze/kabel.json` und den Registereintrag in `data/netze/index.json` |
| `data/netze/kabel.json` | veröffentlichte Ebene (Netzformat, `docs/HANDELSNETZE.md`) |
| `rohdaten/kabel/` | nur lokal (`.gitignore`): Rohdaten von map.kmcd.dev und Zwischenspeicher der Prüfung |
| `tafelbilder/kommunikations-entwicklung/` | Tafelbild mit Fokuspunkten und Lehrerhinweisen |

## Neu erzeugen

```
python tools/kabel_pruefen.py                 # Belege prüfen (ruft Wikipedia und Wikidata ab, mit Zwischenspeicher)
python build_kabel.py                         # Ebene bauen
python build_kabel.py --kmcd rohdaten/kabel   # zusätzlich die kmcd-Rohdaten lokal ins Schema überführen
python tools/version_setzen.py
```

## Datenschema (`data/netze/kabel.json`)

Netzformat wie bei den Handelsnetzen, dazu:

- `legende`: Typen mit `id`, `name`, `farbe`, `text` und `blass_ab`:
  - `telegraph` (Telegrafie, gelb), `telephone` (Telefon, türkis), `fiber` (Glasfaser, violett).
- je Linie:
  - `von` (= start_year), `bis` (= end_year, sonst das aktuelle Jahr), `typ`.
  - `ende_offen`: Nutzungsende nicht belegt bzw. in Betrieb.
  - `landepunkte`, `km` (schematischer Verlauf), `meilenstein` (Begleittext), `belege` (Wikipedia-Links), `unsicher`, `notiz`, `quelle`.
- `orte`: Landepunkte (`typ: Landepunkt`), sichtbar vom ersten bis zum letzten Kabel an diesem Ort.

**Darstellungsregel:** Kabel ohne belegtes Ende werden ab dem Wechsel der Technik blass gezeichnet: Telegrafie ab 1960, Telefon ab 1990. Das ist kein belegtes Datum, sondern macht sichtbar, dass die alte Technik abgelöst wurde.

## Prüfung der Angaben

- `tools/kabel_pruefen.py` lädt für jedes Kabel den Text der angegebenen englischen Wikipedia-Artikel.
  - Belegt ist ein Kabel, wenn Start- und Endjahr und die Prüfwörter (meist Landepunkte) darin vorkommen.
  - Sonst gilt es auch als belegt, wenn ein Überblicksartikel sie im selben Absatz wie das Startjahr nennt.
  - Der Abgleich ist eine Plausibilitätsprüfung, keine Quellenkritik. Er hat einen Fehler aus der Zusammenstellung gefunden: Dunant ging 2020 in Betrieb, nicht 2021.
- Nicht vollständig belegte Kabel bekommen `unsicher` mit einer Notiz; die Infokarte zeigt sie als „Unsicher“.
- Ortslagen werden per Wikidata-Suche abgeglichen. Alle liegen innerhalb weniger Kilometer des nächsten Treffers. Ausnahmen: Trinity Bay (Bull Arm liegt 60 km vom Mittelpunkt der Bucht) und Gallanach Bay (kein Wikidata-Treffer mit Koordinate).
- Übernommen werden nur Fakten (Jahre, Orte). Es werden keine Texte aus Wikipedia übernommen; die Begleittexte sind eigene Formulierungen.

## Geprüfte Quelle: map.kmcd.dev

- Daten: `https://data.map.kmcd.dev/all_cables.json` und `year-summaries.json`. Die Adressen `map.kmcd.dev/data/…` liefern nur die Startseite der Anwendung.
- **Struktur:** 728 Kabel als GeoJSON-MultiLineString, alle mit `rfs_year` (1858–2026), 119 mit Stilllegungsjahr, rund 92 000 Punkte. Felder u. a. `owners` und `landing_points` mit Koordinaten. Es gibt keinen Typ (Telegrafie/Telefon/Glasfaser).
- **Herkunft** laut Autor: moderne Kabel von TeleGeography, historische aus verschiedenen Quellen (u. a. submarinenetworks.com, archivierte Karten).
- **Lizenz:** keine angegeben. TeleGeography gibt seine Rohdaten nur gegen Lizenz ab; Bilder und Verweise auf die Karte stehen unter CC BY-SA 4.0. Die Jahrestexte (`year-summaries.json`) sind eigene Texte des Autors.
- **Folge:** nicht veröffentlicht (Grundsatz „Lizenz vor Import“, `docs/HANDELSNETZE.md`). `build_kabel.py --kmcd` überführt die Daten nur lokal ins Schema:
  - Typ aus dem Jahr abgeleitet, kein Kabel ohne Jahr.
  - Linien vereinfacht mit Douglas-Peucker (0,05°): 92 395 → 17 524 Punkte, 0,4 MB.
  - Die Datei dient nur dem Vergleich der Abdeckung.
- Im Register steht die Quelle als „geprüft – keine passende Lizenz“.
- Ebenfalls geprüft: OpenStreetMap (ODbL). Die Overpass-Server waren beim Abruf überlastet (Zeitüberschreitung); eine Auswertung steht aus. Wikidata hat 130 Seekabel mit Jahr (CC0), aber fast keine Landepunkte.

## Abdeckung

| Zeitraum | eigene Auswahl | kmcd (nur zum Vergleich) | Bewertung |
|---|---|---|---|
| 1850–1879 | 16 Kabel | 6 | gut: die großen Telegrafenverbindungen nach Amerika, Indien, Australien und Ostasien |
| 1880–1909 | 3 | 6 | Meilensteine (Pazifik 1902/1903), sonst lückenhaft |
| 1910–1949 | 0 | 19 | Lücke |
| 1950–1989 | 5 | 33 | nur Wendepunkte (TAT-1, COMPAC, TPC-1, TAT-8) |
| 1990–heute | 7 | 664 | nur Beispiele; das Glasfasernetz ist heute viel dichter |

## Ausbau

- Weitere historische Kabel nach dem gleichen Muster in `kuratiert/kabel.json` ergänzen, dann prüfen und bauen.
- Offene Quelle für das moderne Netz: OpenStreetMap (ODbL) auswerten, sobald Overpass erreichbar ist.
- Weitere Ebenen in der Gruppe „Kommunikation“, nur mit belegbaren Daten: Landtelegrafie (z. B. Indo-Europäische Linie 1870, Australische Überlandleitung 1872), Funk, Satelliten.
