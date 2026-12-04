# -*- coding: utf-8 -*-
"""Reichsgeometrie für schnelles Laden aufteilen (kein Build-Schritt nötig, läuft mit tools/version_setzen.py).

Die Flächen der Reiche machen über 90 % der Reichsdaten aus (data/reiche.json, data/fruehe_reiche.json,
data/mittelalter_reiche.json: zusammen rund 1,3 von 1,4 MB). Beim Start braucht die App aber nur Namen, Jahre,
Ereignisse und Orte; die Flächen eines Reichs erst, wenn es eingeschaltet ist und im eingestellten Jahr besteht.

Erzeugt aus den Quelldateien (die unverändert bleiben – Editor, Landing-Seite und Build-Skripte lesen sie weiter):
  data/kern/<datei>.json   wie die Quelle, aber jede Fläche mit "geometry": null
  data/geo/<reich>.json    { "<Gebiets-ID>": <GeoJSON-Geometrie>, … } für alle Flächen dieses Reichs

    python tools/geometrie_teilen.py            # Dateien erzeugen bzw. aktualisieren
    python tools/geometrie_teilen.py --pruefen  # nur prüfen; Rückgabewert 1, wenn etwas veraltet ist
"""
import json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
QUELLEN = ['reiche', 'fruehe_reiche', 'mittelalter_reiche', 'kolonialreiche', 'neuzeit_reiche']
KERN = os.path.join(ROOT, 'data', 'kern')
GEO = os.path.join(ROOT, 'data', 'geo')


def text(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':')) + '\n'


def erzeugen():
    """Gibt {Pfad: Inhalt} aller Zieldateien zurück."""
    ziele, geo = {}, {}
    for name in QUELLEN:
        quelle = os.path.join(ROOT, 'data', name + '.json')
        if not os.path.exists(quelle): continue
        with open(quelle, encoding='utf-8') as f: d = json.load(f)
        for g in d.get('regionen', []):
            p = g['properties']
            if g.get('geometry') is None: continue
            schon = geo.setdefault(p['reich'], {})
            if str(p['id']) in schon: raise SystemExit('Gebiets-ID doppelt: %s (%s)' % (p['id'], name))
            schon[str(p['id'])] = g['geometry']
            g['geometry'] = None
        ziele[os.path.join(KERN, name + '.json')] = text(d)
    for reich, gebiete in geo.items():
        ziele[os.path.join(GEO, reich + '.json')] = text(gebiete)
    return ziele


def main(pruefen=False):
    ziele, veraltet = erzeugen(), []
    for pfad, inhalt in ziele.items():
        alt = open(pfad, encoding='utf-8').read() if os.path.exists(pfad) else None
        if alt != inhalt:
            veraltet.append(os.path.relpath(pfad, ROOT).replace(os.sep, '/'))
            if not pruefen:
                os.makedirs(os.path.dirname(pfad), exist_ok=True)
                with open(pfad, 'w', encoding='utf-8', newline='\n') as f: f.write(inhalt)
    # Geometrie von Reichen, die es in den Quellen nicht mehr gibt
    soll = set(ziele)
    for ordner in (GEO,):
        if not os.path.isdir(ordner): continue
        for n in os.listdir(ordner):
            p = os.path.join(ordner, n)
            if n.endswith('.json') and p not in soll:
                veraltet.append(os.path.relpath(p, ROOT).replace(os.sep, '/') + ' (überzählig)')
                if not pruefen: os.remove(p)
    return veraltet


if __name__ == '__main__':
    pruefen = '--pruefen' in sys.argv
    v = main(pruefen)
    if pruefen:
        if v:
            print('Geteilte Reichsgeometrie veraltet: ' + ', '.join(v) + '\n-> python tools/geometrie_teilen.py ausführen')
            sys.exit(1)
        print('Geteilte Reichsgeometrie aktuell')
    else:
        print(('Aktualisiert: ' + ', '.join(v)) if v else 'Geteilte Reichsgeometrie war aktuell')
