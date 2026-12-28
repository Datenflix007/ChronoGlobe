# Datenquellen für Straßen und Städte

Stand der Prüfung: 20.11.2026. Geprüft wurden ORBIS und die Datensatzliste von Project MERCURY. Ziel war, Straßen und Städte des Tafelbilds aus offenen Forschungsdaten zu speisen.

## Kurzfassung

| Bereich | Derzeit im Tafelbild | Geprüfte Alternative | Entscheidung |
|---|---|---|---|
| Straßenverlauf | Itiner-e (2025), 819 vereinfachte Hauptstraßen | ORBIS-Straßennetz (2012/2014) | **Itiner-e bleibt**: genauer, neuer, teils datiert |
| Zeitangaben der Straßen | regionales Modell + Itiner-e-Belege | ORBIS: keine Jahreszahlen | ORBIS hilft hier nicht |
| Schiffsverkehr (Küste, Hochsee, Flüsse) | **ORBIS** (seit 20.11.2026, Schalter „Schiffsverkehr (ORBIS)“) | – | **umgesetzt**, siehe unten |
| Reisezeiten | – | ORBIS: Geschwindigkeit und Kosten je Strecke | möglicher neuer Baustein |
| Seidenstraße der Han (Linien, Stationen) | **Hu/Yan/Zhang 2018** (seit 20.11.2026, Schalter „Seidenstraße der Han (Stationen)“) | – | **umgesetzt**, siehe unten |
| Römische Städte | 94 Orte, von Hand gesetzt (`data/reiche.json` → `orte`) | Hanson, Cities Database (1388 Städte, mit Anfangsjahr) | möglicher **Ersatz/Ergänzung**, Lizenz vorher klären |
| Ortsnamen, Koordinaten | von Hand | Pleiades (Ortsverzeichnis), ORBIS-Orte | zum Abgleich geeignet |

## ORBIS – The Stanford Geospatial Network Model of the Roman World

- Website: https://orbis.stanford.edu/ (Walter Scheidel, Elijah Meeks, Stanford University Libraries)
- Daten: GitHub `emeeks/orbis_v2`, Lizenz des Repositorys **MIT**. Kartenkacheln der Website: AWMC, CC BY-NC 3.0 (werden hier nicht verwendet).
  - `sites_extended.csv`: 670 Orte mit Name, Rang (60–100), Koordinaten, Provinz, heutigem Land
  - `base_routes.geojson`: 1215 Strecken zwischen diesen Orten, Feld `t`:

    | `t` | road | coastal | overseas | upstream | downstream | ferry |
    |---|---|---|---|---|---|---|
    | Anzahl | 627 | 411 | 69 | 54 | 49 | 5 |

    Dazu kommen je Strecke `e` (Kosten) und `s` (Geschwindigkeit) des Verkehrsmodells.
- **Zeitbezug:** keiner. ORBIS bildet das Netz als Momentaufnahme um 200 n. Chr. ab. Es gibt keine Bau- oder Nutzungsjahre.
- **Straßen:** Die 627 Straßenstrecken ergeben gemessen rund 60 000 km. Sie verbinden nur die ORBIS-Orte und beruhen auf dem Barrington Atlas (2000). Itiner-e ist neuer, deutlich dichter (laut Projektangaben knapp 300 000 km) und für einen Teil der Abschnitte datiert. Ein Wechsel brächte deshalb weniger Genauigkeit und keine Zeitangaben.
- **Was ORBIS zusätzlich bietet:**
  - Reisezeiten und Kosten, z. B. „Wie lange dauerte eine Reise von Rom nach Londinium?“
  - See- und Flussrouten (Küstenschifffahrt, Hochsee, Flüsse)

  Für ein Tafelbild zur Leitfrage „Zentrum der Welt?“ wäre das didaktisch reizvoll, etwa als Entfernungskarte ab Rom.

## Project MERCURY – Datensatzliste

- https://projectmercury.eu/datasets/ (Computational Modelling in Roman Studies). Eine Sammlung von Links zu offenen Datensätzen, ohne eigene Daten.
- Für Straßen und Städte relevant:
  - **Transport system (Orbis)** → siehe oben.
  - **Roads:** AWMC/DARMC-Straßenshapefiles (Barrington Atlas). Ebenfalls ohne Datierung und älter als Itiner-e.
  - **Urban areas / Cities: Hanson (2016), Cities Database (OXREP)**
    - Download: http://oxrep.classics.ox.ac.uk/oxrep/docs/Hanson2016/Hanson2016_Cities_OxREP.csv
    - Inhalt: 1388 Orte mit städtischen Merkmalen (100 v. Chr. – 300 n. Chr.). Zu jedem Ort gibt es antiken und heutigen Namen, Provinz, Rang im Barrington Atlas (1–5), Koordinaten, Bibliografie, **Anfangsjahr** (`Start Date`, bei allen gefüllt) und Endjahr (`End Date`, nur bei 38 gefüllt).
    - Abgleich: 92 der 94 römischen Orte des Tafelbilds liegen höchstens 0,2° von einem Hanson-Ort entfernt.
    - **Lizenz:** „Terms and Conditions of Use for Oxford University Research Archive“, keine freie Lizenz wie CC BY. Gefordert ist die Zitierung von Datenbank und Monografie. Vor einer Übernahme in dieses öffentliche Repository ist zu klären, ob Weitergabe und Veröffentlichung erlaubt sind.
    - Zitierung: Hanson, J. W. (2016): Cities Database (OXREP databases), Version 1.0, DOI 10.5287/bodleian:eqapevAn8; Hanson, J. W. (2016): An Urban Geography of the Roman World, 100 B.C. to A.D. 300, Oxford.
  - **Places (Pleiades):** https://pleiades.stoa.org/downloads – Ortsverzeichnis der antiken Welt (alle Orte des Barrington Atlas), Lizenz CC BY 3.0. Geeignet zum Abgleich von Namen und Koordinaten.

