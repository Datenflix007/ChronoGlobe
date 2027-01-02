# Architektur von ChronoGlobe

## Seiten und Modi

| Adresse | Inhalt |
|---|---|
| `index.html` | Startseite: Freies Nutzen · Session erstellen · Session beitreten · Materialien mit Suche und Lehrplanfilter (`docs/LEHRPLAN.md`) · Bekannte Welt (nur Weltbilder ohne eigenes Tafelbild). Kopf-Globus `js/landing-globus.js`: Zeitreise beim Drehen – das Jahr folgt stetig dem Längengrad der Blickmitte (Stützpunkte `ZEIT`, 117 bis 1914 von Eurasien bis zum Atlantik, zuletzt die Kolonialisierung mit `data/kolonialreiche.json`, dann „Heute“ mit Neon-Staaten, Seekabeln, Flugzeugen, Schiffen, Raketenstarts und Satelliten); Reichsflächen blenden weich ein und aus (`ziele`, `blenden`); Völkerwanderung als fließende Wege (`data/reiche.json` → `wanderungen`); islamische Expansion: jede Phase des Kalifats mit einem von Mekka aus wachsenden Kreis beschnitten (`mekkaRadius`, `kreisSchnitt`); ab 1453 Kolonialreiche und Staaten der Neuzeit (`data/neuzeit_staaten.json`), 1914–1991 langsamer („tempo“), damit sich die heutige Staatenwelt sichtbar aufbaut; Daten werden erst kurz vor ihrer Zeit geladen (`lade`, `bereit`), Geschwindigkeit `DREHUNG`. Bisherige Darstellung (Rom und Han 117) über `DARSTELLUNG = 'klassisch'` am Anfang der Datei oder `index.html?globus=klassisch`; `window.__landingGlobus` für Tests |
| `quellen.html`, `anleitung.html` | Datengrundlage und Methodik; Hinweise für Lehrkräfte. Helle Textseiten mit `css/grund.css` und `css/quellen.css`; kritische Anmerkungen mit `.kritisch`. Anleitungsvideo: Adresse in `anleitung.html` bei `#video` eintragen |
| `index.html?code=XXXXXX` | Link aus dem QR-Code; leitet sofort zum Beitritt weiter |
| `app.html?modus=frei` | Freies Nutzen „Menschheitsgeschichte“: Kern mit vollem Menü, ohne Lehrerhinweise und Tafelbild-Vignetten |
| `app.html?tafelbild=<id>` | ein Tafelbild aus `tafelbilder/<id>/` |
| `app.html?session=<CODE>&rolle=lehrer` | Live-Session, Lehreransicht mit Lehrermenü |
| `app.html?session=<CODE>&rolle=schueler` | Live-Session, Schüleransicht ohne Menü |
| `…&sync=lokal` | Session über den lokalen Übertragungsweg (BroadcastChannel); nur für Tests |
| `app.html?tafelbild=<id>\|modus=frei&praesentation=<kanal>` | Präsentationsfenster für einen zweiten Bildschirm; folgt dem Steuerfenster im selben Browser (siehe „Präsentationsfenster“) |
| `…&vignetten=demo` | Vorschau aller Vignetten-Bausteine (`data/vignetten_demo.json`) |

Ladereihenfolge in `app.html`:

```
vendor (globe.gl, d3) → texte.js → vignetten.js → strassenzeit.js → netze.js
→ session.js   stellt CGSession bereit; lädt Supabase nur in Session-Seiten nach
→ tafelbild.js bestimmt Modus und Tafelbild; CG.bereit, CG.daten
→ app.js       Engine: wartet auf CG.bereit, lädt Kern- und Tafelbild-Daten, startet
```

Wenn alles steht, löst `app.js` das Ereignis `chronoglobe:bereit` aus. Darauf startet `session.js` die Lehrer- bzw. Schüleransicht.

## Kern und Tafelbild

- **Kern:** Engine und alle Daten in `data/`.
- **Tafelbild:** `tafelbilder/<id>/tafelbild.json` legt Folgendes fest (Format: `docs/TAFELBILD_ERSTELLEN.md`):
  - Titel, Zeitraum und Startansicht,
  - verfügbare und anfangs aktive Reiche und Ebenen,
  - Fokuspunkte und Lehrerhinweise,
  - Daten-Overlays.
- **Daten-Overlays:** `CG.daten(schluessel, kernUrl)` lädt die Kerndatei. Ist für den Schlüssel eine Tafelbild-Datei angegeben, gilt:
  - `"art": "ersetzen"`: die Tafelbild-Datei statt der Kerndatei.
  - `"art": "ergaenzen"`: Objekte werden rekursiv gemischt, Listen angehängt; ein Eintrag mit gleicher `id` ersetzt den Kerneintrag.
- **Freier Modus:** ein eingebautes Tafelbild ohne `id` (`FREI` in `js/tafelbild.js`).
- **Hauptreiche:** Rom und Han werden nur hervorgehoben, wenn das Tafelbild `hauptreiche` setzt („Rom – Zentrum der Welt?“, „Aufbruch aus Europa?“). Dann gibt es oben im Menü eigene Schalter, breite Spuren, große Infokarten und beim Start Linien vom Menü zum Reich (`hauptreicheSetzen`, `HAUPT_MARKIERT` in `js/app.js`). Sonst, auch im freien Modus, setzt `hauptreicheSetzen` `meta.haupt` auf `false`: Rom und Han sind gewöhnliche Chips unter „Reiche und Kulturen“.
- **Relevanter Ausschnitt:** Ein Tafelbild lädt nur Reiche, deren Lebenszeit in seinen `zeitraum` fällt (`reicheFiltern` in `js/app.js`).
  - Frühe Hochkulturen (`data/fruehe_reiche.json`, `meta.frueh`) kommen nur dazu, wenn der Zeitraum vor 300 v. Chr. beginnt oder das Tafelbild sie in `reiche.verfuegbar` ausdrücklich nennt.
  - Der freie Modus lädt alles.
  - Kolonialreiche (`data/kolonialreiche.json`, `abschnitt: "neuzeit"`, `meta.neuzeit`, Menüabschnitt „Kolonialreiche“): angedeutet nach heutigen Staatsgrenzen, erzeugt mit `build_kolonialreiche.py`. Im freien Modus von Anfang an eingeschaltet; Tafelbilder sehen sie nur, wenn ihr Zeitraum in die Kolonialzeit reicht.
  - Staaten und Großreiche nach 1453 (`data/neuzeit_reiche.json`, ebenfalls `abschnitt: "neuzeit"`, gleicher Menüabschnitt „Neuzeit“): erzeugt mit `build_neuzeit_staaten.py`. `reicheErgaenzen` legt für ein Reich, das es schon gibt (Osmanen, HRR, Mamluken, Britische Krone), keinen zweiten Eintrag an, sondern verlängert nur `von`/`bis`; so läuft die Spur über 1453 weiter. `bis: 9999` heißt „bis heute“ (`fmtYear` zeigt „heute“).
  - Bündnisse in der Nahansicht (`data/buende.json`, `build_buende.py`): `zoomPruefen` setzt ab der Zoomstufe der Provinzorte `GLIED.an`; `visiblePolys` ersetzt dann eine Bundesfläche (über `flaeche` = ihre id) durch ihre Glieder. Kein eigener Schalter im Zustand: Die Kamera steht schon in `getState`, Live-Sessions und Präsentationsfenster folgen also.
