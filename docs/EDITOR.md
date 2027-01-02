# Editor und Themenebenen

Stand: 02.01.2027.

## Ziel

Alle können Änderungen und neue Themen vorschlagen, ohne Programmierkenntnisse. Alles liegt auf **einer Seite**, `editor.html`, mit vier Ansichten:

1. **Start:** Änderung vorschlagen, neues Thema, mit KI aus Daten oder Atlas. Dazu die E-Mail-Adresse datenflix@mail.de für alles, was anders nicht geht.
2. **Was möchtest du ändern?** Ein Tafelbild oder etwas auf dem Globus bzw. im Material.
3. **Werkstatt mit Karte** (`js/editor.js`): Reiche und Grenzen, alle übrigen Bestände, neue Themenebenen.
4. **Tafelbild** (`js/tafelbild-editor.js`).

Ein Vorschlag ist eine JSON-Datei. Sie wird im Browser als Entwurf gemerkt (`localStorage`) und mit einem Klick eingereicht (Abschnitt „Annahmestelle“) oder, solange die nicht eingerichtet ist, über GitHubs Seite „Neue Datei“ mit eigenem Konto. Die CI prüft das Format (`node tools/check_beitraege.js`), das Projektteam den Inhalt (`docs/GRUNDREGELN.md`). Tafelbilder, Schülertexte und neue Ebenen sind mit dem Merge übernommen. Alles andere setzt man von Hand um (`beitraege/README.md`).

Datenschutz: Der Editor lädt nur Dateien dieses Projekts und fragt keine Namen ab. Gesendet wird erst auf Knopfdruck. Die Annahmestelle speichert nichts; Cloudflare verarbeitet wie jeder Server die IP-Adresse, auch für die Begrenzung auf drei Vorschläge je Minute. Vorschläge sind öffentlich sichtbar, darauf weisen die Formulare hin.

## Was man ändern kann (`js/bestand.js`)

Die Bereiche und ihre Namen stehen in `GRUPPEN` in `js/themen.js`, Dateien und Listen in `js/bestand.js`. Geladen wird ein Bestand erst, wenn jemand ihn öffnet. **Neuer Datensatz im Projekt:** in beiden Dateien einen Eintrag ergänzen, dann kann man auch dazu Vorschläge machen.

## Reiche und ihre Grenzen über die Zeit

- Reich wählen, Jahr mit dem Regler oder von Änderung zu Änderung einstellen (goldene Striche), Gebiet auf der Karte anklicken. Enthalten sind alle fünf Reichsdateien.
- **Grenze verschieben:** Die bisherige Grenze erscheint ausgedünnt auf höchstens 70 Punkte. Punkte ziehen, mit einem Klick in die Grenze einfügen, mit Rechtsklick löschen. Bei mehrteiligen Gebieten gilt das für den angeklickten Teil. Soll die Grenze nur zeitweise anders verlaufen, grenzt man die Jahre ein.
- **Name oder Jahre ändern**, **Gehört nicht dazu**, **Fehlendes Gebiet einzeichnen**. Ein Vorschlag kann beliebig viele davon enthalten.
- Der Pull Request enthält eine Tabelle der Änderungen und eine `.geojson`-Datei, die GitHub als Karte zeigt.
- Umsetzen: Viele Gebiete entstehen aus `build_*.py`. Die Änderung gehört dann in die Eingabe des Skripts, sonst ist sie beim nächsten Lauf weg.

## Tafelbilder (`js/tafelbild-editor.js`, `js/textfeld.js`)

Tafelbilder ansehen, bearbeiten und neu anlegen, mit ihren Schülertexten. Direkt: `editor.html?tafelbild=<id>&text=<id>` oder `editor.html?neu`.

- **Vorschau:** der echte Globus in einem Rahmen (`app.html?tafelbild=<id>&vorschau=tafelbild`). `js/tafelbild.js` liest den Entwurf aus dem `localStorage`. Sie aktualisiert sich beim Wechsel des Reiters und über „Aktualisieren“.
- **Stationen** (`fokuspunkte`) entstehen aus der aktuellen Ansicht der Vorschau. Niemand muss Koordinaten eingeben.
- **Schülertexte** gehören zum Tafelbild (`schuelertexte`: Liste von ids) und stehen im Globus im Menü unter „Schülertexte“. Man kann vorhandene Texte einbauen, ändern oder neue schreiben (Niveaus A, B, C, Belege, Worterklärungen, Arbeitsaufträge). Steht ein Text in mehreren Tafelbildern, weist der Editor darauf hin.
- **Belege:** Belegziffern sind feste Marken im Text. Neue Belege sind freier Text (`fussnoten: [{ n, frei }]`); `tools/check_zitate.py` meldet sie als von Hand zu prüfen.
- **Einreichen:** zeigt alle Änderungen, bei Texten mit Vergleich. Gesendet werden nur geänderte Felder mit altem und neuem Wert. Hat sich das Original inzwischen geändert, lehnt die Übernahme den Vorschlag ab, statt etwas zu überschreiben.
- **Neues Tafelbild:** Das Vorschaubild entsteht aus der Vorschau. Eigene Texte liegen in `tafelbilder/<id>/texte.json`.
- Noch nicht im Editor: Lehrerhinweise, Stundenablauf, Gruppenarbeit, Vignetten, Quellenauszüge und Kartenskizzen der Texte.

