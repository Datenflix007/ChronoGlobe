# -*- coding: utf-8 -*-
"""Themenebene „Orte in Paulys Realencyclopädie (RE)“ (Issue #21) → data/ebenen/paulys-re.json und Register.

Quelle: Wikidata (CC0). Zu jedem Artikel der RE gibt es dort ein Datenobjekt (gepflegt vom RE-Projekt bei Wikisource):
    P361 (Teil von) = Q1138524 (Paulys Realencyclopädie), P1433 = Band, P3903 = Spalten, P577 = Erscheinungsjahr,
    P921 (Hauptgegenstand) = der beschriebene Ort; dessen Lage: P625 (Koordinaten).
Die Artikeltexte bleiben bei Wikisource; die Ebene verlinkt sie nur (Feld url je Punkt).

    python build_re_orte.py                    # fragt Wikidata ab (query.wikidata.org) und schreibt die Ebene
    python build_re_orte.py --json antwort.json  # verwendet eine gespeicherte Antwort der Abfrage (SPARQL-JSON)

Die App lädt nichts von Wikidata oder Wikisource (docs/REGELN.md, Regel 6); nur der Link in der Infokarte führt dorthin.
"""
import io, json, os, re, sys, urllib.parse, urllib.request
from collections import OrderedDict

HERE = os.path.dirname(os.path.abspath(__file__))
ZIEL = os.path.join(HERE, 'data', 'ebenen', 'paulys-re.json')
INDEX = os.path.join(HERE, 'data', 'ebenen', 'index.json')
ENDPUNKT = 'https://query.wikidata.org/sparql'
ABFRAGE = """SELECT ?art ?titel ?bandLabel ?spalten ?jahr ?subj ?subjLabel ?c ?ws WHERE {
  ?art wdt:P361 wd:Q1138524 ; wdt:P921 ?subj .
  ?subj wdt:P625 ?c .
  OPTIONAL { ?art wdt:P1476 ?titel . }
  OPTIONAL { ?art wdt:P1433 ?band . }
  OPTIONAL { ?art wdt:P3903 ?spalten . }
  OPTIONAL { ?art wdt:P577 ?d . BIND(YEAR(?d) AS ?jahr) }
  OPTIONAL { ?ws schema:about ?art ; schema:isPartOf <https://de.wikisource.org/> . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "de,en,la,mul" . }
}"""
# Darstellungsregel: Die RE beschreibt Orte der Antike. Ein Punkt sagt nichts über Gründung oder Ende des Ortes.
VON, BIS = -800, 640
ID = 'paulys-re'


def abfragen():
    url = ENDPUNKT + '?format=json&query=' + urllib.parse.quote(ABFRAGE)
    req = urllib.request.Request(url, headers={'User-Agent': 'ChronoGlobe-Datenaufbereitung (https://github.com/Datenflix007/ChronoGlobe)',
                                               'Accept': 'application/sparql-results+json'})
    with urllib.request.urlopen(req, timeout=300) as r:
        return json.load(r)


def wert(b, k): return b[k]['value'] if k in b else ''


def band(label):
    m = re.search(r'Band\s+(.+)$', label or '')
    return m.group(1).strip() if m else (label or '?')


def punkt(c):
    m = re.match(r'Point\(([-\d.eE]+) ([-\d.eE]+)\)', c or '')
    if not m: return None
    x, y = float(m.group(1)), float(m.group(2))
    if not (-180 <= x <= 180 and -90 <= y <= 90): return None
    return [round(x, 3), round(y, 3)]