- **Infoband (Infokarten rechts):** nur im freien Modus. Tafelbilder blenden es aus (`tafelbildAnwenden` setzt `ohne-infoband`), außer `tafelbild.json` setzt `"infokarten": true`. In Live-Sessions zu einem solchen Tafelbild entfällt dann auch der Schalter „Infokarten“ unter „Schüleransicht anpassen“.
- **Sprachen:** `js/sprache.js`; neben den Schlüsseln in `data/sprache.json` übersetzt ein Wörterbuch (`data/sprache/<sprache>.json`, `tafelbilder/<id>/sprache.<sprache>.json`) alle Texte im DOM, ohne dass die Engine angepasst werden muss. Siehe `docs/SPRACHEN.md`.
- **Zeitleiste:** Abschnitte stehen als Liste in `SEGS` (`js/app.js`). Ein Abschnitt kann mehrere lineare Teile mit eigenem Maßstab haben (`teile`).
  - **Leitbild:** Der freie Modus soll einmal die ganze Menschheitsgeschichte von der Urzeit bis heute zeigen; Tafelbilder zeigen nur ihren Zeitraum.
  - Abschnitte heute: Antike (im freien Modus mit frühen Hochkulturen, Archaik/Klassik und Mittelalter als Teile), Spätmittelalter (1400–1453, Zheng He), Frühe Neuzeit (1453–1850), Moderne (1850–heute). Ein neuer Abschnitt ist ein weiterer Eintrag mit `von`, `bis`, `gewicht` (Breite), Maßstab (`tick`, `major`, `alt`), `takt`, `start`, `blick` und Beschriftung.
  - `ep` ist die Darstellungsart: `antike` (Reiche und antike Sonderebenen wie Limes, Völkerwanderung, ORBIS), `ming` (Fahrten des Zheng He), `neuzeit` und `moderne` (Reiche-Darstellung ohne antike Sonderebenen; `leer` ist der Hinweis im Infoband, solange es keine Reichsdaten gibt).
  - Freier Modus: alle Abschnitte lückenlos, verteilt nach `gewicht` (`anordnen`). Tafelbild: nur Abschnitte, die sich mit `zeitraum` überschneiden; zwischen nicht anschließenden Abschnitten liegt ein Zeitsprung (`zeitspruenge`, `normYear`).
  - Beispiel: Die frühen Hochkulturen sind ein Vorlauf des ersten Abschnitts; `zeitleisteEinrichten` legt ihn nur an, wenn solche Reiche geladen sind.
  - `pct`/`yearAt` rechnen über alle Teile; zwischen nicht anschließenden Teilen liegt ein Zeitsprung.
  - Freies Erkunden ohne Tafelbild-Zeitraum: `mittelalterEinrichten` füllt die Lücke 480–1400 mit dem Teil „Mittelalter“
    (für die Handels- und Verkehrsnetze, `docs/HANDELSNETZE.md`). Tafelbilder mit `zeitraum` behalten den Zeitsprung.

## Zentraler Zustand (`js/app.js`)

Der gesamte sichtbare Zustand ist ein serialisierbares Objekt:

```js
{ v: 1, tafelbild: 'rom-zentrum-der-welt',
  jahr: 117, ansicht: 'sat' | 'schem',
  kamera: { lat, lng, alt }, drehen: true,
  reiche: { rom: true, han: true, parth: false, … },
  globus: { orte, schlachten, vw },
  handel: { on, land, see, waren, gesandt, karawanen, strassen, schiff },
  strassen: { ehemals, animieren },
  zh: { on, fahrten: { 1: true, … 7: true }, bilder },
  netze: { petra_gaza, tang, viatariq, thurayya, mongolen },   // Handels- und Verkehrsnetze (data/netze/index.json)
  niveau: 'A' | 'B' | 'C',
  fenster: {
    rolle: null | { reich, reiter: 'vig' | 'karte', vignette: 'liste' | <Nummer> },
    info:  null | { art: 'route'|'ort'|'kontakt'|'zh'|'zhhafen'|'zhhintergrund'|'orbis'|'strasse'|'strassen', id }
                | { art: 'netzlinie'|'netzort', netz, id } | { art: 'netzquellen' }
                | { art: 'text', id, zurueck: { art, id } | null },
    waren: null | 'handel' | 'zh',
    modal: null | 'hilfe' | 'lehrer',
    weltkarte: null | { id }   // Schriftrolle mit einer Originalkarte (Weltbilder)
  },
  zeichnung: [ { id, art: 'stift' | 'marker', fest, a, p: [lng, lat, lng, lat, …] }, … ],   // Leuchtstift der Lehrkraft
  weltbild: { id: null | 'plinius' | 'ebstorf', projektion, deckkraft }                        // data/weltbilder/
}
```

**Schnittstelle** (`window.ChronoGlobe`):

| Funktion | Zweck |
|---|---|
| `getState()` | aktueller Zustand (Kopie) |
| `setState(teil, opt)` | eigene Bedienung: ruft `applyState(teil, { quelle: 'lokal', … })` auf |
| `applyState(teil, opt)` | Teilzustand anwenden; `opt.quelle` ist `'lokal'`, `'lehrer'` oder `'tafelbild'`, `opt.dauer` die Dauer des Kameraflugs in ms |
| `abonnieren(fn)` | `fn(quelle)` nach jeder Änderung |
| `setzeRechte(fn)` | `fn(recht)` → `true`, wenn diese Bedienung gerade erlaubt ist (Schülerrechte) |

**Regeln:**
- Alle Menü-Handler, Tastenkürzel, der Zeitregler und die Fokus-Knöpfe laufen über `setState`.
- Interne Funktionen melden Änderungen selbst an die Abonnenten (`zustandGemeldet`): `setYear`, Fenster öffnen/schließen, Reiterwechsel, Vignettenwechsel.
- Kamerabewegungen durch Ziehen oder Zoomen melden sich nicht. Die Lehreransicht fragt `getState().kamera` deshalb im Takt der Senderate ab.
- Nicht Teil des Zustands, weil gerätebezogen:
  - Standort-Pin, eingeklapptes Menü, Infoband und Zeitleiste,
  - Antworten in Quizfragen.
- Regressionstest: `tests/test_regression.py`.
  - Spielt eine feste Klickfolge ab und vergleicht nach jedem Schritt Ebenen, Fenster, Schalter und Jahr mit `tests/regression_baseline.json`.
  - Der Ausgangszustand wurde vor dem Umbau mit dem alten Code aufgenommen.

## Live-Sessions (`js/session.js`, `sql/schema.sql`)

### Ablauf

1. **Session starten** (Startseite):
   - `create_session(tafelbild_id)` liefert Code, Lehrer-Token und Kanal.
   - Das Token speichert nur dieser Browser (`localStorage: chronoglobe.sessions`); in der Datenbank steht nur sein SHA-256-Hash.
   - Angezeigt werden Code, Link, QR-Code und Lehrer-Schlüssel.
2. **Lehreransicht** (`rolle=lehrer`):
   - `teacher_snapshot` prüft das Token. Fehlt es, wird der Lehrer-Schlüssel abgefragt.
   - Ein gespeicherter Zustand wird übernommen (Fortsetzen nach Reload).
   - Jede Änderung sendet die Lehreransicht gedrosselt per `teacher_update_state`. Die Datenbank speichert den Zustand und verteilt ihn über `realtime.send`.
   - Der Sendetakt richtet sich nach der Zahl der Geräte (`js/synctakt.js`, siehe „Mengen“). `SYNC_RATE` in `js/config.js` ist die Obergrenze (Standard 3 Updates/s).
3. **Schüleransicht** (`rolle=schueler`):
   - `get_session_public` liefert Zustand, Rechte und Kanal; Nachzügler und Reload bekommen so sofort den aktuellen Stand.
   - Danach Abo des privaten Kanals `cg:<kanal-uuid>` und eine leere Presence-Meldung für die Teilnehmerzahl.
4. **Rückfall:** Ohne Realtime-Verbindung fragt die Schüleransicht alle 3 s `get_session_public` ab. Neu verbunden wird automatisch. Eine Statusanzeige zeigt „live“, „verbinde …“ bzw. „Abfrage“.
5. **Ende:**
   - „Session sperren“: neue Beitritte werden abgewiesen (`is_open`); wer schon verbunden ist, bleibt.
   - „Session beenden“ sendet `beendet` und löscht sofort.
   - Vergessene Sessions löscht `cleanup_old_sessions` nach 30 Tagen (`sql/cron.sql`).

### Nachrichten im Kanal

| Ereignis | Inhalt | Wirkung bei Schüler:innen |
|---|---|---|
| `state` | Zustand, seq | folgen, soweit nicht selbst abgewichen |
| `fokus` | Zustand, seq | Kamera für alle, auch bei „selbst bedienen“ |
| `zurueck` | Zustand, seq | „Alle zurück zu meiner Ansicht“: alles wie bei der Lehrkraft |
| `rechte` | Rechte, `fenster_mitsenden`, `schueler_ui` | Rechte und freigegebene Bedienelemente sofort anwenden |
| `offen` | `is_open` | nur Information |
| `beendet` | – | Hinweis „Session beendet“, Kanal schließen |

### Rechte-Transport und Datenbankvertrag

Die vier Schülerrechte sind **kein Teil** des sichtbaren Zustands aus
`ChronoGlobe.getState()`. Sie werden getrennt gespeichert und übertragen.
Das ist wichtig: Ein Kameraflug, ein Jahreswechsel oder ein geöffnetes Fenster
gehört zum Zustand; die Frage, ob Schüler:innen diese Bedienung selbst auslösen
dürfen, gehört zum Rechtevertrag. Deshalb darf eine Änderung an den Rechten nie
über `teacher_update_state` „mitgeschickt“ werden.

