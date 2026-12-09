# -*- coding: utf-8 -*-
"""Sprachen (js/sprache.js, data/sprache.json) und das Schülerrecht „Sprache“ in einer lokalen Live-Session.
Prüft: Sprachdatei vollständig, Übersetzung der Oberfläche und der Schriftrolle (Tafelbild Rom), Farsi von rechts
nach links, „Sprache für alle“ der Lehrkraft, eigene Wahl nur mit Recht, zentraler Wechsel, Recht entziehen.

    python tests/test_sprache_browser.py
"""
import json, mimetypes, os, re, sys, urllib.parse
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = 'http://localhost:8765/'
ok, fehl = 0, 0


def check(name, bed, info=''):
    global ok, fehl
    if bed: ok += 1; print('  ok   ' + name + (' – ' + str(info) if info else ''))
    else: fehl += 1; print('  FEHL ' + name + (' – ' + str(info) if info else ''))
    sys.stdout.flush()


def serve(route):
    u = urllib.parse.urlparse(route.request.url)
    fp = os.path.join(ROOT, urllib.parse.unquote(u.path.lstrip('/')))
    if os.path.isfile(fp): route.fulfill(path=fp, content_type=mimetypes.guess_type(fp)[0] or 'application/octet-stream')
    else: route.fulfill(status=404, body='nicht gefunden')


def warte(pg, js, ms=6000):
    try: pg.wait_for_function(js, timeout=ms); return True
    except Exception: return False


print('ChronoGlobe – Sprachen')
# --- Sprachdatei: jeder Schlüssel aus Code und HTML hat en, fr, fa ---
texte = json.load(open(os.path.join(ROOT, 'data', 'sprache.json'), encoding='utf-8'))['texte']
quelltext = ''.join(open(os.path.join(ROOT, f), encoding='utf-8').read() for f in ('js/vignetten.js', 'js/app.js', 'app.html'))
schluessel = set(re.findall(r"\b(?:T|tx)\('([a-zA-Z.]+)'", quelltext)) | set(re.findall(r'data-i18n(?:-ph|-title)?="([^"]+)"', quelltext))
schluessel.discard('vg.q.')
fehlt = sorted(k for k in schluessel if k not in texte or any(not texte[k].get(s) for s in ('en', 'fr', 'fa')))
check('Sprachdatei: alle Schlüssel in en, fr, fa', not fehlt, ', '.join(fehlt[:5]))

