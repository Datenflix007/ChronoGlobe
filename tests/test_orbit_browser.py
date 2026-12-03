# -*- coding: utf-8 -*-
"""Ebenen „Satelliten im Erdorbit“ und „Rechenzentren“ im Browser: Tafelbild „Kommunikations-Entwicklung“ und freier Modus.
Prüft: Filter im Menü (beim Start aus), Anzahl der gezeichneten Objekte je Typ und Jahr (unabhängig aus der Datei
berechnet), Bahnradien im erwarteten Bereich, Bewegung im Zeitraffer, geostationäre Satelliten stehen still (erdfest),
„Bewegung reduzieren“ hält an, Legende mit Zahlen und Namensnennung, Meilensteine (Spur und Infokarte),
Rechenzentren nur heute, Infokarte eines Orts, Sprung der Zeitleiste beim Einschalten, keine fremden Server, keine Skriptfehler.

    python tests/test_orbit_browser.py

Benötigt: playwright und Microsoft Edge oder Chromium.
"""
import json, math, mimetypes, os, sys, urllib.parse
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = 'http://localhost:8766/'
ok, fehl = 0, 0
SAT = json.load(open(os.path.join(ROOT, 'data', 'netze', 'satelliten.json'), encoding='utf-8'))
RZ = json.load(open(os.path.join(ROOT, 'data', 'netze', 'rechenzentren.json'), encoding='utf-8'))
OB, START, HEUTE = SAT['objekte'], 1957, SAT['datierung']['bis']


def sichtbar(y):
    """Indizes der im Jahr y sichtbaren Objekte je Typ, direkt aus der Datei (ohne js/netze.js)."""
    out = {}
    for i, t in enumerate(OB['typ']):
        if OB['von'][i] + START <= y and (OB['bis'][i] < 0 or OB['bis'][i] + START >= y): out.setdefault(t, []).append(i)
    return out


def check(name, bed, info=''):
    global ok, fehl
    if bed: ok += 1; print('  ok   ' + name + (' – ' + str(info) if info else ''))
    else: fehl += 1; print('  FEHL ' + name + (' – ' + str(info) if info else ''))


def serve(route):
    u = urllib.parse.urlparse(route.request.url)
    fp = os.path.join(ROOT, urllib.parse.unquote(u.path.lstrip('/')))
    if os.path.isfile(fp): route.fulfill(path=fp, content_type=mimetypes.guess_type(fp)[0] or 'application/octet-stream')
    else: route.fulfill(status=404, body='nicht gefunden')


GEZEICHNET = """(() => { const o = {}; window.__tafelbild.globe.particlesData().forEach(g => { const x = g.__threeObjParticles;
  o[g.orbitTyp] = x && x.geometry.drawRange ? x.geometry.drawRange.count : -1; }); return o; })()"""
POS = """((typ, k) => { const g = window.__tafelbild.globe.particlesData().filter(g => g.orbitTyp === typ)[0];
  const a = g.__threeObjParticles.geometry.attributes.position.array; return [a[3 * k], a[3 * k + 1], a[3 * k + 2]]; })"""
RADIEN = """((typ) => { const g = window.__tafelbild.globe.particlesData().filter(g => g.orbitTyp === typ)[0], x = g.__threeObjParticles;
  const a = x.geometry.attributes.position.array, n = x.geometry.drawRange.count; let lo = 1e9, hi = 0;
  for (let k = 0; k < n; k++) { const r = Math.hypot(a[3 * k], a[3 * k + 1], a[3 * k + 2]); lo = Math.min(lo, r); hi = Math.max(hi, r); }
  return [lo, hi, window.__tafelbild.globe.getGlobeRadius()]; })"""


def setze(pg, js, ms=900):
    pg.evaluate('ChronoGlobe.setState(%s)' % js); pg.wait_for_timeout(ms)


def warte(pg, js, ms=15000):
    try: pg.wait_for_function(js, timeout=ms); return True
    except Exception: return False


