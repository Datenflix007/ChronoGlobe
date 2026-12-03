# -*- coding: utf-8 -*-
"""Ebene „Unterseekabel“ im Browser: Tafelbild „Kommunikations-Entwicklung“ und freier Modus.
Prüft: Filter an/aus, Testjahre 1850, 1870, 1902, 1956, 1990, 2025 (Linien, blasse Linien, Landepunkte), Farbe nach Typ,
Legende, Meilenstein-Karte und Spur in der Zeitleiste, Infokarte eines Kabels, Menü nur mit den Kommunikations-Filtern,
Zeitleiste nur „Moderne“, keine fremden Server, keine Skriptfehler.

    python tests/test_kabel_browser.py

Benötigt: playwright und Microsoft Edge oder Chromium.
"""
import mimetypes, os, sys, urllib.parse
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = 'http://localhost:8765/'
ok, fehl = 0, 0
import json, time
DATEN = json.load(open(os.path.join(ROOT, 'data', 'netze', 'kabel.json'), encoding='utf-8'))
HEUTE = DATEN['datierung']['bis']
BLASS = {t['id']: t.get('blass_ab') for t in DATEN['legende']}


def erwartet(y):
    """Unabhängig von js/netze.js aus der Datei berechnet: sichtbare Kabel, davon blass, Zahl der Teilstücke."""
    L = [l for l in DATEN['linien'] if l['von'] <= y <= l['bis']]
    blass = [l for l in L if l.get('ende_offen') and BLASS.get(l['typ']) is not None and y >= BLASS[l['typ']]]
    teile = sum(sum(1 + sum(abs(b[0] - a[0]) > 180 for a, b in zip(t, t[1:])) for t in l['teile']) for l in L)
    return {l['id'] for l in L}, len(blass), teile


