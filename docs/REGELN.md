# ChronoGlobe – Regeln für Änderungen

ChronoGlobe ist eine statische Seite ohne Build-Schritt: globe.gl, d3 und reines Browser-JavaScript. Veröffentlicht wird sie unter https://datenflix007.github.io/ChronoGlobe/. Alle Pfade sind relativ.

## Kern und Tafelbilder

| Bereich | Dateien | Gilt für |
|---|---|---|
| **Kern** („Menschheitsgeschichte“) | `app.html`, `js/`, `css/`, `vendor/`, `img/`, `data/`, `build_*.py`, `sql/` | alle Modi und alle Tafelbilder |
| **Tafelbild** | `tafelbilder/<id>/` (`tafelbild.json`, Vorschaubild, Lehrerhinweise, eigene Daten-Overlays) | nur dieses Tafelbild |
| Register | `tafelbilder/index.json` | Galerie und Session-Erstellung |
| Startseite | `index.html`, `js/landing.js`, `css/landing.css` | Moduswahl |
| Editor | `editor.html`, `tafelbild-editor.html`, `js/editor.js`, `js/tafelbild-editor.js`, `js/textfeld.js`, `js/einreichen.js`, `js/themen.js`, `js/ki.js`, `css/editor.css`, `css/tafelbild-editor.css`, `beitraege/`, `serverless/` | Vorschläge als Pull Request |
| Ort & Zeit (Wissensgraph-Pipeline) | `ort-und-zeit.html`, `js/wissensgraph.js`, `js/wissensgraph-seite.js`, `css/wissensgraph.css`, `tools/wissensgraph.js` | Themenebenen aus Wikidata und FactGrid |

## Regeln

1. **Auftrag „nur Tafelbild X“:** ausschließlich Dateien unter `tafelbilder/X/` ändern.
   - Fehlt dafür etwas im Kern, das melden und nicht stillschweigend den Kern ändern.
2. **Kernänderungen dürfen kein Tafelbild brechen.** Nach jeder Kernänderung ausführen:
   - `python tools/check_tafelbilder.py`: Schema, IDs, referenzierte Dateien.
   - `python tests/test_regression.py "app.html?tafelbild=rom-zentrum-der-welt"`: Klickfolge gegen den gespeicherten Ausgangszustand.
     - Gewollte Verhaltensänderungen: Ausgangszustand vorher mit `--aufnehmen` neu speichern und die Änderung im Commit begründen.
   - `python tools/version_setzen.py`: Versionsangaben (`?v=`, `js/version.js`) nach jeder Änderung an `js/`, `css/`, `data/`, `vendor/` oder Tafelbild-Dateien aktualisieren.
     - Leitet dabei auch `data/kern/` und `data/geo/` (Reichsflächen zum Nachladen) aus den Reichsdaten ab. Diese Dateien nie von Hand ändern.
   - Je nach Bereich zusätzlich:
     - `node tests/strassenzeit.test.js`
     - `python tests/test_strassen_browser.py`
     - `python tests/test_session.py` und `node tests/synctakt.test.js` (Live-Sessions, Sendetakt)
     - `node tests/netze.test.js`
     - `python tests/test_netze_browser.py`
     - `node tests/suche.test.js` und `python tests/test_suche_browser.py` (Suche)
     - `python tests/test_praesentation.py` (Präsentationsfenster)
     - `python tests/test_gruppen.py` und `node tests/gruppen.test.js` (Gruppenphase in Live-Sessions)
     - `node tests/ablauf.test.js` und `python tests/test_ablauf.py` (Stundenablauf der Lehrkraft)
     - `python tests/test_sprache_browser.py` (Sprachen, `data/sprache.json`, Wörterbücher `data/sprache/`, Schülerrecht „Sprache“, übersetzte Schriftrollen)
     - `python tools/sprache_fehlend.py <en|fr|fa|es|uk> --seite "app.html?tafelbild=<id>"` (fehlende Übersetzungen, `docs/SPRACHEN.md`)
     - `python tests/test_kabel_browser.py` (Unterseekabel, Tafelbild „Kommunikations-Entwicklung“; Daten: `docs/KABEL.md`)
     - `python tests/test_orbit_browser.py` (Satelliten und Rechenzentren, `build_satelliten.py`, `build_rechenzentren.py`; `docs/HANDELSNETZE.md`)
     - `python tests/test_finder.py` (Suche und Filter auf der Startseite)
     - `python tests/test_csp.py` (bei neuen Skripten, Seiten oder externen Verbindungen)
     - `python tests/test_weltbilder.py` (Weltbilder, Schriftrolle, Hülle auf dem Globus)
     - `python tests/test_editor.py`, `node tests/ki.test.js` und `node tools/check_beitraege.js` (Editor, KI-Assistent, Themenebenen, Beiträge)
     - `node tests/wissensgraph.test.js` und `python tests/test_wissensgraph_browser.py` (Wissensgraph-Pipeline, `ort-und-zeit.html`, `tools/wissensgraph.js`)
     - `node tests/kolonialreiche.test.js` (Kolonialreiche und Staaten der Neuzeit, `build_kolonialreiche.py`, `build_neuzeit_staaten.py`)
     - `python tests/test_buende_browser.py` (Bündnisse und ihre Glieder in der Nahansicht, `build_buende.py`; Reiche nach 1453 im freien Modus)
