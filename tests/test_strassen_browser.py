# -*- coding: utf-8 -*-
"""Browsertest für den zeitabhängigen Römerstraßen-Layer (lädt die echte App ohne Webserver).

    python tests/test_strassen_browser.py [ordner-für-bildschirmfotos]

Benötigt: playwright (pip install playwright) und Microsoft Edge oder Chromium.
"""
import mimetypes, os, sys, urllib.parse
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else None
T = '__tafelbild'
ok, fehl = 0, 0


def check(name, bed, info=''):
    global ok, fehl
    if bed: ok += 1; print('  ok   ' + name + (' – ' + info if info else ''))
    else: fehl += 1; print('  FEHL ' + name + (' – ' + info if info else ''))


def serve(route):
    u = urllib.parse.urlparse(route.request.url)
    fp = os.path.join(ROOT, urllib.parse.unquote(u.path.lstrip('/')))
    if os.path.isfile(fp): route.fulfill(path=fp, content_type=mimetypes.guess_type(fp)[0] or 'application/octet-stream')
    else: route.fulfill(status=404, body='nicht gefunden')


with sync_playwright() as p:
    try: b = p.chromium.launch(channel='msedge', headless=True, args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    except Exception: b = p.chromium.launch(headless=True, args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1500, 'height': 950}, bypass_csp=True); pg.route('http://localhost:8765/**', serve)
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/app.html?modus=frei'); pg.wait_for_function('window.' + T); pg.wait_for_timeout(2500)
    pg.evaluate(T + '.globe.controls().autoRotate=false; ' + T + '.globe.pointOfView({lat:44,lng:12,altitude:1.1},0); 0')
    st = lambda: pg.evaluate(T + '.strassen()')
    jahr = lambda y: (pg.evaluate(T + '.setYear(%d)' % y), pg.wait_for_timeout(250))
    def ebenen():
        return pg.evaluate("(() => { const g = %s.globe; return { poly: g.polygonsData().length, labels: g.labelsData().length, html: g.htmlElementsData().length,"
                           " andere: g.pathsData().filter(d => !d.strasse).map(d => d.id).sort().join(',') }; })()" % T)
    print('Römerstraßen – Browsertest')
    # Römerstraßen werden bei Bedarf nachgeladen (js/app.js, NACHLADEN): hier ausdrücklich anstoßen und warten
    pg.evaluate(T + ".ebeneLaden('strassen'); 0"); pg.wait_for_function(T + '.strassen().geladen > 0', timeout=15000)
    check('1. alle Linien geladen', st()['geladen'] == 819, str(st()))

    jahr(117); vorher = ebenen()
    pg.click('#tglHandel'); pg.wait_for_timeout(200); ohne = ebenen()
    pg.click('#tglStr'); pg.wait_for_timeout(400); s117 = st(); mit = ebenen()
    check('7a. Layer an: Straßen auf dem Globus', s117['aufGlobus'] > 700, str(s117))
    check('10. übrige Ebenen unverändert', ohne['poly'] == mit['poly'] and ohne['labels'] == mit['labels'] and ohne['html'] == mit['html'] and ohne['andere'] == mit['andere'],
          'Flächen %d, Beschriftungen %d, HTML %d, andere Linien gleich' % (mit['poly'], mit['labels'], mit['html']))
    check('10b. ohne Handel ebenfalls gleich (Flächen/Beschriftungen)', vorher['poly'] == mit['poly'])
    if OUT: pg.screenshot(path=os.path.join(OUT, 'str_117.png'))

    jahr(-250); a = st()['aufGlobus']; jahr(-100); b1 = st()['aufGlobus']; jahr(200); c = st()['aufGlobus']
    check('2./3. Netz wächst: wenige Linien 250 v. Chr., mehr 100 v. Chr., alle 200 n. Chr.', a < b1 < c == 819, '%d < %d < %d' % (a, b1, c))
    jahr(-100); check('3b. Ausbauphase zeigt teils eingeblendete Linien', 'ausbau' in st()['stile'], str(st()['stile']))
    if OUT: pg.screenshot(path=os.path.join(OUT, 'str_-100.png'))

    # Zeichenfeder: neu erscheinende Straßen wachsen vom Anfang her, die Geometrie springt nicht
    jahr(-250); pg.wait_for_timeout(2000)
    feder = "(() => { const d = %s.globe.pathsData().filter(d => d.strasse && d.__threeObjPath); return d.filter(x => !x.__alt).map(x => ({ g: x.gez, u: x.__threeObjPath.children[0].material.uniforms.dashSize.value, k: (x.__threeObjPath.__currentTargetD || {}).interpolK })); })()" % T
    pg.evaluate("%s.globe.pathsData().filter(d => d.strasse).forEach(d => d.__alt = 1); %s.setYear(-150); 0" % (T, T)); pg.wait_for_timeout(450)
    frueh = pg.evaluate(feder); pg.wait_for_timeout(1800); spaet = pg.evaluate(feder)
    check('Feder: neue Straßen werden gezeichnet (Anteil wächst)', frueh and spaet and sum(x['u'] for x in frueh) < sum(x['u'] for x in spaet) and all(0 < x['u'] < 1 for x in frueh[:20]),
          '%d neu, Anteil %.2f -> %.2f' % (len(spaet), sum(x['u'] for x in frueh) / max(1, len(frueh)), sum(x['u'] for x in spaet) / max(1, len(spaet))))
    check('Feder: kein Umherfliegen (Geometrie sofort am Ziel)', all(x['k'] == 1 for x in frueh), str([x['k'] for x in frueh[:5]]))
    pg.evaluate("%s.globe.pathsData().forEach(d => delete d.__alt); 0" % T)

    zust = []
    for y in (-200, -50, 50, 150, 300, 450): jahr(y); zust.append(st()['aufGlobus'])
    rueck = []
    for y in (450, 300, 150, 50, -50, -200): jahr(y); rueck.append(st()['aufGlobus'])
    check('8. Zurückspulen setzt die Zustände zurück', rueck[::-1] == zust, str(zust))
    for _ in range(3): pg.click('#yMinus'); pg.wait_for_timeout(120)
    for _ in range(3): pg.click('#yPlus'); pg.wait_for_timeout(120)
    check('8b. ±10 hin und zurück: gleicher Zustand', st()['aufGlobus'] == rueck[-1], str(st()))

    jahr(-1); pg.click('#yPlus'); pg.wait_for_timeout(200)
    check('Jahr 0: −1 + 10 = 10 n. Chr. (kein Jahr 0)', pg.inner_text('#yearOut') == '10 n. Chr.', pg.inner_text('#yearOut'))
    jahr(0); check('Jahr 0 wird übersprungen', pg.inner_text('#yearOut') in ('1 n. Chr.', '1 v. Chr.'), pg.inner_text('#yearOut'))

    jahr(470); s470 = st()
    check('5. Hauptmodus 470: Linien mit kürzerer Nutzung (Britannien bis 410) fehlen', s470['aufGlobus'] < 819, str(s470))
    pg.click('#panelToggle') if not pg.is_visible('#tglStrEhem') else None
    pg.click('#tglStrEhem'); pg.wait_for_timeout(300); r470 = st()
    check('5b. Referenzmodus 470: ehemalige Trassen gestrichelt sichtbar', r470['stile'].get('ehemals', 0) > 0 and r470['aufGlobus'] == 819, str(r470))
    pg.click('#tglStrEhem'); pg.wait_for_timeout(200)

    jahr(1440); pg.wait_for_timeout(1500); s1440 = st()
    check('6. 1440 Hauptmodus: keine aktive Straße', s1440['aufGlobus'] == 0, str(s1440))
    pg.click('#tglStrEhem'); pg.wait_for_timeout(500); r1440 = st()
    check('6b. 1440 Referenzmodus: nur ehemalige Trassen', r1440['aufGlobus'] == 819 and list(r1440['stile'].keys()) == ['ehemals'], str(r1440))
    if OUT:
        pg.evaluate(T + '.globe.pointOfView({lat:44,lng:12,altitude:1.1},0); 0'); pg.wait_for_timeout(1500)
        pg.screenshot(path=os.path.join(OUT, 'str_1440_ref.png'))

    ROMKNOPF = '#tglRom:visible, .chip.nb[data-r="rom"]:visible'   # freier Modus: Rom ist ein gewöhnliches Reich (kein eigener Schalter)
    jahr(117); pg.wait_for_timeout(800); pg.click('#tglStr'); pg.wait_for_timeout(400)
    check('7b. Layer aus: keine Straßen, unabhängig vom Jahr', st()['aufGlobus'] == 0, str(st()))
    pg.click('#tglStr'); pg.wait_for_timeout(300); pg.click(ROMKNOPF); pg.wait_for_timeout(300)
    check('7c. Römisches Reich ausgeblendet: keine Straßen', st()['aufGlobus'] == 0, str(st()))
    pg.click(ROMKNOPF); pg.wait_for_timeout(300)

    farben = pg.evaluate("[...new Set(%s.globe.pathsData().filter(d => d.strasse).map(d => %s.globe.pathColor()(d).replace(/,[^,]*[)]$/, ')')))]" % (T, T))
    check('einfarbig: ein Farbton für alle Straßen', len(farben) == 1, str(farben))
    # Schiffsverkehr (ORBIS): wächst mit dem Reich, Britannien ab 43
    pg.click('#tglSchiff'); orb = {}
    for y in (-250, 30, 117, 470):
        jahr(y); orb[y] = pg.evaluate("%s.globe.pathsData().filter(d => d.orbis).length" % T)
    brit = lambda: pg.evaluate("%s.globe.pathsData().filter(d => d.orbis && /Rutupiae/.test(d.orbis.von_ort + d.orbis.nach_ort)).length" % T)
    jahr(30); b30 = brit(); jahr(117); b117 = brit()
    check('ORBIS-Schiffsverkehr wächst mit dem Reich, Britannien ab 43', 0 < orb[-250] < orb[30] < orb[117] and orb[470] < orb[117] and b30 == 0 < b117,
          '%s, Britannien 30: %d, 117: %d' % (orb, b30, b117))
    pg.click('#tglSchiff'); jahr(117)
    check('ORBIS aus: keine Schiffsstrecken', pg.evaluate("%s.globe.pathsData().filter(d => d.orbis).length" % T) == 0)
    check('keine Skriptfehler', not errs, '; '.join(errs[:3]))
    b.close()

print('\n%d bestanden, %d fehlgeschlagen' % (ok, fehl))
sys.exit(1 if fehl else 0)
