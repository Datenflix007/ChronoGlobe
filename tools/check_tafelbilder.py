# -*- coding: utf-8 -*-
"""Prüft alle Tafelbilder: tafelbilder/index.json und jedes tafelbilder/<id>/tafelbild.json.

    python tools/check_tafelbilder.py

Geprüft werden Pflichtfelder und Typen, id = Ordnername, Startansicht, Zeitraum (ohne Jahr 0), Reiche (gegen
data/reiche.json), Ebenen, Fokuspunkte, Stundenablauf, Lehrerhinweise und alle referenzierten Dateien (Vorschaubild, Markdown,
Daten-Overlays, die gültiges JSON sein müssen). Ordner, die mit „_“ beginnen (z. B. _vorlage), werden als Vorlage
nur auf gültiges JSON geprüft. Rückgabewert 1 bei Fehlern – nach jeder Kernänderung ausführen (docs/REGELN.md).
"""
import io, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TB = os.path.join(ROOT, 'tafelbilder')
EBENEN = {'orte', 'schlachten', 'vw', 'limes', 'geo', 'handel', 'land', 'see', 'waren', 'gesandt', 'karawanen', 'strassen', 'schiff', 'hanseide', 'zh', 'bilder', 'netze', 'weltbild'}
AKTIV_EXTRA = {'strassen_ehemals', 'strassen_animieren', 'weltbild_projektion'}
DATEN = {'reiche', 'handel', 'zhenghe', 'texte', 'literatur', 'roemerstrassen', 'orbis_schiff', 'vignetten', 'fruehe_reiche', 'han_seidenstrasse', 'limes', 'netze'}
# Handels- und Verkehrsnetze (data/netze/index.json): Datenschlüssel netz_<id>, in ebenen.aktiv.netze als Liste von ids
try:
    NETZ_IDS = {n['id'] for n in json.load(io.open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data', 'netze', 'index.json'), encoding='utf-8'))['netze'] if n.get('status') == 'verfuegbar'}
except (OSError, ValueError, KeyError):
    NETZ_IDS = set()
try:
    WELTBILD_IDS = {w['id'] for w in json.load(io.open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data', 'weltbilder', 'index.json'), encoding='utf-8'))['weltbilder']}
except Exception:
    WELTBILD_IDS = set()
DATEN |= {'netz_' + i for i in NETZ_IDS}
fehler, warnungen = [], []


def F(tb, msg): fehler.append('%s: %s' % (tb, msg))
def W(tb, msg): warnungen.append('%s: %s' % (tb, msg))


def lade(p):
    with io.open(p, encoding='utf-8') as f: return json.load(f)


# Lehrplan (data/lehrplan/) und weitere Materialien (materialien/index.json) für die Suche auf der Startseite
LEHRPLAN = lade(os.path.join(ROOT, 'data', 'lehrplan', 'thueringen_gymnasium.json'))
LERNBEREICHE = {b['id']: b for b in LEHRPLAN['lernbereiche']}


def unterricht_pruefen(tid, u):
    if not isinstance(u, dict): W(tid, 'unterricht fehlt: nur über Titel und Beschreibung auffindbar'); return
    for b in u.get('bezuege', []):
        lb = LERNBEREICHE.get(b.get('lernbereich'))
        if not lb: F(tid, 'unterricht: unbekannter Lernbereich „%s“' % b.get('lernbereich')); continue
        if not set(b.get('klassen', [])) <= set(lb['klassen']): F(tid, 'unterricht: klassen passen nicht zu „%s“' % lb['id'])
    for k in ('themen', 'schlagwoerter'):
        if not isinstance(u.get(k, []), list) or any(not isinstance(x, str) or not x for x in u.get(k, [])): F(tid, 'unterricht: %s ist eine Liste von Texten' % k)


def lehrplan_pruefen():
    if len(LERNBEREICHE) != len(LEHRPLAN['lernbereiche']): F('lehrplan', 'doppelte IDs')
    for b in LEHRPLAN['lernbereiche']:
        if b.get('plan') not in LEHRPLAN['plaene']: F('lehrplan', '%s: unbekannter Plan' % b['id'])
        if not b.get('titel') or not b.get('klassen') or any(k not in range(5, 13) for k in b['klassen']): F('lehrplan', '%s: titel oder klassen ungültig' % b['id'])
    for m in lade(os.path.join(ROOT, 'materialien', 'index.json'))['materialien']:
        mid = 'materialien/%s' % m.get('id')
        if m.get('art') != 'bild': F(mid, 'art muss „bild“ sein')
        for k in ('titel', 'datei', 'quelle', 'lizenz'):
            if not m.get(k): F(mid, '%s fehlt' % k)
        if m.get('datei') and not os.path.isfile(os.path.join(ROOT, 'materialien', m['datei'])): F(mid, 'Datei fehlt: %s' % m['datei'])
        unterricht_pruefen(mid, m.get('unterricht'))


# Handgriffe des Stundenablaufs (js/ablauf.js → TUN)
ABLAUF_ART = {'ansicht', 'zeitfahrt', 'rolle', 'hinweise', 'qr', 'rechte', 'zurueckholen', 'gruppen', 'gruppenwahl', 'auslosen', 'uhr', 'uhr-aus', 'pause', 'beenden'}


def ablauf_pruefen(tid, t, d, reiche):
    def f(msg): F(tid, 'ablauf: ' + msg)
    def zahl(x): return isinstance(x, (int, float)) and not isinstance(x, bool) and x >= 0
    fokus = {x.get('id') for x in t.get('fokuspunkte', [])}
    reiter = {x.get('id') for x in (t.get('lehrerhinweise') or {}).get('reiter', [])} | {'ablauf'}
    pids = [p.get('id') for p in d['phasen']]
    if not pids or None in pids or len(pids) != len(set(pids)): f('jede Phase braucht eine eigene id')
    for p in d['phasen']:
        wo = 'Phase „%s“' % p.get('id')
        if not p.get('titel') or not zahl(p.get('minuten')): f('%s: titel und minuten (Zahl) fehlen' % wo)
        if not p.get('schritte'): f('%s: schritte fehlen' % wo)
        summe = 0
        for s in p.get('schritte', []):
            if not s.get('text'): f('%s: Schritt ohne text' % wo)
            if 'minuten' in s:
                if zahl(s['minuten']): summe += s['minuten']
                else: f('%s: schritte.minuten muss eine Zahl sein' % wo)
            for a in s.get('tun', []):
                art = a.get('art')
                if art not in ABLAUF_ART: f('%s: unbekannte art „%s“' % (wo, art)); continue
                rs = a.get('reiche')
                for r in (rs if isinstance(rs, list) else []) + a.get('dazu', []) + ([a.get('reich')] if art == 'rolle' else []):
                    if r not in reiche: f('%s: unbekanntes Reich „%s“' % (wo, r))
                if isinstance(rs, str) and rs != 'alle': f('%s: reiche ist eine Liste oder "alle"' % wo)
                if isinstance(a.get('fokus'), str) and a['fokus'] not in fokus: f('%s: unbekannter Fokuspunkt „%s“' % (wo, a['fokus']))
                for k in ('jahr', 'von', 'bis'):
                    if k in a and not jahr_ok(a[k]): f('%s: %s ist kein gültiges Jahr' % (wo, k))
                if art == 'zeitfahrt' and not ('von' in a and 'bis' in a): f('%s: zeitfahrt braucht von und bis' % wo)
                if art == 'uhr' and not a.get('minuten'): f('%s: uhr braucht minuten' % wo)
                if art == 'hinweise' and a.get('reiter', 'ablauf') not in reiter: f('%s: unbekannter Reiter „%s“' % (wo, a.get('reiter')))
        if summe > p.get('minuten', 0): W(tid, 'ablauf: %s: Schritte dauern zusammen länger (%s min) als die Phase' % (wo, summe))


def jahr_ok(j): return isinstance(j, int) and j != 0 and -5000 < j < 3000


lehrplan_pruefen()
reiche = set(lade(os.path.join(ROOT, 'data', 'reiche.json'))['meta'].keys())
reiche |= {'ming'}
for _n in ('fruehe_reiche', 'mittelalter_reiche', 'kolonialreiche', 'neuzeit_reiche'): reiche |= set(lade(os.path.join(ROOT, 'data', _n + '.json'))['meta'])
TEXTE = lade(os.path.join(ROOT, 'data', 'texte.json'))['texte']
LITERATUR = {x['id'] for x in lade(os.path.join(ROOT, 'data', 'literatur.json'))['titel']}


def texte_pruefen(wo, liste):
    """Schülertexte (data/texte.json und tafelbilder/<id>/texte.json): Aufbau und Belegzeichen"""
    for x in liste:
        n = 'Schülertext „%s“' % x.get('id')
        if not re.match(r'^[a-z0-9][a-z0-9-]{1,59}$', x.get('id') or ''): F(wo, n + ': ungültige id')
        if not x.get('titel') or not x.get('niveaus') or set(x['niveaus']) - {'A', 'B', 'C'}: F(wo, n + ': titel und niveaus (A, B, C) fehlen'); continue
        fn = {f.get('n') for f in x.get('fussnoten', [])}
        for f in x.get('fussnoten', []):
            if not f.get('frei') and f.get('q') not in LITERATUR: F(wo, '%s: Beleg %s ohne bekannten Titel' % (n, f.get('n')))
        for niv, t in x['niveaus'].items():
            for z in set(map(int, re.findall(r'\[(\d+)\]', t))) - fn: F(wo, '%s, Niveau %s: Belegzeichen [%d] ohne Beleg' % (n, niv, z))


texte_pruefen('data/texte.json', TEXTE)

try: index = lade(os.path.join(TB, 'index.json'))
except Exception as e: print('FEHLER tafelbilder/index.json:', e); sys.exit(1)
ids = [e.get('id') for e in index.get('tafelbilder', [])]
if len(ids) != len(set(ids)): F('index.json', 'doppelte IDs')
for d in sorted(os.listdir(TB)):
    if os.path.isdir(os.path.join(TB, d)) and not d.startswith('_') and d not in ids: W('index.json', 'Ordner „%s“ ist nicht eingetragen' % d)

for d in sorted(os.listdir(TB)):
    if d.startswith('_') and os.path.isdir(os.path.join(TB, d)):
        try: lade(os.path.join(TB, d, 'tafelbild.json'))
        except Exception as e: F(d, 'Vorlage: tafelbild.json ungültig: %s' % e)

for tid in ids:
    ordner = os.path.join(TB, tid or '')
    if not tid or not re.match(r'^[a-z0-9][a-z0-9-]{0,59}$', tid): F(str(tid), 'ungültige ID (a–z, 0–9, Bindestrich, max. 60 Zeichen)'); continue
    p = os.path.join(ordner, 'tafelbild.json')
    if not os.path.isfile(p): F(tid, 'tafelbild.json fehlt'); continue
    try: t = lade(p)
    except Exception as e: F(tid, 'tafelbild.json ist kein gültiges JSON: %s' % e); continue
    for k, typ in (('id', str), ('titel', str), ('untertitel', str), ('beschreibung', str), ('vorschaubild', str),
                   ('zeitraum', dict), ('start', dict), ('reiche', dict), ('ebenen', dict), ('fokuspunkte', list)):
        if k not in t: F(tid, 'Pflichtfeld „%s“ fehlt' % k)
        elif not isinstance(t[k], typ): F(tid, '„%s“ hat den falschen Typ' % k)
    if t.get('id') != tid: F(tid, 'id „%s“ passt nicht zum Ordnernamen' % t.get('id'))
    if t.get('art') not in ('interaktiv', 'erkunden'): F(tid, 'art muss „interaktiv“ oder „erkunden“ sein')
    unterricht_pruefen(tid, t.get('unterricht'))
    if isinstance(t.get('vorschaubild'), str) and not os.path.isfile(os.path.join(ordner, t['vorschaubild'])): F(tid, 'Vorschaubild fehlt: %s' % t['vorschaubild'])
    z = t.get('zeitraum') or {}
    if not (jahr_ok(z.get('von')) and jahr_ok(z.get('bis')) and z['von'] < z['bis']): F(tid, 'zeitraum.von/bis ungültig (ganze Jahre, kein Jahr 0, von < bis)')
    st = t.get('start') or {}
    if 'jahr' in st and not jahr_ok(st['jahr']): F(tid, 'start.jahr ungültig')
    elif 'jahr' in st and z.get('von') is not None and not (z['von'] <= st['jahr'] <= z['bis']): F(tid, 'start.jahr liegt außerhalb des Zeitraums')
    if st.get('ansicht') not in (None, 'sat', 'schem'): F(tid, 'start.ansicht muss „sat“ oder „schem“ sein')
    fp_ids = []
    for i, f in enumerate(t.get('fokuspunkte') or []):
        n = 'fokuspunkte[%d]' % i
        if not isinstance(f, dict): F(tid, n + ' ist kein Objekt'); continue
        for k in ('id', 'name'):
            if not isinstance(f.get(k), str) or not f.get(k): F(tid, '%s.%s fehlt' % (n, k))
        if not isinstance(f.get('lat'), (int, float)) or not -90 <= f['lat'] <= 90: F(tid, n + '.lat ungültig')
        if not isinstance(f.get('lng'), (int, float)) or not -180 <= f['lng'] <= 180: F(tid, n + '.lng ungültig')
        a = f.get('alt', 'standard')
        if not (a == 'standard' or (isinstance(a, (int, float)) and 0.05 <= a <= 6)): F(tid, n + '.alt: Zahl 0,05–6 oder „standard“')
        if 'jahr' in f and not jahr_ok(f['jahr']): F(tid, n + '.jahr ungültig')
        if 'filter' in f and not isinstance(f['filter'], dict): F(tid, n + '.filter muss ein Teilzustand (Objekt) sein')
        fp_ids.append(f.get('id'))
    if len(fp_ids) != len(set(fp_ids)): F(tid, 'Fokuspunkte mit doppelter id')
    k = st.get('kamera')
    if isinstance(k, str) and k not in fp_ids: F(tid, 'start.kamera „%s“ ist kein Fokuspunkt' % k)
    r = t.get('reiche') or {}
    for feld in ('verfuegbar', 'aktiv'):
        v = r.get(feld)
        if v is None or v == 'alle': continue
        if not isinstance(v, list): F(tid, 'reiche.%s: Liste oder „alle“' % feld); continue
        for x in v:
            if x not in reiche: F(tid, 'reiche.%s: unbekanntes Reich „%s“' % (feld, x))
    if isinstance(r.get('verfuegbar'), list) and isinstance(r.get('aktiv'), list):
        for x in r['aktiv']:
            if x not in r['verfuegbar']: F(tid, 'reiche.aktiv „%s“ ist nicht verfügbar' % x)
    e = t.get('ebenen') or {}
    v = e.get('verfuegbar')
    if v not in (None, 'alle'):
        if not isinstance(v, list): F(tid, 'ebenen.verfuegbar: Liste oder „alle“')
        else:
            for x in v:
                if x not in EBENEN: F(tid, 'ebenen.verfuegbar: unbekannte Ebene „%s“' % x)
    for x, w in (e.get('aktiv') or {}).items():
        if x not in EBENEN | AKTIV_EXTRA: F(tid, 'ebenen.aktiv: unbekannte Ebene „%s“' % x)
        elif x == 'netze':
            if not isinstance(w, list) or any(i not in NETZ_IDS for i in w): F(tid, 'ebenen.aktiv.netze: Liste bekannter Netz-ids (%s)' % ', '.join(sorted(NETZ_IDS)))
        elif x == 'weltbild':
            if w is not None and w not in WELTBILD_IDS: F(tid, 'ebenen.aktiv.weltbild: id aus data/weltbilder/index.json (%s) oder null' % ', '.join(sorted(WELTBILD_IDS)))
        elif not isinstance(w, bool): F(tid, 'ebenen.aktiv.%s muss true/false sein' % x)
    hr = t.get('hauptreiche')   # Rom und Han hervorheben (eigene Schalter, breite Spuren, Startlinien); sonst gewöhnliche Reiche
    if hr is not None and (not isinstance(hr, list) or any(x not in ('rom', 'han') for x in hr)): F(tid, 'hauptreiche: Liste aus "rom", "han"')
    nv = t.get('netze_verfuegbar')   # Netze im Menü einschränken (Ids aus data/netze/index.json)
    if nv is not None:
        if not isinstance(nv, list) or any(i not in NETZ_IDS for i in nv): F(tid, 'netze_verfuegbar: Liste bekannter Netz-ids (%s)' % ', '.join(sorted(NETZ_IDS)))
    su = t.get('schueler_ui')   # Voreinstellung „Schüleransicht anpassen“ für Live-Sessions (js/session.js)
    if su is not None:
        if not isinstance(su, dict): F(tid, 'schueler_ui muss ein Objekt sein')
        else:
            for x, w in su.items():
                if x not in ('reiche', 'ebenen', 'suche', 'spuren', 'infokarten'): F(tid, 'schueler_ui: unbekannter Schlüssel „%s“ (reiche, ebenen, suche, spuren, infokarten)' % x)
                elif not isinstance(w, bool): F(tid, 'schueler_ui.%s muss true/false sein' % x)
    ik = t.get('infokarten')   # Infoband rechts: im Tafelbild standardmäßig aus, true holt es zurück
    if ik is not None and not isinstance(ik, bool): F(tid, 'infokarten muss true/false sein')
    ub = t.get('uebersetzung')   # Wörterbuch für Texte dieses Tafelbilds (js/sprache.js): {"en": "sprache.en.json", …}
    if ub is not None:
        if not isinstance(ub, dict): F(tid, 'uebersetzung: {sprache: datei}')
        else:
            for code, datei in ub.items():
                if code not in ('en', 'fr', 'fa', 'es', 'uk', 'ar'): F(tid, 'uebersetzung: unbekannte Sprache „%s“ (erlaubt: en, fr, fa, es, uk, ar)' % code); continue
                up = os.path.join(ordner, datei or '')
                if not datei or not os.path.isfile(up): F(tid, 'Übersetzung fehlt: %s' % datei); continue
                try:
                    u = lade(up)
                    if not isinstance(u.get('texte', {}), dict) or not isinstance(u.get('muster', {}), dict): F(tid, '%s: „texte“ und „muster“ müssen Objekte sein' % datei)
                except Exception as ex: F(tid, 'Übersetzung %s ist kein gültiges JSON: %s' % (datei, ex))
    # Schülertexte im Menü: aus data/texte.json oder aus dem Tafelbild selbst (daten.texte)
    eigene = []
    dt = (t.get('daten') or {}).get('texte')
    if isinstance(dt, dict) and os.path.isfile(os.path.join(ordner, dt.get('datei') or '')):
        eigene = lade(os.path.join(ordner, dt['datei'])).get('texte', []); texte_pruefen(tid, eigene)
    sx = t.get('schuelertexte', [])
    if not isinstance(sx, list): F(tid, 'schuelertexte: Liste von Text-ids')
    else:
        for x in sx:
            if x not in {y.get('id') for y in TEXTE + eigene}: F(tid, 'schuelertexte: unbekannter Text „%s“' % x)
    ab = t.get('ablauf')   # Stundenablauf für die Lehrkraft (js/ablauf.js)
    if ab is not None:
        ap = os.path.join(ordner, ab) if isinstance(ab, str) else ''
        if not os.path.isfile(ap): F(tid, 'ablauf: Datei fehlt: %s' % ab)
        else:
            try: ablauf_pruefen(tid, t, lade(ap), reiche)
            except Exception as ex: F(tid, 'ablauf %s ist ungültig: %s' % (ab, ex))
    lh = t.get('lehrerhinweise')
    if lh is not None:
        if not isinstance(lh, dict) or not isinstance(lh.get('reiter'), list): F(tid, 'lehrerhinweise: {ordner, reiter: [...]}')
        else:
            rids = []
            for i, re_ in enumerate(lh['reiter']):
                for kk in ('id', 'titel', 'datei'):
                    if not re_.get(kk): F(tid, 'lehrerhinweise.reiter[%d].%s fehlt' % (i, kk))
                if re_.get('datei') and not os.path.isfile(os.path.join(ordner, lh.get('ordner', ''), re_['datei'])):
                    F(tid, 'Lehrerhinweis-Datei fehlt: %s%s' % (lh.get('ordner', ''), re_['datei']))
                rids.append(re_.get('id'))
            if len(rids) != len(set(rids)): F(tid, 'Lehrerhinweis-Reiter mit doppelter id')
    for key, dd in (t.get('daten') or {}).items():
        if key not in DATEN: F(tid, 'daten: unbekannter Schlüssel „%s“ (erlaubt: %s)' % (key, ', '.join(sorted(DATEN)))); continue
        if not isinstance(dd, dict) or not dd.get('datei'): F(tid, 'daten.%s: {datei, art}' % key); continue
        if dd.get('art', 'ersetzen') not in ('ersetzen', 'ergaenzen'): F(tid, 'daten.%s.art: „ersetzen“ oder „ergaenzen“' % key)
        dp = os.path.join(ordner, dd['datei'])
        if not os.path.isfile(dp): F(tid, 'Datendatei fehlt: %s' % dd['datei']); continue
        try: lade(dp)
        except Exception as ex: F(tid, 'Datendatei %s ist kein gültiges JSON: %s' % (dd['datei'], ex))
        # Übersetzungen (nur Schriftrollen): {"en": "vignetten.en.json", …}, Sprachen wie in data/sprache.json
        sp = dd.get('sprachen')
        if sp is not None:
            if key != 'vignetten' or not isinstance(sp, dict): F(tid, 'daten.%s.sprachen: nur bei vignetten, als {sprache: datei}' % key); continue
            for code, datei in sp.items():
                if code not in ('en', 'fr', 'fa', 'es', 'uk', 'ar'): F(tid, 'daten.vignetten.sprachen: unbekannte Sprache „%s“ (erlaubt: en, fr, fa, es, uk, ar)' % code); continue
                up = os.path.join(ordner, datei or '')
                if not datei or not os.path.isfile(up): F(tid, 'Übersetzung fehlt: %s' % datei); continue
                try:
                    u = lade(up)
                    for r in (u.get('reiche') or {}):
                        if r not in (lade(dp).get('reiche') or {}): W(tid, '%s: Reich „%s“ gibt es in %s nicht' % (datei, r, dd['datei']))
                except Exception as ex: F(tid, 'Übersetzung %s ist kein gültiges JSON: %s' % (datei, ex))

for w in warnungen: print('WARNUNG ' + w)
for f in fehler: print('FEHLER  ' + f)
print('%d Tafelbild(er) geprüft, %d Fehler, %d Warnungen' % (len(ids), len(fehler), len(warnungen)))
sys.exit(1 if fehler else 0)