Alle Änderungen an Rechten, „Fenster mitsenden“ und der konfigurierbaren
Schüleransicht laufen über genau eine RPC:

```text
teacher_update_rechte(
  p_code text,
  p_token text,
  p_rechte jsonb,
  p_fenster_mitsenden boolean,
  p_schueler_ui jsonb default null
)
```

Die ersten vier Parameter bilden den stabilen Kernvertrag. `p_rechte` ist
dabei immer ein vollständiges Objekt mit diesen vier Schlüsseln:
`zeit`, `globus`, `reiche` und `routen`, dazu optional `sprache`
(Schüler:innen dürfen die Sprache selbst wählen). Teilobjekte oder andere
Schlüssel lehnt `cg_rechte_ok` ab. Eine ältere Datenbank ohne `sprache`
lehnt den fünften Schlüssel ab; `js/session.js` speichert die Rechte dann
ohne ihn, bis `sql/schema.sql` erneut gelaufen ist. Das Lehrer-Token wird ausschließlich zur
Autorisierung verwendet; es ist nicht Bestandteil einer Kanalnachricht.

| Bedienung im Lehrermenü | Anfrage an `teacher_update_rechte` | Gespeicherte Daten | Wirkung bei Schüler:innen |
|---|---|---|---|
| Eine der vier Freigaben umstellen | die vier Kernparameter | `rechte` | `DARF(recht)`, Globus-Steuerung und die lokalen Abweichungen werden sofort angepasst |
| „Geöffnete Fenster mitsenden“ umstellen | die vier Kernparameter | `fenster_mitsenden` | künftige Fensterstände werden mitgesendet bzw. lokal belassen |
| Ein Schalter unter „Schüleransicht anpassen“ | vier Kernparameter plus `p_schueler_ui` | `schueler_ui` | die Klassen `cg-ui-*` und `DARF('ui:<teil>')` werden sofort neu gesetzt |
| Voreinstellung aus `tafelbild.json` übernehmen | wie Schüleransicht, mit vollständigem UI-Objekt | `schueler_ui` | Nachzügler und Reload sehen dieselbe Lehrervorgabe |

Die Datenbank aktualisiert `rechte`, `fenster_mitsenden` und bei vorhandenem
fünften Parameter `schueler_ui` in einem Schritt. Danach ruft sie
`realtime.send` mit dem Ereignis `rechte` auf. Dessen Nutzlast enthält
immer alle drei Werte. Fällt Realtime aus, liefern `get_session_public` und
`teacher_snapshot` dieselben Werte beim nächsten Abruf; ein Schülergerät
braucht deshalb keinen eigenen Sonderweg für Rechte.

#### Optionaler fünfter Parameter und Rückwärtskompatibilität

Die Schüleransicht wurde später als die vier Kernrechte ergänzt. Ältere
installierte Datenbanken kennen daher nur diese Signatur:

```text
teacher_update_rechte(p_code, p_token, p_rechte, p_fenster_mitsenden)
```

Der Browser sendet `p_schueler_ui` deshalb **nur**, wenn die
Schüleransicht selbst geändert oder eine Tafelbild-Voreinstellung erstmals
gespeichert wird. Bei Zeit, Globus, Reichen, Routen und „Fenster mitsenden“
bleibt der fünfte JSON-Parameter weg.

Das ist absichtlich kein zufälliger Fallback:

- Eine ältere Datenbank versteht die Vier-Parameter-Anfrage weiterhin.
- Die aktuelle Datenbank akzeptiert sie ebenfalls, weil
  `p_schueler_ui jsonb default null` definiert ist.
- In der aktuellen Funktion erhält `coalesce(p_schueler_ui, schueler_ui)`
  eine bereits gespeicherte Schüleransicht, wenn kein neuer UI-Wert geliefert
  wurde.
- Nur die Zusatzfunktion „Schüleransicht anpassen“ benötigt zwingend die
  aktuelle Fünf-Parameter-RPC und die Spalte `schueler_ui`.

Damit bleiben die vier didaktischen Kernfreigaben verfügbar, falls ein
Frontend bereits veröffentlicht wurde, die Datenbankmigration aber noch nicht
gelaufen ist. Diese Schutzschicht ersetzt die Migration nicht: Ohne aktuelles
Schema kann die zusätzliche Schüleransicht nicht zuverlässig gespeichert,
an Nachzügler weitergegeben oder nach einem Reload wiederhergestellt werden.

#### Migration, Veröffentlichung und Fehlersuche

Frontend und Datenbank bilden bei Live-Sessions eine gemeinsame Schnittstelle.
Ein Code-Deploy ist daher erst vollständig, wenn die zugehörige
`sql/schema.sql` im Supabase-Projekt gelaufen ist.

Die vollständige, idempotente `sql/schema.sql` erledigt für diesen Vertrag
alle nötigen Schritte:

1. Sie ergänzt die Spalte `schueler_ui`, falls sie noch fehlt.
2. Sie entfernt die alte Vier-Parameter-Funktion ausdrücklich, damit nicht
   zwei gleichnamige RPCs mit unterschiedlichem Verhalten bestehen.
3. Sie erstellt die Fünf-Parameter-Funktion mit dem optionalen Default neu.
4. Sie liefert `schueler_ui` in öffentlichen und Lehrer-Snapshots mit,
   sendet ihn im `rechte`-Ereignis und vergibt das Ausführungsrecht für die
   neue Signatur.
5. `notify pgrst, 'reload schema'` aktualisiert anschließend den
   PostgREST-Schemacache.

Empfohlene Reihenfolge für einen Release mit Session- oder Schemaänderung:

1. Quellcode und `sql/schema.sql` gemeinsam prüfen.
2. Die vollständige SQL-Datei im Supabase SQL Editor ausführen; sie darf
   wiederholt werden und erhält bestehene Sessions.
3. Nach Änderungen an `js/`, `css/`, `data/`, `vendor/`,
   Tafelbildern oder diesen Dokumenten `python tools/version_setzen.py`
   ausführen. GitHub Pages cached Dateien bis zu zehn Minuten; die
   Inhalts-Hashes verhindern eine Mischung aus altem Browser-Code und neuem
   Daten- oder Schemavertrag.
4. Frontend veröffentlichen und eine echte Lehrer-/Schüler-Session prüfen.

Ein Fehler `PGRST202`, dessen Text
`teacher_update_rechte` und `p_schueler_ui` nennt, bedeutet nicht, dass
ein Lehrer-Schlüssel falsch ist: PostgREST findet die Fünf-Parameter-Signatur
im Datenbankschema nicht. Dann die vollständige `sql/schema.sql` erneut
ausführen, statt nur im Browser neu zu laden oder einen API-Schlüssel zu
tauschen. Dagegen zeigt eine absichtlich mit falschem Lehrer-Token ausgelöste
`401`/`42501)-Antwort lediglich, dass die passende Funktion aufgelöst
wurde und die Autorisierung sie korrekt abweist; sie ist kein erfolgreicher
Schreibtest.

### Weltbilder (`WB` in `js/app.js`, `data/weltbilder/`, `build_weltbilder.py`)

- Ein Weltbild zeigt die Welt nach einem Autor (Plinius) oder einer Karte (Ebstorfer Weltkarte). Jeder Eintrag ist ein Datenpunkt an seiner wirklichen Lage; Farbe nach Art, Namen je nach Zoom (`stufe`). Ein Klick öffnet eine Infokarte (`fenster.info.art = 'weltbild'`). `mitte` (Ebstorf: Jerusalem) ist hervorgehoben.
- **Hülle:** Ein vorab entzerrtes Bild (gleichabständige Zylinderprojektion, Ausschnitt `projektion.bbox`) liegt als Kugelausschnitt knapp über dem Globus. Der Ausschnitt ist ein Klon des Globuskörpers mit eigener Geometrie, eigenem Material und eigener Textur; so wird three.js aus globe.gl mitbenutzt, ohne eine weitere Bibliothek zu laden.
  - Wichtig: Textur und Material neu anlegen, nicht `clone()` – eine geklonte Textur teilt ihre Bildquelle mit der Grundtextur des Globus.
  - `weltbild.projektion`: `true`/`false` oder `null` = Voreinstellung des Weltbilds (`projektion.standard`; Plinius an, Ebstorf aus).
- **Karten:** Liegt die Karte auf dem Globus, sitzen die Einträge dort, wo die Karte sie zeichnet (`karte`); eine gestrichelte Linie führt zur wirklichen Lage.
- **Schriftrolle:** `#wbOverlay` zeigt die Originalkarte als Kachelpyramide (`bild.kacheln`, `bild.stufen`): Je nach Zoom wird die passende Stufe nur für den sichtbaren Ausschnitt geladen, gröbere Stufen bleiben als Hintergrund. Rauten an den Einträgen (`bild`, Anteile von Breite und Höhe).
- **Vergleichsansicht** („Neben dem Globus“, `fenster.weltkarte.neben`): Karte links, Globus rechts (`html.wb-neben`). Ein Klick auf einen Punkt der Karte fliegt den Globus dorthin, ein Klick auf dem Globus zeigt die Stelle auf der Karte.
- Die Schriftrolle ist ein Fenster (`fenster.weltkarte`) und folgt bei Schüler:innen dem Recht „routen“.

