# -*- coding: utf-8 -*-
"""Suche und Filter auf der Startseite (js/landing.js, tafelbild.json → unterricht).

    python tests/test_finder.py [Ordner für Bildschirmfotos]
"""
import mimetypes, os, sys, urllib.parse
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BILDER = sys.argv[1] if len(sys.argv) > 1 else None
ok, fehl = 0, 0


def serve(route):
    u = urllib.parse.urlparse(route.request.url)
    fp = os.path.join(ROOT, urllib.parse.unquote(u.path.lstrip('/')))
    if os.path.isfile(fp): route.fulfill(path=fp, content_type=mimetypes.guess_type(fp)[0] or 'application/octet-stream')
    else: route.fulfill(status=404, body='nicht gefunden')


def check(name, bed, info=''):
    global ok, fehl
    if bed: ok += 1; print('  ok   ' + name)
    else: fehl += 1; print('  FEHL ' + name + '  ' + str(info))


with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    c = b.new_context(bypass_csp=True, service_workers='block', viewport={'width': 1280, 'height': 1000})
    c.route('http://localhost:8765/**', serve)
    pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/index.html')
    pg.wait_for_function("document.querySelectorAll('#fFach option').length > 1")

    def treffer(text='', fach='', klasse='', thema=''):
        pg.evaluate("document.getElementById('finderForm').reset()"); pg.wait_for_timeout(50)
        pg.fill('#fText', text)
        for s, w in (('#fFach', fach), ('#fKlasse', klasse), ('#fThema', thema)):
            if w: pg.select_option(s, w)
        return sorted(a.split('tafelbild=')[1] for a in pg.eval_on_selector_all('#fTreffer .karte', 'l => l.map(a => a.href)'))

    check('ohne Filter keine Treffer, Galerie vollständig', treffer() == [] and pg.locator('#galerie .karte').count() == 5)
    check('Schlagwort', treffer('Seidenstraße') == ['rom-zentrum-der-welt'], treffer('Seidenstraße'))
    check('Umlaute und ß auch umschrieben', treffer('seidenstrasse roemer') == ['rom-zentrum-der-welt'])
    check('MBI mit Kommunikationsgeschichte', treffer(fach='MBI', thema='Kommunikationsgeschichte') == ['kommunikations-entwicklung'])
    check('Geschichte, Klasse 6', treffer(fach='Geschichte', klasse='6') == ['rom-zentrum-der-welt', 'welt-nach-plinius'])
    check('Fach und Klasse müssen zusammenpassen', 'kommunikations-entwicklung' not in treffer(fach='Geschichte', klasse='6'))
    check('unmögliche Kombination gesperrt', pg.evaluate("[...document.querySelectorAll('#fThema option')].find(o => o.value === 'Entdeckungsfahrten').disabled"))
    check('kein Treffer: Hinweis', treffer('xyzq') == [] and 'Kein Tafelbild' in pg.inner_text('#fStatus'))
    pg.click('#fLeeren'); pg.wait_for_timeout(100)
    check('Zurücksetzen', pg.input_value('#fText') == '' and not pg.is_visible('#fLeeren'))
    for w in (1280, 768, 375):
        pg.set_viewport_size({'width': w, 'height': 1000}); pg.wait_for_timeout(100)
        check('passt in die Breite (%d px)' % w, pg.evaluate("(() => { const r = document.getElementById('finder').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })()"))
        if BILDER:
            treffer(fach='Geschichte', klasse='6')
            pg.evaluate("document.getElementById('finder').scrollIntoView({block: 'center'})"); pg.wait_for_timeout(1500)
            pg.screenshot(path=os.path.join(BILDER, 'finder_%d.png' % w))
    if BILDER:
        pg.set_viewport_size({'width': 1280, 'height': 1000}); treffer(); pg.evaluate('scrollTo(0, 330)'); pg.wait_for_timeout(3000)
        pg.screenshot(path=os.path.join(BILDER, 'finder_start.png'))
    check('keine Skriptfehler', not errs, errs)
    b.close()
print('%d ok, %d Fehler' % (ok, fehl)); sys.exit(1 if fehl else 0)
