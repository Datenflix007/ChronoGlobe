# -*- coding: utf-8 -*-
"""Noch nicht übersetzte Texte finden (Wörterbuch data/sprache/<sprache>.json, js/sprache.js).

Öffnet die Seite in der gewählten Sprache, schaltet alle Ebenen ein, fährt die Zeitleiste ab, öffnet Schriftrollen-Karten,
Infofenster und die Hilfe und fragt danach CGSprache.fehlend() ab. Ausgabe: Liste der deutschen Texte (häufigste zuerst).

    python tools/sprache_fehlend.py fr                                   # freier Modus
    python tools/sprache_fehlend.py fr --seite "app.html?tafelbild=rom-zentrum-der-welt"
    python tools/sprache_fehlend.py fr --vorlage fehlt.json             # Vorlage { "texte": { "deutsch": "" } } zum Ausfüllen
    python tools/sprache_fehlend.py fr --schnell                         # nur Startansicht und wenige Jahre

Die Vorlage füllt man aus und überträgt die Einträge nach data/sprache/<sprache>.json (Kern) bzw.
tafelbilder/<id>/sprache.<sprache>.json (nur dieses Tafelbild).
"""
import argparse, json, mimetypes, os, sys, urllib.parse
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = 'http://localhost:8765/'


def serve(route):
    u = urllib.parse.urlparse(route.request.url)
    fp = os.path.join(ROOT, urllib.parse.unquote(u.path.lstrip('/')))
    if os.path.isfile(fp): route.fulfill(path=fp, content_type=mimetypes.guess_type(fp)[0] or 'application/octet-stream')
    else: route.fulfill(status=404, body='nicht gefunden')


JAHRE = [-3000, -2000, -1500, -1200, -800, -500, -400, -330, -300, -250, -200, -150, -100, -50, -1, 1, 50, 100, 117, 150, 200,
         250, 300, 350, 400, 450, 480, 600, 800, 1000, 1200, 1300, 1405, 1415, 1425, 1433, 1440, 1500, 1600, 1700, 1800, 1850,
         1900, 1914, 1945, 1990, 2020]

# Alle Schalter des Zustands einschalten (nur, was das Tafelbild anbietet, wirkt)
ALLES_AN = """() => {
  const s = ChronoGlobe.getState(), t = {};
  const an = o => { if (!o || typeof o !== 'object') return o; const r = Array.isArray(o) ? [] : {};
    for (const k in o) r[k] = typeof o[k] === 'boolean' ? true : (o[k] && typeof o[k] === 'object' ? an(o[k]) : o[k]); return r; };
  ['reiche', 'globus', 'handel', 'strassen', 'zh', 'netze', 'themen'].forEach(k => { if (s[k]) t[k] = an(s[k]); });
  ChronoGlobe.setState(t);
}"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('sprache', choices=['en', 'fr', 'fa', 'es', 'uk', 'ar'])
    ap.add_argument('--seite', default='app.html?modus=frei')
    ap.add_argument('--vorlage', help='JSON-Vorlage mit den fehlenden Texten schreiben')
    ap.add_argument('--schnell', action='store_true')
    a = ap.parse_args()
    trenner = '&' if '?' in a.seite else '?'
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = b.new_context(viewport={'width': 1500, 'height': 900}, bypass_csp=True)
        ctx.route(URL + '**', serve)
        pg = ctx.new_page(); pg.on('dialog', lambda d: d.accept())
        pg.goto(URL + a.seite + trenner + 'sprache=' + a.sprache)
        pg.wait_for_function('window.ChronoGlobe && window.CGSprache', timeout=30000); pg.wait_for_timeout(2500)
        jahre = JAHRE[::6] if a.schnell else JAHRE
        pg.evaluate(ALLES_AN); pg.wait_for_timeout(800)
        for y in jahre:
            pg.evaluate('y => ChronoGlobe.setState({ jahr: y })', y); pg.wait_for_timeout(350)
        if not a.schnell:
            # Infofenster: Handelswege, Orte, Kontakte, Schülertexte; Karten in der Schriftrolle
            fenster = pg.evaluate("""() => fetch('data/handel.json').then(r => r.json()).then(h => {
                const L = [];
                (h.verbindungen || []).forEach(g => (g.routen || g.wege || [g]).forEach(r => r.id && L.push({ art: 'route', id: r.id })));
                (h.orte || []).forEach(o => o.id && L.push({ art: 'ort', id: o.id }));
                (h.kontakte || []).forEach(o => o.id && L.push({ art: 'kontakt', id: o.id }));
                return L; })""")
            for f in fenster:
                pg.evaluate('f => { try { ChronoGlobe.setState({ fenster: { info: f } }); } catch (e) {} }', f); pg.wait_for_timeout(120)
            pg.evaluate('() => ChronoGlobe.setState({ fenster: { info: null } })')
            reiche = pg.evaluate("() => Object.keys(ChronoGlobe.getState().reiche || {})")
            for r in reiche:
                pg.evaluate("r => { try { ChronoGlobe.setState({ fenster: { rolle: { reich: r, reiter: 'karte' } } }); } catch (e) {} }", r); pg.wait_for_timeout(150)
            pg.evaluate('() => ChronoGlobe.setState({ fenster: { rolle: null } })')
        fehlt = pg.evaluate('CGSprache.fehlend()')
        b.close()
    print('%d fehlende Texte (%s, %s)' % (len(fehlt), a.sprache, a.seite))
    if a.vorlage:
        json.dump({'texte': {k: '' for k in fehlt}}, open(a.vorlage, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print('Vorlage: ' + a.vorlage)
    else:
        for k in fehlt: print('  ' + k)


if __name__ == '__main__':
    main()
