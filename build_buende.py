# -*- coding: utf-8 -*-
"""Glieder von Bündnissen und Reichen für die Nahansicht (data/buende.json).

Weit herausgezoomt zeigt der Globus ein Bündnis als EINE Fläche (Peloponnesischer Bund, Delisch-Attischer Seebund,
Heiliges Römisches Reich). Näher herangezoomt ersetzt die App diese Fläche durch ihre Glieder: Mitglieder, Tributbezirke
oder Herzogtümer, in Tönen der Bundesfarbe und mit eigenem Namen (js/app.js: GLIED, zoomPruefen, visiblePolys).

Läuft NACH build_grenzen.py (liest die bereinigten Flächen aus data/fruehe_reiche.json und data/mittelalter_reiche.json).
Die Glieder sind grobe, von Hand gesetzte Umrisse; sie werden mit der Bundesfläche geschnitten, und was übrig bleibt,
wird zum Rest-Glied („weitere Gebiete“). So deckt die Summe der Glieder die Bundesfläche immer ganz ab.

Quellen (Eckdaten; Seitenzahlen nicht einzeln geprüft, siehe docs/DATENQUELLEN.md):
- Peloponnesischer Bund: Thukydides I und V (Übers. Crawley); Kagan, Yale CLCV 205
- Tributbezirke des Seebunds: Meiggs, Russell: The Athenian Empire, Oxford 1972 (fünf Bezirke ab 443/2, der karische
  ab 438/7 mit dem ionischen vereint)
- Stammesherzogtümer: Keller, Hagen / Althoff, Gerd: Die Zeit der späten Karolinger und der Ottonen (Gebhardt, 10. Aufl.,
  Bd. 3), Stuttgart 2008

    python build_buende.py
"""
import io, json, os
from shapely.geometry import MultiPolygon, Polygon, box, mapping, shape
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
ZIEL = os.path.join(HERE, 'data', 'buende.json')
ERSTE_ID = 6001

