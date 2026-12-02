# -*- coding: utf-8 -*-
"""Prüft die handkuratierten Kabel (kuratiert/kabel.json) gegen ihre Belege.

    python tools/kabel_pruefen.py            # Bericht auf der Konsole, Ergebnis in kuratiert/kabel_pruefung.json

- Kabel: Der Text des angegebenen englischen Wikipedia-Artikels muss jedes Prüfwort aus „pruefen“ enthalten
  (Jahre, Landepunkte). Fehlt eines, gilt die Angabe als nicht belegt.
- Orte: Wikidata-Suche nach dem Ortsnamen; Abstand der eigenen Koordinaten zum nächsten Treffer mit Koordinate.
  Mehr als 40 km Abstand werden gemeldet.

Ruft Wikipedia und Wikidata ab (nur beim Prüfen, nie zur Laufzeit der Seite). Das Ergebnis übernimmt build_kabel.py:
nicht belegte Kabel werden als unsicher markiert und im Bericht genannt.
"""
import io, json, math, os, re, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
QUELLE = os.path.join(ROOT, 'kuratiert', 'kabel.json')
ZIEL = os.path.join(ROOT, 'kuratiert', 'kabel_pruefung.json')
UA = {'User-Agent': 'ChronoGlobe-Datenpruefung/1.0 (Bildungsprojekt)'}
CACHE = os.path.join(ROOT, 'rohdaten', 'kabel', 'pruef_cache')   # Zwischenspeicher (nicht im Repository)
ALLGEMEIN = ['Submarine communications cable', 'List of transatlantic communications cables']   # Überblicksartikel als zusätzliche Belege


def holen(url):
    import hashlib
    os.makedirs(CACHE, exist_ok=True)
    datei = os.path.join(CACHE, hashlib.sha1(url.encode('utf-8')).hexdigest() + '.json')
    if os.path.exists(datei): return json.load(io.open(datei, encoding='utf-8'))
    for versuch in range(6):
        try:
            time.sleep(1.2)   # Wikimedia höflich behandeln
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r:
                d = json.loads(r.read().decode('utf-8'))
            io.open(datei, 'w', encoding='utf-8').write(json.dumps(d))
            return d
        except Exception as e:
            if versuch == 5: raise
            time.sleep(5 * (versuch + 1))


def norm(t):
    t = t.lower().replace('’', "'").replace('‘', "'")
    return re.sub(r'\s+', ' ', t)


def artikel(titel, cache={}):
    if titel not in cache:
        q = urllib.parse.urlencode({'action': 'query', 'prop': 'extracts', 'explaintext': 1, 'redirects': 1, 'format': 'json', 'titles': titel})
        d = holen('https://en.wikipedia.org/w/api.php?' + q)
        seiten = list(d['query']['pages'].values())
        cache[titel] = (seiten[0].get('title'), seiten[0].get('extract') or '') if seiten and 'missing' not in seiten[0] else (None, '')
    return cache[titel]


def km(a, b):
    p1, p2 = math.radians(a[1]), math.radians(b[1]); dl = math.radians(b[0] - a[0])
    return 6371 * math.acos(max(-1, min(1, math.sin(p1) * math.sin(p2) + math.cos(p1) * math.cos(p2) * math.cos(dl))))


