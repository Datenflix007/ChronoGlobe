# Ein neues Tafelbild erstellen

**Ohne Programmierkenntnisse:** `editor.html` → „Neues Thema“ (siehe `docs/EDITOR.md`). Diese Anleitung beschreibt den Weg von Hand und alle Felder.

Ein Tafelbild ist ein Ordner `tafelbilder/<id>/`. Er legt fest, was vom Kern (Globus, Daten, Menü) zu sehen ist, wie das Tafelbild startet, und bringt eigene Inhalte mit. Den Kern ändert man dafür nicht.

## Schritt für Schritt

1. **Ordner anlegen:** `tafelbilder/_vorlage/` nach `tafelbilder/<id>/` kopieren.
   - Die ID besteht aus Kleinbuchstaben, Ziffern und Bindestrichen, höchstens 60 Zeichen, z. B. `seidenstrasse-han`.
2. **`tafelbild.json` ausfüllen** (Felder siehe unten).
3. **Startansicht ausprobieren:**
   - `python -m http.server` starten und `http://localhost:8000/app.html?tafelbild=<id>` öffnen.
   - Jahr, Kamera und Ebenen einstellen und die Werte in `start`, `ebenen.aktiv` und `fokuspunkte` übernehmen.
   - Die aktuelle Kamera liefert in der Browser-Konsole `ChronoGlobe.getState().kamera`.
4. **Vorschaubild:** `vorschau.jpg`, etwa 640 × 400 Pixel, z. B. ein zugeschnittenes Bildschirmfoto der Startansicht.
5. **Optional:**
   - Lehrerhinweise (Markdown) in `lehrerhinweise/`.
   - Eigene Vignetten (`vignetten.json`, Format `docs/VIGNETTEN.md`).
   - Weitere Daten-Overlays.
6. **Eintragen** in `tafelbilder/index.json`: `{ "id": "<id>" }`. Die Reihenfolge der Einträge ist die Reihenfolge in der Galerie.
7. **Prüfen:** `python tools/check_tafelbilder.py` muss ohne Fehler durchlaufen.
8. **Testen:**
   - Galerie auf `index.html` öffnen.
   - Tafelbild öffnen.
   - Optional mit einer Live-Session (`?sync=lokal` ohne Supabase, siehe `tests/test_session.py`).