def main():
    args = sys.argv[1:]
    if '--json' in args:
        roh = json.load(io.open(args[args.index('--json') + 1], encoding='utf-8'))
    else:
        roh = abfragen()
    zeilen = roh['results']['bindings']
    orte = OrderedDict()
    for b in zeilen:
        q = wert(b, 'subj').rsplit('/', 1)[-1]
        xy = punkt(wert(b, 'c'))
        if not q or not xy: continue
        art = wert(b, 'art').rsplit('/', 1)[-1]
        ws = wert(b, 'ws')
        o = orte.setdefault(q, {'q': q, 'name': wert(b, 'subjLabel') or q, 'xy': xy, 'artikel': OrderedDict()})
        if art not in o['artikel']:
            o['artikel'][art] = {'titel': wert(b, 'titel') or art, 'band': band(wert(b, 'bandLabel')), 'spalten': wert(b, 'spalten'),
                                 'jahr': wert(b, 'jahr'), 'url': ws}
    objekte = []
    for q, o in sorted(orte.items(), key=lambda kv: kv[1]['name'].lower()):
        arts = sorted(o['artikel'].values(), key=lambda a: (a['jahr'] or '9999', a['titel']))
        def zitat(a):
            s = 'RE %s' % a['band']
            if a['jahr']: s += ' (%s)' % a['jahr']
            if a['spalten']: s += ', Sp. %s' % a['spalten']
            return s + ', s. v. ' + a['titel']
        name = o['name']
        if re.fullmatch(r'Q\d+', name): name = arts[0]['titel']
        obj = {'id': 're-' + q.lower(), 'typ': 'punkt', 'name': name, 'von': VON, 'bis': BIS,
               'beschreibung': ('Artikel in Paulys Realencyclopädie: ' if len(arts) == 1 else '%d Artikel in Paulys Realencyclopädie: ' % len(arts))
                               + '; '.join('„%s“' % a['titel'] for a in arts) + '. Lage nach Wikidata (%s).' % q,
               'beleg': ' · '.join(zitat(a) for a in arts),
               'koordinaten': o['xy']}
        mit_link = [a for a in arts if a['url'].startswith('https://')]
        if mit_link:
            obj['url'] = mit_link[0]['url']
            obj['link'] = 'Artikel „%s“ bei Wikisource' % mit_link[0]['titel']
        objekte.append(obj)
    ebene = {
        'format': 'chronoglobe-ebene/1', 'id': ID, 'name': 'Orte in Paulys Realencyclopädie (RE)', 'farbe': '#c9b37e',
        'beschreibung': 'Orte, Flüsse, Gebirge und Bauten, zu denen „Paulys Realencyclopädie der classischen Altertumswissenschaft“ '
                        '(hg. von Georg Wissowa u. a., 1893–1980) einen Artikel hat – soweit Wikidata den Artikel bereits mit dem '
                        'beschriebenen Ort und dessen Lage verknüpft (%d Orte aus %d Artikeln). Die Infokarte nennt Band, Spalten '
                        'und Jahr und verlinkt den Artikel bei Wikisource.' % (len(objekte), sum(len(o['artikel']) for o in orte.values())),
        'hinweis': 'Darstellungsregel: Alle Punkte sind von 800 v. Chr. bis 640 n. Chr. sichtbar; das ist der Zeitraum der Ebene, nicht die '
                   'Geschichte des Ortes. Die Lage stammt aus Wikidata (heutige oder vermutete antike Lage). Erfasst ist nur der Teil der rund '
                   '97 000 RE-Stichwörter, der in Wikidata schon mit einem Ort verknüpft ist; die Ebene wächst mit dem RE-Projekt bei Wikisource. '
                   'Einzelne Zuordnungen in Wikidata können fehlerhaft sein (z. B. moderner Ort statt antiker Fundstelle).',
        'quellen': [
            {'zitat': 'Paulys Realencyclopädie der classischen Altertumswissenschaft. Neue Bearbeitung, hg. von Georg Wissowa u. a., Stuttgart 1893–1980.',
             'url': 'https://de.wikisource.org/wiki/Paulys_Realencyclop%C3%A4die_der_classischen_Altertumswissenschaft',
             'lizenz': 'Artikeltexte bei Wikisource, gemeinfrei soweit die Schutzfristen abgelaufen sind; hier nur verlinkt'},
            {'zitat': 'Wikidata: Datenobjekte der RE-Artikel (P361 = Q1138524, Hauptgegenstand P921, Koordinaten P625), abgefragt mit build_re_orte.py.',
             'url': 'https://www.wikidata.org/wiki/Q1138524', 'lizenz': 'CC0'},
        ],
        'objekte': objekte,
    }
    with io.open(ZIEL, 'w', encoding='utf-8', newline='\n') as fh:
        json.dump(ebene, fh, ensure_ascii=False, separators=(',', ':'))
    idx = json.load(io.open(INDEX, encoding='utf-8'))
    eintrag = {'id': ID, 'name': ebene['name'], 'farbe': ebene['farbe'], 'datei': 'data/ebenen/%s.json' % ID, 'von': VON, 'bis': BIS,
               'kurz': 'Orte mit einem Artikel in Paulys Realencyclopädie – mit Band, Spalte und Link zu Wikisource'}
    idx['ebenen'] = [e for e in idx['ebenen'] if e['id'] != ID] + [eintrag]
    with io.open(INDEX, 'w', encoding='utf-8', newline='\n') as fh:
        json.dump(idx, fh, ensure_ascii=False, indent=2); fh.write('\n')
    print('RE-Ebene: %d Orte aus %d Artikeln (%d Zeilen) -> %s, %d Bytes' % (len(objekte), sum(len(o['artikel']) for o in orte.values()),
                                                                          len(zeilen), ZIEL, os.path.getsize(ZIEL)))


if __name__ == '__main__':
    main()