def ort_pruefen(name, lng, lat):
    suche = re.sub(r'\s*\(.*?\)', '', name).strip()
    q = urllib.parse.urlencode({'action': 'wbsearchentities', 'search': suche, 'language': 'de', 'uselang': 'de', 'format': 'json', 'limit': 7})
    treffer = holen('https://www.wikidata.org/w/api.php?' + q).get('search', [])
    if not treffer:
        q = urllib.parse.urlencode({'action': 'wbsearchentities', 'search': suche, 'language': 'en', 'format': 'json', 'limit': 7})
        treffer = holen('https://www.wikidata.org/w/api.php?' + q).get('search', [])
    ids = [t['id'] for t in treffer]
    if not ids: return None
    d = holen('https://www.wikidata.org/w/api.php?' + urllib.parse.urlencode({'action': 'wbgetentities', 'ids': '|'.join(ids), 'props': 'claims|labels', 'languages': 'de|en', 'format': 'json'}))
    best = None
    for qid in ids:
        e = d['entities'].get(qid, {}); c = e.get('claims', {}).get('P625')
        if not c: continue
        v = c[0]['mainsnak'].get('datavalue', {}).get('value')
        if not v: continue
        dist = km((lng, lat), (v['longitude'], v['latitude']))
        lab = (e.get('labels', {}).get('de') or e.get('labels', {}).get('en') or {}).get('value', qid)
        if best is None or dist < best['km']: best = {'qid': qid, 'label': lab, 'km': round(dist, 1)}
    return best


def main():
    daten = json.load(io.open(QUELLE, encoding='utf-8'))
    ergebnis = {'stand': time.strftime('%Y-%m-%d'), 'kabel': {}, 'orte': {}}
    print('Kabel gegen Wikipedia:')
    for k in daten['kabel']:
        # Belegt, wenn jedes Prüfwort im eigenen Artikel steht, oder – wenn der eigene Artikel es nicht nennt – zusammen
        # mit dem Jahr in einem Überblicksartikel (im selben Absatz, damit es zum richtigen Kabel gehört)
        eigene = [k['wiki']] if isinstance(k['wiki'], str) else k['wiki']
        titel, text = artikel(eigene[0]); t = norm(' '.join(artikel(w)[1] for w in eigene))
        woerter = list(dict.fromkeys([str(k['von'])] + ([str(k['bis'])] if k.get('bis') else []) + k.get('pruefen', [])))   # Jahre immer mitprüfen
        k['pruefen'] = woerter
        fehlt = [w for w in woerter if norm(w) not in t]
        belegt_in = [x for x in eigene if artikel(x)[0]]
        if fehlt:
            jahr = str(k['von'])
            for a in ALLGEMEIN:
                for absatz in artikel(a)[1].split(chr(10)):
                    na = norm(absatz)
                    if jahr in na and all(norm(w) in na or norm(w) in t for w in k.get('pruefen', [])):
                        fehlt = []; belegt_in.append(a); break
                if not fehlt: break
        ok = bool(titel) and not fehlt
        ergebnis['kabel'][k['id']] = {'artikel': belegt_in, 'belegt': ok, 'fehlt': fehlt,
                                     'urls': ['https://en.wikipedia.org/wiki/' + urllib.parse.quote(x.replace(' ', '_')) for x in belegt_in]}
        print('  %-4s %-36s %s' % ('ok' if ok else 'FEHL', k['id'], ('belegt in: ' + '; '.join(belegt_in)) if ok else ('Artikel fehlt' if not titel else 'fehlt: ' + ', '.join(fehlt))))
    print('Orte gegen Wikidata (Abstand zum nächsten Treffer):')
    for oid, o in daten['orte'].items():
        if o.get('weg'): continue   # Wegpunkte im Meer: keine Orte
        b = ort_pruefen(o['name'], o['lng'], o['lat'])
        ergebnis['orte'][oid] = b
        flag = 'ok' if b and b['km'] <= 40 else 'PRÜF'
        print('  %-4s %-22s %s' % (flag, oid, ('%s (%s) %.1f km' % (b['label'], b['qid'], b['km'])) if b else 'kein Treffer mit Koordinate'))
        time.sleep(0.2)
    io.open(ZIEL, 'w', encoding='utf-8', newline='\n').write(json.dumps(ergebnis, ensure_ascii=False, indent=1) + '\n')
    nb = [i for i, v in ergebnis['kabel'].items() if not v['belegt']]
    no = [i for i, v in ergebnis['orte'].items() if not v or v['km'] > 40]
    print('\n%d Kabel, davon %d nicht vollständig belegt; %d Orte, davon %d zu prüfen.' % (len(daten['kabel']), len(nb), len(daten['orte']), len(no)))


if __name__ == '__main__':
    main()
