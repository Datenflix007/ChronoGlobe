# Ort & Zeit – Wissensgraph-Pipeline (Wikidata und FactGrid)

Die Seite heißt für Nutzer **„Ort & Zeit“** (`ort-und-zeit.html`). Im Code (`js/wissensgraph*.js`, `tools/wissensgraph.js`, Formate `chronoglobe-wissensgraph/1`, `localStorage`-Schlüssel `cg.wissensgraph.*`, `?vorschau=wissensgraph`) bleibt der Name der Pipeline, weil Konfigurationen und Rohdaten darauf verweisen.

Stand: 20.12.2026 (Ortssuche, Gebiete mit Umriss und „Ort & Zeit prüfen“ im Globus ergänzt).

Die Pipeline holt Schlachten, Kriege, historische Ereignisse, Denkmäler und Bauwerke (wahlweise auch archäologische Fundstätten und alle Gebäude) für einen **Zeitraum** und einen **Raum** aus Wikidata und FactGrid, ordnet jeden Treffer zeitlich und räumlich ein und baut daraus eine Themenebene im Format `chronoglobe-ebene/1` (siehe `docs/EDITOR.md`).

Es gibt sie zweimal, mit derselben Logik (`js/wissensgraph.js`):

| Weg | Datei | Wofür |
|---|---|---|
| **Live im Browser** | `ort-und-zeit.html`, `js/wissensgraph-seite.js` | Ausprobieren, ansehen, auf dem Globus zeigen, an den Editor übergeben |
| **Code-Version (lokale Kopie)** | `tools/wissensgraph.js` (Node ≥ 18, keine Pakete) | Eine Zeit-/Raum-Konfiguration als Ordner mit Ebene, Bericht, Tabelle, Abfragen und Rohantworten; offline neu bauen; in den Kern übernehmen |

## Einordnung

**Zeitlich**

- Datierung aus den Datumsangaben des Datensatzes:
  - Wikidata: Zeitpunkt P585, Beginn P580, Gründung/Bau P571, Eröffnung P1619, Ende P582, Auflösung/Abriss P576.
  - FactGrid: Anfangsdatum P49, Enddatum P50, alle übrigen Zeitangaben als „Datum“.
- Beginn: Beginn → Zeitpunkt → Gründung → Eröffnung → Datum. Ende: Ende → Auflösung.
  - Ereignisse ohne Ende enden im Anfangsjahr.
  - Bauwerke und Denkmäler ohne Abriss bleiben bis heute sichtbar (`bis` fehlt).
- **Genauigkeit** aus `wikibase:timePrecision`: taggenau … auf das Jahrtausend genau. Ungenauer als ein Jahr gilt als unsicher.
- Schwanken die Angaben derselben Art um Jahre (zwei Gründungsjahre), nennt die Infokarte die Spanne, und das Objekt gilt als unsicher.
- **Jahreszählung:** Die Abfragedienste liefern XSD 1.1, also astronomisch (44 v. Chr. = −0043). ChronoGlobe zählt historisch (−44). `astro()`/`histJahr()` rechnen um; ein Jahr 0 gibt es nicht.
- **Epoche** wie die Abschnitte der Zeitleiste: Frühe Hochkulturen (bis 301 v. Chr.), Antike (300 v. Chr.–479), Mittelalter (480–1452), Frühe Neuzeit (1453–1849), Moderne (ab 1850).

**Räumlich**

- Eigene Koordinate (Wikidata P625, FactGrid P48).
- Hat ein Ereignis keine eigene Koordinate, nimmt der Zweig „über den Ort“ die Koordinate seiner Ortsangabe (P276). Das ist bei Kriegen oft der Mittelpunkt eines Landes oder Reiches (Dreißigjähriger Krieg → Heiliges Römisches Reich). Solche Objekte gelten immer als unsicher.
- Dazu kommt das heutige Land (P17).
- **Gebiet mit Umriss** (`raum.art = "flaeche"`): Abgefragt wird im umschließenden Rechteck (wie beim Rechteck), danach zählt nur, was innerhalb des Umrisses liegt (Löcher und mehrteilige Gebiete berücksichtigt). Der Rest steht im Bericht unter `verworfen.raum`.
- Nach der Abfrage wird Raum und Zeit noch einmal genau geprüft (Kreis über die Großkreisentfernung). Was durchfällt, steht im Bericht unter `verworfen`.

