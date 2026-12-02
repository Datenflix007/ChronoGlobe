# Daten und Grenzen

## Woher die Kabel kommen

- **Eigene Zusammenstellung** wichtiger Kabel (`kuratiert/kabel.json` im Projekt), je Kabel mit Beleg aus der englischen Wikipedia. Die Ortslagen der Landepunkte sind mit Wikidata abgeglichen (`tools/kabel_pruefen.py`).
- **Verläufe der Schlüsselkabel sind schematisch:** Großkreise zwischen den Landepunkten und einigen Wegpunkten im Meer. Die echte Kabeltrasse ist dort nicht dargestellt.
- **Kabel aus OpenStreetMap** (© OpenStreetMap-Mitwirkende, ODbL): 240 Kabel mit echtem Verlauf, soweit dort erfasst. 70 haben ein Jahr (aus OpenStreetMap, Wikidata oder Wikipedia). 170 haben keins: Sie erscheinen nur im heutigen Jahr, grau als „Jahr unbekannt“.
- **Auswahl:** Gezeigt werden Schlüsselkabel und die in OpenStreetMap datierten Kabel, nicht alle Kabel. Um 1900 gab es weit mehr Telegrafenkabel, heute liegen weltweit mehrere Hundert Seekabel.
- Angaben, die sich nicht eindeutig belegen ließen, sind in der Infokarte als **„Unsicher“** markiert.

## Warum nicht alle Kabel?

Die bekannten vollständigen Kabelkarten (TeleGeography, darauf aufbauend map.kmcd.dev) sind nicht offen lizenziert. ChronoGlobe veröffentlicht nur Daten mit offener Lizenz oder eigene Zusammenstellungen. Die vollständigen Daten wurden deshalb nur lokal zum Vergleich genutzt (siehe `docs/KABEL.md`).

## Was gut und was lückenhaft abgedeckt ist

- **Gut:** die großen Meilensteine der Telegrafie 1851–1903 (Ärmelkanal, Atlantik, Indien, Australien, Pazifik) und einzelne Wendepunkte (TAT-1 1956, TAT-8 1988).
- **Lückenhaft:** 1905–1955 (kaum Kabel in der Auswahl), Telefonkabel 1960–1985 und das Glasfasernetz außerhalb von Nordatlantik und Europa. Landleitungen (z. B. durch Australien 1872 oder die Indo-Europäische Linie 1870), Funk und Satelliten fehlen noch.
