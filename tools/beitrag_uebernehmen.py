# -*- coding: utf-8 -*-
"""Übernimmt einen eingereichten Vorschlag in die Daten (Workflow .github/workflows/beitrag.yml).

    python tools/beitrag_uebernehmen.py <beitrag.json> <nummer> <pr-text.md>

- Tafelbild mit Schülertexten: tafelbilder/<id>/ und data/texte.json
- Neue Themenebene: data/ebenen/<id>.json und Eintrag im Register
- Alles andere (z. B. Reichsgebiete, die aus build_*.py entstehen): Datei in beitraege/, Umsetzung von Hand
Danach Versionsangaben und Prüfungen. Schreibt den Text des Pull Requests und gibt dessen Titel aus.
Der Inhalt stammt von Unbekannten: Er wird nur als Daten behandelt und im Pull Request entschärft.
"""
import base64, datetime, json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORTE = {'A': (80, 100), 'B': (130, 160), 'C': (180, 220)}   # docs/GRUNDREGELN.md, Regel 6


def pfad(*p): return os.path.join(ROOT, *p)
def lade(p):
    with open(p, encoding='utf-8') as f: return json.load(f)
def schreibe(p, d, einzug, ende=''):
    with open(p, 'w', encoding='utf-8', newline='\n') as f: f.write(json.dumps(d, ensure_ascii=False, indent=einzug) + ende)
def lauf(*cmd):
    r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, encoding='utf-8', errors='replace')
    return r.returncode, (r.stdout + r.stderr).strip()


def einzeilig(t, n=90):
    """Für Titel und Commit-Nachricht: eine Zeile, keine Erwähnungen, keine Steuerzeichen."""
    t = re.sub(r'[\x00-\x1f\x7f`<>@]+', ' ', str(t or ''))
    t = re.sub(r'\s+', ' ', t).strip()
    return t if len(t) <= n else t[:n - 1].rstrip() + '…'


def zitat(t):
    """Fremdtext im Pull Request: als Zitat, ohne HTML, Bilder, Erwähnungen und Verweise auf andere Issues."""
    t = str(t or '').replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
    t = re.sub(r'([@#])(?=\w)', '\\1\u200b', t)
    t = re.sub(r'([\[\]!*_`|~\\])', r'\\\1', t)
    return '\n'.join('> ' + z for z in t.replace('\r', '').split('\n'))


NAMEN = {'titel': 'Titel', 'kopf': 'Kopfzeile', 'untertitel': 'Leitfrage', 'beschreibung': 'Beschreibung', 'art': 'Art', 'unterricht': 'Fach und Lehrplan', 'zeitraum': 'Zeitraum',
         'start': 'Startansicht', 'reiche': 'Reiche', 'ebenen': 'Ebenen', 'fokuspunkte': 'Stationen', 'schuelertexte': 'Schülertexte im Menü', 'kurz': 'Kurzbeschreibung',
         'glossar': 'Glossar', 'auftraege': 'Arbeitsaufträge', 'fussnoten': 'Belege'}


def lesbar(w):
    """Wert für den Pull Request: Listen zeilenweise, Objekte als „Schlüssel: Wert“"""
    if w is None: return '(leer)'
    if isinstance(w, str): return w
    if isinstance(w, list): return '\n'.join('– ' + (x if isinstance(x, str) else ', '.join('%s: %s' % (k, v) for k, v in x.items()) if isinstance(x, dict) else str(x)) for x in w) or '(leer)'
    return '\n'.join('%s: %s' % (k, json.dumps(v, ensure_ascii=False) if not isinstance(v, str) else v) for k, v in w.items())


def text_hinweise(t, hinweise, niveaus=None):
    for niv in niveaus or t['niveaus']:
        if niv not in t['niveaus']: continue
        n = len(re.sub(r'\[\d+\]', '', t['niveaus'][niv]).split()); lo, hi = WORTE[niv]
        if not lo <= n <= hi: hinweise.append('„%s“, Niveau %s: %d Wörter, vorgesehen sind %d bis %d.' % (t['titel'], niv, n, lo, hi))


