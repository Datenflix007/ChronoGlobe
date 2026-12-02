# -*- coding: utf-8 -*-
"""Ebene „Unterseekabel“ im Browser: Tafelbild „Kommunikations-Entwicklung“ und freier Modus.
Prüft: Filter an/aus, Testjahre 1850, 1870, 1902, 1956, 1990, 2025 (Linien, blasse Linien, Landepunkte), Farbe nach Typ,
Legende, Meilenstein-Karte und Spur in der Zeitleiste, Infokarte eines Kabels, Menü nur mit dem Kabel-Filter,
Zeitleiste nur „Moderne“, keine fremden Server, keine Skriptfehler.

    python tests/test_kabel_browser.py

Benötigt: playwright und Microsoft Edge oder Chromium.
"""
import mimetypes, os, sys, urllib.parse
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = 'http://localhost:8765/'
ok, fehl = 0, 0
JAHRE = {1850: (0, 0), 1870: (9, 0), 1902: (17, 0), 1956: (19, 0), 1990: (22, 20), 2025: (82, 20)}   # (Kabel, davon blass); ab 1991 auch OpenStreetMap


def check(name, bed, info=''):
    global ok, fehl
    if bed: ok += 1; print('  ok   ' + name + (' – ' + str(info) if info else ''))
    else: fehl += 1; print('  FEHL ' + name + (' – ' + str(info) if info else ''))


def serve(route):
    u = urllib.parse.urlparse(route.request.url)
    fp = os.path.join(ROOT, urllib.parse.unquote(u.path.lstrip('/')))
    if os.path.isfile(fp): route.fulfill(path=fp, content_type=mimetypes.guess_type(fp)[0] or 'application/octet-stream')
    else: route.fulfill(status=404, body='nicht gefunden')


ZAHLEN = """(() => { const g = window.__tafelbild.globe, k = g.pathsData().filter(d => d.netzM && d.netzM.id === 'kabel');
  const eins = new Map(k.map(d => [d.netzlinie.id, d]));   // ein Kabel kann aus mehreren Teilstücken bestehen
  return { kabel: eins.size, blass: [...eins.values()].filter(d => d.stil === 'blass').length, punkte: g.pointsData().filter(o => o.netzM && o.netzM.id === 'kabel').length,
           farben: [...new Set(k.filter(d => d.stil !== 'blass').map(d => d.netzlinie.typ))].sort() }; })()"""


def warte(pg, js, ms=6000):
    try: pg.wait_for_function(js, timeout=ms); return True
    except Exception: return False


def jahr(pg, y):
    pg.evaluate('ChronoGlobe.setState({ jahr: %d, drehen: false })' % y); pg.wait_for_timeout(700)
    return pg.evaluate(ZAHLEN)


