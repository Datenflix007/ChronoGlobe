# -*- coding: utf-8 -*-
"""Bereitet die Referenzumrisse für den Abgleich der Reichsflächen auf (Issue #20).

Quelle: Cliopatria, Version 0.2.2 (Seshat Global History Databank), Lizenz CC BY 4.0.
    Bennett, J. S. u. a.: Cliopatria – A geospatial database of world-wide political entities from 3400BCE to 2024CE.
    Scientific Data 12 (2025), 247, DOI 10.1038/s41597-025-04516-9.
    Daten: https://github.com/Seshat-Global-History-Databank/cliopatria (Release v0.2.2, Datei cliopatria.geojson).

Jeder Cliopatria-Eintrag ist ein Umriss eines Gemeinwesens mit Anfangs- und Endjahr (FromYear/ToYear, beide
einschließlich). Dieses Skript wählt die Gemeinwesen aus, die einem Reich in ChronoGlobe entsprechen (Tabelle REFERENZ),
vereinfacht die Umrisse (0,03° ≈ 3 km) und schreibt sie nach kuratiert/reichsgrenzen_referenz.json. Die Build-Skripte
lesen nur diese Datei (reichsabgleich.py); die große Rohdatei bleibt lokal.

    python tools/reichsgrenzen_referenz.py [rohdaten/cliopatria/cliopatria.geojson]

Rohdaten herunterladen (rund 47 MB gepackt):
    git clone --depth 1 --branch v0.2.2 https://github.com/Seshat-Global-History-Databank/cliopatria
    und cliopatria.geojson.zip nach rohdaten/cliopatria/ entpacken.
"""
import io, json, os, sys
from shapely.geometry import shape, mapping
from shapely import set_precision

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROH = os.path.join(HERE, 'rohdaten', 'cliopatria', 'cliopatria.geojson')
ZIEL = os.path.join(HERE, 'kuratiert', 'reichsgrenzen_referenz.json')

# ChronoGlobe-Reich → Cliopatria-Gemeinwesen (Feld „Name“). Einträge in Klammern sind in Cliopatria Oberhoheiten oder
# Bündnisse; sie werden nicht verwendet. Reiche ohne passendes Gemeinwesen fehlen hier (z. B. Reich des Odoaker).
REFERENZ = {
    # --- Antike (data/reiche.json) ---
    'rom': ['Roman Kingdom', 'Roman Republic', 'Roman Empire', 'Western Roman Empire', 'Eastern Roman Empire', 'Byzantine Empire'],
    'han': ['Han Dynasty'],
    'karth': ['Carthage'],
    'ptol': ['Ptolemaic Kingdom'],
    'seleu': ['Seleucid Empire'],
    'parth': ['Parthian Empire'],
    'sasan': ['Sasanian Empire'],
    'maurya': ['Maurya Empire'],
    'kusch': ['Kushan Empire', 'Eastern Kushans', 'Western Kushans'],
    'gupta': ['Gupta Empire'],
    'xiong': ['Xiongnu'],
    'xianb': ['Xianbei'],
    'hunnen': ['Hunnic Empire'],
    'franken': ['Salian Franks', 'Ripuarian Franks', 'Kingdom of the Franks'],
    'alaman': ['Kingdom of Alamannia'],
    'westgot': ['Visigothic Kingdom'],
    'sueben': ['Kingdom of the Suebi'],
    'vandal': ['Vandal Kingdom', 'Vandals'],
    'burgund': ['Burgundian Kingdom'],
    'ostgot': ['Ostrogoths', 'Ostrogothic Kingdom'],
    'syagrius': ['Kingdom of Soissons'],
    'osman': ['Ottoman Empire'],
    'angels': ['Anglo-Saxon England'],
}
TOLERANZ = 0.03
BIS_JAHR = 1460   # Zeitleiste der Antike/des Mittelalters endet 1453