with sync_playwright() as p:
    try: b = p.chromium.launch(channel='msedge', headless=True, args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    except Exception: b = p.chromium.launch(headless=True, args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    errs, fremd = [], set()

    def seite(url, ruhig=False):
        c = b.new_context(viewport={'width': 1440, 'height': 860}, bypass_csp=True, reduced_motion='reduce' if ruhig else 'no-preference'); c.route(URL + '**', serve)
        pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('request', lambda r: fremd.add(urllib.parse.urlparse(r.url).netloc) if r.url.startswith('http') and not r.url.startswith(URL) else None)
        pg.goto(URL + url); pg.wait_for_function('window.ChronoGlobe', timeout=30000); pg.wait_for_timeout(2500)
        return pg

    print('ChronoGlobe – Satelliten und Rechenzentren')
    T = seite('app.html?tafelbild=kommunikations-entwicklung')
    z = T.evaluate('ChronoGlobe.getState().netze')
    check('Tafelbild: Filter Satelliten und Rechenzentren im Menü, beim Start aus', z.get('satelliten') is False and z.get('rechenzentren') is False
          and T.locator('.chip.netz[data-netz="satelliten"]').count() == 1 and T.locator('.chip.netz[data-netz="rechenzentren"]').count() == 1, z)

    # --- Satelliten ---
    setze(T, '{ jahr: 1957, drehen: false, netze: { satelliten: true } }')
    warte(T, "window.__tafelbild.globe.particlesData().length && window.__tafelbild.globe.particlesData().every(g => g.__threeObjParticles && g.__threeObjParticles.geometry.drawRange.count >= 0)")
    for y in (1957, 1970, 2000, 2010, HEUTE):
        setze(T, '{ jahr: %d }' % y, 700)
        soll = {t: len(v) for t, v in sichtbar(y).items()}
        ist = {t: n for t, n in T.evaluate(GEZEICHNET).items() if n}
        check('Satelliten %d: gezeichnet wie in der Datei' % y, ist == soll, (ist, soll) if ist != soll else soll)
    lo, hi, R = T.evaluate(RADIEN + "('P')")
    check('Bahnradien zwischen niedriger Bahn und geostationärem Ring (gestaucht)', R * 1.035 <= lo and hi <= R * 1.37, (round(lo, 1), round(hi, 1), R))
    a = T.evaluate(POS + "('S', 0)"); T.wait_for_timeout(400); bb = T.evaluate(POS + "('S', 0)")
    check('Zeitraffer: Starlink-Satellit bewegt sich', math.dist(a, bb) > 0.05, round(math.dist(a, bb), 2))
    vis = sichtbar(HEUTE)['P']
    geo = next((k for k, i in enumerate(vis) if OB['inc'][i] < 5 and 3570 <= OB['hp'][i] <= 3590 and 3570 <= OB['ha'][i] <= 3590), None)
    if geo is not None:
        a = T.evaluate(POS + "('P', %d)" % geo); T.wait_for_timeout(500); bb = T.evaluate(POS + "('P', %d)" % geo)
        check('Geostationärer Satellit steht still über einem Ort (erdfest)', math.dist(a, bb) < 0.5, round(math.dist(a, bb), 3))
    leg = T.inner_text('#netzLegende')
    z = {t: len(v) for t, v in sichtbar(HEUTE).items()}
    zahl = lambda n: format(n, ',').replace(',', '.')
    check('Legende: Zahlen je Typ und Namensnennung GCAT', 'Satelliten ' + zahl(z['P'] + z.get('S', 0)) in leg and 'Starlink ' + zahl(z['S']) in leg
          and 'Trümmerteile ' + zahl(z['D']) in leg and 'GCAT' in leg, leg.replace('\n', ' · ')[:240])
    spur = T.evaluate("[...document.querySelectorAll('.lane.netz-spur[data-netz=\"satelliten\"] .mk')].map(m => +m.textContent)")
    check('Spur der Zeitleiste mit den Meilensteinen', spur == sorted(m['von'] for m in SAT['meilensteine']), spur)
    setze(T, "{ fenster: { info: { art: 'netzlinie', netz: 'satelliten', id: 'sputnik-1' } } }", 700)
    info = (T.inner_text('#tinfo') if T.is_visible('#tinfo') else '').lower()   # Zeilenüberschriften stehen per CSS in Großbuchstaben
    check('Infokarte Sputnik 1: Datum, Zahlen, Beleg GCAT', 'sputnik 1' in info and '4. oktober 1957' in info and 'im erdorbit' in info and 'gcat' in info, info[:200].replace('\n', ' '))
    T.keyboard.press('Escape'); T.wait_for_timeout(300)
    setze(T, '{ netze: { satelliten: false } }', 600)
    check('Filter aus: keine Satelliten', T.evaluate('window.__tafelbild.globe.particlesData().length') == 0)

    # --- Rechenzentren ---
    rz = "window.__tafelbild.globe.pointsData().filter(o => o.netzM && o.netzM.id === 'rechenzentren').length"
    setze(T, '{ jahr: %d, netze: { rechenzentren: true } }' % (HEUTE - 1))
    vorher = T.evaluate(rz)
    setze(T, '{ jahr: %d }' % HEUTE)
    jetzt = T.evaluate(rz)
    check('Rechenzentren nur im heutigen Bestand', vorher == 0 and jetzt == len(RZ['orte']), (vorher, jetzt))
    hoehe = T.evaluate("(() => { const p = window.__tafelbild.globe.pointsData().filter(o => o.netzM && o.netzM.id === 'rechenzentren'); const f = window.__tafelbild.globe.pointAltitude(); return [f(p[0]), f(p[p.length - 1]), p[0].anzahl, p[p.length - 1].anzahl]; })()")
    check('Säule wächst mit der Anzahl', hoehe[0] > hoehe[1] and hoehe[2] > hoehe[3], hoehe)
    leg = T.inner_text('#netzLegende')
    check('Legende: Rechenzentren mit Namensnennung OpenStreetMap', 'Rechenzentren' in leg and 'OpenStreetMap' in leg, leg.replace('\n', ' · ')[:200])
    setze(T, "{ fenster: { info: { art: 'netzort', netz: 'rechenzentren', id: 'rz-1' } } }", 700)
    info = (T.inner_text('#tinfo') if T.is_visible('#tinfo') else '').lower()
    check('Infokarte eines Orts: Anzahl, Betreiber, OSM-Beleg', RZ['orte'][0]['name'].lower() in info and 'rechenzentren hier' in info and 'betreiber' in info and 'osm ' in info, info[:200].replace('\n', ' '))
    T.keyboard.press('Escape'); T.wait_for_timeout(300)
    setze(T, '{ netze: { rechenzentren: false } }', 600)
    check('Filter aus: keine Rechenzentren', T.evaluate(rz) == 0)

    # --- Bewegung reduzieren ---
    Q = seite('app.html?tafelbild=kommunikations-entwicklung', ruhig=True)
    setze(Q, '{ jahr: %d, drehen: false, netze: { satelliten: true } }' % HEUTE, 2500)
    warte(Q, "window.__tafelbild.globe.particlesData().some(g => g.orbitTyp === 'S' && g.__threeObjParticles && g.__threeObjParticles.geometry.drawRange.count > 0)")
    a = Q.evaluate(POS + "('S', 0)"); Q.wait_for_timeout(500); bb = Q.evaluate(POS + "('S', 0)")
    check('„Bewegung reduzieren“: Satelliten stehen still, sind aber gezeichnet', a == bb and math.hypot(*a) > 100, round(math.dist(a, bb), 3))

    # --- freier Modus ---
    F = seite('app.html?modus=frei')
    check('Frei: Gruppe „Kommunikation“ mit Satelliten und Rechenzentren',
          F.locator('.netz-gruppe[data-gruppe="kommunikation"] .chip.netz[data-netz="satelliten"]').count() == 1
          and F.locator('.netz-gruppe[data-gruppe="kommunikation"] .chip.netz[data-netz="rechenzentren"]').count() == 1)
    setze(F, '{ jahr: 1500, drehen: false }', 500)
    F.evaluate("document.querySelector('.chip.netz[data-netz=\"satelliten\"]').click()"); F.wait_for_timeout(1500)
    check('Frei: Einschalten springt an den Anfang der Ebene', F.evaluate('ChronoGlobe.getState().jahr') == START and F.evaluate('ChronoGlobe.getState().netze.satelliten') is True,
          F.evaluate('ChronoGlobe.getState().jahr'))
    F.evaluate("document.querySelector('.chip.netz[data-netz=\"rechenzentren\"]').click()"); F.wait_for_timeout(1500)
    check('Frei: Rechenzentren springen auf heute', F.evaluate('ChronoGlobe.getState().jahr') == HEUTE, F.evaluate('ChronoGlobe.getState().jahr'))
    warte(F, "window.__tafelbild.globe.particlesData().some(g => g.__threeObjParticles && g.__threeObjParticles.geometry.drawRange.count > 0)")
    check('Frei: Satelliten und Rechenzentren zugleich', F.evaluate(GEZEICHNET).get('S', 0) == len(sichtbar(HEUTE)['S']) and F.evaluate(rz) == len(RZ['orte']))
    check('Frei: Legende mit beiden Ebenen untereinander', F.evaluate("document.querySelector('#netzLegende').classList.contains('mehrere')"))

    check('keine fremden Server', not fremd, sorted(fremd))
    check('keine Skriptfehler', not errs, errs[:3])
    b.close()

print('\n%d bestanden, %d fehlgeschlagen' % (ok, fehl))
sys.exit(1 if fehl else 0)