def geaendert(wo, ziel, felder, pr, hinweise):
    """Felder { alt, neu } anwenden; bricht ab, wenn sich der Stand seit dem Vorschlag geändert hat."""
    for k, w in felder.items():
        ort, feld = (ziel['niveaus'], k[-1]) if k.startswith('niveaus.') else (ziel, k)
        name = 'Niveau ' + feld if ort is not ziel else NAMEN.get(k, k)
        if ort.get(feld) != w.get('alt'): raise SystemExit('„%s“, %s, wurde inzwischen geändert.' % (wo, name))
        if ort is not ziel and w.get('alt') and w['neu']:
            weg = sorted(set(re.findall(r'\[\d+\]', w['alt'])) - set(re.findall(r'\[\d+\]', w['neu'])))
            if weg: hinweise.append('„%s“, %s: Beleg %s ist weggefallen.' % (wo, name, ', '.join(weg)))
        if w['neu'] is None: ort.pop(feld, None)
        else: ort[feld] = w['neu']
        pr += ['### „%s“: %s' % (einzeilig(wo), name), '', 'Bisher:', '', zitat(lesbar(w.get('alt'))), '', 'Vorschlag:', '', zitat(lesbar(w['neu'])), '']


def tafelbild_uebernehmen(b, hinweise, pr):
    T, liste = b['tafelbild'], b.get('texte') or []
    rp = pfad('tafelbilder', 'index.json'); reg = lade(rp); tid = T['id']; ids = {x['id'] for x in reg['tafelbilder']}
    if T.get('neu'):
        basis, i = tid, 2
        while tid in ids or os.path.exists(pfad('tafelbilder', tid)): tid = '%s-%d' % (basis[:55], i); i += 1
        os.makedirs(pfad('tafelbilder', tid)); tb = dict({'id': tid}, **T['daten']); tb.setdefault('kopf', 'Digitales Tafelbild'); tb['vorschaubild'] = 'vorschau.jpg'
        reg['tafelbilder'].append({'id': tid}); schreibe(rp, reg, 2, '\n')
        pr += ['### Neues Tafelbild „%s“' % einzeilig(tb['titel']), '', zitat(tb['untertitel'] + '\n' + tb['beschreibung']), '', 'Ordner `tafelbilder/%s/`, %d Stationen.' % (tid, len(tb['fokuspunkte'])), '']
    else:
        if tid not in ids: raise SystemExit('Unbekanntes Tafelbild')
        tb = lade(pfad('tafelbilder', tid, 'tafelbild.json'))
        geaendert(tb['titel'], tb, T.get('felder') or {}, pr, hinweise)

    # Texte: vorhandene dort ändern, wo sie liegen; neue kommen in den Ordner des Tafelbilds
    kp = pfad('data', 'texte.json'); kern = lade(kp); dt = (tb.get('daten') or {}).get('texte')
    eigen_datei = (dt or {}).get('datei') or 'texte.json'; ep = pfad('tafelbilder', tid, eigen_datei); eigen = lade(ep) if dt else {'texte': []}
    alle = {x['id'] for x in kern['texte'] + eigen['texte']}; um, kern_neu, eigen_neu = {}, False, False
    for x in liste:
        if x.get('neu'):
            neu, i = x['id'], 2
            while neu in alle: neu = '%s-%d' % (x['id'][:55], i); i += 1
            um[x['id']] = neu; alle.add(neu); t = dict({'id': neu}, **x['daten']); eigen['texte'].append(t); eigen_neu = True
            pr += ['### Neuer Schülertext „%s“' % einzeilig(t['titel']), '']
            for niv in sorted(t['niveaus']): pr += ['Niveau %s:' % niv, '', zitat(t['niveaus'][niv]), '']
            pr += ['Belege:', '', zitat('\n'.join('[%s] %s' % (f['n'], f.get('frei') or f.get('q')) for f in t.get('fussnoten', []))), '']
            text_hinweise(t, hinweise)
        else:
            wo = eigen if x['id'] in {y['id'] for y in eigen['texte']} else kern
            t = next((y for y in wo['texte'] if y['id'] == x['id']), None)
            if not t: raise SystemExit('Unbekannter Schülertext: ' + x['id'])
            titel = t['titel']; geaendert(titel, t, x['felder'], pr, hinweise)
            if not t['niveaus']: raise SystemExit('„%s“ hat kein Niveau mehr.' % titel)
            text_hinweise(t, hinweise, [k[-1] for k in x['felder'] if k.startswith('niveaus.')])
            if wo is kern: kern_neu = True
            else: eigen_neu = True
            hinweise.append('„%s“: Übersetzungen sind nicht angepasst.' % titel)
    if kern_neu:
        schreibe(kp, kern, 1)
        andere = [lade(pfad('tafelbilder', x, 'tafelbild.json')) for x in ids if x != tid]
        for t in [y for y in liste if not y.get('neu')]:
            mit = [a['titel'] for a in andere if t['id'] in a.get('schuelertexte', [])]
            if mit: hinweise.append('Der Text „%s“ steht auch in: %s.' % (einzeilig(t.get('name') or t['id']), ', '.join(mit)))
    if eigen_neu:
        schreibe(ep, eigen, 1, '\n'); tb.setdefault('daten', {})['texte'] = dt or {'datei': eigen_datei, 'art': 'ergaenzen'}
    if um: tb['schuelertexte'] = [um.get(x, x) for x in tb.get('schuelertexte', [])]
    schreibe(pfad('tafelbilder', tid, 'tafelbild.json'), tb, 2, '\n')

    ziel = pfad('tafelbilder', tid, tb['vorschaubild'])
    if T.get('bild'):
        bild = base64.b64decode(T['bild'])
        if not (bild.startswith(b'\xff\xd8\xff') and bild.rstrip(b'\0').endswith(b'\xff\xd9')): raise SystemExit('Das Vorschaubild ist kein JPEG.')
        with open(ziel, 'wb') as f: f.write(bild)
        pr += ['Das Vorschaubild ist neu (`%s`), bitte ansehen.' % tb['vorschaubild'], '']
    elif not os.path.exists(ziel): raise SystemExit('Das Vorschaubild fehlt.')
    hinweise += ['Lernbereich `%s` ist noch nicht fachlich bestätigt.' % x['lernbereich'] for x in tb.get('unterricht', {}).get('bezuege', []) if T.get('neu') and not x.get('geprueft')]
    return 'Nach dem Merge ist alles auf der Webseite. Ausprobieren: `app.html?tafelbild=%s`.' % tid


