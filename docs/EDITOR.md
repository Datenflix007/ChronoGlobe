# Editor und Themenebenen

Stand: 02.01.2027.

## Ziel

Nutzer:innen schlagen Änderungen und neue Ebenen vor, ohne Programmierkenntnisse und ohne eigenen Server:

1. **Editor** (`editor.html`, `js/editor.js`): Formular und Zeichenkarte.
2. **Beitrag** als JSON-Datei. Er wird im Browser als Entwurf gemerkt (`localStorage`).
3. **Einreichen mit einem Klick**, ohne GitHub-Konto, sobald die Annahmestelle eingerichtet ist (Abschnitt „Annahmestelle“). Dabei entstehen ein eigener Branch, ein Commit und ein Pull Request. Ohne Annahmestelle: **Pull Request** über GitHubs Seite „Neue Datei“ mit fertigem Inhalt. Wer keine Schreibrechte hat, bekommt von GitHub automatisch eine Kopie (Fork) und einen Pull Request angeboten. Zu große Beiträge lädt man als Datei herunter und unter `beitraege/` hoch.
4. **Prüfung:** Die CI prüft das Format (`node tools/check_beitraege.js`). Das Projektteam prüft den Inhalt nach `docs/GRUNDREGELN.md`.
5. **Übernahme:** Schülertexte und neue Ebenen stehen schon fertig im Pull Request und sind mit dem Merge übernommen. Alles andere setzt man von Hand um (siehe `beitraege/README.md`).

Datenschutz: Der Editor lädt nur Dateien dieses Projekts und fragt keine Namen ab. Gesendet wird erst auf Knopfdruck, an die Annahmestelle oder mit eigenem Konto an GitHub. Die Annahmestelle speichert nichts; Cloudflare verarbeitet wie jeder Server die IP-Adresse, auch für die Begrenzung auf drei Vorschläge je Minute. Vorschläge sind öffentlich sichtbar, darauf weisen die Formulare hin. Die Content-Security-Policy gilt auch für `editor.html`.

## Schülertexte bearbeiten (`lehrkraft.html`, `js/textedit.js`)

- „Text bearbeiten“ macht eine Fassung direkt auf der Seite beschreibbar. Belegziffern sind feste Marken; fehlt eine, erscheint ein Hinweis. Die Wortzahl wird mit der Vorgabe des Niveaus verglichen.
- Unten sammelt eine Leiste alle Änderungen. „Ansehen und einreichen“ zeigt Gestrichenes und Neues und fragt nur, ob sich auch der Inhalt geändert hat und was besser wird. Ein Beleg ist nur bei inhaltlichen Änderungen nötig.
- Der Entwurf bleibt im `localStorage`, bis er eingereicht oder verworfen ist.
- Glossar, Aufträge und Quellenauszüge lassen sich hier noch nicht bearbeiten.

## Annahmestelle: Vorschläge ohne GitHub-Konto

Gleiches Muster wie beim AlltagsLabor:

Seite → `serverless/beitrag-worker.mjs` (Cloudflare Worker, prüft mit `js/themen.js`) → `.github/workflows/beitrag.yml` → `tools/beitrag_uebernehmen.py` → Branch `beitrag/<nummer>`, Commit, Pull Request nach `main`.

Nach `main` kommt nichts von selbst. Ab 30 offenen Vorschlägen nimmt der Workflow keine weiteren an. Die Commits tragen wie alle im Projekt den Namen von Felix Staacke (`docs/KI_ATTRIBUTION.md`); den Pull Request legt das GitHub-Konto `github-actions` an.

### Einrichten (einmalig, erst wenn dieser Stand auf `main` ist)

1. **GitHub, Repository → Settings → Actions → General:** ganz unten „Allow GitHub Actions to create and approve pull requests“ anhaken und speichern.
2. **GitHub, eigenes Profil → Settings → Developer settings → Fine-grained tokens:** neues Token nur für das Repository `ChronoGlobe`, mit „Actions: Read and write“ und „Pull requests: Read-only“.
3. **Auf dem eigenen Rechner** im Ordner `serverless/`:

   ```
   npx wrangler deploy
   npx wrangler secret put GITHUB_TOKEN
   ```

   Beim zweiten Befehl das Token einfügen. Es gehört nur dorthin, nie in eine Datei oder einen Chat.
4. Die Adresse, die der erste Befehl ausgibt (`https://chronoglobe-beitrag.….workers.dev/`), in `js/csp.js` bei `BEITRAG` eintragen, `python tools/version_setzen.py` ausführen und veröffentlichen.

Läuft das Token ab, zeigt die Seite „Gerade nicht erreichbar“; die Entwürfe bleiben erhalten. Abschalten: `BEITRAG` wieder leeren.

### Vorschläge prüfen