def main():
    roh = sys.argv[1] if len(sys.argv) > 1 else ROH
    if not os.path.exists(roh): raise SystemExit('Rohdatei fehlt: %s (siehe Kopf dieses Skripts)' % roh)
    d = json.load(io.open(roh, encoding='utf-8'))
    namen = {n: r for r, ns in REFERENZ.items() for n in ns}
    out = {r: [] for r in REFERENZ}
    gefunden = set()
    for f in d['features']:
        p = f['properties']
        r = namen.get(p['Name'])
        if not r or p.get('Type', 'POLITY') != 'POLITY' or p['FromYear'] > BIS_JAHR: continue
        g = shape(f['geometry']).buffer(0).simplify(TOLERANZ, preserve_topology=True)
        g = set_precision(g, 0.01)
        if g.is_empty: continue
        gefunden.add(p['Name'])
        out[r].append({'gemeinwesen': p['Name'], 'wikidata': p.get('Wikidata') or None,
                       'von': p['FromYear'], 'bis': p['ToYear'] + 1,   # bis wie in ChronoGlobe: erstes Jahr NICHT mehr
                       'geometry': mapping(g)})
    for r in out: out[r].sort(key=lambda s: (s['von'], s['gemeinwesen']))
    fehlt = sorted(set(namen) - gefunden)
    if fehlt: print('Nicht gefunden:', fehlt)
    doc = {
        '_hinweis': 'Referenzumrisse für den Abgleich der Reichsflächen (reichsabgleich.py, Issue #20). Erzeugt mit '
                    'tools/reichsgrenzen_referenz.py aus Cliopatria v0.2.2; vereinfacht auf 0,03°, Koordinaten auf 0,01° '
                    'gerundet. bis = erstes Jahr, in dem der Umriss nicht mehr gilt (Cliopatria: ToYear + 1).',
        'source_id': 'cliopatria-2025',
        'lizenz': 'CC BY 4.0, Bennett u. a. 2025 (Cliopatria, Seshat Global History Databank); verändert: ausgewählt und vereinfacht',
        'reiche': out,
    }
    with io.open(ZIEL, 'w', encoding='utf-8', newline='\n') as fh:
        json.dump(doc, fh, ensure_ascii=False, separators=(',', ':'))
    print('Referenz:', ', '.join('%s %d' % (r, len(v)) for r, v in out.items()))
    print(ZIEL, os.path.getsize(ZIEL), 'Bytes')
    weitere(d)


# ------------------------------------------------------------------------------------------------------------------
#  Weitere Reiche und Völker (Kontext, 300 v. Chr. bis 650 n. Chr.): alle übrigen Cliopatria-Gebilde, die nicht schon als
#  eigenes Reich in ChronoGlobe stehen. Sie füllen die Lücken zwischen den Reichen (Seidenstraße, Kleinasien, Arabien,
#  Indien, Korea …). Ausgeschlossen: Bündnisse und Oberhoheiten (Namen in Klammern, Typ RELATION) und Gebilde, die
#  andere Dateien zeigen (China nach den Han → mittelalter_reiche.json, Kalifat, Awaren, Langobarden, Makedonien,
#  Achämeniden, chinesische Staaten bis 221 v. Chr. → fruehe_reiche.json).
# ------------------------------------------------------------------------------------------------------------------
W_VON, W_BIS = -300, 650
W_ZIEL = os.path.join(HERE, 'kuratiert', 'reichsgrenzen_weitere.json')
W_OHNE = {'Xin Dynasty', 'Tang Dynasty', 'Sui Dynasty', 'Cao Wei', 'Shu Han', 'Eastern Wu', 'Western Jin', 'Eastern Jin', 'Former Qin',
          'Later Zhao', 'Former Zhao', 'Former Yan', 'Later Yan', 'Later Qin', 'Western Qin', 'Former Liang', 'Later Liang', 'Southern Liang',
          'Northern Liang', 'Western Liang', 'Southern Yan', 'Northern Yan', 'Western Yan', 'Xia', 'Cheng Han', 'Northern Wei', 'Eastern Wei',
          'Western Wei', 'Northern Qi', 'Northern Zhou', 'Liu Song Dynasty', 'Southern Qi', 'Liang Dynasty', 'Chen Dynasty', 'Later Western Liang',
          'Gao Kaidao', 'Rashidun Caliphate', 'Avar Khaganate', 'Kingdom of the Lombards', 'Lombards', 'Macedonian Empire', 'Achaemenid Empire',
          'Visigoths', 'Qin', 'Chu', 'Qi', 'Yan', 'Zhao', 'Wei', 'Han', 'Song', 'Lu', 'Wey', 'Xu', 'Zhongshan', 'Eastern Zhou',
          'Brythons', 'Kingdom of Thuringia', 'Duchy of Thuringia', 'Thuringian states'}
