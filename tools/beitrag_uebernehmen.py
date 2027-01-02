# -*- coding: utf-8 -*-
"""Übernimmt einen eingereichten Vorschlag in die Daten (Workflow .github/workflows/beitrag.yml).

    python tools/beitrag_uebernehmen.py <beitrag.json> <nummer> <pr-text.md>

- Schülertexte: neuer Wortlaut direkt in data/texte.json
- Neue Themenebene: data/ebenen/<id>.json und Eintrag im Register
- Alles andere (z. B. Reichsgebiete, die aus build_*.py entstehen): Datei in beitraege/, Umsetzung von Hand
Danach Versionsangaben und Prüfungen. Schreibt den Text des Pull Requests und gibt dessen Titel aus.
Der Inhalt stammt von Unbekannten: Er wird nur als Daten behandelt und im Pull Request entschärft.
"""
import datetime, json, os, re, subprocess, sys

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


def texte_uebernehmen(b, hinweise, pr):
    p = pfad('data', 'texte.json'); d = lade(p); nach = {t['id']: t for t in d['texte']}
    for x in b['vorschlag']['texte']:
        t = nach.get(x['text'])
        if not t or x['niveau'] not in t['niveaus']: raise SystemExit('Unbekannter Schülertext: ' + einzeilig(x['text']))
        if t['niveaus'][x['niveau']] != x['alt']: raise SystemExit('Der Text „%s“, Niveau %s, wurde inzwischen geändert.' % (t['titel'], x['niveau']))
        neu = re.sub(r'[ \t]+', ' ', x['neu'].replace('\r', '')).strip()
        bekannt = {str(f['n']) for f in t['fussnoten']}
        vorher, jetzt = set(re.findall(r'\[(\d+)\]', x['alt'])), set(re.findall(r'\[(\d+)\]', neu))
        if jetzt - bekannt: raise SystemExit('Unbekannte Fußnote: ' + ', '.join(sorted(jetzt - bekannt)))
        wo = '„%s“, Niveau %s' % (t['titel'], x['niveau'])
        if vorher - jetzt: hinweise.append('%s: Beleg %s ist weggefallen.' % (wo, ', '.join('[%s]' % n for n in sorted(vorher - jetzt))))
        n = len(re.sub(r'\[\d+\]', '', neu).split()); lo, hi = WORTE[x['niveau']]
        if not lo <= n <= hi: hinweise.append('%s: %d Wörter, vorgesehen sind %d bis %d.' % (wo, n, lo, hi))
        t['niveaus'][x['niveau']] = neu
        pr += ['### ' + wo, '', 'Bisher:', '', zitat(x['alt']), '', 'Vorschlag:', '', zitat(neu), '']
    schreibe(p, d, 1)
    hinweise.append('Übersetzungen dieser Texte sind nicht angepasst.')
    return 'Der neue Wortlaut steht in `data/texte.json`. Nach dem Merge ist er auf der Webseite sichtbar.'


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


def ablegen(b, nr, hinweise, pr):
    z, v = b['ziel'], b['vorschlag']
    name = '%s-vorschlag-%s.json' % (datetime.date.today().isoformat(), nr)
    schreibe(pfad('beitraege', name), b, 2, '\n')
    pr += ['### Was geändert werden soll', '', zitat(z.get('name') or 'Sonstiges'), '', zitat(v['text']), '']
    return 'Dieser Vorschlag ändert noch nichts am Globus. Er liegt als `beitraege/%s` bereit und muss von Hand umgesetzt werden.' % name


def main(datei, nr, ziel):
    if not re.fullmatch(r'[a-z0-9]{6,20}', nr): raise SystemExit('Nummer ungültig')
    c, aus = lauf('node', 'tools/check_beitraege.js', '--datei', os.path.abspath(datei))
    if c: raise SystemExit('Der Vorschlag ist nicht vollständig:\n' + aus)
    b = lade(datei); hinweise, pr = [], []
    if b['art'] == 'neue-ebene': was = ebene_uebernehmen(b, hinweise, pr)
    elif b['vorschlag'].get('texte'): was = texte_uebernehmen(b, hinweise, pr)
    else: was = ablegen(b, nr, hinweise, pr)
    lauf(sys.executable, 'tools/version_setzen.py')
    for cmd in (('node', 'tools/check_beitraege.js'), (sys.executable, 'tools/check_tafelbilder.py'), (sys.executable, 'tools/version_setzen.py', '--pruefen')):
        c, aus = lauf(*cmd)
        if c: raise SystemExit('Prüfung fehlgeschlagen: %s\n%s' % (' '.join(cmd[1:]), aus[-1500:]))
    belege = [q for q in b.get('belege') or [] if q.get('zitat')]
    kopf = ['Vorschlag von der Webseite, Nummer `%s`.' % nr, '', was, '', '### Begründung', '', zitat(b['begruendung']), '']
    if belege: kopf += ['### Belege', ''] + [zitat(q['zitat'] + ('\n' + q['url'] if q.get('url') else '')) + '\n' for q in belege]
    elif b.get('vorschlag', {}).get('sprachlich'): kopf += ['Laut Einreichung nur sprachlich, deshalb ohne Beleg.', '']
    if hinweise: pr += ['### Bitte beim Prüfen beachten', ''] + ['- ' + h for h in hinweise] + ['']
    pr += ['Format, Tafelbilder und Versionsangaben sind automatisch geprüft. Den Inhalt prüft ein Mensch nach `docs/GRUNDREGELN.md`.']
    with open(ziel, 'w', encoding='utf-8', newline='\n') as f: f.write('\n'.join(kopf + pr)[:60000] + '\n')
    print('Vorschlag: ' + einzeilig(b['titel']))


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    if len(sys.argv) != 4: sys.exit(__doc__)
    main(*sys.argv[1:])