## Seidenstraße: Quellen aus China und weitere Links (geprüft 20.11.2026)

**Umgesetzt: Seidenstraße der Han**
- Quelle: Hu Yumeng, Yan Bo, Zhang Ping: 两汉丝绸之路交通数据集 / *Traffic data of the Silk Road in the Han dynasty*. China Scientific Data 3 (2018), Nr. 3, DOI 10.11922/csdata.2018.0016.zh.
- Daten: Science Data Bank, DOI 10.57760/sciencedb.611 (früher 10.11922/sciencedb.611), **Lizenz CC BY 4.0**.
- Inhalt:
  - 14 rekonstruierte Hauptlinien von Chang’an bis ans Mittelmeer.
  - Verkehrspunkte der Westlichen (202 v.–8 n. Chr.) und Östlichen Han (25–220 n. Chr.) mit Typ (Hauptstadt, Kommandantur, Kreissitz, Poststation, Pass, Fährstelle, Brücke, Siedlung …), Zeitraum und Namen.
- Aufbereitung `build_han_seidenstrasse.py` → `data/han_seidenstrasse.json`:
  - 269 Stationen; gleiche Orte beider Perioden sind zusammengefasst.
  - Linien vereinfacht (0,015°).
  - Die Lage wird über den chinesischen Namen aus dem Shapefile übernommen.
  - 5 Einträge mit seltenen Schriftzeichen ließen sich keiner Lage zuordnen und fehlen.
- Download: Das Archiv (RAR) der Science Data Bank enthält Dateien mit GBK-kodierten Namen. Windows-`tar` entpackt es erst, wenn die Namen ersetzt sind (Hilfsskript im Arbeitsordner, nicht im Repository).
- Darstellung:
  - Linien hellgold, Stationen als Punkte nach Typ (Poststation blau, Pass orange, Haupt- und Verwaltungssitze gold).
  - Infokarte mit der Rolle für Handel und Verkehr.
  - Sichtbar mit eingeblendetem Han-Reich von 202 v. bis 220 n. Chr.

**Geprüft, (noch) nicht übernommen**

| Link | Inhalt | Warum nicht |
|---|---|---|
| sciengine …70310B4E… (Cheng/Zhang 2018) | Reisen von 15 Reisenden der Mongolenzeit 1218–1353 (u. a. Marco Polo, Ibn Battuta), GIS | **seit 21.11.2026 übernommen** (Reiseberichte), siehe `docs/HANDELSNETZE.md` |
| sciengine …FD62111B… (Xu/Zhang 2018) | Tang-Seidenstraße 618–907, Linien und Stationen jahrgenau | **seit 21.11.2026 übernommen**, siehe `docs/HANDELSNETZE.md` |
| PMC6936881 (Lancuo u. a. 2019) | Modell der Tang–Tibet-Straße (Least-Cost-Pfad) | Tang-Zeit; Modell, keine Belegdaten |
| Frachetti u. a. 2017 (Nature, UCL-Manuskript) | Hochlandrouten der Seidenstraße aus Weidewegen der Nomaden (Flussakkumulation) | Modellergebnis ohne frei verfügbare Geodaten; als Hintergrund für Schülertexte nutzbar |
| dlyj 10.11821/dlyj020210210 | GIS-Rekonstruktion der Südlichen Seidenstraße in China | Seite lädt Inhalte per Skript; Daten nicht frei zugänglich gefunden |
| dlyj 52820 (Lin u. a. 2022) | Dichte und Wirkung der Seidenstraßen (Regression; Knoten Rom, Chang’an, Samarkand) | Auswertung, keine Geodaten; Ergebnisse taugen als Hintergrund |
| LSE WP 371 (Cheng 2024) | Transportkosten Yangtze-Region vs. England, Ming–Qing; Auseinanderlaufen nach 1700 | betrifft 1600–1800, außerhalb der Zeitleiste |
| gis.harvard.edu/china-historical-gis (CHGIS) | Verwaltungseinheiten Chinas ab 222 v. Chr. | Seite blockiert automatische Abrufe; Lizenz vor Übernahme prüfen |

## Handels- und Verkehrsnetze (seit 21.11.2026)

Eigenes Menü mit Landwegen, Wasserwegen und Reiseberichten. Ausführlich mit Datenmodell, Download und Prüfergebnissen: `docs/HANDELSNETZE.md`.

| Netz | Quelle | Lizenz |
|---|---|---|
| Weihrauchstraße Petra – Gaza | Zohar, Erickson-Gini 2019; Zenodo 10.5281/zenodo.3413625; Zeitraum nach UNESCO 1107 | CC BY 4.0 |
| Seidenstraße der Tang | Xu, Zhang 2018; Science Data Bank 10.57760/sciencedb.587 | CC BY 4.0 |
| Straßen der Levante (VIA-TARIQ) | Pažout 2026, Version 1.1; Zenodo 10.5281/zenodo.21981430 | CC BY 4.0 |
| Wegenetz der islamischen Welt | al-Ṯurayyā Gazetteer nach G. Cornu 1983 | CC BY 4.0 |
| Reisende der Mongolenzeit | Cheng, Zhang 2018; Science Data Bank 10.57760/sciencedb.622 | CC BY 4.0 |

Nicht übernommen:
- ArcGIS-Weihrauchstraßen: keine offene Lizenz.
- Ming-Postnetz: CC0, aber späte Ming-Zeit nach 1453, daher zurückgestellt.
- Südliche Seidenstraße, CHGIS, Kaiserkanal (GeoDOI), OWTRAD: nicht verfügbar bzw. nicht prüfbar.
| silkroad.fudan.edu.cn | Seidenstraßen-GIS der Fudan-Universität | nur Web-Anwendung, kein Download |
| zenodo.org/records/22734751 | – | Abruf blockiert (403); Inhalt nicht geprüft |

