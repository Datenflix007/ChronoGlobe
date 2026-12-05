# -*- coding: utf-8 -*-
"""Browsertest für Bündnisse und ihre Glieder (data/buende.json, build_buende.py; lädt die echte App ohne Webserver).

    python tests/test_buende_browser.py [ordner-für-bildschirmfotos]

Prüft: Weit weg zeigt der Globus den Peloponnesischen Bund, den Seebund und das HRR als eine Fläche, nah herangezoomt
ihre Glieder (Mitglieder, Tributbezirke, Herzogtümer). Außerdem: Reiche nach 1453 (data/neuzeit_reiche.json) sind im
freien Modus zu sehen, keine fremden Server, keine Skriptfehler.
Benötigt: playwright (pip install playwright) und Microsoft Edge oder Chromium.
"""
import mimetypes, os, sys, urllib.parse
from playwright.sync_api import sync_playwright

if hasattr(sys.stdout, 'reconfigure'): sys.stdout.reconfigure(encoding='utf-8')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else None
U = 'http://localhost:8765/'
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


def flaechen(pg):
    return pg.evaluate("ChronoGlobe.globe.polygonsData().filter(f => f.properties.reich).map(f => (f.properties.glied ? 'G:' : '') + f.properties.name)")


def kamera(pg, jahr, lat, lng, alt, foto=None):
    pg.evaluate(T + ".setYear(%d); ChronoGlobe.globe.pointOfView({lat: %s, lng: %s, altitude: %s}, 0); 0" % (jahr, lat, lng, alt))
    pg.wait_for_timeout(2500)   # zoomPruefen läuft alle 500 ms; Flächen laden nach
    if OUT and foto: pg.wait_for_timeout(1000); pg.screenshot(path=os.path.join(OUT, foto))
    return flaechen(pg)


with sync_playwright() as p:
    try: b = p.chromium.launch(channel='msedge', headless=True, args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    except Exception: b = p.chromium.launch(headless=True, args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1500, 'height': 950}, bypass_csp=True)
    fremd = []
    pg.route('**/*', lambda r: serve(r) if r.request.url.startswith(U) else (fremd.append(r.request.url), r.abort()))
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    print('Bündnisse und Glieder – Browsertest')

    pg.goto(U + 'app.html?modus=frei'); pg.wait_for_function('window.ChronoGlobe'); pg.wait_for_timeout(2000)
    pg.evaluate("ChronoGlobe.setState({drehen:false}); 0")

    # Peloponnesischer Bund (430 v. Chr.)
    weit = kamera(pg, -430, 37.5, 22.5, 2.7)
    check('1. weit weg: Peloponnesischer Bund als eine Fläche', 'Peloponnesischer Bund' in weit and not any(n.startswith('G:') for n in weit))
    nah = kamera(pg, -430, 37.5, 22.5, 0.5, 'buende_peloponnes.png')
    check('2. nah: Mitglieder statt Bundesfläche (Sparta, Korinth, Elis)', {'G:Sparta (Lakonien und Messenien)', 'G:Korinth', 'G:Elis'} <= set(nah) and 'Peloponnesischer Bund' not in nah,
          ', '.join(sorted(n for n in nah if n.startswith('G:')))[:200])
    check('3. nah: Tributbezirke des Seebunds (430 v. Chr.)', {'G:Thrakischer Bezirk', 'G:Inselbezirk', 'G:Ionisch-Karischer Bezirk'} <= set(nah))
    nah470 = kamera(pg, -470, 37.5, 22.5, 0.5)
    check('4. 470 v. Chr. (vor den Bezirken 443/2): Seebund bleibt ganz', 'Delisch-Attischer Seebund' in nah470 and not any('Bezirk' in n for n in nah470))
    weit2 = kamera(pg, -430, 37.5, 22.5, 2.7)
    check('5. wieder weit weg: keine Glieder mehr', not any(n.startswith('G:') for n in weit2) and 'Peloponnesischer Bund' in weit2)

    # HRR (1000)
    nah = kamera(pg, 1000, 50.5, 10.0, 0.5, 'buende_hrr.png')
    check('6. HRR 1000 nah: Stammesherzogtümer', {'G:Herzogtum Sachsen', 'G:Herzogtum Bayern', 'G:Herzogtum Schwaben', 'G:Herzogtum Lothringen'} <= set(nah),
          ', '.join(sorted(n for n in nah if n.startswith('G:')))[:200])
    check('7. HRR 1000: Burgund erst ab 1032', 'G:Königreich Burgund (Arelat)' not in nah)
    nah = kamera(pg, 1300, 50.5, 10.0, 0.5)
    check('8. HRR 1300 (nach 1180): keine Stammesherzogtümer', not any(n.startswith('G:Herzogtum') for n in nah))

    # Reiche nach 1453 (freier Modus bis heute)
    weit = kamera(pg, 1600, 45, 40, 2.7, 'neuzeit_1600.png')
    reiche = set(pg.evaluate("ChronoGlobe.globe.polygonsData().map(f => f.properties.reich)"))
    check('9. 1600: Osmanen, HRR, Russland, Polen-Litauen sichtbar', {'osman', 'hrr', 'russland', 'polen_litauen'} <= reiche, ', '.join(sorted(reiche))[:200])
    weit = kamera(pg, 1500, 28, 31, 2.7)
    reiche = set(pg.evaluate("ChronoGlobe.globe.polygonsData().map(f => f.properties.reich)"))
    check('10. 1500: Ägypten unter den Mamluken (aeg_ma)', 'aeg_ma' in reiche)
    kamera(pg, 2000, 45, 10, 2.7)
    reiche = set(pg.evaluate("ChronoGlobe.globe.polygonsData().map(f => f.properties.reich)"))
    check('11. 2000: eigenständige Staaten sichtbar', 'staaten' in reiche)
    spuren = pg.evaluate("document.querySelectorAll('#lanes .lane[data-r=\"osman\"]').length")
    check('12. Osmanen: genau eine Spur (keine doppelte durch die Neuzeit-Datei)', spuren <= 1, str(spuren))

    check('13. keine fremden Server', not fremd, ', '.join(fremd[:3]))
    check('14. keine Skriptfehler', not errs, '; '.join(errs[:3]))
    b.close()

print('\n%d ok, %d fehlgeschlagen' % (ok, fehl))
sys.exit(1 if fehl else 0)