**Zusammenführen:** Treffer aus Wikidata und FactGrid mit gleichem Namen, höchstens 5 km Abstand und überlappender Zeit werden ein Objekt; Wikidata gilt, die FactGrid-ID steht im Beleg.

## Konfiguration (`chronoglobe-wissensgraph/1`)

```json
{
  "format": "chronoglobe-wissensgraph/1",
  "id": "jena-schlachten-1500-1900",
  "name": "Schlachten und Kriege um Jena (1500–1900)",
  "zeit": { "von": 1500, "bis": 1900 },
  "raum": { "art": "kreis", "zentrum": [11.586, 50.927], "radius_km": 50 },
  "kategorien": ["schlachten", "kriege", "ereignisse"],
  "quellen": ["wikidata", "factgrid"],
  "hoechstens": 200,
  "ueber_ort": true,
  "nur_mit_artikel": false,
  "strategie": "auto",
  "sprache": "de"
}
```

- `raum`:
  - `{ "art": "rechteck", "box": [west, süd, ost, nord] }` (über die Datumsgrenze: west > ost),
  - `{ "art": "kreis", "zentrum": [lng, lat], "radius_km": … }`,
  - `{ "art": "flaeche", "name": "…", "geometrie": GeoJSON-Polygon oder -MultiPolygon, "osm": "relation/…", "wikidata": "Q…" }`:
    - kommt in der Regel aus der Ortssuche;
    - `box` wird aus dem Umriss berechnet, Koordinaten auf 4 Nachkommastellen gerundet;
    - höchstens 20 000 Punkte, nicht über die Datumsgrenze;
  - `{ "art": "welt" }`.
- `hoechstens` gilt je Quelle und Kategorie. Die Abfrage nimmt die bekanntesten Treffer (Zahl der Wikipedia-Sprachversionen).
- Beispiele: `tools/wissensgraph_beispiele/`.

### Kategorien

| id | Wikidata-Klassen (P31/P279*) | FactGrid (Typbezeichnung P2) |
|---|---|---|
| `schlachten` | Schlacht Q178561, Belagerung Q188055 | schlacht, battle, belagerung, gefecht … |
| `kriege` | Krieg Q198 | krieg, war, feldzug, fehde |
| `ereignisse` | Aufstand Q124734, Revolution Q10931, Massaker Q3199915, historisches Ereignis Q13418847, völkerrechtlicher Vertrag Q131569 | aufstand, revolution, vertrag, reichstag, konzil … |
| `denkmaeler` | Denkmal Q4989906, Gedenkstätte Q5003624 | denkmal, monument, memorial … |
| `bauwerke` | Burg Q23413, Palast Q16560, Kirchengebäude Q16970, Kloster Q44613, Moschee Q32815, Synagoge Q34627, Tempel Q44539, Befestigung Q57821 | burg, schloss, kirche, kloster, festung, turm … |
| `fundstaetten` (aus) | Archäologische Stätte Q839954 | fundstelle, archäolog, ausgrabung … |
| `gebaeude` (aus) | Gebäude Q41176 – sehr viele Treffer, nur für kleine Räume | gebäude, building, haus … |

Die Wikidata-Bezeichnungen der Klassen wurden am 16.12.2026 per Abfrage geprüft.

## Abfragen

Zweistufig, weil eine einzige große Abfrage beim Dienst zu langsam wird:

1. **Auswahl** je Quelle, Kategorie und Zweig:
   - liefert nur ID, Koordinate, Ort und Bekanntheit;
   - Zeitfilter auf Beginn ≤ `bis` und (kein Ende oder Ende ≥ `von`);
   - mit `hint:Query hint:optimizer "None"`, damit Blazegraph die Muster in der geschriebenen Reihenfolge ausführt. Ohne den Hinweis bricht „Klasse zuerst“ mit Speicherüberlauf ab (geprüft).
2. **Details** für die gefundenen IDs (in Paketen zu 150): Bezeichnung, Beschreibung, alle Datumsangaben mit Genauigkeit, Typen, Land, Wikipedia-Artikel.

**Suchweise** (`strategie`, Standard `auto`):

- bis 30 000 km² zuerst räumlich (`wikibase:around`/`wikibase:box`), dann Klasse prüfen;
- darüber und weltweit zuerst die Klasse (Unterklassen, dann Instanzen), dann Raumfilter (`geof:latitude`/`geof:longitude` bzw. `geof:distance`).