## Felder von `tafelbild.json`

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `id` | ja | gleich dem Ordnernamen |
| `titel` | ja | Name in Galerie und Session-Auswahl |
| `kopf`, `untertitel` | `untertitel` ja | Kopfzeile im Globus, z. B. „Digitales Tafelbild“ und die Leitfrage |
| `beschreibung` | ja | ein bis zwei Sätze für die Galerie |
| `vorschaubild` | ja | Dateiname im Ordner |
| `art` | ja | `interaktiv` (Lernende bearbeiten darin Aufgaben) oder `erkunden` (ansehen und erkunden) |
| `unterricht` | empfohlen | Suche auf der Startseite: `bezuege` (ids aus dem Lehrplan), `themen`, `schlagwoerter`, siehe `docs/LEHRPLAN.md` |
| `zeitraum` | ja | `{ von, bis, epochen }` in historischen Jahren ohne Jahr 0 (−44 = 44 v. Chr.). Die Zeitleiste lässt nur diesen Bereich zu, und es werden nur Reiche geladen, die in diesen Zeitraum fallen. Beginnt er vor 300 v. Chr., erscheint links der Abschnitt „Frühe Hochkulturen“. |
| `start` | ja | `{ jahr, ansicht: "sat" \| "schem", kamera: <Fokuspunkt-id> \| {lat, lng, alt}, drehen }` |
| `reiche` | ja | `{ verfuegbar: "alle" \| [ids], aktiv: [ids] }`; IDs aus `data/reiche.json` → `meta` |
| `ebenen` | ja | `{ verfuegbar: "alle" \| [ebenen], aktiv: { ebene: true/false } }`, siehe unten |
| `fokuspunkte` | ja | Liste `{ id, name, knopf, lat, lng, alt, jahr?, filter? }` |
| `schuelertexte` | nein | Liste von Text-ids, z. B. `["seidenstrasse", "seeweg"]`: Diese Schülertexte stehen im Menü als Knöpfe. Die Texte kommen aus `data/texte.json` oder aus einer eigenen Datei (`daten.texte`, `"art": "ergaenzen"`). |
| `lehrerhinweise` | nein | `{ ordner, reiter: [{ id, titel, datei }] }`; fehlt das Feld, gibt es keinen Knopf „Lehrerhinweise“ |
| `hauptreiche` | nein | `["rom", "han"]`: Rom und Han als hervorgehobene Hauptreiche (eigene Schalter oben im Menü, breite Spuren in der Zeitleiste, große Infokarten, Linien vom Menü zum Reich beim Start). Fehlt das Feld, sind beide gewöhnliche Reiche wie alle anderen (so auch im freien Modus). Gesetzt in „Rom – Zentrum der Welt?“ und „Aufbruch aus Europa?“. |
| `gruppenarbeit` | nein | Dateiname im Tafelbild-Ordner, z. B. `"gruppenarbeit_vorbereitung.json"`: vorbereitete Gruppenarbeit im Format von „Exportieren“ im Gruppen-Dashboard (`format: "chronoglobe-unterricht"`). Das Dashboard bietet sie beim Öffnen als „Vorschlag für dieses Tafelbild“ an. |
| `ablauf` | nein | Dateiname im Tafelbild-Ordner, z. B. `"ablauf.json"`: Stundenablauf mit Uhr und Handgriffen für die Lehrkraft, siehe „Stundenablauf“ |
| `netze_verfuegbar` | nein | Liste von Netz-ids (`data/netze/index.json`), z. B. `["kabel"]`: Nur diese Netze stehen im Menü „Handels- und Verkehrsnetze“. Dafür muss `ebenen.verfuegbar` `"netze"` enthalten. |
| `schueler_ui` | nein | Voreinstellung „Schüleransicht anpassen“ für Live-Sessions, z. B. `{ "ebenen": true, "infokarten": false }`. Schlüssel: `reiche`, `ebenen`, `suche` (Standard `false`), `spuren`, `infokarten` (Standard `true`); siehe `docs/ARCHITEKTUR.md` |
| `infokarten` | nein | `true` zeigt rechts das Infoband mit den Infokarten der Reiche. Standard in Tafelbildern: aus (nur im freien Modus sichtbar), damit der Globus im Mittelpunkt steht. |
| `uebersetzung` | nein | Wörterbuch für Texte dieses Tafelbilds, z. B. `{ "en": "sprache.en.json", "fr": "sprache.fr.json", "fa": "sprache.fa.json" }`; siehe `docs/SPRACHEN.md` |
| `daten` | nein | Daten-Overlays, siehe unten |

**Stundenablauf** (`ablauf.json`, Umsetzung `js/ablauf.js`)

```json
{ "titel": "Doppelstunde (90 Minuten)", "phasen": [
  { "id": "check", "titel": "Sicherungscheck", "kurz": "Check", "minuten": 4, "form": "Gruppenarbeit",
    "schritte": [ { "text": "Alle zurückholen", "minuten": 1, "tun": [{ "art": "zurueckholen" }] }, { "text": "Streifen austeilen" } ],
    "sagen": ["Satz zum Vorlesen"], "kuerzen": "Vorschlag, wenn die Zeit knapp wird" } ] }
```