## Mit KI aus Daten oder Atlas (`js/ki.js`)

1. Wählen, was entstehen soll (Reich und Grenzen, Themenebene, Tafelbild, andere Änderung) und woraus (Atlasseite, Datensatz, Text).
2. Prompt kopieren, in eine aktuelle KI einfügen und dort die Datei, das Foto oder das PDF anhängen. Der Prompt nennt Zielformat und Regeln. Für Reiche enthält er alle bisher gezeichneten Gebiete mit ids, für Karten eine Anleitung zum Einpassen über Passpunkte.
3. Die Antwort (JSON) einfügen oder als Datei laden. Hier kommen auch fertige GeoJSON- und CSV-Dateien ohne KI hinein.

Der Editor sendet nichts an eine KI. Er findet das JSON auch zwischen Text, repariert kleine Fehler, wandelt Jahresangaben wie „um 3800 v. Chr.“ um und erkennt vertauschte Koordinaten. Im Feld `_editor` stehen Anweisungen für den Editor, die nicht eingereicht werden: `{ karte: { zentrum, zoom }, jahr, pruefen: […], ausgelassen: […] }`. Die Prüfpunkte erscheinen als Checkliste.

Koordinaten aus einer Atlasseite sind Näherungen. Vor dem Einreichen auf der Karte prüfen, den Atlas als Beleg nennen und keine geschützte Karte eins zu eins übernehmen.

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

## Bedienung der Karte

- Die versteckte Seite `ort-und-zeit.html` (Ebenen aus Wikidata und FactGrid, `docs/WISSENSGRAPH.md`) übergibt ihr Ergebnis über „Im Editor weiterbearbeiten“ als Entwurf hierher. Links je Objekt (`url`, `link`) bleiben erhalten.
- **Schrittanzeige** im Kopf (Inhalt · Belege · Einreichen) und ein Status („3 offen“, „✓ bereit“).
- **Karte:**
  - Klick setzt Punkte (✎, Esc schaltet zwischen Zeichnen und Auswählen um).
  - Punkte des aktiven Objekts lassen sich ziehen; ein Rechtsklick löscht einen Punkt.
  - Im Auswahlmodus wählt ein Klick auf ein Objekt es aus.
  - Zoom, Einpassen, ganze Welt; Koordinaten unter dem Mauszeiger.
- **Zeitfilter:** zeigt die Reiche eines Jahres zur Orientierung und macht Objekte außerhalb ihres Zeitraums blass.
- **Objektliste:** Suche, Sortierung nach Zeit oder Name, Hinweis auf fehlende Angaben, Duplizieren, „Auf der Karte zeigen“, Länge/Breite für alle tauschen.
- **Rückgängig/Wiederholen:** Strg+Z, Strg+Y (bis zu 150 Schritte).
- **Import:** GeoJSON (Punkte, Linien, Flächen, auch Multi-Geometrien), CSV (Trenner `;` `,` Tab, Dezimalkomma, Spalten wie `name`, `lat`/`breite`, `lng`/`laenge`, `von`, `bis`, `beschreibung`, `beleg`) oder JSON-Listen.

## Neue Themenebenen ansehen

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
                gebiete?: [{ aktion: 'grenze' | 'jahre' | 'entfernen' | 'neu', id?, datei?, name, von, bis, bisher?, teil?, ring?, beleg? }] } }
```

Für Tafelbilder (`art: 'tafelbild'`) steht das Format oben in `js/themen.js`.

## Einstellungen

- Annahmestelle: `BEITRAG` in `js/csp.js`.
- Ziel-Repository und Zweig für den Weg über GitHub: `REPO`, `ZWEIG` oben in `js/einreichen.js` (derzeit `Datenflix007/ChronoGlobe`, `main`).
- Längengrenze für den PR-Link: `URL_GRENZE` in `js/themen.js`.

## Tests

- `python tests/test_editor.py`: Startseite, Ebene anlegen, Kartenklick, Punkte ziehen, Rückgängig, KI-Assistent (Prompt, Antwort, `_editor`), CSV-Import, Prüfung, PR-Link, Vorschau auf dem Globus, Änderung an einem Reichsgebiet.
- `python tests/test_tafelbild_editor.py`: Tafelbild und Texte ändern, neues Tafelbild, Vorschau, Einreichen und Übernahme in einer Kopie, Einflug der Startseite.
- `node tests/beitrag_worker.test.mjs`: Annahmestelle ohne Netz.
- `node tests/ki.test.js`: Prompt, Einlesen fehlerhafter KI-Antworten, GeoJSON- und CSV-Import.
- `node tools/check_beitraege.js`: alle Beiträge und übernommenen Ebenen.

## Nächste Schritte

- **Lehrerhinweise und Quellenauszüge** im Tafelbild-Editor bearbeiten.
- **Grenzen automatisch übernehmen:** `gebiete` als Patch auf die Reichsdateien bzw. die Eingabe der `build_*.py`.
- **„Korrektur vorschlagen“** auch in den Infofenstern von Reichen, Routen und Orten (bisher nur bei Themenobjekten).
- **Schriftrollen-Bausteine** im Editor bearbeiten (Format `docs/VIGNETTEN.md`), statt sie nur zu beschreiben.
- **Gefüllte Flächen** auf dem Globus.