3. **Neue Tafelbilder:**
   - Aus `tafelbilder/_vorlage/` anlegen und in `tafelbilder/index.json` eintragen.
   - Anleitung: `docs/TAFELBILD_ERSTELLEN.md`.
4. **Zustand:**
   - Sichtbarer Zustand ändert sich nur über `setState`/`applyState` in `js/app.js`.
   - Ein neuer Schalter oder ein neues Fenster gehört in `getState`/`applyState`. Sonst funktioniert er in Live-Sessions nicht (siehe `docs/ARCHITEKTUR.md`).
5. **Grundregeln für Inhalte** gelten weiter: `docs/GRUNDREGELN.md` (Belege, Zitierweise, Niveaus, Zitatrecht).
   - Erfundene Rahmenerzählungen kennzeichnen.
   - Umstrittenes als umstritten darstellen.
6. **Datenschutz:**
   - Freier Modus und Tafelbilder laden nichts von fremden Servern.
   - Supabase (`vendor/supabase.min.js`, `js/config.js`) wird nur in Session-Seiten nachgeladen.
   - Die Annahmestelle für Vorschläge (`BEITRAG` in `js/csp.js`, Cloudflare Worker) ist nur auf `editor.html` und `tafelbild-editor.html` erlaubt und wird erst beim Einreichen angesprochen.
   - Ausnahme „Ort & Zeit“ (`ort-und-zeit.html`): Nur diese Seite darf die Abfragedienste von Wikidata und FactGrid sowie die Ortssuche Nominatim (OpenStreetMap) erreichen, erst auf Knopfdruck. Ergebnisse kommen nur über den `localStorage` dieses Browsers auf den Globus (`docs/WISSENSGRAPH.md`).
   - Im Frontend steht nur der Publishable Key, nie ein Secret Key.
   - Die Content-Security-Policy (`js/csp.js`) erzwingt das. Keine Inline-Skripte, keine fremden Server.
   - Keine Namen, Konten oder personenbezogenen Daten. Einzige Ausnahme: Vorname oder Kürzel in der Gruppenphase einer Live-Session (Ende-zu-Ende verschlüsselt und nur für die Lehrkraft lesbar, nie im Klartext an den Server, nie in Realtime-Nachrichten, mit der Session gelöscht).
7. **Sprache:** Oberfläche, Kommentare und Dokumentation auf Deutsch.
8. **Git:**
   - Nicht pushen und nicht nach `main` mergen ohne Rückfrage.
   - Nur Menschen sind Autor, Committer oder Co-Autor, nie eine KI: `docs/KI_ATTRIBUTION.md`.
   - Autor und Committer jedes Commits: `Felix Staacke <92328872+Datenflix007@users.noreply.github.com>`.
   - Einmal pro Klon: `python tools/ki_attribution.py einrichten`.
   - Nach Änderungen an der Prüfung: `python tests/test_ki_attribution.py`.

## Wichtige Dokumente

- `ARCHITEKTUR.md`: Kern, Zustand, Modi, Synchronisierung, Rechte
- `TAFELBILD_ERSTELLEN.md`: neues Tafelbild Schritt für Schritt
- `LEHRPLAN.md`: Lernbereiche, Zuordnung von Materialien, Suche auf der Startseite
- `KI_ATTRIBUTION.md`: Git-Identität, keine KI als Contributor, Hooks, Einstellungen für Coding-Agenten
- `SETUP.md`: Supabase für Live-Sessions einrichten
- `EDITOR.md`: Editor, Beiträge als Pull Request, Themenebenen (`data/ebenen/`)
- `WISSENSGRAPH.md`: Themenebenen aus Wikidata und FactGrid (live und als lokale Kopie)
- `HANDELSNETZE.md`: Handels- und Verkehrsnetze (Datenmodell, Zeitfilter, Quellen, Download)
- `SPRACHEN.md`: Oberfläche und Inhalte übersetzen (Wörterbuch, Muster, fehlende Texte)
- `VIGNETTEN.md`, `STRASSEN_ZEITMODELL.md`, `DATENQUELLEN.md`, `GRUNDREGELN.md`