DEUTSCH = {
    'Göktürk Khaganate': 'Kök-Türken (Khaganat)', 'Western Göktürks': 'Westtürken', 'Eastern Göktürks': 'Osttürken', 'Rouran Khaganate': 'Rouran',
    'Hephthalites': 'Hephthaliten', 'Kidarites': 'Kidariten', 'Xionites': 'Chioniten', 'Indo-Scythians': 'Indo-Skythen (Saken)',
    'Greco-Bactrian Kingdom': 'Griechisch-Baktrisches Reich', 'Indo-Greeks': 'Indo-Griechen', 'Indo-Parthians': 'Indo-Parther', 'Yuezhi': 'Yuezhi',
    'Wusun': 'Wusun', 'Dayuan': 'Dayuan (Ferghana)', 'Huns': 'Hunnen (vor 370)', 'Gothia': 'Goten (Schwarzmeergebiet)', 'Goths': 'Goten',
    'Scythia': 'Skythen', 'Qin Dynasty': 'Qin-Dynastie', 'Western Chu': 'West-Chu', 'Eighteen Kingdoms': 'Achtzehn Königreiche',
    'Protectorate of the Western Regions': 'Protektorat der Westlichen Regionen', 'Tuyuhun': 'Tuyuhun', 'Tibetan Empire': 'Tibetisches Reich',
    'Yenisei Kyrgyz': 'Jenissei-Kirgisen', 'Southern Xiongnu': 'Südliche Xiongnu', 'Goguryeo': 'Goguryeo', 'Gojoseon': 'Gojoseon',
    'Baekje': 'Baekje', 'Silla': 'Silla', 'Asuka Japan': 'Japan (Asuka-Zeit)', 'Nanyue': 'Nanyue', 'Minyue': 'Minyue', 'Âu Lạc': 'Âu Lạc',
    'Funan': 'Funan', 'Chámpa': 'Champa', 'Chenla': 'Chenla', 'Pyu City-States': 'Pyu-Stadtstaaten', 'Nanda Empire': 'Nanda-Reich',
    'Shunga Empire': 'Shunga-Reich', 'Kanva Dynasty': 'Kanva-Dynastie', 'Satavahana Dynasty': 'Satavahana-Reich', 'Western Satraps': 'Westliche Satrapen',
    'Vakataka Kingdom': 'Vakataka-Reich', 'Mahameghavahana Dynasty': 'Kalinga (Mahameghavahana)', 'Kalinga': 'Kalinga', 'Chalukya Dynasty': 'Chalukya-Reich',
    'Harsha’s Empire': 'Reich des Harsha', "Harsha's Empire": 'Reich des Harsha', 'Maukhari Dynasty': 'Maukhari', 'Maitraka Dynasty': 'Maitraka',
    'Kamarupa Kingdom': 'Kamarupa', 'Late Pallava Empire': 'Pallava-Reich', 'Kalabhra Dynasty': 'Kalabhra', 'Kadamba Empire': 'Kadamba-Reich',
    'Early Pandyas': 'Pandya', 'Pandya Dynasty': 'Pandya', 'Early Cholas': 'Chola', 'Early Cheras': 'Chera', 'Anurādhapura': 'Anuradhapura (Sri Lanka)',
    'Indo-Sasanian Empire': 'Kuschano-Sasaniden', 'Turk Shahis': 'Turk-Shahi', 'Karkota Dynasty': 'Karkota (Kaschmir)', 'Kashmir': 'Kaschmir',
    'Yaudheya Republic': 'Yaudheya', 'Gauda Kingdom': 'Gauda',
    'Kingdom of Armenia': 'Königreich Armenien', 'Kingdom of Pontus': 'Königreich Pontos', 'Kingdom of Cappadocia': 'Königreich Kappadokien',
    'Kingdom of Bithynia': 'Königreich Bithynien', 'Kingdom of Pergamon': 'Königreich Pergamon', 'Galatia': 'Galater', 'Paphlagonia': 'Paphlagonien',
    'Kingdom of Commagene': 'Königreich Kommagene', 'Kingdom of Sophene': 'Sophene', 'Kingdom of Osroene': 'Königreich Osrhoene',
    'Kingdom of Adiabene': 'Adiabene', 'Kingdom of Gordyene': 'Gordyene', 'Atropatene': 'Atropatene', 'Caucasian Albania': 'Kaukasisches Albanien',
    'Caucasian Iberia': 'Kaukasisches Iberien', 'Colchis': 'Kolchis', 'Lazica': 'Lasika', 'Kingdom of Lazica': 'Lasika', 'Georgia': 'Iberien (Georgien)',
    'Balasagan': 'Balasagan', 'Cimmerian Bosporus': 'Bosporanisches Reich', 'Khazaria': 'Chasaren', 'Old Great Bulgaria': 'Großbulgarien',
    'Palmyrene Empire': 'Palmyrenisches Teilreich', 'Gallic Empire': 'Gallisches Sonderreich', 'Nabataeans': 'Nabatäer', 'Judea': 'Judäa (Hasmonäer)',
    'Ghassanids': 'Ghassaniden', 'Lakhmid Kingdom': 'Lachmiden', 'Himyarite Kingdom': 'Himyar', 'Sabaeans': 'Saba', 'Minaeans': 'Maʿin (Minäer)',
    'Qataban': 'Qataban', 'Hadhramaut': 'Hadramaut', 'Kingdom of Axum': 'Aksum', 'Kingdom of Kush': 'Kusch (Meroe)', 'Nobatia': 'Nobatia',
    'Makuria': 'Makuria', 'Alodia': 'Alodia', 'Kingdom of Numidia': 'Königreich Numidien', 'Mauretania': 'Mauretanien', 'Cyrenaica': 'Kyrenaika',
    'Ankhwennefer': 'Ägyptischer Aufstand (Anchwennefer)', 'Kingdom of Lysimachus': 'Reich des Lysimachos', 'Antigonid Macedonia': 'Makedonien (Antigoniden)',
    'Antigonid Dynasty': 'Makedonien (Antigoniden)', 'Greek City-States': 'Griechische Stadtstaaten', 'Greek Colonies': 'Griechische Kolonien',
    'Achaean League': 'Achaiischer Bund', 'Aetolian League': 'Aitolischer Bund', 'Athenian Coalition': 'Athen und Verbündete', 'Rhodes': 'Rhodos',
    'Molossians': 'Molosser', 'Illyrian Kingdom': 'Illyrisches Königreich', 'Thracian Kingdom': 'Thrakisches Königreich', 'Etruscans': 'Etrusker',
    'Mamertines': 'Mamertiner', 'Italian City-States': 'Italische Bundesgenossen', 'Laomedon': 'Laomedon (Syrien)', 'Perdiccas': 'Perdikkas',
    'Polyperchon': 'Polyperchon', 'Norse': 'Skandinavier', 'Scandinavian minor kingdoms': 'Skandinavische Kleinkönigreiche',
    'Kingdom of the Gepids': 'Gepiden', 'Rugiland': 'Rugier', 'Alans': 'Alanen', 'Bavarians': 'Baiern', 'Samo’s Empire': 'Reich des Samo',
    "Samo's Empire": 'Reich des Samo', 'Magna Frisia': 'Friesen', 'Breton Kingdoms': 'Bretonische Königreiche', 'Aquitaine': 'Aquitanien',
    'Dál Riata': 'Dál Riata', 'Duchy of Benevento': 'Herzogtum Benevent', 'Duchy of Spoleto': 'Herzogtum Spoleto', 'Duchy of Tuscia': 'Tuszien',
    'Mahan confederacy': 'Mahan-Bund', 'Jinhan': 'Jinhan', 'Byeonhan confederacy': 'Byeonhan-Bund', 'Kaya confederacy': 'Gaya-Bund',
    'Dongye': 'Dongye', 'Dong-okjeo': 'Okjeo', 'Korean Jin': 'Jin (Korea)', 'Tamna': 'Tamna', 'Trưng sisters': 'Aufstand der Trưng-Schwestern',
    'Early Lý Dynasty': 'Frühe Lý-Dynastie', 'Mayan City-States': 'Maya-Stadtstaaten', 'Classic Veracruz Culture': 'Klassische Veracruz-Kultur',
    'Teotihuacan': 'Teotihuacán', 'Zapotec Civilization': 'Zapoteken (Monte Albán)', 'Tarumanagara': 'Tarumanagara (Java)',
    'Jiaodong Kingdom': 'Königreich Jiaodong', 'Qi Kingdom': 'Königreich Qi (Han-Lehnskönigreich)', 'Kingdom of Henan': 'Königreich Henan', 'Lavo Kingdom': 'Lavo', 'Dabuyid Dynasty': 'Dabuyiden', 'Linjiang': 'Linjiang', 'Liaodong': 'Liaodong',
}


