# -*- coding: utf-8 -*-
"""Heutige Staaten für die Zeitreise auf der Startseite: data/staaten_heute.json (GeoJSON).

    python build_staaten_heute.py            # lädt world-atlas 2.0.2 (countries-110m.json) nach rohdaten/staaten/ und baut
    python build_staaten_heute.py <datei>    # aus einer vorhandenen countries-110m.json bauen

Quelle: Natural Earth 1:110 Mio., Admin 0 – Countries (gemeinfrei), als TopoJSON aufbereitet von world-atlas 2.0.2
(Mike Bostock, ISC). Die Seite lädt nur die erzeugte Datei von diesem Server; der Download passiert nur beim Bauen.
Verändert: TopoJSON in GeoJSON umgerechnet, Koordinaten auf 0,01° gerundet, nur Name und Kennziffer behalten.
Hinweis: Natural Earth zeigt De-facto-Grenzen; umstrittene Gebiete sind dort vereinfacht dargestellt.
"""
import io, json, os, sys, urllib.request

ROOT = os.path.dirname(os.path.abspath(__file__))
URL = 'https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json'
ROH = os.path.join(ROOT, 'rohdaten', 'staaten', 'countries-110m.json')
ZIEL = os.path.join(ROOT, 'data', 'staaten_heute.json')


def laden():
    os.makedirs(os.path.dirname(ROH), exist_ok=True)
    roh = urllib.request.urlopen(urllib.request.Request(URL, headers={'User-Agent': 'ChronoGlobe-Build/1.0'}), timeout=60).read()
    io.open(ROH, 'wb').write(roh)
    return ROH


def topo_zu_geo(t, objekt):
    """TopoJSON (quantisiert, Bögen delta-kodiert) → Liste von GeoJSON-Features."""
    sx, sy = t['transform']['scale']; tx, ty = t['transform']['translate']
    boegen = []
    for b in t['arcs']:
        x = y = 0; pts = []
        for dx, dy in b:
            x += dx; y += dy; pts.append([round(x * sx + tx, 2), round(y * sy + ty, 2)])
        boegen.append(pts)

    def bogen(i):
        return boegen[i] if i >= 0 else boegen[~i][::-1]

    def ring(idx):
        out = []
        for i in idx:
            p = bogen(i); out.extend(p if not out else p[1:])
        return out

    feats = []
    for g in t['objects'][objekt]['geometries']:
        if g['type'] == 'Polygon': coords = [ring(r) for r in g['arcs']]
        elif g['type'] == 'MultiPolygon': coords = [[ring(r) for r in poly] for poly in g['arcs']]
        else: continue
        feats.append({'type': 'Feature', 'properties': {'id': g.get('id'), 'name': (g.get('properties') or {}).get('name')},
                      'geometry': {'type': g['type'], 'coordinates': coords}})
    return feats


if __name__ == '__main__':
    pfad = sys.argv[1] if len(sys.argv) > 1 else (ROH if os.path.exists(ROH) else laden())
    t = json.load(io.open(pfad, encoding='utf-8'))
    feats = topo_zu_geo(t, 'countries')
    geo = {'type': 'FeatureCollection',
           'quelle': {'zitat': 'Natural Earth, Admin 0 – Countries, 1:110 Mio., über world-atlas 2.0.2', 'lizenz': 'gemeinfrei (Natural Earth), world-atlas: ISC',
                      'url': 'https://www.naturalearthdata.com/', 'geaendert': 'TopoJSON in GeoJSON umgerechnet, auf 0,01° gerundet',
                      'hinweis': 'De-facto-Grenzen nach Natural Earth; umstrittene Gebiete vereinfacht.'},
           'features': feats}
    io.open(ZIEL, 'w', encoding='utf-8', newline='\n').write(json.dumps(geo, ensure_ascii=False, separators=(',', ':')) + '\n')
    print('%d Staaten → %s (%.0f KB)' % (len(feats), os.path.relpath(ZIEL, ROOT), os.path.getsize(ZIEL) / 1e3))