## Unterseekabel (seit 02.12.2026)

- Eigene Zusammenstellung von 35 Schlüsselkabeln 1851–heute mit Beleg je Kabel (englische Wikipedia) und Ortslagen nach Wikidata; Verläufe schematisch. Dazu 240 Kabel aus OpenStreetMap (ODbL): 70 mit Jahr (nach OpenStreetMap, Wikidata oder Wikipedia), 170 ohne Jahr nur im heutigen Bestand. Ausführlich: `docs/KABEL.md`.
- Geprüft, nicht übernommen: map.kmcd.dev (moderne Kabel nach TeleGeography). Keine offene Lizenz; nur lokal unter `rohdaten/` zum Vergleich der Abdeckung.

## Was eine Übernahme bedeuten würde

1. **Städte aus Hanson** (nach Klärung der Lizenz):
   - Ein Ort erscheint ab seinem Anfangsjahr, aber nur, solange sein Gebiet zum Römischen Reich gehört (wie bisher).
   - Die Zoomstufen ergeben sich aus dem Barrington-Rang (1 → Weltstadt … 4/5 → nur ganz nah).
   - Die Liste ist rund 15-mal so lang wie die bisherige. Die Ausdünnung nach Zoomstufe bleibt daher wichtig.
   - Grenze: Hanson deckt nur das Römische Reich ab. Han-China und die Nachbarreiche bleiben von Hand gepflegt.
2. **Schiffsverkehr aus ORBIS – umgesetzt** (`build_orbis.py` → `data/orbis_schiff.json`):
   - Übernommen werden nur die Schiffsstrecken, nicht die Straßen: 505 Strecken (349 Küste, 56 Hochsee, 5 Fähren, 95 Flüsse). Stromauf und stromab zwischen denselben Orten sind zu einer Flussstrecke zusammengefasst.
   - Die Endpunkte der Schiffsstrecken tragen ORBIS-Kennungen, die um 100 000, 200 000 usw. versetzt sind. Kennung modulo 100 000 ergibt den Ort in `sites_extended.csv`.
   - **Zeitregel:** ORBIS hat keine Jahreszahlen. Eine Strecke ist sichtbar, solange beide Endpunkte in einer römischen Fläche aus `data/reiche.json` liegen (Puffer 0,3°, weil Häfen knapp außerhalb der vereinfachten Küstenflächen liegen können). Beispiele: Rutupiae–Gesoriacum 43–410, Strecken im Westen bis 476. Das ist eine Darstellungsregel und kein Beleg für den Beginn des Verkehrs. Die Infokarte sagt das ausdrücklich.
   - Nur im Abschnitt Antike und nur, wenn das Römische Reich eingeblendet ist.
   - **Darstellung:** einfarbig hellblau (wie bei den Straßen keine Farbcodierung nach Art), Flüsse blasser. Die Art (Küste, Hochsee, Fähre, Fluss) steht im Tooltip und in der Infokarte.
   - Sichtbare Strecken: 250 v. Chr. 50, 100 v. Chr. 248, 30 n. Chr. 447, 117 n. Chr. 505, 470 n. Chr. 380.
3. **Reisezeiten aus ORBIS** (MIT):
   - neuer Schalter, z. B. „Reisezeit ab Rom“, mit Einfärbung der Orte nach Tagen
   - einfaches Wegenetzmodell aus `base_routes.geojson`, nicht das vollständige ORBIS-Modell mit Jahreszeiten und Verkehrsmitteln
4. **Straßen bleiben Itiner-e.** ORBIS und AWMC/DARMC wären ungenauer und haben keine Zeitangaben (siehe `docs/STRASSEN_ZEITMODELL.md`).

## Frühe Hochkulturen: Ägypten, Nubien, Ägäis, Athen und Sparta (geprüft 25.11.2026)

Erzeugt mit `build_fruehe_kulturen.py` → `data/fruehe_reiche.json`. Gebiete sind nur angedeutet; Jahreszahlen sind gerundet und folgen der konventionellen Chronologie. Ereignisse mit geprüfter Belegstelle tragen das Feld `quelle` (im Editor unter „Bisher“ sichtbar). „PDF-S.“ meint die Seite im heruntergeladenen PDF, nicht die gedruckte Seitenzahl.

