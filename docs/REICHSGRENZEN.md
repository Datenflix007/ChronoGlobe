# Reichsgrenzen: Referenzdaten, Atlasprüfung, Belege

Stand: 11.12.2026 (Rom neu, Seidenstraße geprüft) · Issue #20 · Branch `daten/atlas-reichsgrenzen-re`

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
| `reichsabgleich.py` | Abgleich (von `build_reiche.py` aufgerufen) |
| `rohdaten/cliopatria/` | nur lokal (`.gitignore`): `cliopatria.geojson` aus Release v0.2.2 |
| `tools/rom_provinzen.py` | zeichnet die römischen Regionen aus AWMC-Daten und Brill-Atlas S. 141/177 → `kuratiert/rom_regionen.json` (ODbL) |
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
- **Han:** Kein Fachatlas zur Hand; der Brill-Atlas deckt China nicht ab. Cliopatria datiert einige Erwerbungen später als die Ereignisjahre im Build-Skript:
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

Noch nicht am Atlas geprüft (abgeglichen mit Cliopatria, Beleg sagt „noch nicht am Atlas geprüft“): Han, Xiongnu, Xianbei, Maurya, Gupta, Hunnen, Angelsachsen, Osmanen um 1400. Für China und Südasien deckt der Brill-Atlas diese Reiche nicht ab. Vorgesehen sind Tan Qixiang (Hg.), *Zhongguo lishi ditu ji* (1982–1988), und Schwartzberg (Hg.), *A Historical Atlas of South Asia* (1978/1992, online bei der Digital South Asia Library).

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