Gegen Wikidata geprüft am 16.12.2026:

- 50 km um Jena (Schlacht bei Jena und Auerstedt, Roßbach, Saalfeld …);
- Mittelmeerraum 500–100 v. Chr. (Thermopylen, Marathon, Cannae);
- Kriege über den Ort in Mitteleuropa 1618–1648;
- Bauwerke 15 km um Naumburg.

Diese Antworten liegen als Testdaten in `tests/wissensgraph/`.

**FactGrid:**

- Der Endpunkt `database.factgrid.de/sparql` steht seit 2026 hinter einer Sicherheitsprüfung der ThULB. Statt JSON kommt dann eine HTML-Seite.
- Die Pipeline meldet das als Fehler der einen Abfrage; alles andere läuft weiter.
- Abhilfe:
  1. Abfrage im FactGrid-Query-Service öffnen (Link im Ablauf bzw. `abfragen/LINKS.md`).
  2. Ergebnis als JSON herunterladen.
  3. Auf der Seite „Antwort einlesen“ bzw. `--import factgrid-alle-direkt=datei.json`.

  Die übrigen Antworten werden dabei nicht neu geholt.

## Ortssuche (Nominatim, OpenStreetMap)

Im Abschnitt „Raum“ ein Textfeld für Ort, Kreis, Region oder Postleitzahl (`ortsucheAnfrage`/`ortsucheAuswerten` in `js/wissensgraph.js`):

| Eingabe | Anfrage | Ergebnis |
|---|---|---|
| `06618` (fünf Ziffern) | strukturierte Suche `postalcode=…&countrycodes=de` | Umriss des PLZ-Gebiets, sonst Umkreis um den Mittelpunkt |
| `Burgenlandkreis`, `Thüringen`, `Naumburg` | Freitext `q=…` | Umriss (Polygon) mit OSM-ID und, falls vorhanden, Wikidata-ID |
| `50.93, 11.59` | keine | Umkreis 10 km |

- Treffer ohne Umriss (Punkt): Umkreis, Radius nach Art (Stadt 15 km, Dorf 4 km …). Linien (Flüsse): umschließendes Rechteck.
- Umrisse vereinfacht abgefragt (`polygon_threshold=0.002`, etwa 200 m).
- Nutzungsregeln von Nominatim:
  - nur auf Knopfdruck, keine Suche beim Tippen;
  - höchstens eine Anfrage pro Sekunde;
  - Antworten im `sessionStorage` zwischengespeichert (`cg.wissensgraph.orte`, letzte 30);
  - OpenStreetMap wird unter dem Suchfeld genannt.
- Stammt das Gebiet aus OpenStreetMap, nennt die Ebene es als Quelle (ODbL 1.0).
- Nicht live geprüft (aus der Entwicklungsumgebung nicht erreichbar). Getestet mit einer nachgebauten Antwort im Format `jsonv2` (`tests/wissensgraph/nominatim-beispiel.json`). Offen: ob Nominatim für jede deutsche PLZ einen Umriss liefert oder nur einen Punkt.

## Ort & Zeit prüfen (aus dem Globus)

Im Globus-Menü unter den Themenebenen (`#ortZeitSec` in `app.html`):

- Ort und Zeitraum eingeben. Der Zeitraum ist beim Aufklappen mit dem Jahr der Zeitleiste ±25 Jahre vorbelegt.
- „Prüfen“ öffnet `ort-und-zeit.html?ort=…&von=…&bis=…&start=1` in einem neuen Tab. Ohne Ort wird die Mitte der Ansicht als Umkreis übergeben (`zentrum=lng,lat&km=…`, Radius nach Zoomstufe).
- Die Seite „Ort & Zeit“ sucht den Ort, wählt den ersten Treffer und startet die Pipeline. Ein anderer Treffer lässt sich in der Liste wählen.
- Der Globus selbst fragt nichts an (Regel 6). Er legt keine Ebene an, bis man auf der Seite „Ort & Zeit“ „Auf dem Globus ansehen“ wählt.

## Live im Browser

`ort-und-zeit.html` (auch verlinkt im Editor und im Globus unter „Themenebenen“):