- Jeder Pull Request zeigt alten und neuen Wortlaut, Begründung, Belege und Hinweise, etwa auf weggefallene Belege. „Merge“ nimmt ihn an, „Close“ lehnt ihn ab.
- Die Prüfungen von `pruefen.yml` starten bei diesen Pull Requests eventuell erst nach einem Klick auf „Approve workflows to run“.
- Mehrere angenommene Vorschläge können sich in `js/version.js` überschneiden. Dann den Branch mit `main` zusammenführen und `python tools/version_setzen.py` ausführen.

## Bedienung

- **Start:** vier Wege – Änderung vorschlagen, neue Themenebene zeichnen, mit KI aus einem Datensatz, Datei importieren. Die versteckte Seite `ort-und-zeit.html` (Ebenen aus Wikidata und FactGrid, `docs/WISSENSGRAPH.md`, nicht mehr verlinkt) übergibt ihr Ergebnis über „Im Editor weiterbearbeiten“ als Entwurf hierher. Links je Objekt (`url`, `link`) bleiben dabei erhalten.
- **Schrittanzeige** im Kopf (Art · Inhalt · Belege · Einreichen) und ein Status („3 offen“, „✓ bereit“).
- **Karte:**
  - Klick setzt Punkte (✎, Esc schaltet zwischen Zeichnen und Auswählen um).
  - Punkte des aktiven Objekts lassen sich ziehen; ein Rechtsklick löscht einen Punkt.
  - Im Auswahlmodus wählt ein Klick auf ein Objekt es aus.
  - Zoom, Einpassen, ganze Welt; Koordinaten unter dem Mauszeiger.
- **Zeitfilter:** zeigt die Reiche eines Jahres zur Orientierung und macht Objekte außerhalb ihres Zeitraums blass.
- **Objektliste:** Suche, Sortierung nach Zeit oder Name, Hinweis auf fehlende Angaben, Duplizieren, „Auf der Karte zeigen“, Länge/Breite für alle tauschen.
- **Rückgängig/Wiederholen:** Strg+Z, Strg+Y (bis zu 150 Schritte).
- **Import:** GeoJSON (Punkte, Linien, Flächen, auch Multi-Geometrien), CSV (Trenner `;` `,` Tab, Dezimalkomma, Spalten wie `name`, `lat`/`breite`, `lng`/`laenge`, `von`, `bis`, `beschreibung`, `beleg`) oder JSON-Listen.

## KI-Assistent (`js/ki.js`)

Für Datensätze, die man nicht von Hand zeichnen will (Fundortlisten, Tabellen aus Büchern, GeoJSON aus Forschungsprojekten):

1. **Prompt erstellen:** Datensatz einfügen oder laden, Ziel wählen (neue Ebene oder Änderung), optional Thema und Wünsche. Der Editor erzeugt einen Prompt mit Zielformat, Beispiel, den Grundregeln (nichts erfinden, Länge vor Breite, v. Chr. negativ, Umstrittenes kennzeichnen, echte Belege) und dem Datensatz.
2. **In eine KI der Wahl kopieren.** Der Editor sendet selbst nichts (Datenschutz, keine fremden Server).
3. **Antwort einfügen:** Der Editor findet das JSON auch zwischen Text oder in Codeblöcken, repariert Kommentare, Kommas und Anführungszeichen, wandelt Jahresangaben wie „um 3800 v. Chr.“ um, ergänzt ids, erkennt eindeutig vertauschte Koordinaten und nimmt auch reines GeoJSON oder eine bloße Ebene an.
4. **Anweisungen für den Editor** stehen im Feld `_editor` der Antwort und werden nicht eingereicht:

   ```js
   _editor: { karte: { zentrum: [lng, lat], zoom }, jahr, pruefen: ['…'], ausgelassen: ['…'] }
   ```

   Der Editor zoomt dorthin, stellt den Zeitfilter auf `jahr` und zeigt `pruefen` als Checkliste. Offene Prüfpunkte erscheinen im Status.
5. „In den Editor übernehmen“ ersetzt den Entwurf (Strg+Z macht es rückgängig); „Nur Objekte anhängen“ ergänzt die aktuelle Ebene, etwa wenn ein großer Datensatz in Teilen verarbeitet wird.

Die KI-Antwort ist ein Vorschlag wie jeder andere: Belege, Lagen und Jahre müssen von Menschen geprüft werden, bevor der Beitrag eingereicht wird.

## Was man vorschlagen kann

| Art | Bereiche | Ergebnis |
|---|---|---|
| Änderung | Gebiet, Ort oder Ereignis eines Reiches · Handelsroute, Handelsort, Gesandtschaft · Schülertext · Schriftrolle · Objekt einer Themenebene · Sonstiges | Beschreibung, optional neue Werte (Name, von, bis) und neue Geometrie. Die bisherige Geometrie ist grau gestrichelt. |
| Neue Themenebene | beliebiges Thema (Pyramiden, Klöster, Fundorte …) | Orte, Linien und Flächen mit Jahreszahlen, Beschreibung und Beleg |

