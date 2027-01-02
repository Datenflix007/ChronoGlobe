# Lehrplan und Materialsuche

Die Startseite sucht Materialien nach Schlagwort, Fach, Klasse, Lernbereich, Themenschwerpunkt und Materialart. Grundlage ist der Thüringer Lehrplan für das Gymnasium.

## Lernbereiche: `data/lehrplan/thueringen_gymnasium.json`

Alle Lernbereiche liegen in dieser Datei, auch ohne Material. Die Startseite zeigt nur die, zu denen ein Material hinterlegt ist.

- `titel` und `nummer` stehen wie im Lehrplan. `inhalt` ist eine eigene Kurzfassung, kein Zitat.
- `gueltig` nennt je Schuljahr die Klassen, für die ein Plan gilt. Die Startseite rechnet das Schuljahr aus dem Datum (Wechsel am 1. August). Ein Bezug auf einen ausgelaufenen Plan verschwindet von selbst.

| Plan | Stand | Quelle |
|---|---|---|
| `ge26` Geschichte 2026 | Klassen 5 bis 12 vollständig; Einführungsphase für Lernende mit Realschulabschluss nicht erfasst | Lehrplantext, S. 22–47 |
| `ge21` Geschichte 2021 | Klassen 7 bis 10; gilt auslaufend bis 2029/30 | Lehrplantext, S. 23–29 |
| `mbi` Medienbildung und Informatik | Klassen 5/6 (sechs Themen), 7/8 nur ein Thema | Schulportal; Lehrplantext 2026 noch nicht ausgewertet |

## Material zuordnen

In `tafelbild.json`:

```json
"unterricht": {
  "bezuege": [ { "lernbereich": "ge26-5-5", "klassen": [6], "geprueft": true } ],
  "themen": ["Handel und Austausch"],
  "schlagwoerter": ["Seidenstraße", "China"]
}
```

- `klassen` nur angeben, wenn das Material enger gedacht ist als der Lernbereich.
- `geprueft` erst auf `true` setzen, wenn die Zuordnung fachlich bestätigt ist.
- In der Übergangszeit möglichst einen Bezug zum alten und einen zum neuen Plan angeben.

## Materialart

| `art` | Kennzeichen | Wann |
|---|---|---|
| `interaktiv` | Interaktives Tafelbild | Lernende arbeiten darin selbst, etwa mit Aufgaben oder in der Gruppenphase |
| `erkunden` | Karte zum Erkunden | Globus oder Karte zum Zeigen, Drehen und Anklicken, ohne Aufgaben |
| `bild` | Statisches Bild | einzelnes Bild |

Die ersten beiden stehen als `art` in `tafelbild.json`. Statische Bilder kommen in `materialien/index.json`:

```json
{ "id": "beispiel", "art": "bild", "titel": "…", "beschreibung": "…", "datei": "beispiel.jpg", "quelle": "…", "lizenz": "…", "unterricht": { "bezuege": [], "themen": [], "schlagwoerter": [] } }
```

Sie erscheinen unter „Materialien für den Unterricht“, aber nicht bei den Live-Sessions.

Prüfen: `python tools/check_tafelbilder.py` und `python tests/test_finder.py`.