def deutsch(n):
    if n in DEUTSCH: return DEUTSCH[n]
    import re
    for muster, ersatz in [(r'^Kingdom of (.+)$', r'Königreich \1'), (r'^Duchy of (.+)$', r'Herzogtum \1'), (r'^(.+) Dynasty$', r'\1-Dynastie'),
                           (r'^(.+) Empire$', r'\1-Reich'), (r'^(.+) Kingdom$', r'Königreich \1'), (r'^(.+) Khaganate$', r'Khaganat \1'),
                           (r'^(.+) confederacy$', r'\1-Bund'), (r'^(.+) Kingdoms$', r'\1 Königreiche')]:
        if re.match(muster, n): return re.sub(muster, ersatz, n)
    return n


def weitere(d):
    namen = {n for ns in REFERENZ.values() for n in ns}
    out = []
    for f in d['features']:
        p = f['properties']; n = p['Name']
        if p.get('Type', 'POLITY') != 'POLITY' or n.startswith('(') or n in namen or n in W_OHNE: continue
        if p['ToYear'] < W_VON or p['FromYear'] > W_BIS: continue
        g = shape(f['geometry']).buffer(0).simplify(0.04, preserve_topology=True)
        g = set_precision(g, 0.01)
        if g.is_empty or g.area < 0.3: continue
        out.append({'gemeinwesen': n, 'name': deutsch(n), 'wikidata': p.get('Wikidata') or None,
                    'von': max(p['FromYear'], W_VON), 'bis': min(p['ToYear'] + 1, W_BIS), 'geometry': mapping(g)})
    out.sort(key=lambda s: (s['gemeinwesen'], s['von']))
    doc = {'_hinweis': 'Weitere Reiche und Völker (Kontext) 300 v. Chr. bis 650 n. Chr. aus Cliopatria v0.2.2, vereinfacht auf 0,04°; '
                       'erzeugt mit tools/reichsgrenzen_referenz.py. Deutsche Namen nach der Tabelle DEUTSCH im Skript.',
           'source_id': 'cliopatria-2025', 'lizenz': 'CC BY 4.0, Bennett u. a. 2025 (Cliopatria); verändert: ausgewählt, vereinfacht, übersetzt',
           'gebilde': out}
    with io.open(W_ZIEL, 'w', encoding='utf-8', newline='\n') as fh:
        json.dump(doc, fh, ensure_ascii=False, separators=(',', ':'))
    print('Weitere:', len(out), 'Umrisse von', len({s['gemeinwesen'] for s in out}), 'Gebilden ->', W_ZIEL, os.path.getsize(W_ZIEL), 'Bytes')


if __name__ == '__main__':
    main()