# Bund → Liste der Glieder: (Name, Art, von, bis, Umriss oder None = Rest, Hinweis). Reihenfolge = Vorrang beim Schneiden.
GLIEDER = {
    'sparta': [
        ('Sparta (Lakonien und Messenien)', 'Vormacht', -550, -371,
         Polygon([[21.5, 37.45], [22.6, 37.45], [23.3, 36.8], [22.9, 36.3], [22.4, 36.3], [21.5, 36.7]]),
         'Führt den Bund; die Messenier sind als Heloten unterworfen.'),
        ('Elis', 'Mitglied', -550, -371, Polygon([[21.0, 38.05], [21.85, 38.05], [21.85, 37.45], [21.0, 37.5]]),
         '420–400 v. Chr. mit Argos und Athen verbündet und gegen Sparta (Thukydides V).'),
        ('Korinth', 'Mitglied', -550, -371, Polygon([[22.65, 38.25], [23.25, 38.05], [23.05, 37.75], [22.65, 37.8]]),
         'Wichtigster Verbündeter Spartas, Seemacht; drängt 432 v. Chr. zum Krieg gegen Athen (Thukydides I).'),
        ('Sikyon und Phleius', 'Mitglieder', -550, -371, Polygon([[22.3, 38.12], [22.7, 38.05], [22.7, 37.8], [22.3, 37.85]]),
         'Kleinere Poleis zwischen Korinth und Arkadien.'),
        ('Arkadien (Tegea, Mantineia und andere)', 'Mitglieder', -550, -371,
         Polygon([[21.85, 38.0], [22.65, 38.0], [22.65, 37.35], [21.85, 37.45]]),
         'Tegea ist seit etwa 550 v. Chr. mit Sparta verbündet; Mantineia verlässt den Bund 420–418 v. Chr. (Thukydides V).'),
        ('Achaia und weitere Gebiete', 'Mitgliedschaft wechselnd', -550, -371, None,
         'Die Städte Achaias bleiben lange neutral (Pellene ist früh Mitglied); Argos ist nie Mitglied.'),
    ],
    'athen': [
        ('Attika (Athen)', 'Vormacht', -443, -404, Polygon([[23.3, 38.35], [24.15, 38.35], [24.15, 37.6], [23.55, 37.6], [23.3, 37.95]]),
         'Athen führt den Bund, verwahrt seit 454/3 v. Chr. die Bundeskasse und setzt die Tribute fest.'),
        ('Hellespontischer Bezirk', 'Tributbezirk', -443, -404, box(26.1, 39.6, 30.5, 41.6),
         'Städte an Hellespont, Propontis und Bosporus, darunter Byzantion und Kyzikos.'),
        ('Thrakischer Bezirk', 'Tributbezirk', -443, -404, box(22.6, 39.75, 26.1, 41.4),
         'Städte der Chalkidike und der thrakischen Küste, dazu Thasos.'),
        ('Ionischer Bezirk', 'Tributbezirk', -443, -438, box(25.6, 37.35, 30.5, 39.6),
         'Ionische und äolische Küstenstädte wie Milet, Ephesos und Erythrai.'),
        ('Karischer Bezirk', 'Tributbezirk', -443, -438, box(26.8, 35.4, 30.5, 37.35),
         'Karien, Rhodos und Kos; 438/7 v. Chr. mit dem ionischen Bezirk vereint.'),
        ('Ionisch-Karischer Bezirk', 'Tributbezirk', -438, -404, box(25.6, 35.4, 30.5, 39.6),
         'Seit 438/7 v. Chr. sind der ionische und der karische Bezirk vereint.'),
        ('Inselbezirk', 'Tributbezirk', -443, -404, None,
         'Kykladen, Euböa, Aigina und weitere Inseln. Lesbos, Chios und Samos stellen anfangs Schiffe statt Tribut.'),
    ],
    'hrr': [
        ('Reichsitalien (Regnum Italiae)', 'Königreich', 962, 1180, Polygon([[6.5, 46.0], [9.0, 46.6], [13.8, 46.6], [13.8, 45.5], [12.5, 44.0], [13.8, 43.0], [14.5, 41.5], [11.5, 41.5], [9.5, 44.2], [7.5, 43.8], [6.5, 44.5]]),
         'Seit Otto I. (951/962) mit dem Reich verbunden; die Herrschaft bleibt oft locker.'),
        ('Königreich Burgund (Arelat)', 'Königreich', 1032, 1180, Polygon([[4.0, 43.3], [7.5, 43.6], [7.6, 45.0], [7.9, 46.3], [7.0, 47.6], [5.5, 47.9], [4.6, 46.5], [4.3, 45.0]]),
         '1032/33 durch Erbe an Konrad II.; von der Provence bis zur Freigrafschaft.'),
        ('Herzogtum Kärnten', 'Herzogtum', 976, 1180, Polygon([[12.3, 46.3], [16.2, 46.3], [16.2, 47.4], [13.0, 47.25]]),
         '976 von Bayern abgetrennt.'),
        ('Herzogtum Österreich', 'Herzogtum', 1156, 1180, Polygon([[13.7, 48.8], [15.0, 49.05], [17.1, 48.8], [17.1, 47.7], [15.0, 47.6], [13.7, 48.0]]),
         '1156 im Privilegium minus von Bayern abgetrennt.'),
        ('Böhmen (mit Mähren)', 'Herzogtum', 962, 1180, Polygon([[12.1, 50.3], [14.3, 51.05], [16.5, 50.45], [18.2, 49.8], [17.1, 48.8], [15.0, 49.05], [13.7, 48.8], [12.4, 49.5]]),
         'Böhmische Herzöge erkennen die Oberhoheit des Reiches an; Mähren seit 1029 böhmisch.'),
        ('Herzogtum Sachsen', 'Stammesherzogtum', 919, 1180, Polygon([[6.6, 53.7], [11.0, 54.5], [12.6, 53.6], [12.6, 51.0], [10.0, 50.6], [9.6, 51.3], [8.4, 51.3], [7.0, 51.9]]),
         'Mit Westfalen, Engern und Ostfalen; Heimat der Ottonen. 1180 nach dem Sturz Heinrichs des Löwen zerschlagen.'),
        ('Herzogtum Franken', 'Stammesherzogtum', 919, 1180, Polygon([[7.5, 51.3], [9.6, 51.3], [10.0, 50.6], [12.0, 50.4], [11.6, 49.1], [9.6, 49.0], [8.1, 49.4], [7.4, 50.2]]),
         'Rhein- und Mainfranken; nach 939 ohne eigenen Herzog, unmittelbar beim König.'),
        ('Herzogtum Lothringen', 'Stammesherzogtum', 925, 1180, Polygon([[2.5, 51.4], [4.4, 53.5], [6.6, 53.7], [7.0, 51.9], [7.5, 51.3], [7.4, 50.2], [8.1, 49.4], [7.6, 48.2], [5.5, 47.8], [4.8, 48.8], [3.4, 50.0], [2.5, 50.8]]),
         'Seit 925 beim Ostfrankenreich, 959 in Ober- und Niederlothringen geteilt.'),
        ('Herzogtum Schwaben', 'Stammesherzogtum', 919, 1180, Polygon([[7.6, 48.2], [8.1, 49.4], [9.6, 49.0], [10.9, 48.6], [10.9, 47.3], [9.6, 46.4], [7.0, 46.2], [6.0, 46.8], [7.0, 47.6]]),
         'Alemannien mit dem Elsass und der heutigen Ostschweiz.'),
        ('Herzogtum Bayern', 'Stammesherzogtum', 919, 1180, Polygon([[10.9, 48.6], [11.6, 49.1], [12.4, 49.5], [13.7, 48.8], [16.3, 48.6], [16.6, 46.9], [15.0, 46.4], [12.0, 46.4], [10.9, 47.3]]),
         'Mit der Mark an der Donau (bis 1156) und Kärnten (bis 976).'),
        ('Weitere Reichsgebiete', 'Marken und Grenzräume', 919, 1180, None,
         'Marken an Elbe und Saale, Friesland und andere Räume ohne eigenes Herzogtum in dieser Darstellung.'),
    ],
}
BUND_NAME = {'sparta': 'Peloponnesischer Bund', 'athen': 'Delisch-Attischer Seebund', 'hrr': 'Heiliges Römisches Reich'}


