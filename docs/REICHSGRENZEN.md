# Reichsgrenzen: Referenzdaten, Atlasprüfung, Belege

Stand: 11.12.2026 · Issue #20 · Branch `daten/atlas-reichsgrenzen-re`

## Worum es geht

Die Reichsflächen waren von Hand gezeichnet und ohne nachprüfbare Herkunft. Jetzt gilt für die antiken Reiche in `data/reiche.json` (außer Rom):

1. **Außengrenze aus offenen Daten:** Cliopatria v0.2.2 (Bennett u. a. 2025, CC BY 4.0). Der Datensatz enthält Umrisse politischer Gebilde mit Jahresspannen.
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

## Warum Rom (noch) nicht

Vergleich mit den AWMC-Daten nach dem Barrington Atlas (AWMC geodata, ODbL), Landfläche, Römisches Reich ohne Einflussgebiete:

| Stichjahr | Handfläche: Übereinstimmung (IoU) | Cliopatria-Abgleich: Übereinstimmung (IoU) |
|---|---|---|
| 60 v. Chr. | 0,69 | 0,58 |
| 117 n. Chr. | 0,81 | 0,77 |
| 200 n. Chr. | 0,81 | 0,82 |

Cliopatria ist für Rom nicht genauer als die Handzeichnung. 60 v. Chr. rechnet es etwa die libysche Syrtenküste schon zu Rom. Beide Fassungen zählen ganz Hispanien außer dem Nordwesten zu Rom, die AWMC-Daten nur den Süden und Osten.

Rom wird deshalb provinzweise an AWMC/Barrington und an den Brill-Atlas angepasst (S. 141, 176f., 206f., 224f.). Das ist noch offen. Bis dahin tragen die römischen Flächen den Beleg „Umriss von Hand (noch nicht mit Referenzdaten abgeglichen)“.

## Stand der Atlasprüfung

Geprüft: Seleukiden, Ptolemäer, Parther, Karthago, Sasaniden und die germanischen Nachfolgestaaten (Westgoten, Vandalen, Burgunder, Sueben, Franken, Alamannen, Reich von Soissons, Ostgoten). Befunde und Korrekturen stehen in `kuratiert/reichsgrenzen_atlas.json`. Korrekturen:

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

Noch nicht am Atlas geprüft (abgeglichen mit Cliopatria, Beleg sagt „noch nicht am Atlas geprüft“): Han, Xiongnu, Xianbei, Maurya, Kuschan, Gupta, Hunnen, Angelsachsen, Osmanen um 1400. Für China und Südasien deckt der Brill-Atlas diese Reiche nicht ab. Vorgesehen sind Tan Qixiang (Hg.), *Zhongguo lishi ditu ji* (1982–1988), und Schwartzberg (Hg.), *A Historical Atlas of South Asia* (1978/1992, online bei der Digital South Asia Library).

Ebenfalls offen: `data/fruehe_reiche.json` (Brill-Atlas S. 10–59, 86f., 104f., 112f.) und `data/mittelalter_reiche.json` (Byzanz: S. 236–253; sonst Kennedy, *An Historical Atlas of Islam*, 2002).

## Grenzen der Methode

- Atlaskarten zeigen oft Zeiträume, nicht Stichjahre. Die Jahresgrenzen der Flächen kommen aus den Referenzdaten, den Kommentaren des Atlas und den Ereignisjahren in `build_reiche.py`.
- Cliopatria beruht für Europa laut der Veröffentlichung (Tabelle 1) teils auf älteren Atlanten (Droysen 1886, Shepherd 1926) neben neueren. Gerade deshalb wird am Brill-Atlas geprüft.
- Korrekturpolygone sind von Hand nach der Atlaskarte gesetzt (Genauigkeit etwa 0,2–0,5°). Sie sind in `kuratiert/reichsgrenzen_atlas.json` nachvollziehbar.
- Mehr Zeitabschnitte bedeuten mehr Flächen: `data/reiche.json` hat nach dem Abgleich rund 1100 statt 280 Flächen. Die App lädt die Flächen je Reich nach (`data/geo/`). Der Beleg steht in den Eigenschaften und damit auch in `data/kern/`.

## Neu erzeugen

```
# einmalig: Cliopatria v0.2.2 nach rohdaten/cliopatria/ entpacken (siehe Kopf von tools/reichsgrenzen_referenz.py)
python tools/reichsgrenzen_referenz.py
python build_reiche.py
python build_fruehe_kulturen.py
python build_mittelalter.py
python build_geographie.py
python build_grenzen.py
python build_buende.py
python tools/version_setzen.py
```