Neue Ebenen lassen sich vor dem Einreichen auf dem Globus ansehen: „Auf dem Globus ansehen“ öffnet `app.html?modus=frei&vorschau=editor`. Die Vorschau kommt aus dem `localStorage` dieses Browsers, erscheint als „(Vorschau)“ und steht nicht im geteilten Zustand (Live-Sessions).

Aus dem Infofenster eines Themenobjekts führt „Korrektur vorschlagen“ direkt in den Editor (`editor.html?ziel=ebene:<ebene>:<objekt>`).

## Formate (`js/themen.js`)

Prüfregeln, Zeitfilter und PR-Link stehen in einem Modul, das Globus, Editor und CI gemeinsam nutzen.

### Themenebene (`data/ebenen/<id>.json`)

```js
{ format: 'chronoglobe-ebene/1', id, name, farbe: '#rrggbb', beschreibung, hinweis?,
  quellen: [{ zitat, url?, lizenz? }],                     // mindestens eine
  objekte: [{ id, typ: 'punkt' | 'linie' | 'flaeche', name, von, bis?, beschreibung?, beleg?, url?, link?, unsicher?,
              koordinaten }] }                              // punkt [lng, lat] · linie/flaeche [[lng, lat], …]
```

- Jahre als ganze Zahlen, v. Chr. negativ. Ohne `bis` bleibt ein Objekt bis zum Ende der Zeitleiste sichtbar (z. B. Bauwerke).
- `url` (nur `https://`) und `link` (Linktext): optionaler Verweis je Objekt, z. B. auf den Artikel einer Enzyklopädie. Die Infokarte zeigt ihn als Link; geladen wird dabei nichts.
- `unsicher: true` zeichnet Linien gestrichelt und zeigt einen Hinweis.
- Flächen erscheinen auf dem Globus als Umriss. Gefüllte Flächen wären ein nächster Schritt; sie bräuchten eine eigene Polygon-Ebene neben den Reichen.

Register `data/ebenen/index.json`:

```js
{ ebenen: [{ id, name, farbe, datei: 'data/ebenen/<id>.json', von, bis, kurz }] }
```

`von`/`bis` müssen zur Datei passen; die CI prüft das. Im Menü erscheint der Bereich „Themenebenen“. Tafelbilder zeigen ihn nur, wenn ihre `ebenen.verfuegbar` `themen` enthält (oder `alle` ist). Der Zustand steht in `getState().themen` (Regel 4).

### Beitrag (`beitraege/JJJJ-MM-TT-titel.json`)

```js
{ format: 'chronoglobe-beitrag/1', art: 'neue-ebene' | 'aenderung', titel, begruendung,
  belege: [{ zitat, url? }],                                // mindestens einer
  ebene?: Themenebene,                                      // bei 'neue-ebene'
  ziel?: { bereich, datei, id, name },                      // bei 'aenderung'
  vorschlag?: { text, felder?: { name?, von?, bis? }, geometrie?: { typ, koordinaten },
                sprachlich?: true,                          // nur Formulierung: kein Beleg nötig
                texte?: [{ text, niveau, alt, neu }] } }    // neuer Wortlaut von Schülertexten
```

## Einstellungen

- Annahmestelle: `BEITRAG` in `js/csp.js`.
- Ziel-Repository und Zweig für den Weg über GitHub: `REPO`, `ZWEIG` oben in `js/einreichen.js` (derzeit `Datenflix007/ChronoGlobe`, `main`).
- Längengrenze für den PR-Link: `URL_GRENZE` in `js/themen.js`.

## Tests

- `python tests/test_editor.py`: Startseite, Ebene anlegen, Kartenklick, Punkte ziehen, Rückgängig, KI-Assistent (Prompt, Antwort, `_editor`), CSV-Import, Prüfung, PR-Link, Vorschau auf dem Globus, Änderung an einem Reichsgebiet.
- `python tests/test_texte_bearbeiten.py`: Schülertext ändern, Vergleich, Einreichen, Fehlerfälle, Einflug der Startseite.
- `node tests/beitrag_worker.test.mjs`: Annahmestelle ohne Netz.
- `node tests/ki.test.js`: Prompt, Einlesen fehlerhafter KI-Antworten, GeoJSON- und CSV-Import.
- `node tools/check_beitraege.js`: alle Beiträge und übernommenen Ebenen.

## Nächste Schritte

- **Glossar, Aufträge und Quellenauszüge** auf der Schülertext-Seite bearbeiten.
- **Änderungen als Diff:** `vorschlag` direkt als Patch auf die Zieldatei, bei erzeugten Dateien auf die Eingabe des `build_*.py`.
- **„Korrektur vorschlagen“** auch in den Infofenstern von Reichen, Routen und Orten (bisher nur bei Themenobjekten).
- **Schriftrollen-Bausteine** im Editor bearbeiten (Format `docs/VIGNETTEN.md`), statt sie nur zu beschreiben.
- **Geometrie bearbeiten:** Punkte verschieben, Flächen aus vorhandenen Reichsgebieten übernehmen.
- **Gefüllte Flächen** auf dem Globus.