def ebene_uebernehmen(b, hinweise, pr):
    e = b['ebene']; rp = pfad('data', 'ebenen', 'index.json'); reg = lade(rp); ids = {x['id'] for x in reg['ebenen']}
    basis, i = e['id'], 2
    while e['id'] in ids or os.path.exists(pfad('data', 'ebenen', e['id'] + '.json')): e['id'] = '%s-%d' % (basis[:55], i); i += 1
    if e['id'] != basis: hinweise.append('Die Kennung „%s“ gab es schon, die Ebene heißt jetzt „%s“.' % (basis, e['id']))
    datei = 'data/ebenen/%s.json' % e['id']; schreibe(pfad(*datei.split('/')), e, 1, '\n')
    von = min(o['von'] for o in e['objekte']); enden = [o.get('bis') for o in e['objekte']]
    reg['ebenen'].append({'id': e['id'], 'name': e['name'], 'farbe': e['farbe'], 'datei': datei, 'von': von,
                          'bis': None if None in enden else max(enden), 'kurz': einzeilig(e['beschreibung'], 160)})
    schreibe(rp, reg, 2, '\n')
    pr += ['### Neue Ebene', '', zitat(e['name'] + '\n' + e['beschreibung']), '', '%d Objekte, Datei `%s`.' % (len(e['objekte']), datei), '']
    return 'Die Ebene ist im Register eingetragen. Nach dem Merge steht sie im Menü unter „Themenebenen“.'


AKTIONEN = {'grenze': 'Grenze verschoben', 'jahre': 'Name oder Jahre', 'entfernen': 'gehört nicht dazu', 'neu': 'neues Gebiet'}


def jahre(g):
    def j(x): return 'heute' if x is None else '%d v. Chr.' % -x if x < 0 else '%d n. Chr.' % x
    return '%s bis %s' % (j(g.get('von')), j(g.get('bis')))


def geojson(v):
    """Gezeichnetes als GeoJSON: GitHub zeigt solche Dateien als Karte"""
    f = []
    for g in v.get('gebiete') or []:
        if g.get('ring'): f.append({'type': 'Feature', 'properties': {'name': g['name'], 'zeit': jahre(g), 'aenderung': AKTIONEN[g['aktion']]}, 'geometry': {'type': 'Polygon', 'coordinates': [g['ring'] + [g['ring'][0]]]}})
    g = v.get('geometrie')
    if g:
        k = g['koordinaten']; typ = {'punkt': 'Point', 'linie': 'LineString', 'flaeche': 'Polygon'}[g['typ']]
        f.append({'type': 'Feature', 'properties': {}, 'geometry': {'type': typ, 'coordinates': [k + [k[0]]] if typ == 'Polygon' else k}})
    return {'type': 'FeatureCollection', 'features': f} if f else None