ST = 'ChronoGlobe.getState()'
with sync_playwright() as p:
    try: b = p.chromium.launch(channel='msedge', headless=True, args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    except Exception: b = p.chromium.launch(headless=True, args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = b.new_context(viewport={'width': 1400, 'height': 900}, bypass_csp=True); ctx.route(URL + '**', serve)
    errs = []
    def neu():
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept()); return pg

    # --- Tafelbild ohne Session: Oberfläche und Schriftrolle ---
    A = neu(); A.goto(URL + 'app.html?tafelbild=rom-zentrum-der-welt&sprache=en'); warte(A, 'window.ChronoGlobe && document.querySelector("#sprachOrt select")', 15000); A.wait_for_timeout(1200)
    check('?sprache=en: Oberfläche englisch', A.inner_text('#btnInfo') == 'Getting started', A.inner_text('#btnInfo'))
    check('Zustand enthält die Sprache', A.evaluate(ST + '.sprache') == 'en')
    A.evaluate("ChronoGlobe.setState({ fenster: { rolle: { reich: 'rom', reiter: 'vig', vignette: 0 } } })")
    check('Schriftrolle Rom englisch', warte(A, "/Station 1/.test(document.querySelector('#vigView').textContent) && /legend of Romulus/.test(document.querySelector('#vigView').textContent)"))
    check('Jahreszahlen der Reihenfolge verdeckt', A.evaluate("getComputedStyle(document.querySelector('#vigView .vg-zus')).display") == 'none')
    A.evaluate("document.querySelector('#vigView .vg-bild').scrollIntoView()")
    check('Beschriftung neben dem Bild mit Linien', warte(A, "document.querySelectorAll('#vigView .vg-spalte .vg-etik').length >= 2 && document.querySelectorAll('#vigView .vg-linien line').length >= 2"))
    A.select_option('#sprachOrt select', 'fa')
    check('Farsi: Schriftrolle rechts nach links', warte(A, "document.querySelector('#vigView').dir === 'rtl' && /رومولوس/.test(document.querySelector('#vigView').textContent)"))
    A.evaluate("ChronoGlobe.setState({ fenster: { rolle: { reich: 'parth', reiter: 'vig', vignette: 0 } } })")
    check('Ohne Übersetzung: deutsche Fassung mit Hinweis', warte(A, "!!document.querySelector('#vigView .vg-sprhinweis')"))
    A.select_option('#sprachOrt select', 'de'); A.close()

    # --- Live-Session (lokal) ---
    L = neu(); L.goto(URL + 'index.html?sync=lokal'); L.wait_for_timeout(800)
    L.click('#btnStarten'); warte(L, "document.querySelector('#nsCode').textContent.length >= 4")
    code = L.inner_text('#nsCode')
    T = neu(); T.goto(L.get_attribute('#nsOeffnen', 'href')); warte(T, 'window.ChronoGlobe', 15000); T.wait_for_timeout(1500)
    T.evaluate("ChronoGlobe.setState({ drehen: false })")
    S = neu(); S.goto(URL + 'index.html?code=' + code + '&sync=lokal'); warte(S, 'window.ChronoGlobe', 15000); S.wait_for_timeout(1500)
    check('Lehrermenü: „Sprache für alle“ und Recht „Sprache“', T.is_visible('.cg-sprachwahl-lehrer') and T.locator('.cg-seg button[data-recht="sprache"]').count() == 2)
    check('Schüler: Sprachwahl ohne Recht ausgeblendet', not S.is_visible('#sprachOrt select'))

    T.select_option('.cg-sprachwahl-lehrer', 'fr')
    check('Sprache für alle: Schüler folgt (fr)', warte(S, ST + ".sprache === 'fr' && document.querySelector('#btnInfo').textContent === 'Premiers pas'"))
    S.evaluate("CGSprache.setzen('en', 'nutzer')"); S.wait_for_timeout(400)
    check('ohne Recht: eigene Wahl wird zurückgesetzt', S.evaluate(ST + '.sprache') == 'fr')

    T.click('.cg-seg button[data-recht="sprache"][data-wert="selbst"]')
    check('Recht erteilt: Sprachwahl sichtbar', warte(S, "CGSession.schueler.rechte().sprache === 'selbst' && !!document.querySelector('#sprachOrt select').offsetParent"))
    S.select_option('#sprachOrt select', 'fa')
    T.evaluate("ChronoGlobe.setState({ jahr: 200 })")
    check('mit Recht: eigene Sprache bleibt bei Updates', warte(S, ST + '.jahr === 200') and S.evaluate(ST + '.sprache') == 'fa')
    T.select_option('.cg-sprachwahl-lehrer', 'en')
    check('zentraler Wechsel der Lehrkraft gilt für alle', warte(S, ST + ".sprache === 'en'"))
    S.select_option('#sprachOrt select', 'fa'); S.wait_for_timeout(300)
    T.click('.cg-seg button[data-recht="sprache"][data-wert="lehrer"]')
    check('Recht entzogen: Schüler folgt wieder der Lehrkraft', warte(S, ST + ".sprache === 'en' && !document.querySelector('#sprachOrt select').offsetParent"))

    check('keine Skriptfehler', not errs, '; '.join(errs[:3]))
    b.close()

print('\n%d bestanden, %d fehlgeschlagen' % (ok, fehl))
sys.exit(1 if fehl else 0)