| Thema | Quelle | Was daraus übernommen bzw. geprüft wurde |
|---|---|---|
| Nubien, Kerma, Grenze des Neuen Reiches | Kuckertz, „Meroe and Egypt“, UCLA Encyclopedia of Egyptology 2021 | Kerma ca. 2400–1450 v. Chr.; Eroberung bis Kurgus (zwischen 4. und 5. Katarakt) zu Beginn der 18. Dynastie → Gebiet „Nubien bis Kurgus“ |
| Megiddo | Nelson, The Battle of Megiddo (1913), S. 5 | „Jahr 23“ Thutmosis’ III. (Annalen von Karnak); absolutes Jahr 1457 v. Chr., nach anderer Chronologie 1482 |
| Hyksos, Auaris | Breasted, A History of Egypt (1905), Buch IV | Einnahme von Auaris nach der Biografie des Ahmose, Sohn der Ebana. Kamose steht dort nicht (Inschriften später gefunden) → ohne Beleg |
| Sethos I., Merenptah, Seevölker | Breasted, Ancient Records of Egypt III (1906), § 574; History of Egypt, S. 464–480 | Feldzüge Sethos’ I. (Reihenfolge unsicher); Merenptahs Gegner Ekwesch, Teresch, Lukka, Scherden, Schekelesch; Peleset unter Ramses III. |
| Götter Ägyptens | Wilkinson, „Anthropomorphic Deities“, UEE 2008, S. 5 und 7 | Triaden Amun–Mut–Chons (Theben) und Ptah–Sachmet–Nefertem (Memphis); Synkretismus Amun-Re |
| Kreta | Journal of Archaeological Research (2023), Bronzezeitliches Kreta, S. 13 und 15 | Zerstörungen 1500–1450 v. Chr., danach Knossos unter Griechisch sprechender Elite (Linear B), Ende im späten 14. Jh.; Thera: hohe gegen niedrige Datierung, Forschung neigt zur Mitte des 16. Jh.; Gipfelheiligtümer Juktas und Petsofas |
| Thera, Kollaps um 1200 | Knapp/Manning, „Crisis in Context“, AJA 120 (2016) | Ursachen des Zusammenbruchs als Bündel und umstritten; Manning vertritt die hohe Thera-Datierung |
| Mykenische Paläste | Bennet, „Palaces and their Regions“, PDF-S. 9; Middleton, Durham-Diss. 2008, Bd. I | Pylos mit zwei Provinzen; Zusammenbruch der Paläste um 1200 v. Chr. |
| „Dunkle Jahrhunderte“ | Kotsonas, „Politics of Periodization“, AJA 120 (2016) | Begriff als umstritten gekennzeichnet |
| Perserkriege, Ionischer Aufstand | Kagan, Yale CLCV 205, Handout „The Persian Wars“; Joyner, ECU 2010 | 499 Aufstand (Athen 20, Eretria 5 Schiffe), 494 Lade und Sepeia, 501 erste Erwähnung des Peloponnesischen Bundes, Didyma 494/3 zerstört |
| Delisch-Attischer Seebund | Kagan, Yale CLCV 205, Handout „The Athenian Empire“ | 478/7 Gründung, 460 Talente, Kasse auf Delos, Naxos um 470, Kasse 454/3 nach Athen, Kalliasfrieden 449 (umstritten), Dreißigjähriger Frieden 445, Schlangensäule mit 31 Städten |
| Peloponnesischer Krieg | Thukydides (Übers. Crawley); Xenophon, Hellenika (Loeb 1918) | Sphakteria (Thuk. IV), Sizilien (VI–VII), Aigospotamoi (Hell. II 1), Königsfrieden, Leuktra |
| Zweiter Attischer Seebund | Marshall, The Second Athenian Confederacy (1905) | 378/7 Gründung (Aristoteles-Dekret, Synhedrion), Bundesgenossenkrieg 357–355 |
| Hethiter und Neuassyrer in Stufen (seit 04.12.2026) | Van De Mieroop, A History of the Ancient Near East (3. Aufl. 2016), mittlere Chronologie | Hethiter: Kerngebiet im Halysbogen um 1650, Kizzuwatna um 1400, Nordsyrien unter Šuppiluliuma I. um 1344, Arzawa unter Muršili II. um 1318. Assyrien: Kernland 911, Til Barsip 856, Tiglat-Pileser III. 745 (Damaskus 732, Babylonien 729), Samaria 722, Memphis 671, Susa um 647, Nabopolassar 626, Ninive 612, Harran 610/609. Ägypten (671–656), Juda und Arzawa-Vasallen: nur im Text bzw. als Teil der Großreichsfläche, Umrisse grob. Eckdaten aus dem Lehrbuchwissen übernommen, **Seitenzahlen nicht einzeln geprüft** |
| Ebene „Seevölker und der Zusammenbruch um 1200 v. Chr.“ (`data/ebenen/seevoelker-um-1200.json`, seit 04.12.2026) | Breasted, Ancient Records III und IV (1906); Breasted, History of Egypt (1905), S. 464–480; Knapp/Manning, AJA 120 (2016); Cline, 1177 B.C. (2014) | Nur belegte Orte, keine Wanderwege: Merenptah 5. Jahr (um 1208), Ramses III. 8. Jahr (um 1177, umstritten), Ugarit und Emar (um 1185), Hattuša, Pylos, Mykene, Enkomi, die fünf Philisterstädte (Beginn umstritten). Verursacher der Zerstörungen meist unbekannt. Cline 2014 nach Kenntnisstand, **Seitenzahlen nicht einzeln geprüft** |

Nicht abrufbar waren am 25.11.2026 (Server lieferte HTML statt PDF): ISAC OIP 8 und SAOC 12, Murnane (Medinet Habu), Brown-Reader, UMass- und Utah-Vorlesungen, OAPEN (Knodell). Sie sind nicht eingeflossen.

## Griechenland und Rom nach dem Grundkurs „Alte Geschichte“ (seit 25.11.2026)

Maßgeblich für Griechenland und Rom ist der Grundkurs „Alte Geschichte“ (Skript des Instituts für Altertumswissenschaften, FSU Jena, WS 2022/23, Redaktionsstand 14.10.2022; im Folgenden GK). Übernommen sind nur Eckdaten und Epochen, in eigenen Worten; Ereignisse tragen im Feld `quelle` die Seite im GK. Das Skript selbst liegt nicht im Repository.