### Leuchtstift der Lehrkraft

- Nur in der Lehreransicht: `session.js` ruft `ChronoGlobe.stift()` auf; die Leiste erscheint oben in der Mitte.
- Werkzeuge: dünner Stift, breiter durchscheinender Marker, Radierer (einzelne Striche). Ziehen zeichnet, das Mausrad zoomt weiter.
- Gezeichnetes ist zunächst **vorläufig**:
  - „Stehen lassen“ macht es zur festen Beschriftung (`fest: true`).
  - „Wegwischen“, Esc oder das Schließen des Stifts entfernen das Vorläufige.
  - „Alles löschen“ entfernt auch Feststehendes (mit Rückfrage).
- Die Striche liegen in Längen- und Breitengraden (2 Nachkommastellen) und drehen mit dem Globus; die Rückseite wird ausgeblendet. `a` ist der Kameraabstand beim Zeichnen; die Strichbreite wächst beim Heranzoomen mit.
- Die Zeichnung gehört zum Zustand (`zeichnung`) und gilt wie die Filter immer für alle, auch bei „selbst bedienen“. Höchstens 3000 Punkte, damit der Zustand unter der Grenze von 64 KB in `teacher_update_state` bleibt.
- Gezeichnet wird auf einer eigenen Fläche über dem Globus (`.stift-flaeche`, `STIFT` in `js/app.js`); solange der Stift an ist, nehmen Beschriftungen keine Klicks an.

### Präsentationsfenster (`js/praesentation.js`)

- **Zweck:** Die Lehrkraft zeigt auf dem Fernseher oder Smartboard (Bildschirm erweitern) ein Fenster ohne Menü; das Steuerfenster mit Menü bleibt auf dem Laptop. Funktioniert im freien Modus, im Tafelbild und in der Lehreransicht einer Session.
- **Öffnen:** Knopf „Präsentation“ oben rechts (nicht bei Schüler:innen). Er öffnet `app.html?tafelbild=<id>` bzw. `?modus=frei` mit `&praesentation=<kanal>`. Der Kanal steht im `sessionStorage` des Steuer-Tabs; nach einem Neuladen des Steuerfensters findet ein offenes Präsentationsfenster wieder Anschluss.
- **Übertragung:** nur lokal über `BroadcastChannel('cg.praes.<kanal>')` im selben Browser. Das Steuerfenster sendet seinen Zustand mit Zeitstempel bei jeder Änderung und vergleicht zusätzlich zwanzigmal je Sekunde (Kamerabewegungen melden sich nicht von selbst). Supabase ist nicht beteiligt: Das Präsentationsfenster hat keine Session, lädt kein Supabase und zählt nicht als Gerät.
- **Kamera ohne Ruckeln:** Das Präsentationsfenster startet nicht für jeden Stand einen eigenen Kameraflug (jeder neue Flug bräche den vorigen ab, der Globus wackelte). Es puffert die Stände mit Zeitstempel und interpoliert sie Bild für Bild mit kleiner Verzögerung. Die Verzögerung passt sich an (größter Abstand der letzten Stände + Übertragungszeit + Reserve, 100–400 ms) und wandert je Bild höchstens um 15 % der Bildzeit, damit die Anzeigezeit nie rückwärts läuft.
- **Leuchtstift am Smartboard:** Das Präsentationsfenster meldet nur die Zeichnung zurück (`zeichnung`). Das Steuerfenster übernimmt sie mit `setState` wie eine eigene Änderung; in einer Session erreicht sie so die Klasse. Während eines Strichs und kurz danach übernimmt das Präsentationsfenster keine fremde Zeichnung, damit der Strich nicht abbricht.
- **Sonst keine eigene Bedienung:** `setzeRechte` sperrt Zeitleiste, Schriftrollen und Infokarten; der Globus ist nicht drehbar. Alles kommt vom Steuerfenster.
- **Lehrerhinweise erscheinen nie:** Das Steuerfenster sendet `fenster.modal = 'lehrer'` nicht mit, das Präsentationsfenster verwirft es zusätzlich, und `#btnLehrer`/`#lmodal` sind dort ausgeblendet (`.cg-praes`).
- **Darstellung:** große Schrift, Vollbild-Knopf (Fullscreen API), Leuchtstift-Leiste senkrecht links mit großen Knöpfen. Reißt die Verbindung ab (Steuerfenster geschlossen), erscheint „Warte auf das Steuerfenster …“.
- **Test:** `python tests/test_praesentation.py` (zwei bzw. drei Fenster: freier Modus, Tafelbild, Session).

### Suche (`js/suche.js`, `sucheEinrichten` in `js/app.js`)

- Suchfeld in der Kopfzeile im freien Modus, in Tafelbildern und in der Lehreransicht. Schüler:innen haben keins (`.cg-schueler #suche`).
- Bedienung: `/` oder Strg+K setzt den Fokus, ↑/↓ wählen, Enter führt aus, Umschalt+Enter öffnet bei Reichen die Schriftrolle, Esc leert das Feld.
- Durchsucht werden Reiche, Orte (Reichsorte und Handelsorte; gleiche Orte mehrerer Reiche als ein Treffer), Ereignisse (Titel), Schlachten und die Historische Geographie mit antikem und heutigem Namen (`data/geographie.json`, wird beim ersten Fokus nachgeladen).
- Toleranz: Beide Seiten werden gefaltet (`Suche.falten`): ohne Akzente und Apostrophe, `c`→`k`, `ph`→`f`, `th`→`t`, `sch`→`sh`, `ae`→`a`, `ei`/`y`→`i`, Doppelbuchstaben einfach. So gilt Chang'an = Changan, Ktesiphon = Ctesiphon, Kuschan = Kushan. Mehrere Wörter passen auch gebeugt („Gelbe Turbane“); ab fünf Zeichen wird ein Tippfehler toleriert.
- Ein Treffer wirkt nur über `setState`: Kamera, Jahr (Ereignis/Schlacht immer, Reich/Ort nur, wenn das aktuelle Jahr nicht passt), betroffene Reiche und Ebenen, Fenster (Infokarte „Handelsort“, Schriftrolle). In der Live-Session sieht die Klasse das deshalb wie jede andere Bedienung der Lehrkraft; einen eigenen Sync-Weg gibt es nicht. Hinweise (Toast) und das Hervorheben der Infokarte bleiben lokal.
- Tafelbilder: Treffer außerhalb des Zeitraums erscheinen ausgegraut am Ende der Liste und lassen sich nicht ausführen. Dafür merkt sich `reicheFiltern` die herausgefilterten Reiche, Ereignisse, Orte und Schlachten (`DATA_AUSSEN`). Ebenen, die das Tafelbild nicht anbietet (`ebenen.verfuegbar`), schaltet die Suche nicht ein; sie fliegt dann nur hin.
- Tests: `node tests/suche.test.js`, `python tests/test_suche_browser.py`.

### Schülerrechte

| Recht | „Lehreransicht“ | „selbst bedienen“ |
|---|---|---|
| `zeit` (Zeitriegel) | Jahr folgt der Lehrkraft; Schieber, Abspielen, ±10 und Pfeiltasten gesperrt | eigenes Jahr; nach dem ersten Abweichen folgt das Jahr nicht mehr |
| `globus` (drehen/zoomen) | Kamera folgt, Steuerung aus | eigene Kamera nach dem ersten Ziehen; Fokus-Knöpfe gelten trotzdem |
| `reiche` (Schriftrolle) | nur die Schriftrolle der Lehrkraft | eigene Schriftrollen, nur lokal |
| `routen` (Routen, Orte, Gesandtschaften, Texte, Warenübersicht) | nur Fenster der Lehrkraft | eigene Fenster, nur lokal |