1. **Eingaben:**
   - Zeit und Raum: Vorlagen; Ortssuche; auf der Karte ein Rechteck aufziehen oder die Kreismitte setzen.
   - Themen, Quellen.
   - Starten.
2. **Ablauf:** je Abfrage Status, Treffer, Link zum Query-Service und bei Fehlern „Antwort einlesen“.
3. **Ergebnis:**
   - Punkte auf der Karte, Zeitleiste je Thema mit Epochenbändern, sortier- und filterbare Tabelle.
   - Kennzahlen: je Thema, je Epoche, unsicher, verworfen.
4. **Weiter:**
   - **Auf dem Globus ansehen:** `localStorage['cg.wissensgraph.vorschau']` → `app.html?modus=frei&vorschau=wissensgraph`, nur in diesem Browser.
   - Ebene, Tabelle (CSV), Bericht und Rohdaten herunterladen.
   - **Im Editor weiterbearbeiten:** als Beitrag „neue Ebene“, danach wie gewohnt per Pull Request.
   - **Code-Version:** der passende Befehl für `tools/wissensgraph.js`.

Datenschutz (Regel 6 in `docs/REGELN.md`):

- Nur diese Seite darf die Abfragedienste erreichen; `js/csp.js` erlaubt dort zusätzlich `query.wikidata.org`, `database.factgrid.de` und `nominatim.openstreetmap.org`.
- Abgefragt wird erst auf Knopfdruck; gesendet werden nur die Abfragen.
- Globus, Tafelbilder und Sessions laden weiterhin nichts von fremden Servern.

## Code-Version (lokale Kopie)

```sh
node tools/wissensgraph.js tools/wissensgraph_beispiele/jena-1500-1900.json
node tools/wissensgraph.js --zeit -500:-100 --raum vorlage:mittelmeer --kategorien schlachten,kriege --id antike-schlachten
node tools/wissensgraph.js --zeit 1500:1900 --raum flaeche:burgenlandkreis.geojson --id burgenlandkreis   # Gebiet aus einer GeoJSON-Datei
node tools/wissensgraph.js konfig.json --nur-abfragen                               # nur .rq-Dateien und Links
node tools/wissensgraph.js konfig.json --import factgrid-alle-direkt=antwort.json   # FactGrid von Hand
node tools/wissensgraph.js konfig.json --aus-roh ausgabe/wissensgraph/<id>/roh.json  # offline neu bauen
node tools/wissensgraph.js konfig.json --uebernehmen                                # nach data/ebenen/ übernehmen
```

Ergebnis in `ausgabe/wissensgraph/<id>/` (per `.gitignore` ausgeschlossen):

- `<id>.json` (Ebene), `bericht.json`, `objekte.csv`, `konfiguration.json`;
- `roh.json` (alle Antworten, für `--aus-roh`);
- `abfragen/*.rq` und `abfragen/LINKS.md`.

`--uebernehmen` schreibt die Ebene nach `data/ebenen/<id>.json` und trägt sie in `data/ebenen/index.json` ein. Danach von Hand:

- Den Eintrag `wissensgraph-wikidata-factgrid` in `data/sources.json` ergänzen (`local_files`, `used_by_layers`, `usage_status`, `stand`). Die Datei ist von Hand formatiert und wird deshalb nicht automatisch umgeschrieben.
- `python tools/version_setzen.py` und `node tools/check_beitraege.js` ausführen.
- Die Ebene inhaltlich prüfen (`docs/GRUNDREGELN.md`).

## Tests

- `node tests/wissensgraph.test.js`: Jahreszählung, Konfiguration, Suchweise, SPARQL-Bau, Auswertung der echten Antworten, v. Chr., „über den Ort“, Zusammenführen, Ebene nach `js/themen.js`, ganze Pipeline offline, HTML statt JSON; Gebiete (Punkt im Umriss, Löcher, Fläche, Abfrage über das Rechteck, Pipeline im Gebiet), Ortssuche (Anfrage, Auswertung).
- `python tests/test_wissensgraph_browser.py`: Seite mit nachgestellten Diensten.
  - Formular, Karte, Ablauf; FactGrid-Sicherheitsprüfung und Einlesen.
  - Downloads, Vorschau auf dem Globus, Übergabe an den Editor.
  - Ortssuche (Treffer, Umriss, Zwischenspeicher, PLZ), Lauf im Gebiet; „Ort & Zeit prüfen“ aus dem Globus.
  - CSP.