| Bereich | GK | Umsetzung |
|---|---|---|
| Epochen | S. 4, 57, 66 | Leisten „Griechenland“ und „Rom“ über den Reichsspuren und Epochenhinweis in den Infokarten (nur freier Modus); `epochen` in `data/fruehe_reiche.json` |
| Minoer, Mykener | S. 3, 57 | Kreta ab 2000 v. Chr., Aufgabe des Palastes von Knossos um 1200 (frühere Datierung ins 14. Jh. als umstritten genannt); Palastzeit 1450–1200, Nachpalastzeit bis 1050 |
| Athen, Sparta, Theben | S. 58–63 | Archonten 683/82, Drakon, Solon, Peisistratiden, Kleisthenes 508/07; Messenische Kriege; Kasse des Seebunds 455/54, Kalliasfrieden 450/49 (umstritten), Dreißigjähriger Frieden 446/45, Eurymedon um 466; neues Reich „Theben“ (371–335) mit Leuktra, Mantineia, Messenien frei 369 |
| Persien | S. 60, 62 | Ausdehnung in Schritten: Meder 550, Lyder 547/46, Babylon 539, Indus unter Dareios I.; Kunaxa 401, Knidos 394, Königsfriede 386 |
| Makedonien, Diadochen, Hellenismus | S. 63–65 | Philokrates 346, Lamischer Krieg, Diadochenkriege, Königsproklamationen 306, Antigoniden, Syrische Kriege, Makedonische Kriege, Apameia 188, Tag von Eleusis 168 |
| Rom | S. 66–80 | Gebiete ab 753 (legendär) in Schritten bis 300 v. Chr. (`build_fruehe_kulturen.py`), Ereignisse von der Königszeit bis 476 (`build_reiche.py`); Sardinien/Korsika 237, Magnesia 189 (GK nennt „am Mäander“; gemeint ist Magnesia am Sipylos), Gallien 58–51 |
| Karthago, Parther, Sasaniden | S. 65, 68, 72, 76–80 | Ereignisse in den Infokarten der Nachbarreiche |
| Alexanderzug | S. 63, 86 | Ein durchgehender Weg in acht Etappen, Stationen (`alexander_stationen`), Umkehr am Hyphasis 326; Siwa nach Plut. Alex. 27 (GK S. 86) |
| Zitat am Hyphasis | – | Arr. an. 5,26, nur der geprüfte Teilsatz; deutsch nach der gemeinfreien englischen Übersetzung von E. J. Chinnock (London 1884), abgerufen über Wikisource („The Anabasis of Alexander/Book V/Chapter XXVI“) [Übers. d. Verf.]. Der griechische Text war am 25.11.2026 nicht abrufbar (Perseus). Hinweis auf die Gestaltung antiker Reden (Thuk. 1,22, GK S. 81) |
| Völkerwanderung | S. 3, 77–79 | Beginn „um 375“ mit Hinweis, dass das Jahr nicht belegt ist; Rheinübergang 406/07; Gotenfoedus 382; ergänzt: Theoderich nach Italien 489–493, Westgoten nach Vouillé (507) nach Spanien, Langobarden 568; Schlachten Soissons 486 und Vouillé 507; je Zug ein **Auslöser** und **Stationen unterwegs** (Überfälle, Plünderungen, Belagerungen) mit Quellenstelle (u. a. Ammianus, Zosimos, Hieronymus Brief 123, Hydatius, Jordanes, Prokop, Paulus Diaconus); Motive, die in der Forschung umstritten sind, als umstritten gekennzeichnet (`VW_KONTEXT` in `build_reiche.py`) |

## Griechische Poleis und Kolonisation (seit 25.11.2026)

Erzeugt mit `build_poleis.py`; die Rohdaten liegen nur lokal unter `quellen/lokal/poleis/` (per `.gitignore` ausgeschlossen).

| Datei | Quelle | Lizenz |
|---|---|---|
| `data/ebenen/griechische-poleis.json` (911 Poleis), `data/ebenen/delisch-attischer-seebund.json` (274 Mitglieder) | POLIS, Stanford University (digitale Fassung von Hansen/Nielsen, *An Inventory of Archaic and Classical Poleis*, 2004): `polis.stanford.edu/data/master_data_11_19_2013.csv` | **keine Lizenz angegeben** („frei zugänglich für akademische Nutzung“). **Vor einer Veröffentlichung klären** (Anfrage an das Stanford Classics Department) oder auf Pleiades-Koordinaten (CC BY) umstellen. |
| `data/kolonisation.json` (157 Züge Mutterstadt → Kolonie) | Anhang 27 von Hansen/Nielsen 2004, digitalisiert von D. Krasne (v1.0, 2026) | CC BY 4.0 |

Darstellungsregeln: Poleis erscheinen ab ihrem Gründungsdatum (nur für Kolonien bekannt, sonst ab 650 v. Chr.) bis 323 v. Chr. Gründungsdaten in der Notation des Inventars („C6m“ = Mitte 6. Jh.) werden auf ein Jahr umgerechnet und als unsicher markiert. Kolonisationswege sind schematisch: berechnet über Wegpunkte auf See, nicht überliefert. 18 kurze Gründungen unter 60 km (teils ins Binnenland, z. B. Akrai von Syrakus) verlaufen direkt.

## Mittelalter 480–1453 (seit 25.11.2026)

`build_mittelalter.py` → `data/mittelalter_reiche.json`: Byzanz (als Fortsetzung des Reichs „rom“), Langobarden, Kalifate, al-Andalus, christliche Reiche Iberiens, chinesische Dynastien, Liao und Jin, Mongolen, Seldschuken, Fatimiden/Ayyubiden/Mamluken, frühe Osmanen, Ostfranken/HRR, Frankreich, England, Rus, Bulgarien, Ungarn, Polen, Nordindien. Nur angedeutet: von Hand gesetzte Umrisse und gerundete Handbuchdaten; keine Belegstellen je Ereignis. Für den Unterricht als Orientierung gedacht, nicht als Grenzkarte.

