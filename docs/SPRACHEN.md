# Sprachen: Oberfläche und Inhalte übersetzen

ChronoGlobe kann komplett in Englisch, Französisch, Farsi, Spanisch, Ukrainisch und Arabisch erscheinen, nicht nur die Bedienung. Deutsch ist die
Ausgangssprache; was nicht übersetzt ist, bleibt deutsch. Zuständig ist `js/sprache.js`.

## Drei Wege

| Was | Wo | Wie |
|---|---|---|
| Feste Beschriftungen mit Schlüssel | `data/sprache.json` | `data-i18n="ui.…"` im HTML bzw. `T('vg.…', 'Deutsch')` im Code (Schriftrollen-Bedienung) |
| **Alle übrigen Texte**: Menü, Hilfe, Zeitleiste, Reichsnamen, Ereignisse, Infofenster, Orte, Geographie | `data/sprache/<sprache>.json` (Kern) und `tafelbilder/<id>/sprache.<sprache>.json` (nur dieses Tafelbild) | Wörterbuch: Schlüssel ist der deutsche Text, wie er auf der Seite steht |
| Schriftrollen-Inhalte (Vignetten) | `tafelbilder/<id>/vignetten.<sprache>.json` | ganze Rolle je Reich, siehe `docs/VIGNETTEN.md` |

Für den zweiten Weg muss der Code der Engine nicht angepasst werden: Ist eine andere Sprache als Deutsch gewählt,
übersetzt ein `MutationObserver` jeden Textknoten und die Attribute `title`, `placeholder` und `aria-label`, sobald
`js/app.js` sie schreibt. Beim Zurückschalten auf Deutsch erscheint wieder der ursprüngliche Text.

Ausgenommen sind Bereiche mit `data-i18n-aus` oder `translate="no"`: die Schriftrolle (`#vigView`, eigene Dateien)
und die Lehrerhinweise (bleiben deutsch, die Lehrkraft arbeitet mit dem deutschen Material).

Beschriftungen, die globe.gl in WebGL zeichnet (Handelsorte auf dem Globus), werden nur übersetzt, wenn die
Übersetzung mit einfachen lateinischen Buchstaben auskommt; die Schrift dort kennt keine Akzente und kein Farsi oder Arabisch.

## Aufbau des Wörterbuchs

```json
{
  "sprache": "fr",
  "ziffern": "persisch",
  "muster": { "{#0} v. Chr.": "{#0} av. J.-C.", "Schlacht: {0+} ({1})": "Bataille : {0} ({1})" },
  "texte":  { "Römisches Reich": "Empire romain", "Größte Ausdehnung": "Plus grande extension" },
  "bleibt": [ "Carrhae", "Shiji 123" ]
}
```

- **texte**: genaue Treffer. Leerraum wird zusammengefasst, weiche Trennstriche (`&shy;`) zählen nicht.
- **muster**: für Texte, die der Code zusammensetzt (Jahreszahlen, „Schlacht: Cannae (216 v. Chr.)“, „Xanten:
  Infokarte öffnen“). Platzhalter:
  - `{0}` beliebiger Text, kürzester Treffer; wird seinerseits übersetzt,
  - `{0+}` beliebiger Text, längster Treffer,
  - `{0=}` beliebiger Text, bleibt unverändert (Seitenangaben, Zitate),
  - `{#0}` Zahl (auch `64/63`); mit `"ziffern": "persisch"` in persischen Ziffern.
  In der Übersetzung steht jeweils nur `{0}` bzw. `{#0}`. Muster werden der Reihe nach geprüft, das erste passende
  gilt; spezielle Muster gehören daher vor allgemeine.
- **bleibt**: Namen und Belege, die in dieser Sprache genauso lauten. Sie gelten nicht als fehlend.
- **ziffern**: `"persisch"` (Farsi) oder `"arabisch"` (Arabisch, ٠١٢٣…): Zahlen in Mustern werden in diesen Ziffern gesetzt.
- Farsi und Arabisch laufen von rechts nach links (`rtl: true` in der Sprachliste von `js/sprache.js`); Pfeile wie
  „→ Rom“ sind dort gespiegelt („← روما“).

Das Wörterbuch eines Tafelbilds wird in `tafelbild.json` eingetragen und geht dem Kern vor:

```json
"uebersetzung": { "en": "sprache.en.json", "fr": "sprache.fr.json", "fa": "sprache.fa.json" }
```

Dorthin gehören nur Texte, die es nur in diesem Tafelbild gibt (Titel, Fokuspunkte, eigene Daten-Overlays).

## Grundsätze

- Belege und Literaturangaben bleiben deutsch (wie bei den Schriftrollen).
- Umstrittenes bleibt als umstritten markiert, Jahreszahlen bleiben gleich (`docs/GRUNDREGELN.md`).
- Fachbegriffe: lieber die in der Zielsprache übliche Form (Carthage, Carthage, کارتاژ) als eine Umschrift.

## Fehlende Texte finden

```
python tools/sprache_fehlend.py fr --seite "app.html?tafelbild=rom-zentrum-der-welt"
python tools/sprache_fehlend.py en --vorlage fehlt.json      # freier Modus, Vorlage zum Ausfüllen
```

Das Werkzeug öffnet die Seite in der Sprache, schaltet alle Ebenen ein, fährt die Zeitleiste ab, öffnet Infofenster,
Schriftrollen-Karten und die Hilfe und gibt danach alle deutschen Texte aus, für die es keinen Eintrag gibt. Im
Browser liefert `CGSprache.fehlend()` dieselbe Liste für das, was bisher angezeigt wurde.

## Stand (Dezember 2026)

- Bedienung, Menü, Hilfe „Erste Schritte“, Zeitleiste, Jahreszahlen: vollständig in allen Sprachen (Arabisch mit KI übersetzt, nicht von Muttersprachlern geprüft).
- Tafelbild „Rom – Zentrum der Welt?“: vollständig (Werkzeug meldet 0 fehlende Texte). Auch alle Schriftrollen sind
  in allen Sprachen übersetzt: Römisches Reich, Am Limes und sämtliche übrigen Reiche (Han, Parther, Sasaniden,
  Kuschan, Gupta, Xiongnu sowie die Platzhalter-Rollen Karthago, Ptolemäer, Seleukiden, Maurya, Xianbei, Hunnen).
- Freier Modus und die übrigen Tafelbilder: Reichsnamen, Abschnitte der Zeitleiste und Bedienung übersetzt; viele
  Ereignistexte, Orts- und Geographie-Einträge der übrigen Epochen fehlen noch (Werkzeug zeigt sie).

## Sprachwunsch und Rückmeldungen

Unter den Sprachen im Auswahlfeld steht „Sprache wünschen …“, unter „Erste Schritte“ der Knopf „Fehler oder Anmerkung
melden“ (`js/meldung.js`). Beides öffnet nur einen vorausgefüllten Link auf „Neues Issue“ bei GitHub; die Seite sendet
selbst nichts. Auf Geräten von Schüler:innen in Live-Sessions ist beides ausgeblendet.