def geom_aus(g):
    g = g.buffer(0).simplify(0.01, preserve_topology=True)
    teile = [orient(p, sign=-1.0) for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area >= 0.004]
    if not teile: return None
    g = teile[0] if len(teile) == 1 else MultiPolygon(teile)
    m = json.loads(json.dumps(mapping(g)))
    def rnd(o): return [rnd(v) for v in o] if isinstance(o, list) else round(o, 2)
    return {'type': m['type'], 'coordinates': rnd(m['coordinates'])}


def main():
    flaechen = []
    for d in ('fruehe_reiche.json', 'mittelalter_reiche.json'):
        dat = json.load(io.open(os.path.join(HERE, 'data', d), encoding='utf-8'))
        flaechen += [f for f in dat['regionen'] if f['properties']['reich'] in GLIEDER and f['properties'].get('art', 'kern') == 'kern']
    glieder, nid = [], ERSTE_ID
    for f in flaechen:
        p, F = f['properties'], shape(f['geometry']).buffer(0)
        liste = [g for g in GLIEDER[p['reich']] if g[2] < p['bis'] and p['von'] < g[3]]
        if not liste: continue
        schnitte = sorted({p['von'], p['bis']} | {j for g in liste for j in (g[2], g[3]) if p['von'] < j < p['bis']})
        for a, b in zip(schnitte, schnitte[1:]):
            akt = [g for g in liste if g[2] <= a and b <= g[3]]
            if not akt: continue   # Zeitabschnitt ohne Gliederung: die Bundesfläche bleibt ganz
            belegt, nr = None, 0
            for name, art, von, bis, umriss, hinweis in akt:
                g = F if umriss is None else F.intersection(umriss)
                if belegt is not None: g = g.difference(belegt)
                geo = geom_aus(g) if not g.is_empty else None
                if geo is None: continue
                belegt = g if belegt is None else unary_union([belegt, g])
                glieder.append({'type': 'Feature', 'properties': {'id': nid, 'reich': p['reich'], 'flaeche': p['id'], 'name': name, 'art': art,
                                'bund': BUND_NAME[p['reich']], 'hinweis': hinweis, 'von': a, 'bis': b, 'nr': nr}, 'geometry': geo})
                nid += 1; nr += 1
            rest = F.difference(belegt).area if belegt is not None else F.area
            if rest > 0.05: print('Achtung: %s %d–%d nicht ganz gegliedert (%.2f Grad²)' % (p['name'], a, b, rest))
    daten = {'_hinweis': 'Glieder von Bündnissen und Reichen für die Nahansicht (Mitglieder, Tributbezirke, Herzogtümer). Grobe Umrisse, '
                         'mit der Bundesfläche geschnitten; „flaeche“ = id der Bundesfläche, die sie ersetzen. Erzeugt mit build_buende.py.',
             'glieder': glieder}
    with io.open(ZIEL, 'w', encoding='utf-8', newline='\n') as fh:
        json.dump(daten, fh, ensure_ascii=False, separators=(',', ':'))
    print('Glieder:', len(glieder), '→', os.path.relpath(ZIEL, HERE), os.path.getsize(ZIEL), 'Bytes')


if __name__ == '__main__':
    main()
