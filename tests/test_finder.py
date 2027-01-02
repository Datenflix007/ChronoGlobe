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


BILD = {'materialien': [{'id': 'probe', 'art': 'bild', 'titel': 'Probebild', 'datei': '../img/icons/favicon.png', 'quelle': 'Test', 'lizenz': 'CC0',
                        'unterricht': {'bezuege': [{'lernbereich': 'ge26-5-3'}], 'themen': [], 'schlagwoerter': ['Nil']}}]}


def oeffnen(b, datum, mit_bild=False):
    c = b.new_context(bypass_csp=True, service_workers='block', viewport={'width': 1280, 'height': 1000})
    c.route('http://localhost:8765/**', serve)
    if mit_bild: c.route('**/materialien/index.json*', lambda r: r.fulfill(json=BILD))
    pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.clock.set_fixed_time(datum)
    pg.goto('http://localhost:8765/index.html')
    pg.wait_for_function("document.querySelectorAll('#fFach option').length > 1")
    return pg


errs = []
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    pg = oeffnen(b, '2027-01-02T12:00:00')

    def treffer(text='', fach='', klasse='', thema='', lehrplan=''):
        pg.evaluate("document.getElementById('finderForm').reset()"); pg.wait_for_timeout(50)
        pg.fill('#fText', text)
        for s, w in (('#fFach', fach), ('#fKlasse', klasse), ('#fThema', thema), ('#fLehrplan', lehrplan)):
            if w: pg.select_option(s, w)
        return sorted(a.split('tafelbild=')[1] for a in pg.eval_on_selector_all('#galerie .karte', 'l => l.map(a => a.href)'))

    check('ohne Filter alle Materialien', len(treffer()) == 5)
    check('Nutzungsmodi stehen vor den Materialien', pg.evaluate("document.querySelector('.kachel.frei').getBoundingClientRect().top < document.getElementById('finder').getBoundingClientRect().top"))
    check('Bekannte Welt nur für Weltbilder ohne Tafelbild', not pg.is_visible('#bekannteWelt'))
    check('Schlagwort', treffer('Seidenstraße') == ['rom-zentrum-der-welt'], treffer('Seidenstraße'))
    check('Umlaute und ß auch umschrieben', treffer('seidenstrasse roemer') == ['rom-zentrum-der-welt'])
    check('MBI mit Kommunikationsgeschichte', treffer(fach='MBI', thema='Kommunikationsgeschichte') == ['kommunikations-entwicklung'])
    check('Geschichte, Klasse 6', treffer(fach='Geschichte', klasse='6') == ['ebstorfer-weltkarte', 'rom-zentrum-der-welt', 'welt-nach-plinius'])
    check('Fach und Klasse müssen zusammenpassen', 'kommunikations-entwicklung' not in treffer(fach='Geschichte', klasse='6'))
    check('unmögliche Kombination gesperrt', pg.evaluate("[...document.querySelectorAll('#fThema option')].find(o => o.value === 'Entdeckungsfahrten').disabled"))
    check('Lernbereich Mittelalter (neuer Plan, Klasse 5/6)', treffer(lehrplan='ge26-5-6') == ['ebstorfer-weltkarte'])
    ids = pg.eval_on_selector_all('#fLehrplan option', 'l => l.map(o => o.value).filter(Boolean)')
    check('nur gültige Lernbereiche mit Material', 'ge26-5-5' in ids and 'ge21-7-mittelalter' in ids and 'ge26-5-3' not in ids and 'ge26-7-1' not in ids, ids)
    treffer()
    check('Kennzeichen auf jeder Karte', pg.locator('#galerie .marke-art').all_inner_texts() == ['Interaktives Tafelbild'] + ['Karte zum Erkunden'] * 4)
    treffer(); pg.select_option('#fArt', 'interaktiv')
    check('Filter Materialart', pg.locator('#galerie .karte').count() == 1 and 'rom-zentrum' in pg.get_attribute('#galerie .karte', 'href'))
    check('kein Treffer: Hinweis', treffer('xyzq') == [] and 'Nichts gefunden' in pg.inner_text('#fStatus'))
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
        pg.set_viewport_size({'width': 1280, 'height': 1000}); treffer(); pg.wait_for_timeout(1500)
        pg.screenshot(path=os.path.join(BILDER, 'finder_start.png'), full_page=True)
    pg2 = oeffnen(b, '2029-09-01T12:00:00', mit_bild=True)
    ids = pg2.eval_on_selector_all('#fLehrplan option', 'l => l.map(o => o.value).filter(Boolean)')
    check('Schuljahr 2029/30: neuer Plan für 7/8, alter verschwindet', 'ge26-7-1' in ids and not any(i.startswith('ge21-7') for i in ids), ids)
    pg2.select_option('#fArt', 'bild')
    check('statisches Bild: Filter, Kennzeichen und Ziel', pg2.is_visible('#fArtFeld') and pg2.inner_text('#galerie .marke-art') == 'Statisches Bild' and 'favicon.png' in pg2.get_attribute('#galerie .karte', 'href') and 'ge26-5-3' in ids)
    check('statisches Bild nicht in der Session-Auswahl', pg2.locator('#tbWahl option').count() == 5)
    check('keine Skriptfehler', not errs, errs)
    b.close()
print('%d ok, %d Fehler' % (ok, fehl)); sys.exit(1 if fehl else 0)