with sync_playwright() as p:
    try: b = p.chromium.launch(channel='msedge', headless=True, args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    except Exception: b = p.chromium.launch(headless=True, args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    errs, fremd = [], set()
    def seite(url):
        c = b.new_context(viewport={'width': 1440, 'height': 860}, bypass_csp=True); c.route(URL + '**', serve)
        pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('request', lambda r: fremd.add(urllib.parse.urlparse(r.url).netloc) if r.url.startswith('http') and not r.url.startswith(URL) else None)
        pg.goto(URL + url); pg.wait_for_function('window.ChronoGlobe', timeout=30000); pg.wait_for_timeout(2500)
        return pg
    print('ChronoGlobe – Unterseekabel')

    # --- Tafelbild ---
    T = seite('app.html?tafelbild=kommunikations-entwicklung')
    check('Tafelbild: Start 1866, Kabel-Filter an', T.inner_text('#yearOut') == '1866' and T.evaluate('ChronoGlobe.getState().netze.kabel') is True)
    check('Tafelbild: Zeitleiste nur „Moderne“', T.evaluate("[...document.querySelectorAll('#epbar .ep')].map(e => e.querySelector('b').textContent)") == ['Moderne'])
    check('Tafelbild: Menü nur mit dem Kabel-Filter', T.evaluate("[...document.querySelectorAll('.chip.netz')].filter(c => c.offsetParent).map(c => c.dataset.netz)") == ['kabel']
          and T.is_hidden('#handelSec') and T.is_hidden('.ps-reiche'))
    for y, (n, blass) in JAHRE.items():
        z = jahr(T, y)
        check('Tafelbild %d: %d Kabel, davon %d blass' % (y, n, blass), z['kabel'] == n and z['blass'] == blass, z)
    z = jahr(T, 1990)
    check('Farbe nach Typ: 1990 Telefon und Glasfaser aktiv', z['farben'] == ['fiber'] or set(z['farben']) <= {'fiber', 'telephone'}, z['farben'])
    check('Legende sichtbar mit drei Techniken', T.is_visible('#netzLegende') and T.locator('#netzLegende .nl-typ').count() == 4)
    check('Spur der Zeitleiste mit Meilensteinen', T.evaluate("[...document.querySelectorAll('.lane.netz-spur .mk')].map(m => +m.textContent)")[:3] == [1851, 1858, 1866])
    T.evaluate('ChronoGlobe.setState({ jahr: 1870 })'); T.wait_for_timeout(600)
    check('Infoband: Meilenstein 1870', 'Bombay' in T.inner_text('#cards .netz-karte'))
    T.click('#cards .netz-karte button'); T.wait_for_timeout(500)
    info = (T.inner_text('#tinfo') if T.is_visible('#tinfo') else '').lower()   # Beschriftungen stehen per CSS in Großbuchstaben
    check('Infokarte: Landepunkte, Technik, Belege', 'landepunkte' in info and 'morsezeichen' in info and 'belege' in info and 'wikipedia' in T.inner_html('#tinfo'), info[:80].replace('\n', ' '))
    T.keyboard.press('Escape'); T.wait_for_timeout(300)
    # Federstrich: neues Kabel beim Vorrücken (1865 → 1866) wird gezeichnet, Spitze mit Schild; danach Infoschild
    T.evaluate('ChronoGlobe.setState({ jahr: 1865 })'); T.wait_for_timeout(800)
    T.evaluate('ChronoGlobe.setState({ jahr: 1866 })')
    try: T.wait_for_function("document.querySelectorAll('.netzfeder').length > 0", timeout=4000)
    except Exception: pass
    feder = T.evaluate("[...document.querySelectorAll('.netzfeder b')].map(e => e.textContent)")
    stil = T.evaluate("(() => { const d = window.__tafelbild.globe.pathsData().filter(d => d.netzlinie && d.netzlinie.id === 'transatlantik-1866'); return d.length && d[0].__pen; })()")
    check('Federstrich: 1866 wird gezeichnet (Spitze mit Schild, Strich wächst)', feder == ['1866 · Transatlantikkabel 1866'] and stil and stil < 1, [feder, stil])
    warte(T, "document.querySelectorAll('.netzfeder').length === 0", 8000); T.wait_for_timeout(400)
    check('Federstrich fertig, danach Infoschild', T.locator('.netzfeder').count() == 0 and any(t.startswith('1866') for t in T.evaluate("[...document.querySelectorAll('.kabeltag .wtag')].map(e => e.textContent)")))
    T.evaluate('ChronoGlobe.setState({ jahr: 1870 })'); T.wait_for_timeout(6000)
    check('Infoschilder: höchstens vier', 0 < T.locator('.kabeltag').count() <= 4, T.locator('.kabeltag').count())
    T.click('.chip.netz[data-netz="kabel"]'); T.wait_for_timeout(600)
    z = T.evaluate(ZAHLEN)
    check('Filter aus: keine Kabel, keine Legende', z['kabel'] == 0 and z['punkte'] == 0 and not T.is_visible('#netzLegende'), z)
    T.click('.chip.netz[data-netz="kabel"]'); T.wait_for_timeout(600)
    check('Filter wieder an', T.evaluate(ZAHLEN)['kabel'] > 0)

    # --- freier Modus ---
    F = seite('app.html?modus=frei')
    check('Frei: Zeitleiste bis heute', F.evaluate("[...document.querySelectorAll('#epbar .ep b')].map(e => e.textContent).slice(-2)") == ['Frühe Neuzeit', 'Moderne'])
    check('Frei: Gruppe „Kommunikation“ mit dem Kabel-Filter', F.locator('.netz-gruppe[data-gruppe="kommunikation"] .chip.netz[data-netz="kabel"]').count() == 1)
    F.evaluate("document.querySelector('#netzBox').open = true"); F.wait_for_timeout(200)
    F.evaluate('ChronoGlobe.setState({ jahr: 117 })'); F.wait_for_timeout(400)
    F.click('.chip.netz[data-netz="kabel"]'); F.wait_for_timeout(1500)
    check('Frei: Einschalten springt an den Anfang der Ebene', F.inner_text('#yearOut') == '1851', F.inner_text('#yearOut'))
    for y, (n, blass) in JAHRE.items():
        z = jahr(F, y)
        check('Frei %d: %d Kabel, davon %d blass' % (y, n, blass), z['kabel'] == n and z['blass'] == blass, z)
    check('Frei: Legende und Spur', F.is_visible('#netzLegende') and F.locator('.lane.netz-spur').count() == 1)

    check('keine fremden Server', not fremd, sorted(fremd))
    check('keine Skriptfehler', not errs, errs[:3])
    b.close()

print('\n%d bestanden, %d fehlgeschlagen' % (ok, fehl))
sys.exit(1 if fehl else 0)
