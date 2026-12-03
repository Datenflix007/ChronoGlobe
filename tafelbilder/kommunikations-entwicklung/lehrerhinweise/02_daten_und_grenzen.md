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
- **Lückenhaft:** 1905–1955 (kaum Kabel in der Auswahl), Telefonkabel 1960–1985 und das Glasfasernetz außerhalb von Nordatlantik und Europa. Landleitungen (z. B. durch Australien 1872 oder die Indo-Europäische Linie 1870) und Funk fehlen noch.

## Satelliten

- **Quelle:** GCAT, der Katalog aller künstlichen Objekte im All von Jonathan McDowell (planet4589.org/space/gcat, CC BY 4.0). Er enthält jeden erfassten Satelliten, jede Raketenstufe und jedes erfasste Trümmerteil seit 1957, mit Start, Ende und Bahn.
- **Echt:** die Zahl der Objekte je Jahr, ihre Art, die Bahnhöhe und die Neigung der Bahn.
- **Schematisch:** wo genau auf der Bahn ein Objekt ist und wie die Bahnebene um die Erdachse gedreht ist (zufällig, aber fest). Elliptische Bahnen sind als Kreise in mittlerer Höhe gezeichnet.
- **Nicht maßstäblich:** Die Höhen sind gestaucht. Maßstäblich läge der geostationäre Ring 5,6 Erdradien weit draußen, die niedrigen Bahnen dagegen fast auf der Oberfläche. Die Bewegung läuft im 240-fachen Zeitraffer.
- **Erfasst heißt nicht alles:** Trümmerteile unter etwa 10 cm verfolgt niemand einzeln; es gibt viel mehr davon. Ausgediente Satelliten zählen mit, solange sie im Orbit sind.
- Es sind keine Live-Daten: ChronoGlobe lädt im Unterricht nichts von fremden Servern. Die Datei ist ein Stand des Katalogs (siehe Legende und Infokarte).

## Rechenzentren

- **Quelle:** OpenStreetMap (© OpenStreetMap-Mitwirkende, ODbL), ergänzt um Einträge aus Wikidata (CC0).
- **Nur heute:** Für fast kein Rechenzentrum ist belegt, seit wann es besteht. Angegebene Jahre sind oft das Baujahr des Gebäudes. Die Ebene zeigt deshalb nur den heutigen Bestand.
- **Gezählt** werden Gebäude bzw. Anlagen, nicht ihre Größe oder Rechenleistung. Ein riesiges Rechenzentrum eines Cloud-Anbieters zählt so viel wie ein kleines.
- **Lückenhaft:** Nordamerika und Europa sind in OpenStreetMap dicht erfasst, Asien, Afrika und Südamerika weniger. Wenige Säulen heißt also nicht unbedingt wenige Rechenzentren.