Ergänzt am 25.11.2026, damit Mitteleuropa keine Lücken mehr hat:
- Frankenreich 487–843 in Stufen (Chlodwig, Vouillé 507, Burgund/Provence 534/37, Friesland 734, Septimanien 759, Langobardenreich 774, Awarenkriege 796, Sachsen 804) als Teil des Reichs „franken“; Westgoten in Gallien enden 507.
- Neu: Awaren (568–796), Lotharingien und Burgund/Arelat (843–1032), Regnum Italiae (843–962), Kirchenstaat (756–1453), Fürstentum Benevent (bis 1077, beim Reich „langob“), Sizilien und Süditalien (902–1453), Serbien (1180–1453), Litauen (1240–1453), Deutscher Orden (1230–1453), englische Besitzungen in Frankreich (1154–1453), Galizien-Wolhynien (1240–1349).
- Umrisse neu gezogen entlang der Linien, die die Handbücher nennen: Vertrag von Verdun 843 (Schelde, Maas, Saône, Rhône), Elbe und Saale, Enns, Alpenhauptkamm, Pyrenäen, Karpatenbogen, Erzgebirge, Sudeten, Böhmerwald. Stufen für HRR (880, 962, 1032, 1150, 1335), Polen (1138, 1320, 1349), Ungarn (1102 mit Kroatien), Bulgarien (Krum, Simeon, Samuel, Iwan Assen II.), Rus (Kiewer Rus, Nordost-Rus unter der Goldenen Horde), Mongolen-Khanate.
- Zeitlich berichtigt: Byzanz in Italien erst im Gotenkrieg (535–552), Thrakien nach 1354 osmanisch (Adrianopel 1369), Seldschuken in Bagdad ab 1055, sasanidisches Mesopotamien bis 637 und Medien bis 642.