- Ein Schritt ohne `tun` wird nur abgehakt. `minuten` am Schritt startet eine eigene kleine Uhr. `minuten: 0` an der ersten Phase: Vorbereitung vor Beginn der Uhr.
- `art` in `tun`, auch ohne Live-Session: `ansicht` (`jahr`, `fokus` als id oder `{lat, lng, alt}`, `reiche` als Liste oder `"alle"`, `dazu` als Liste, `zustand` als Teilzustand; `alle: true` = „Fokus für alle“), `zeitfahrt` (`von`, `bis`, `sekunden`), `rolle` (`reich`, `vignette`), `hinweise` (`reiter`)
- nur in einer Live-Session: `qr`, `rechte` (`werte`: `{ "globus": "selbst" }`), `zurueckholen` (alle Rechte entziehen, Verankerung lösen), `gruppen` (Dashboard), `gruppenwahl`, `auslosen`, `uhr` (`minuten`), `uhr-aus`, `pause` (`an`), `beenden`

**Ebenen**

- `orte`, `schlachten`, `vw` (Völkerwanderung), `limes` (Grenzanlagen), `geo` (Historische Geographie: Flüsse, Gebirge, Meere, Landschaften)
- `handel`; darunter `land`, `see`, `waren`, `gesandt`, `karawanen`, `strassen`, `schiff`
- `zh` (Zheng He), `bilder` (Abbildungen statt Symbole)
- `netze` (Menü „Handels- und Verkehrsnetze“); in `aktiv` als Liste von Netz-ids, z. B. `"netze": ["tang"]` (ids in `data/netze/index.json`, siehe `docs/HANDELSNETZE.md`)
- `weltbild` (Menü „Weltbilder“): in `aktiv` die id eines Weltbilds aus `data/weltbilder/index.json` (`plinius`, `ebstorf`) oder `null`
  - Das Weltbild zeigt seine Einträge auf dem Globus; bei Karten gibt es zusätzlich die Schriftrolle mit dem Original.
  - `weltbild_projektion` (nur in `aktiv`, Standard `true`): Karte bzw. Rand der bekannten Welt auf den Globus legen.
  - Neue Weltbilder entstehen in `build_weltbilder.py` (Kern), nicht im Tafelbild-Ordner.
- Nur in `aktiv`: `strassen_ehemals`, `strassen_animieren`, `weltbild_projektion`

**Fokuspunkte**
- Erscheinen im Menü als Knöpfe.
- In Live-Sessions sind sie die Fokus-Knöpfe der Lehrkraft. Sie setzen die Kamera bei allen, auch bei Schüler:innen mit „Globus selbst bedienen“.
- `alt` ist der Kameraabstand: etwa 1 = Region, 2,7 = halbe Erdkugel; `"standard"` passt sich dem Bildschirm an.
- Optional:
  - `jahr`: das Jahr springt mit.
  - `filter`: Teilzustand im Format von `getState`, z. B. `{ "handel": { "on": true, "strassen": true } }`.

**Daten-Overlays**

```json
"daten": {
  "vignetten": { "datei": "vignetten.json", "art": "ersetzen" },
  "handel":    { "datei": "handel_extra.json", "art": "ergaenzen" }
}
```

- Erlaubte Schlüssel: `reiche`, `handel`, `zhenghe`, `texte`, `literatur`, `roemerstrassen`, `orbis_schiff`, `vignetten`.
- `ersetzen`: Die Tafelbild-Datei wird statt der Kerndatei geladen.
- `ergaenzen`:
  - Objekte werden rekursiv gemischt, Listen angehängt.
  - Ein Eintrag mit gleicher `id` ersetzt den Kerneintrag, z. B. eine Route aus `handel.json` mit anderer Beschreibung.

Neue Texte und Belege folgen den Grundregeln in `docs/GRUNDREGELN.md`.

## Was ein Tafelbild nicht kann

- **Eigenes JavaScript:** Neue Funktionen gehören in den Kern und müssen dann für alle Tafelbilder funktionieren (`REGELN.md`).
- **Andere Abschnitte der Zeitleiste:** Die Abschnitte stehen im Kern (`SEGS` in `js/app.js`): Antike, Spätmittelalter (1400–1453), Frühe Neuzeit (1453–1850) und Moderne (1850–heute). `zeitraum` wählt daraus die passenden Abschnitte aus und begrenzt die wählbaren Jahre.