- Filter der Lehrkraft wirken für alle: Ansicht, Reiche, Ebenen, Handel, Straßen, Zheng He, Niveau, Weltbild, Leuchtstift-Zeichnung. Ausnahme: Filter, die die Lehrkraft unter „Schüleransicht anpassen“ freigeschaltet hat (siehe unten).
- Öffnet oder schließt die Lehrkraft ein Fenster und ist „Fenster mitsenden“ an, passiert das bei allen, auch bei „selbst bedienen“.
- Die Lehrerhinweise werden nie mitgesendet.
- Sobald Schüler:innen abweichen, erscheint „Zur Lehreransicht zurück“.
- Gibt die Lehrkraft etwas Neues frei (Sprache, Suche, Reiche-Liste, Ebenen, Zeitriegel, Globus), zeigt das Schülergerät
  einen kurzen Hinweis in der gewählten Sprache („Freigegeben: …“, Schlüssel `ui.frei*` in `data/sprache.json`) und hebt
  das Bedienelement einige Sekunden hervor (Klasse `cg-neu`). Auf dem Handy ist die Suche eine Lupe, die sich beim
  Antippen über die Kopfzeile öffnet; die Sprache ist die Weltkugel oben rechts.
- Lehnt die Datenbank eine Freigabe ab (Installation älter als die App, siehe `docs/SETUP.md`, Abschnitt 2), zeigt das
  Lehrermenü unter „Schülerrechte“ einen roten Hinweis und stellt die Schalter auf den tatsächlich gespeicherten Stand
  zurück (`lehrerWarnung`, `lehrerKontrollen` in `js/session.js`). Vorher ging das nur still in der Konsole verloren.
  Lokal nachstellen: `?sync=lokal&db=alt` (Test in `tests/test_sprache_browser.py`).
- Die vier Rechte sind unabhängig von der Sichtbarkeit des Schülermenüs. Ein
  ausgeblendetes Menü macht also weder den Zeitriegel noch den Globus
  bedienbar; maßgeblich bleibt allein der Wert in `rechte`.
- Umgekehrt ist `schueler_ui` keine fünfte Bedienfreigabe: Es steuert nur,
  welche lokalen Schalter sichtbar sind. Welche Aktion diese Schalter auslösen
  dürfen, entscheidet weiterhin `zeit`, `globus`, `reiche` oder `routen`.

**Umsetzung der Sperren:**
- `DARF(recht)` in `js/app.js` sperrt eigene Eingaben in `setYear`, `togglePlay`, `openMap`, allen Infokarten und der Warenübersicht.
- Zustände, die von der Lehrkraft kommen (`quelle: 'lehrer'`), sind davon ausgenommen.
- `DARF('ui:<teil>')` fragt die Schüleransicht ab (z. B. ob die Suche auf dem Schülergerät Reiche einblenden darf).

### Stundenablauf (`js/ablauf.js`)

Karte „Stundenablauf“ in der Lehreransicht und erster Reiter der Lehrerhinweise, wenn das Tafelbild ein Feld `ablauf` hat.

- **Kein eigener Weg zur Klasse:** Handgriffe rufen `CGSession.moderation` (`js/session.js`) und `L.gruppen.steuern` (`js/gruppen.js`) auf, also dieselben Funktionen wie die Knöpfe im Lehrermenü. Ansichten laufen über `setState`.
- **Nie bei Schüler:innen:** Uhr, Phase und Häkchen stehen bewusst nicht in `getState`. Schülergeräte und Präsentationsfenster bauen nichts auf. Der Stand liegt im `localStorage` unter `cg.ablauf.<Code oder Tafelbild-id>`.
- **Zwei Uhren:** Die Ablauf-Uhr sieht nur die Lehrkraft. Die Uhr auf den Schülergeräten ist weiterhin die der Unterrichtssteuerung.
- Tests: `node tests/ablauf.test.js`, `python tests/test_ablauf.py`.

### Schüleransicht anpassen (`schueler_ui`)

Im Lehrermenü legt die Lehrkraft fest, welche Bedienelemente die Schüler:innen sehen. Damit lässt sich die Schüleransicht auf den Unterrichtsbedarf zuschneiden.

| Teil | Standard | Wirkung, wenn eingeschaltet |
|---|---|---|
| `reiche` (Reiche-Liste) | aus | Menü mit der Reiche-Liste; eigene Auswahl wirkt nur lokal |
| `ebenen` (Ebenen-Schalter) | aus | Menü mit Globus-Ebenen, Handel & Austausch, Netzen und Themenebenen; wirkt nur lokal |
| `suche` | aus | Suchfeld; wirkt nur lokal und nur im Rahmen der Schülerrechte (Kamera nur mit „Globus“, Jahr nur mit „Zeitriegel“ auf „selbst bedienen“) |
| `spuren` (Spuren der Zeitleiste) | an | ausgeschaltet: Ereignisspuren und „Nachbarreiche“ ausgeblendet |
| `infokarten` (Infoband) | an | ausgeschaltet: Infoband rechts ausgeblendet |

- **Standard = bisheriges Verhalten:** kein Menü, keine Suche. „Standard (kein Menü)“ im Lehrermenü stellt das wieder her. Ansicht, Fokus-Knöpfe, „Automatisch drehen“ und „Mein Standort“ bleiben für Schüler:innen immer ausgeblendet.
- **Lokale Filter:** Ein Schülergerät mit freigeschalteter Reiche-Liste bzw. freigeschalteten Ebenen behält seine eigene Einstellung je Schalter, solange die Lehrkraft diesen Wert nicht neu setzt. Stellt die Lehrkraft denselben Schalter um, gilt ihr Wert wieder für alle (gleiches Muster wie bei den Fenstern). „Alle zurück zu meiner Ansicht“ und „Zur Lehreransicht zurück“ setzen alle lokalen Filter zurück. Wird ein Teil wieder abgeschaltet, folgen die Geräte sofort der Lehrkraft.
- **Speicherung und Übertragung:** Spalte `schueler_ui` (jsonb) neben
  `rechte`. Eine Änderung der Schüleransicht sendet ihr vollständiges Objekt
  als fünften, optionalen Parameter an `teacher_update_rechte`; bei allen
  vier Kernrechten bleibt der Parameter weg. Der SQL-Default `null` lässt
  den gespeicherten UI-Wert unverändert. Das Ereignis `rechte`,
  `get_session_public` und `teacher_snapshot` liefern ihn anschließend mit;
  Nachzügler und Reload bekommen so dieselbe Ansicht. `cg_schueler_ui_ok`
  lässt nur die fünf Schlüssel mit `true`/`false` zu. Der vollständige
  RPC-Vertrag und die Upgrade-Regeln stehen oben unter
  „Rechte-Transport und Datenbankvertrag“.
- **Voreinstellung pro Tafelbild:** `schueler_ui` in `tafelbild.json` (siehe `docs/TAFELBILD_ERSTELLEN.md`). Sie gilt, solange die Lehrkraft in dieser Session noch nichts verstellt hat.
- **Datenschutz unverändert:** Schülergeräte schreiben nichts in die Datenbank; ihre lokalen Filter verlassen das Gerät nicht.
- Umsetzung: `js/session.js` (Lehrermenü, `anwenden` mit `FILTER`), Klassen `cg-ui-*` auf `<html>` und die Regeln in `css/style.css`; Abschnitte des Menüs sind mit `ps-ansicht`, `ps-reiche` und `ps-ebenen` markiert.

### Sicherheitsmodell

- Im Browser steht nur der Publishable Key. `cg_sessions` ist für `anon` und `authenticated` gesperrt. Lesen und Schreiben laufen ausschließlich über `SECURITY DEFINER`-RPCs.
- Schreiben darf nur, wer das Lehrer-Token kennt (`cg_lehrer` vergleicht den Hash).
- **Realtime:**
  - Kanäle sind privat (`private: true`; im Dashboard „Allow public access“ aus).
  - Die RLS-Richtlinie auf `realtime.messages` erlaubt `select` (Broadcast und Presence) für Topics `cg:<kanal>` offener Sessions.
  - `insert` ist nur für Presence erlaubt. Eine Broadcast-Senderichtlinie gibt es nicht; Broadcasts entstehen nur in der Datenbank (`realtime.send` in den RPCs).
  - Damit kann kein Gerät, auch kein manipuliertes, falsche Zustände an die Klasse senden.