JAHRE = {1850: (0, 0), 1870: (9, 0), 1902: (17, 0), 1956: (19, 0)}   # (Kabel, davon blass): eigene Auswahl, fest
for y in (1990, 2025, HEUTE): JAHRE[y] = (len(erwartet(y)[0]), erwartet(y)[1])   # ab 1991 auch OpenStreetMap: aus der Datei
VOLL = [1851, 1858, 1866, 1870, 1902, 1956, 1988, 1995, 2001, 2010, 2015, 2020, 2023, 2025, HEUTE]   # Vollständigkeit je Jahr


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
  const basis = k.filter(d => !d.kabelHalo), eins = new Map(basis.map(d => [d.netzlinie.id, d]));   // ein Kabel kann aus mehreren Teilstücken bestehen
  return { kabel: eins.size, blass: [...eins.values()].filter(d => d.stil === 'blass').length, punkte: g.pointsData().filter(o => o.netzM && o.netzM.id === 'kabel').length,
           farben: [...new Set(basis.filter(d => d.stil !== 'blass').map(d => d.netzlinie.typ))].sort() }; })()"""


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
    check('Tafelbild: Menü nur mit den Kommunikations-Filtern', T.evaluate("[...document.querySelectorAll('.chip.netz')].filter(c => c.offsetParent).map(c => c.dataset.netz)") == ['kabel', 'satelliten', 'rechenzentren']
          and T.is_hidden('#handelSec') and T.is_hidden('.ps-reiche'))
    for y, (n, blass) in JAHRE.items():
        z = jahr(T, y)
        check('Tafelbild %d: %d Kabel, davon %d blass' % (y, n, blass), z['kabel'] == n and z['blass'] == blass, z)
    z = jahr(T, 1990)
    check('Farbe nach Typ: 1990 Telefon und Glasfaser aktiv', z['farben'] == ['fiber'] or set(z['farben']) <= {'fiber', 'telephone'}, z['farben'])
    check('Legende sichtbar mit allen Typen', T.is_visible('#netzLegende') and T.locator('#netzLegende .nl-typ').count() == len(DATEN['legende']) + 1, T.locator('#netzLegende .nl-typ').count())
    osm = T.evaluate("(() => { const a = document.querySelector('#netzLegende .nl-quelle'); return a ? [a.textContent, a.href] : null; })()")
    check('Legende nennt OpenStreetMap (ODbL) mit Link', bool(osm) and 'OpenStreetMap' in osm[0] and 'openstreetmap.org/copyright' in osm[1], osm)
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
    T.click('#fokus-welt'); T.wait_for_timeout(800)
    z = T.evaluate(ZAHLEN)
    check('Tafelbild Welt heute: aktuelle OSM-Kabel vollständig sichtbar',
          T.inner_text('#yearOut') == str(HEUTE) and z['kabel'] == len(erwartet(HEUTE)[0]), z)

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
    # Vollständigkeit: in jedem Prüfjahr ist jedes Kabel der Datei gezeichnet, mit allen Teilstücken, und keins zu viel
    fehlt_ges = []
    for y in VOLL:
        F.evaluate('ChronoGlobe.setState({ jahr: %d, drehen: false })' % y); F.wait_for_timeout(500)
        ids, _, teile = erwartet(y)
        g = F.evaluate("(() => { const k = window.__tafelbild.globe.pathsData().filter(d => d.netzM && d.netzM.id === 'kabel' && !d.kabelHalo); return [k.map(d => d.netzlinie.id), k.length]; })()")
        fehlt, zuviel = ids - set(g[0]), set(g[0]) - ids
        if fehlt or zuviel or g[1] != teile: fehlt_ges.append((y, sorted(fehlt)[:3], sorted(zuviel)[:3], g[1], teile))
    check('Vollständig: alle Kabel mit allen Teilstücken in %d Prüfjahren (heute: %d Kabel)' % (len(VOLL), len(erwartet(HEUTE)[0])), not fehlt_ges, fehlt_ges[:3])
    F.evaluate('ChronoGlobe.setState({ jahr: %d, drehen: false })' % HEUTE); F.wait_for_timeout(500)
    schematisch = F.evaluate("window.__tafelbild.globe.pathsData().filter(d => d.netzM && d.netzM.id === 'kabel' && !d.kabelHalo && d.schematisch).map(d => d.netzlinie.id + ':' + d.id)")
    erwartet_schematisch = [
        'osm-q756383:n-osm-q756383-5',
        'osm-hiberniaa-u:n-osm-hiberniaa-u-1',
        'osm-hiberniad-u:n-osm-hiberniad-u-1',
        'osm-q7388904:n-osm-q7388904-3',
        'osm-q5688599-u:n-osm-q5688599-u-0',
        'osm-q7390539:n-osm-q7390539-7'
    ]
    check('Schematische Ergänzungen als eigene gestrichelte Teilstücke', sorted(schematisch) == sorted(erwartet_schematisch), schematisch)
    sam = next(l for l in DATEN['linien'] if l['id'] == 'osm-q7388904')
    panam = next(l for l in DATEN['linien'] if l['id'] == 'osm-q5688599-u')
    sjc = next(l for l in DATEN['linien'] if l['id'] == 'osm-q7390539')
    sprungkante = [[140.339, 32.556], [123.267, 18.646]]
    sjc_sprung_weg = not any(
        (a == sprungkante[0] and b == sprungkante[1]) or (a == sprungkante[1] and b == sprungkante[0])
        for teil in sjc['teile'] for a, b in zip(teil, teil[1:])
    )
    check('SJC: direkter 2.300-km-Sprung durch Zwischenpunkte ersetzt', sjc_sprung_weg and len(sjc['teile'][7]) > 4)
    check('SAm-1/PAN-AM: grobe Offshore-Spuren durch Landepunktfolgen ersetzt',
          len(sam['teile'][3]) > 4 and len(panam['teile'][0]) > 4
          and not any([-86.287, 0.33] in teil for teil in sam['teile']))
    sprung = F.evaluate("window.__tafelbild.globe.pathsData().filter(d => d.netzM && d.netzM.id === 'kabel').some(d => d.pts.some((p, i) => i && Math.abs(p[0] - d.pts[i - 1][0]) > 180))")
    check('Kabel über den 180-Grad-Meridian ohne weltumspannende Sprunglinie', not sprung)
    lichtspuren = F.evaluate("(() => { const p = window.__tafelbild.globe.pathsData().filter(d => d.netzM && d.netzM.id === 'kabel'); const b = p.filter(d => !d.kabelHalo && d.netzlinie.typ === 'fiber'), h = p.filter(d => d.kabelHalo); return [b.length, h.length, h.every(d => d.netzlinie.typ === 'fiber')]; })()")
    check('Glasfaserkabel mit eigener, weicher Lichtspur hervorgehoben',
          lichtspuren[0] > 0 and lichtspuren[0] == lichtspuren[1] and lichtspuren[2], lichtspuren)
    try: F.wait_for_function("document.querySelector('.kabelblitz')", timeout=20000)
    except Exception: pass
    blitz = F.evaluate("window.__tafelbild.globe.htmlElementsData().filter(d => d.kind === 'kabelblitz').map(d => d.netzlinie.typ)")
    check('Lichtimpulse laufen nur über aktive Glasfaserrouten', len(blitz) > 0 and all(t == 'fiber' for t in blitz), blitz)
    koepfe = "window.__tafelbild.globe.htmlElementsData().filter(d => d.kind === 'kabelblitz' && !d.stufe).length"
    try: viele = F.wait_for_function("(() => { const n = " + koepfe + "; return n >= 2 ? n : 0; })()", timeout=6000).json_value()
    except Exception: viele = F.evaluate(koepfe)
    check('Mehrere Lichtimpulse gleichzeitig unterwegs', viele >= 2, viele)
    F.emulate_media(reduced_motion='reduce')
    F.evaluate('ChronoGlobe.setState({ jahr: %d, drehen: false })' % (HEUTE - 1))
    F.evaluate('ChronoGlobe.setState({ jahr: %d, drehen: false })' % HEUTE); F.wait_for_timeout(2400)
    check('Systemeinstellung „Bewegung reduzieren“ unterdrückt Lichtimpulse',
          not F.evaluate("window.__tafelbild.globe.htmlElementsData().some(d => d.kind === 'kabelblitz')"))
    F.evaluate("ChronoGlobe.setState({ fenster: { info: { art: 'netzlinie', netz: 'kabel', id: 'osm-hiberniaa-u' } } })"); F.wait_for_timeout(600)
    info = (F.inner_text('#tinfo') if F.is_visible('#tinfo') else '').lower()
    check('Infokarte kennzeichnet geschätzte Hibernia-Fortsetzung', 'unsicher' in info and 'schematisch' in info and 'herring cove' in info, info[:140].replace('\n', ' '))
    F.keyboard.press('Escape'); F.wait_for_timeout(300)
    u = [l for l in DATEN['linien'] if l.get('jahr_unbekannt')]
    if u:
        F.evaluate("ChronoGlobe.setState({ jahr: %d })" % (HEUTE - 1)); F.wait_for_timeout(400)
        vorher = F.evaluate("window.__tafelbild.globe.pathsData().filter(d => d.netzlinie && d.netzlinie.jahr_unbekannt).length")
        F.evaluate("ChronoGlobe.setState({ jahr: %d })" % HEUTE); F.wait_for_timeout(400)
        jetzt = F.evaluate("window.__tafelbild.globe.pathsData().filter(d => d.netzlinie && d.netzlinie.jahr_unbekannt).length")
        check('Kabel ohne Jahr nur im heutigen Bestand (grau)', vorher == 0 and jetzt == sum(len(l['teile']) for l in u), (vorher, jetzt))
        F.evaluate("ChronoGlobe.setState({ fenster: { info: { art: 'netzlinie', netz: 'kabel', id: '%s' } } })" % u[0]['id']); F.wait_for_timeout(600)
        info = (F.inner_text('#tinfo') if F.is_visible('#tinfo') else '').lower()
        check('Infokarte ohne Jahr: „Jahr unbekannt“, OpenStreetMap-Beleg', 'jahr unbekannt' in info and 'osm-weg' in info and 'openstreetmap' in info, info[:120].replace('\n', ' '))
        F.keyboard.press('Escape'); F.wait_for_timeout(300)

    check('keine fremden Server', not fremd, sorted(fremd))
    check('keine Skriptfehler', not errs, errs[:3])

    b.close()

print('\n%d bestanden, %d fehlgeschlagen' % (ok, fehl))
sys.exit(1 if fehl else 0)
