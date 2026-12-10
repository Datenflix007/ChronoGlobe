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


if __name__ == '__main__':
    main()