- **Kanalname:** `cg:` plus eine zufällige UUID. Er wird erst nach Eingabe des Codes bekannt.
- **Rückfall B:** Darf die Rolle `anon` einen privaten Kanal in einem Projekt nicht abonnieren, meldet sich das Gerät einmalig anonym an (Supabase „Anonymous Sign-ins“, ohne Name und E-Mail) und versucht es erneut. Klappt auch das nicht, bleibt die Abfrage per RPC. Siehe `docs/SETUP.md`.
- **Keine personenbezogenen Daten** außerhalb der Gruppenphase: Schüler-Geräte schreiben dann nichts in die Datenbank. Die Presence-Meldung ist ein leeres Objekt unter einem zufälligen Schlüssel; die Lehrkraft sieht nur die Zahl. Was die Gruppenphase speichert, steht im Abschnitt „Gruppenphase“.
- **Mengen (Sendetakt, `js/synctakt.js`):**
  - Supabase zählt jede Broadcast-Nachricht einmal beim Senden und einmal je empfangendem Gerät. Der Free-Plan erlaubt 100 Nachrichten/s (`REALTIME_GRENZE` in `js/config.js`), darüber werden Verbindungen getrennt. Ein Beitritt erreicht als Anwesenheitsmeldung ebenfalls alle Geräte.
  - Nachrichten je Update: 1 + Schülergeräte + 2 (Lehreransicht und ein mögliches zweites Lehrergerät).
  - Budget für laufende Updates: höchstens 60 Nachrichten/s und immer so viel weniger, dass ein Beitritt plus 10 Nachrichten Puffer unter der Grenze bleiben. Daraus folgt der Takt, höchstens `SYNC_RATE`, mindestens 0,5 Updates/s.
  - Zustandswechsel (Jahr, Reiche, Ebenen, Fenster, Leuchtstift) gehen mit vollem Takt raus, reine Kamerabewegungen mit halbem.
  - Steht „Globus drehen/zoomen“ auf „selbst bedienen“, werden reine Kamerabewegungen nicht gesendet. „Fokus für alle“, „Aktuelle Ansicht für alle“ und „Alle zurück“ gehen immer sofort raus.
  - Die Schülergeräte messen den Abstand der Updates und lassen die Kamera entsprechend lange gleiten.
  - Beispiele (Free-Plan, `SYNC_RATE` 3):

    | Schülergeräte | Updates/s | Kamera/s | Nachrichten/s (Dauerbetrieb) | mit einem Beitritt |
    |---|---|---|---|---|
    | 5 | 3,0 | 1,5 | 24 | 31 |
    | 20 | 2,6 | 1,3 | 60 | 82 |
    | 28 | 1,9 | 1,0 | 59 | 89 |
    | 45 | 0,9 | 0,5 | 42 | 89 |

  - Ab etwa 60 Geräten reicht der Free-Plan nicht mehr sicher; dann den Pro-Plan nehmen und `REALTIME_GRENZE` auf 500 setzen.
  - Den aktuellen Takt zeigt die Lehreransicht als Tooltip über „… Geräte verbunden“.
  - Monatskontingent (Free: 2 Mio. Nachrichten): Eine Doppelstunde mit 28 Geräten und viel Kamerabewegung braucht mit dem angepassten Takt grob 30 000–50 000 Nachrichten (vorher mit festen 3 Updates/s etwa doppelt so viel). Das Kontingent gilt für das ganze Supabase-Projekt, also für alle Lehrkräfte, die es nutzen.

### Gruppenphase (`js/gruppen.js`, `css/gruppen.css`)

Die Lehrkraft lässt Gruppen wählen und verteilt Reiche an die Gruppen; der Globus jedes Schülergeräts steht danach beim Reich der eigenen Gruppe.

**Daten.** Nicht Teil von `state` (der gehört der Lehreransicht und wird laufend überschrieben):

```js
// cg_sessions.gruppen, öffentlich; null = in dieser Session nie benutzt
{ phase: 'aus' | 'wahl' | 'geschlossen' | 'zugewiesen',
  rev: 7,   // steigt mit jeder Änderung; ältere Antworten werden verworfen
  lauf: 1,  // steigt mit jeder Bestätigung; ein neuer Wert startet das Karussell
  gruppen: [{ id, name, niveau: null | 'A' | 'B' | 'C', max: null | 6,
              regel?: { nicht: false, reiche: ['han'] },  // nicht: false = nur eines davon, true = keines davon
              frei?: ['zeit', 'routen', 'ui:ebenen'] }],   // Freigaben während der Gruppenarbeit
  pool: [{ reich: 'parth', jahr: 100, niveau, kamera: { lat, lng, alt, ref? }, routen: [{ id: 'mittel', von: 3, bis: 6 }] }],
  zuweisung: { <gruppen-id>: <reich> },
  plan?: { minuten: 20, autostart: true, jeVignette: 4, ebenen: { handel: { on: true }, … } },  // Ablauf der Arbeitsphase
  verankert: true, wechselFrei: false }
// cg_sessions.steuerung, öffentlich: Pause, Uhr, Nachrichten (js/unterricht.js, RPC teacher_steuerung)
{ pause: false,
  uhr?: { dauer: 1200, ende: <ms Serverzeit, solange sie läuft> | null, rest: <s, wenn sie steht>, angehalten?: true },  // angehalten = durch die Pause
  nachrichten: [{ id, an: '*' | <gruppen-id>, text, t: <ms Serverzeit>, reich?, vignette? }] }   // höchstens 40
// cg_sessions.gruppen_entwurf: gewürfelte, noch nicht bestätigte Zuweisung (nur Lehrkraft)
// cg_teilnehmer: id, session_id (on delete cascade), geheim_hash, name, gruppe_id, fortschritt, fortschritt_am
// fortschritt (Lernstand, ≤ 4 KB): { r: <reich>, a: <offene Vignette>, v: { <nr>: [sekunden, richtige Quiz, Fehlversuche] }, g: [gelesene Nachrichten-ids] }
```

`routen` sind Punktbereiche im `pfad` einer Verbindung aus `data/handel.json`. Der Vorschlag im Dashboard steht in `data/gruppen_vorschlag.json`.

**RPCs.**

| RPC | Wer | Zweck |
|---|---|---|
| `student_stand(code, geheim)` | Gerät | eigener Stand und Belegung (nur Zahlen); für Angemeldete auch bei gesperrter Session |
| `student_beitreten(code, geheim, name)` | Gerät | anmelden (nur bei laufender Gruppenphase und offener Session, höchstens 100) |
| `student_gruppe_waehlen(code, geheim, gruppe)` | Gerät | wählen oder wechseln; prüft Phase, Freigabe und Maximalgröße unter Zeilensperre |
| `teacher_gruppen_setzen(code, token, patch)` | Lehrkraft | Gruppen, Pool, Phase, Verankerung, Wechselfreigabe |
| `teacher_teilnehmer(code, token)` | Lehrkraft | Namen (Chiffrat) und Gruppen |
| `teacher_umsetzen(code, token, id, gruppe)` | Lehrkraft | eine Person umsetzen |
| `teacher_zuweisen(code, token, zuweisung, bestaetigen)` | Lehrkraft | Entwurf speichern oder verbindlich machen |
| `teacher_steuerung(code, token, aktion)` | Lehrkraft | Pause, Uhr (`setzen`, `start`, `stopp`, `plus`, `aus`), Nachricht/Kommentar senden, löschen, leeren; sendet `steuerung` |
| `student_fortschritt(code, geheim, stand)` | Gerät | Lernstand melden; höchstens alle 4 s, nur in der Gruppenphase |

Alle Antworten mit Session-Objekt enthalten `steuerung` und `jetzt` (Serverzeit in ms, `cg_jetzt()`); die Geräte rechnen die Uhr mit diesem Versatz, damit falsch gestellte Geräteuhren nichts verschieben.

**Übertragung.** Aktionen der Lehrkraft senden das Ereignis `gruppen` (ohne Namen). Schreibzugriffe der Schülergeräte senden **nichts**: Eine Klasse, die gleichzeitig wählt, läge sonst weit über 100 Realtime-Nachrichten/s. Die Lehreransicht fragt `teacher_teilnehmer` alle 2–4 s ab, Schülergeräte `student_stand` alle 3–6 s.