Ergänzt am 03.12.2026 (Issue #10, „Islamische Expansion“):
- Reich „kalifat“ beginnt mit der Hidschra 622: Medina (622–630), Hedschas (630–632), Arabien unter Abu Bakr (632–634), dann Stufen 634, 636, 641, 651, 661 (Kairouan), 698 (Karthago) und 711–750 (Iberien, Transoxanien, Sindh).
- Neue Schlachten: Badr 624, Kadesia 636 (Datum umstritten, 636 oder 637), Nihawand 642. Neue Ereignisse: Hidschra 622, Mekka 630, Ägypten/Nihawand 642, Karthago 698, Iberien und Sindh 711.
- Neue Züge (`wanderungen`, `gruppe: "islam"`, Schalter „Islamische Expansion“): Hidschra 622, Einzug in Mekka 629/30 und acht Eroberungszüge 633–720. Eckdaten nach Kennedy, Hugh: *The Great Arab Conquests. How the Spread of Islam Changed the World We Live In.* London 2007. Wege schematisch.
- Jeder Eroberungszug hält fest: Eroberung hieß nicht Bekehrung. Die Mehrheit der Bevölkerung wurde erst über Jahrhunderte muslimisch.

## Kolonialreiche 1492–1984 (seit 03.12.2026)

`build_kolonialreiche.py` → `data/kolonialreiche.json` (`abschnitt: "neuzeit"`): Spanien, Portugal, Niederlande, Großbritannien, Frankreich, Belgien, Deutschland, Italien, USA und Japan mit 112 Kolonialflächen, je einem Mutterland und 21 Ereignissen. Im freien Modus (Menüabschnitt „Kolonialreiche“, von Anfang an eingeschaltet) und in der Zeitreise der Startseite.

- **Nur angedeutet:** Flächen nach heutigen Staatsgrenzen (Natural Earth 1:110 Mio., gemeinfrei); grobe eigene Umrisse nur für die dreizehn Kolonien, Neufrankreich und die Kapkolonie. Die Mutterländer ebenfalls nach heutigen Grenzen.
- **Jahre:** gerundete Eckdaten aus Handbuchwissen, Beginn der Kolonialherrschaft über den Großteil des heutigen Staatsgebiets bzw. Gründung der Kolonie bis Unabhängigkeit, Abtretung oder Verlust. Nicht einzeln belegt; zum Nachprüfen: Reinhard, *Die Unterwerfung der Welt* (2016), Osterhammel/Jansen, *Kolonialismus* (beide im Register).
- **Bekannte Vereinfachungen:** Viele Kolonien waren lange nur Küstenstützpunkte (Angola, Mosambik, Indonesien, Indien vor 1818); die Notiz je Fläche nennt das. Protektorate und Mandate sind wie Kolonien gezeichnet. Nicht enthalten: russische Expansion über Land, Stützpunkte und kleine Inseln (Goa, Macau, Hongkong, Karibik).
- **Bewertung:** Der Krieg gegen Herero und Nama 1904–1908 ist als Völkermord bezeichnet; die Bundesregierung hat ihn 2021 als solchen anerkannt.
- **Geprüft, nicht übernommen:** historical-basemaps (GPL), CShapes 2.0 (CC BY-NC-SA): Lizenzen passen nicht zu den Grundsätzen.
- **Test:** `node tests/kolonialreiche.test.js` (u. a. keine umgedrehten Flächen an der Datumsgrenze).

## Staaten und Großreiche der Neuzeit (seit 03.12.2026)

`build_neuzeit_staaten.py` → `data/neuzeit_staaten.json`: Für die Zeitreise der Startseite bekommt jeder heutige Staat (Natural Earth) Phasen von 1453 bis heute – Zugehörigkeit zu einem Großreich (Osmanisches Reich, Habsburg, Heiliges Römisches Reich, Russland, Polen-Litauen, Schweden, Dänemark, China, Mogulreich, Persien, Jugoslawien, italienische Staaten) oder eigener Staat (gleiche Farbe wie „heute“). Kolonialzeiten kommen aus `data/kolonialreiche.json`; danach folgt automatisch der eigene Staat (Unabhängigkeit). So baut sich die heutige Staatenwelt Jahr für Jahr auf.

- **Nur angedeutet:** heutige Grenzen, gerundete Eckdaten (Eroberung, Unabhängigkeit, Staatsgründung); Großreiche als Summe heutiger Staaten. Umstrittene Staatlichkeit (Palästina, Westsahara, Somaliland, Kosovo, Nordzypern) ohne eigene Phase; Taiwan mit Hinweis.
- **Datumsgrenze:** Flächen über ±180° (Russland, Fidschi) werden an der Linie geteilt. `node tests/kolonialreiche.test.js` prüft, dass keine Fläche „umgedreht“ ist.
- **Freier Modus (seit 04.12.2026):** Dasselbe Skript schreibt `data/neuzeit_reiche.json` im Format der Kolonialreiche (je Staat und Phase eine Fläche, deutsche Namen). Vorher endeten im freien Modus 1453 fast alle Reiche Europas und Asiens; bis heute waren nur die Kolonialreiche zu sehen. Osmanen, HRR, Mamluken (Ägypten und Syrien 1453–1516/17) und Britische Krone laufen in ihrer bisherigen Spur weiter, eigenständige Staaten bilden eine gemeinsame Spur.
- **Grob zugeschnitten (nur App):** Mit heutigen Grenzen wären vier Großreiche zu Beginn viel zu groß. Russland: Moskau 1453, Nowgorod 1478, Kasan/Astrachan 1552, Sibirien ab 1582, ganz ab 1639. China: Ming ohne Tibet, Xinjiang, Mongolei und Mandschurei bis 1644, Qing ohne Xinjiang bis 1759. Mogulreich: Hindustan 1526, Bengalen 1576, bis zum Dekkan ab 1600. Osmanen in Anatolien: Osten erst ab 1515. Grenzen als gerade Linien, Eckdaten gerundet.
- USA erst ab 1783 (Frieden von Paris); vorher zeigt `data/kolonialreiche.json` die Dreizehn Kolonien.

## Bündnisse und ihre Glieder: `build_buende.py` → `data/buende.json` (seit 04.12.2026)

Weit herausgezoomt erscheint ein Bündnis als eine Fläche, nah herangezoomt (ab der Zoomstufe der Provinzorte) ersetzt die App sie durch ihre Glieder. Läuft nach `build_grenzen.py`; die groben Umrisse werden mit der bereinigten Bundesfläche geschnitten, der Rest wird zum Glied „weitere Gebiete“.

| Bund | Glieder | Quelle |
|---|---|---|
| Peloponnesischer Bund (550–371 v. Chr.) | Sparta mit Messenien, Elis, Korinth, Sikyon und Phleius, Arkadien, Achaia und weitere | Thukydides I und V; Kagan, Yale CLCV 205. Wechsel (Elis 420–400, Mantineia 420–418) nur im Text |
| Delisch-Attischer Seebund (443/2–404 v. Chr.) | Attika und die Tributbezirke: hellespontisch, thrakisch, ionisch, karisch (438/7 mit dem ionischen vereint), Inseln | Meiggs, The Athenian Empire (1972). Vor 443/2 ohne Einteilung |
| Heiliges Römisches Reich (919–1180) | Sachsen, Franken, Lothringen (ab 925), Schwaben, Bayern, Kärnten (ab 976), Österreich (ab 1156), Böhmen, Reichsitalien (ab 962), Burgund (ab 1032) | Keller/Althoff, Gebhardt Bd. 3 (2008). Nach 1180 ohne Gliederung |

Umrisse grob; **Seitenzahlen nicht einzeln geprüft**. Test: `python tests/test_buende_browser.py`.

## Grenzen bereinigen: `build_grenzen.py` (seit 25.11.2026)

Die drei Reichsdateien (`data/reiche.json`, `data/fruehe_reiche.json`, `data/mittelalter_reiche.json`) entstehen unabhängig. `build_grenzen.py` läuft danach und schreibt sie zurück:

1. Grenzen in der Nähe (≤ 0,35°) großer Flüsse und Gebirgskämme werden auf diese Linien gelegt (Saumstücke von 0,6° Länge; jedes Stück gehört ganz zu dem Reich, das es überwiegend bedeckt). Flächen unter 1,5 Grad² (Stadtstaaten, Inseln) bleiben unverändert.
2. Schmale Landstreifen (≤ 1°) zwischen gleichzeitigen Reichen werden etwa auf der Mittellinie geteilt. Große unbesetzte Räume bleiben leer, wenn dort kein Reich belegt ist (z. B. Westalpen vor 15 v. Chr., Walachei um 1000).
3. Gleichzeitige Flächen überdecken sich nicht mehr. Vorrang haben Rom und Han, sonst die kleinere, genauer gezeichnete Fläche; die unterlegene verliert das Gebiet nur für die Jahre der Überschneidung (Zeitabschnitte werden geteilt, neue ids ab 9001). Oberhoheit (Tribut, Lehnshoheit, z. B. Goldene Horde über die Rus) steht im Text, nicht als zweite Fläche. Flächen der Art „einfluss“ bleiben unberührt.
4. Küsten exakt nach `data/land.json`.

Prüfung ohne Änderung: `python build_grenzen.py --pruefen` (Stichjahre alle 25 Jahre; Rückgabewert 1 bei Überlappungen über 0,05 Grad²; kleinere sind Rundungsreste; schmale Lücken zwischen Nachbarn werden nur gemeldet, weil manche historisch richtig sind). Koordinaten werden auf 0,01° (≈ 1 km) gerundet. Stand nach dem Lauf: keine Überlappungen außer Rundungsresten; von 978 schmalen Lücken (Stichjahre) bleiben rund 200, meist historisch freie Räume (Alpen vor der Eroberung, Steppengrenzen, Walachei), einige Grenzstreifen sind noch zu prüfen.

## Historische Geographie: `build_geographie.py` → `data/geographie.json` (seit 25.11.2026)

| Bestandteil | Quelle | Hinweis |
|---|---|---|
| Flussläufe | Natural Earth 1:10 Mio., *Rivers + lake centerlines* und *Rivers Europe* (gemeinfrei, naturalearthdata.com) | heutige Läufe; antike Läufe wichen besonders in Deltas und Schwemmebenen ab |
| Gebirge | Natural Earth 1:10 Mio., *Geography regions* (Umrisse der Gebirge) | Kammlinie = Mittelachse des Umrisses, schematisch |
| Namen, Auswahl | Grundkurs „Alte Geschichte“, Skript FSU Jena, WS 2022/23, Kap. 8 „Historische Geographie“ (S. 41–42) und Karten S. 43–45; Hydaspes und Hyphasis S. 63; Elbe S. 71; Ebro-Grenze S. 68 | Einträge ohne Seitenangabe sind ergänzt und in der Anzeige so gekennzeichnet (Huang He, Jangtse, Haimos, Kaukasos, Zagros, Pindos, Libanos, Mare Ionium, Hellespontos, Parnassos, Vesuv, Ätna) |
| Landschaften | Skript S. 42 („Wichtige antike Landschaften, Provinzen und Städte“) und Karten S. 43–45 | Beschriftungspunkte von Hand gesetzt |

Die Natural-Earth-Daten lädt das Skript einmalig nach `quellen/lokal/naturalearth/` (nicht im Repository). Die App lädt nur `data/geographie.json` vom eigenen Server.

## Weltbilder: `build_weltbilder.py` → `data/weltbilder/` (seit 25.11.2026)

Daten: `weltbilder_plinius.py`, `weltbilder_ebstorf.py`; Belege aus den Volltexten: `weltbilder_quellen.py`. Quellen werden beim ersten Lauf nach `quellen/lokal/weltbilder/` geladen.

| Weltbild | Grundlage | Umgang |
|---|---|---|
| Die Welt nach Plinius (77 n. Chr.) | Plinius, Naturalis historia, Bücher 3–7 und 12: lateinischer Text nach Mayhoff (LacusCurtius); deutsche Übersetzung G. C. Wittstein, Leipzig 1881 (gemeinfrei, OCR-Text von archive.org) | rund 160 Orte, Völker, Flüsse, Gebirge, Meere, Irrtümer und Fabelwesen an heutiger Lage; dazu der Seeweg nach Indien (6,101–106). Der Build sucht jeden Eintrag im lateinischen Text (Buch, §) und den passenden Satz bei Wittstein (Seite, wörtliches Zitat; Stelle über die relative Lage im Buch abgeglichen). Fehlt ein Beleg, bricht er ab. Erläuterungen eigene Worte; Rand der bekannten Welt schematisch; Thule umstritten |
| Ebstorfer Weltkarte (um 1300) | Abbildung: digitale Ausgabe der Leuphana Universität Lüneburg, Wikimedia Commons „Ebstorfer Weltkarte 2.jpg“ (7849 × 7798 px), gemeinfrei; laut Projektleitung kein Urheberrecht beansprucht. Literatur: H. Kugler (Hg.), Die Ebstorfer Weltkarte, Berlin 2007 | rund 160 Datenpunkte. Lage der Beschriftungen auf der Karte nach der interaktiven Leuphana-Ausgabe „HyperEbsKart“ (2008, Transkription H. Kugler), gesucht über den Wortlaut der Beschriftung; übernommen werden nur Lage und die kurze Ortsbeschriftung der Karte selbst, nicht Kuglers Übersetzungen oder Kommentare (wissenschaftliche Ausgabe, § 70 UrhG). Wirkliche Lage und Erläuterungen eigene Angaben; acht Bildfelder (Christus, Paradies, Gog und Magog …) von Hand abgelesen. Datierung umstritten (um 1235 oder um 1300) |

**Schriftrolle:** Kachelpyramide aus dem großen Bild (5 Stufen, 512 px, `img/weltbilder/ebstorf/`, rund 25 MB). Geladen wird nur, was beim Heranzoomen sichtbar ist. Die Kacheln stehen nicht in `js/version.js` und werden nicht offline vorgeladen.

**Projektion der Ebstorfer Karte (optional, Voreinstellung aus):** alle verortbaren Einträge als Passpunkte. Grundlage ist eine Ähnlichkeitsabbildung (Drehung, gleichmäßiger Maßstab), darauf eine geglättete Thin-Plate-Spline zum Anteil 0,8. Die Glättung wählt der Build als kleinste, bei der sich die Karte nicht faltet. Weil sich die Punkte einer Heilskarte stark widersprechen, weichen sie im Mittel rund 4°, einzelne über 20° ab (Werte in `projektion`). Die Darstellung zeigt die Verzerrung, keine „richtige“ Lage.

## Archäologische Funde, Alexanderzug

- `data/ebenen/archaeologische-funde.json`: 33 Funde mit Entstehungszeit, Fundjahr und Aufbewahrungsort (Renfrew/Bahn 2016, Van De Mieroop 2016, George 2003 zum Gilgamesch-Epos, Shaw 2000).
- Alexanderzug in `build_fruehe_kulturen.py` (acht Etappen nach Arrian, *Anabasis* I–VII; Wege schematisch).

## Reichsgrenzen mit Beleg (seit 11.12.2026)

Römische Provinzen nach AWMC geodata (Barrington, ODbL) und Brill-Atlas S. 141/177; Außengrenzen der übrigen antiken Reiche nach Cliopatria v0.2.2 (CC BY 4.0), geprüft und korrigiert am Brill-Atlas zum Neuen Pauly (2010). Für Seleukiden, Ptolemäer, Maurya, Parther, Sasaniden, Han, Kuschan, Xiongnu und Griechisch-Baktrien gelten in einzelnen Zeiträumen aus Atlaskarten georeferenzierte Umrisse (Putzger 1992, Duby 1987, Bryce 2016; `kuratiert/atlas_umrisse.json`). Ausführlich: `docs/REICHSGRENZEN.md`, Issue #20.