def ablegen(b, nr, hinweise, pr):
    z, v = b['ziel'], b['vorschlag']
    name = '%s-vorschlag-%s.json' % (datetime.date.today().isoformat(), nr)
    schreibe(pfad('beitraege', name), b, 2, '\n')
    pr += ['### Was geändert werden soll', '', zitat(z.get('name') or 'Sonstiges'), '', zitat(v['text']), '']
    if v.get('felder'): pr += [zitat(lesbar(v['felder'])), '']
    if v.get('gebiete'):
        pr += ['### Gebiete', '', '| Änderung | Gebiet | bisher | neu | Beleg |', '|---|---|---|---|---|']
        for g in v['gebiete']:
            b0 = g.get('bisher') or {}
            pr.append('| ' + ' | '.join(zitat(x)[2:].replace('\n', ' ') for x in (AKTIONEN[g['aktion']], g['name'], '%s: %s' % (b0.get('name', ''), jahre(b0)) if b0 else '', '' if g['aktion'] == 'entfernen' else jahre(g), g.get('beleg', ''))) + ' |')
        pr.append('')
    geo = geojson(v)
    if geo:
        karte = name[:-5] + '.geojson'; schreibe(pfad('beitraege', karte), geo, 1, '\n')
        pr += ['Karte der neuen Grenzen: `beitraege/%s` (in „Files changed“ als Karte ansehen).' % karte, '']
    return 'Dieser Vorschlag ändert noch nichts am Globus. Er liegt als `beitraege/%s` bereit und muss von Hand umgesetzt werden.' % name


def main(datei, nr, ziel):
    if not re.fullmatch(r'[a-z0-9]{6,20}', nr): raise SystemExit('Nummer ungültig')
    c, aus = lauf('node', 'tools/check_beitraege.js', '--datei', os.path.abspath(datei))
    if c: raise SystemExit('Der Vorschlag ist nicht vollständig:\n' + aus)
    b = lade(datei); hinweise, pr = [], []
    if b['art'] == 'neue-ebene': was = ebene_uebernehmen(b, hinweise, pr)
    elif b['art'] == 'tafelbild': was = tafelbild_uebernehmen(b, hinweise, pr)
    else: was = ablegen(b, nr, hinweise, pr)
    lauf(sys.executable, 'tools/version_setzen.py')
    for cmd in (('node', 'tools/check_beitraege.js'), (sys.executable, 'tools/check_tafelbilder.py'), (sys.executable, 'tools/version_setzen.py', '--pruefen')):
        c, aus = lauf(*cmd)
        if c: raise SystemExit('Prüfung fehlgeschlagen: %s\n%s' % (' '.join(cmd[1:]), aus[-1500:]))
    belege = [q for q in b.get('belege') or [] if q.get('zitat')]
    kopf = ['Vorschlag von der Webseite, Nummer `%s`.' % nr, '', was, '', '### Begründung', '', zitat(b['begruendung']), '']
    if belege: kopf += ['### Belege', ''] + [zitat(q['zitat'] + ('\n' + q['url'] if q.get('url') else '')) + '\n' for q in belege]
    elif b.get('ohneInhalt'): kopf += ['Laut Einreichung nur Sprache oder Einstellungen, deshalb ohne Beleg.', '']
    if hinweise: pr += ['### Bitte beim Prüfen beachten', ''] + ['- ' + h for h in hinweise] + ['']
    pr += ['Format, Tafelbilder und Versionsangaben sind automatisch geprüft. Den Inhalt prüft ein Mensch nach `docs/GRUNDREGELN.md`.']
    with open(ziel, 'w', encoding='utf-8', newline='\n') as f: f.write('\n'.join(kopf + pr)[:60000] + '\n')
    print('Vorschlag: ' + einzeilig(b['titel']))


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    if len(sys.argv) != 4: sys.exit(__doc__)
    main(*sys.argv[1:])