**Namen.** Ende-zu-Ende verschlüsselt. Beim ersten Start der Gruppenwahl erzeugt die Lehreransicht ein ECDH-Paar (P-256): Der öffentliche Schlüssel steht in `gruppen.schluessel`, der private nur im `localStorage` (`cg.schluessel.<code>`). Schülergeräte senden `e1.<Einmalschlüssel>.<iv>.<Chiffrat>` (ECDH, HKDF, AES-GCM, gebunden an den Code, auf 128 Byte aufgefüllt); `student_beitreten` nimmt nichts anderes an. Ohne privaten Schlüssel zeigt die Lehreransicht „Gerät n“. Beim Beenden der Gruppenphase werden die Teilnehmer:innen und der Schlüssel gelöscht. Nicht abgedeckt: ein aktiv manipulierter Server, der den öffentlichen Schlüssel oder die ausgelieferte App austauscht.

**Zuweisung.** Gewürfelt wird in der Lehreransicht (`wuerfeln`, getestet in `tests/gruppen.test.js`), die Datenbank prüft und speichert. Das Karussell zeigt nur den bestätigten Stand. Das Präsentationsfenster bekommt ihn über seinen `BroadcastChannel` (Ereignis `gruppen`) und sieht nie Namen.

**Einrichtung und Freigaben.** Vor dem Start ist das Dashboard ein Assistent (Gruppen, Reiche, Zuteilung, Arbeitsphase, Start). `regel` wertet nur `wuerfeln` aus; von Hand kann die Lehrkraft trotzdem jedes Reich des Pools zuweisen. `frei` legt das Schülergerät auf die Schülerrechte und die Schüleransicht der Session obendrauf, solange seine Gruppe ein Reich hat (`rechteAnwenden`); gespeichert werden `rechte` und `schueler_ui` dabei nicht. Das Dashboard setzt `frei` für alle Gruppen gleich, „Alle Rechte entziehen“ entfernt es. Beide Felder brauchen keine Änderung am Datenbankschema.

**Verankerung** (`schuelerStarten` in `js/session.js`): Solange `phase = 'zugewiesen'` und `verankert`, verwirft `anwenden` die Kamera der Lehrkraft (auch bei `fokus` und `zurueck`) und hält das Jahr des Reichs. Drehen und Zoomen ist unabhängig vom Recht `globus` erlaubt, Suche und andere Kamerasprünge sind gesperrt. Die Hervorhebung (`ChronoGlobe.gruppenFokus`) gehört zum Gerät und steht nicht in `getState`.

**Reload und Sperre.** Der Geräteschlüssel liegt je Session-Code im `localStorage` (im Testweg `sessionStorage`). Wer angemeldet ist, kommt auch in eine gesperrte Session zurück; Realtime lehnt dort ein neues Abo ab, das Gerät läuft dann über die Abfrage.

**Vorlagen** (Gruppen und Pool) liegen im Browser der Lehrkraft: `localStorage` `chronoglobe.gruppenvorlagen`.

**Start.** „Gruppenwahl starten“ wartet auf die Antwort der Datenbank, bevor die Ansicht umschaltet (`setzen(patch, { warten: true })`). Fehlen Gruppen, legt der Start 6 nummerierte an. Lehnt die Datenbank ab, zeigt das Dashboard einen roten Hinweis mit dem Grund (`erklaeren`); bei einer Datenbank ohne die Felder `schluessel`/`plan` ist das die Bitte, `sql/schema.sql` auszuführen. Im Testweg spielt `&db=vorSchluessel` eine solche Datenbank.

**Unterrichtssteuerung** (`js/unterricht.js`). Pause legt bei allen Schülergeräten eine graue Fläche mit „Pause“ über die App und hält eine laufende Uhr an. Die Uhr steht oben bei den Schüler:innen; `plan.minuten` mit `autostart` startet sie beim Bestätigen der Zuweisung. Nachrichten gehen an alle oder an eine Gruppe; mit `reich` und `vignette` sind sie Kommentare, die zusätzlich in der Schriftrolle über der Vignette stehen (`Vignetten.kommentare`). Jede Nachricht steht in `cg_sessions.steuerung` und erreicht damit technisch jedes Gerät der Session; angezeigt wird sie nur der gewählten Gruppe. Kommentare gehen nur von der Lehrkraft an die Gruppen, die Gruppen bestätigen das Lesen.

**Lernstand.** Das Schülergerät zählt die Sekunden je geöffneter Vignette (nur bei sichtbarer Seite, nicht während der Pause) und die Quizversuche (`Vignetten.beobachten`) und meldet sie mit `student_fortschritt`: bei Änderungen nach 5 s, sonst alle 15 s. `CGUnterricht.auswerten` fasst die Geräte einer Gruppe zusammen (Maximum je Vignette). Erledigt ist eine Vignette, wenn alle Quizfragen richtig gelöst sind, ohne Quiz nach min(60 s, halber Erwartung). Hinweise: „lang“ (mehr als das 1,5-Fache von `plan.jeVignette`, Standard Arbeitszeit ÷ Vignetten, sonst 8 min), „fehler“ (≥ 3 Fehlversuche), „still“ (≥ 180 s keine Meldung), „plan“ (laut Uhr mindestens eine Vignette zurück). Der Lernstand liegt in `cg_teilnehmer` und wird mit den Teilnehmer:innen gelöscht.

**Startauswahl.** Vor der Gruppenphase öffnet das Dashboard mit drei Wegen: „Vorschlag für dieses Tafelbild“ (Datei aus `tafelbild.json` → `gruppenarbeit`, im Format von „Exportieren“; fehlt das Feld, ist die Karte ausgegraut), „Datei importieren“ (Dateiauswahl oder Drag and Drop) und „Selbst erstellen“ (Assistent). Gibt es in der Session schon eine Vorbereitung, kommt „Weiter bearbeiten“ dazu, und „Neu von Hand“ verwirft sie nach Rückfrage. „Anders beginnen“ in der Schrittleiste führt zurück zur Auswahl.

**Export und Import.** „Exportieren“ speichert eine JSON-Datei (`format: 'chronoglobe-unterricht'`, `v: 1`) mit Gruppen, Pool, Ablauf (`plan`), Ansicht der Lehrkraft (`getState` ohne Fenster, Zeichnung und Tafelbild), Schülerrechten und Schüleransicht. Sie enthält keine Namen, keine Zuweisung und keinen Schlüssel. „Importieren“ prüft die Datei (`importPruefen`) und lädt die gewählten Teile; das geht auch während der Stunde.

## Laden, Geräteprofil und Offline-Betrieb

### Geräteprofil (`GERAET` in `js/app.js`)

Beim Start wird eine Detailstufe bestimmt. Sie gehört zum Gerät, nicht zum Unterrichtszustand, und steht deshalb nicht in `getState`.

| Stufe | Wann | Wirkung |
|---|---|---|
| `niedrig` | Smartphone (grober Zeiger, kurze Seite < 600 px), Datensparmodus, 2G/3G, ≤ 2 GB Arbeitsspeicher | 4k-Texturen, Kacheln bis Stufe 7, kein Sternenhimmel, kein Relief, Pixeldichte ≤ 1,5 |
| `mittel` | Tablet, ≤ 4 GB Arbeitsspeicher | 8k-Texturen (wenn die Grafik sie kann), Pixeldichte ≤ 2 |
| `hoch` | Laptop/PC | alles (Ebenen und Reichsflächen werden auch hier erst beim Einschalten geladen) |

Erzwingen mit `app.html?detail=niedrig|mittel|hoch`; das Gerät merkt sich die Wahl (`localStorage` `cg.detail`), `?detail=auto` setzt zurück. Das CSS kann über `html[data-detail]` darauf reagieren.

### Smartphone-Ansicht (`handyEinrichten` in `js/app.js`, Klasse `html.handy`)

Auf dem Handy (hochkant bis 560 px Breite, quer bis 480 px Höhe) stehen oben nur der Titel und der Menü-Knopf ☰
(`#btnBurger`). Suche, Sprache, „Erste Schritte“, Lehrerhinweise und „Infos zu den Reichen“ hängt die App oben ins
Menü um (Abschnitt `ps-werkzeuge`; dieselben Elemente, IDs und Ereignisse bleiben). Die Laschen „Menü“ und „Infos“
über dem Globus entfallen, der Präsentations-Knopf ebenso. Die Zeitleiste startet verkleinert, außer man hat sie
selbst schon einmal umgestellt. Dreht man das Gerät aus dem Format heraus, kommt alles an seinen Platz zurück.
Nicht für Schüler:innen in Sessions (dort stehen die wenigen freigegebenen Knöpfe oben) und nicht im Präsentationsfenster.

„Bewegung reduzieren“ (Systemeinstellung) schaltet die automatische Drehung und die Kameraflüge ab. `state.rotate` bleibt dabei unverändert. Ein Klick auf „Drehen“ geht vor.

### Ebenen bei Bedarf (`NACHLADEN` in `js/app.js`)

Römerstraßen, ORBIS, Han-Seidenstraße und Limes werden nicht mehr beim Start geladen. Sie kommen, sobald die Ebene eingeschaltet oder ein zugehöriges Infofenster geöffnet wird (auch über `applyState` in Live-Sessions). Bis dahin sind `STRASSEN`, `ORBIS`, `HANSEIDE` und `LIMES` `null`; alle Zeichenfunktionen kommen damit zurecht. Nach dem Laden zeichnet `setYear(state.year)` mit geleerten Schlüsseln neu. Die Netze (`data/netze/`) liefen schon vorher so.

Eine neue große Ebene gehört in `NACHLADEN` (Schlüssel, Datei, `noetig()`, `fertig(d)`) und in die Zuordnung am Anfang von `infoOeffnen`.

Kein Profil lädt ausgeschaltete Ebenen vorab im Hintergrund: Geladen wird nur, was eingeschaltet ist oder geöffnet wird.

### Reichsflächen bei Bedarf (`data/kern/`, `data/geo/`, `geometrieLaden` in `js/app.js`)

Die Flächen machen über 90 % der Reichsdaten aus. Die App lädt deshalb beim Start nur `data/kern/reiche.json`, `data/kern/fruehe_reiche.json` und `data/kern/mittelalter_reiche.json`: alles wie in den Quelldateien, aber jede Fläche mit `"geometry": null`. Zeitleiste, Menü, Infokarten und Suche brauchen nur Namen und Jahre.

- Die Flächen eines Reichs (`data/geo/<reich>.json`, `{ "<Gebiets-ID>": Geometrie }`) kommen erst, wenn das Reich eingeschaltet ist **und** im eingestellten Jahr Gebiete hat (`geometrienNachladen` in `refreshGlobe`), oder wenn seine Schriftrollen-Karte gezeichnet wird (`drawMap`).
- Bis dahin lassen Globus und Karte solche Flächen aus (`mitGeometrie`). Nach dem Laden zeichnet `setYear(state.year)` neu. Ein fehlgeschlagener Abruf wird nicht wiederholt.
- Flächen aus Tafelbild-Daten (`daten.reiche` in `tafelbild.json`) bringen ihre Geometrie selbst mit und werden sofort gezeichnet.
- **Quelle bleiben `data/reiche.json`, `data/fruehe_reiche.json` und `data/mittelalter_reiche.json`** (Build-Skripte, Editor, Landing-Seite). `data/kern/` und `data/geo/` sind abgeleitet: `python tools/geometrie_teilen.py`. `tools/version_setzen.py` ruft das automatisch auf, `--pruefen` prüft beides.

### Texturen (`texturStufen`, `texturPfad` in `js/app.js`)

- Grundtexturen liegen als WebP in `img/`. Browser ohne WebP (Safari < 14) bekommen die ursprünglichen JPG/PNG aus `img/fallback/`. Dieser Ordner steht nicht im Manifest und damit nicht im Offline-Paket.
- Der Globus wird angelegt, bevor die Daten da sind (`globusAnlegen`). Bis das große Satellitenbild geladen ist, zeigt er `img/earth-blue-marble-2k.webp` (~150 KB). Die schematische 8k-Textur folgt ebenso auf die 4k-Fassung.
- `app.html` fordert die Startdaten und die Vorschau per `<link rel="preload">` an. Die Daten-Adressen tragen dieselbe `?v=`-Angabe wie `cgUrl`; `tools/version_setzen.py` hält sie aktuell.

### Versionsangaben (`tools/version_setzen.py`, `js/version.js`)

GitHub Pages lässt Dateien 10 Minuten im Browser-Cache. Damit nach einem Deploy kein Browser alte Skripte mit neuen Daten mischt:

- Skripte und Stylesheets in den HTML-Seiten tragen `?v=<Inhalts-Hash>`.
- `js/version.js` enthält die Hashes aller per `fetch` geladenen Dateien. `cgUrl('data/reiche.json')` hängt den passenden Hash an.
- **Vor jedem Commit:** `python tools/version_setzen.py`. Die CI prüft das mit `--pruefen`. Hooks einschalten (einmal pro Klon): `python tools/ki_attribution.py einrichten` (`docs/KI_ATTRIBUTION.md`).

### Service Worker (`sw.js`, `js/offline.js`)

- Angemeldet nur über https (GitHub Pages). Lokal und in Tests nur mit `?sw=an`; `?sw=aus` meldet ab und leert die Caches.
- HTML: zuerst Netz, sonst Cache. Kacheln: zuerst Cache. Alles andere: sofort aus dem Cache, im Hintergrund erneuern.
- Beim Installieren wird nur geladen, was der Start braucht. „Für den Unterricht offline speichern“ (Fußzeile der Startseite) lädt alle Dateien aus `js/version.js` (ohne Kacheln).
- Fremde Server (Supabase) laufen nie über den Service Worker.

### Content-Security-Policy (`js/csp.js`)

Erstes Skript im `<head>` jeder Seite. Es setzt die Richtlinie als Meta-Element (GitHub Pages kann keine eigenen Kopfzeilen senden):

- Verbindungen nur zur eigenen Adresse. Supabase (`*.supabase.co`) nur auf Session-Seiten (`?session=`) und der Startseite.
- Keine Inline-Skripte und kein `eval`. Neue Skripte gehören in eigene Dateien unter `js/`.
- `style`-Attribute bleiben erlaubt.

`tests/test_csp.py` prüft jede Seite. Die übrigen Browsertests laufen mit `bypass_csp=True`, weil Playwrights `wait_for_function` intern `eval` nutzt.

## Mittelalter, Züge und ehemalige Wege

- **Durchgehendes Mittelalter:** Im freien Modus hat die Zeitleiste keinen Sprung 480–1400 (`MA_DURCHGEHEND`). Dann gilt ein Reich, solange es Gebiete hat (`MITTEL[r]`, wenn ein Gebiet nach 481 endet). Tafelbilder mit eigenem Zeitraum behalten die alte Regel (nur Gebiete ab 1400). Byzanz ist das Reich „rom“ mit `seite: 'o'` nach 480; Karte und Zeitleiste heißen dann „Byzantinisches Reich“.
- **Zusätzliche Reichsdateien:** `data/fruehe_reiche.json` und `data/mittelalter_reiche.json` werden mit `reicheErgaenzen` zusammengeführt (meta, reihen, regionen, ereignisse, schlachten, orte, wanderungen). Ihre Reiche gelten als `frueh` (Tafelbilder blenden sie aus, außer `reiche.verfuegbar` nennt sie); `abschnitt: 'mittelalter'` legt sie im Menü unter „Mittelalter“ ab.
- **Züge:** `DATA.wanderungen` mit `gruppe` (`vw` = Völkerwanderung, `alexander`, `islam`, `kolonisation`) und optional `spur` (Jahre sichtbar nach der Ankunft). Jede Gruppe hat einen Schalter und steht in `getState().globus`. Die Schalter für Alexander, Islamische Expansion und Kolonisation entstehen nur, wo erlaubt (freier Modus oder Tafelbild nennt sie).
- **Griechische Kolonisation (`KOL` in `js/app.js`, `data/kolonisation.json`):** eigenes Modul, wird erst beim Einschalten geladen. Erreicht die Zeitleiste ein Gründungsjahr, zeichnet ein Schiff die Route live (Feder wie bei Zheng He); bei Sprüngen mit mehr als zwölf neuen Gründungen erscheint alles sofort. Routen bleiben bis 323 v. Chr. sichtbar, frische Gründungen (30 Jahre) kräftiger. Je Mutterstadt-Gruppe schaltbar (`getState().kolonien`). Beim Abspielen wartet die Zeitleiste, bis laufende Fahrten gezeichnet sind. Die Seewege berechnet `build_poleis.py` über Wegpunkte auf See (Dijkstra, Prüfung gegen die Küstenlinie, feste Verbindungen durch Meerengen).
- **Ehemalige Wege:** `STR_OPT.ehemals` („Ehemalige Trassen und Wege“) zeigt neben Römerstraßen auch Handelsrouten, Gesandtschaften, Han-Seidenstraße, Limes, Netze und Themenlinien nach dem Ende ihres Zeitraums gestrichelt (`ehemaligePaths`), jeweils nur für eingeschaltete Ebenen.
- **Spuren der Zeitleiste:** Im freien Modus mit mehr als zwölf Nachbarreichen zunächst eingeklappt; die eigene Wahl (localStorage `tafelbild.lanes`) geht vor.
