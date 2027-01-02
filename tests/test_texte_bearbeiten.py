# -*- coding: utf-8 -*-
"""Schülertexte bearbeiten und einreichen (lehrkraft.html) sowie Einflug der Startseite.

    python tests/test_texte_bearbeiten.py

Die Annahmestelle wird nachgestellt; es geht nichts ins Netz. Benötigt playwright und Edge oder Chromium.
"""
import json, mimetypes, os, sys, urllib.parse
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL, STELLE = 'http://localhost:8765/', 'https://annahme.example/'
ok, fehl, gesendet, direkt, antwort = 0, 0, [], True, 202


def serve(route):
    u = urllib.parse.urlparse(route.request.url); rel = urllib.parse.unquote(u.path.lstrip('/')); fp = os.path.join(ROOT, rel)
    if rel == 'js/csp.js':
        with open(fp, encoding='utf-8') as f: s = f.read()
        return route.fulfill(body=s.replace("var BEITRAG = '", "var BEITRAG = '" + STELLE) if direkt and "var BEITRAG = ''" in s else s, content_type='text/javascript')
    if os.path.isfile(fp): route.fulfill(path=fp, content_type=mimetypes.guess_type(fp)[0] or 'application/octet-stream')
    else: route.fulfill(status=404, body='nicht gefunden')


def annahme(route):
    kopf = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type'}
    if route.request.method == 'OPTIONS': return route.fulfill(status=200, headers=kopf)
    if route.request.method == 'GET': return route.fulfill(json={'stand': 'da', 'url': 'https://github.com/x/y/pull/7'}, headers=kopf)
    gesendet.append(route.request.post_data_json)
    route.fulfill(status=antwort, json={'nummer': 'abcdef1234'} if antwort == 202 else {'fehler': 'Gerade nicht erreichbar.'}, headers=kopf)


def check(name, bed, info=''):
    global ok, fehl
    if bed: ok += 1; print('  ok   ' + name)
    else: fehl += 1; print('  FEHL ' + name + ('  ' + str(info) if info else ''))


print('Schülertexte bearbeiten')
with sync_playwright() as p:
    arg = ['--use-gl=swiftshader', '--enable-unsafe-swiftshader']
    try: b = p.chromium.launch(channel='msedge', headless=True, args=arg)
    except Exception: b = p.chromium.launch(headless=True, args=arg)
    ctx = b.new_context(viewport={'width': 1280, 'height': 900}, service_workers='block'); ctx.route(URL + '**', serve); ctx.route(STELLE + '**', annahme)
    errs = []; pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.goto(URL + 'lehrkraft.html'); pg.wait_for_selector('.stift')
    orig = json.load(open(os.path.join(ROOT, 'data', 'texte.json'), encoding='utf-8'))['texte'][0]['niveaus']['A']
    check('zwölf Fassungen mit Stift', pg.locator('.fassung').count() == 12)
    check('Icon im Kopf und im Tab', pg.evaluate("document.querySelector('.logo').naturalWidth > 0 && /favicon/.test(document.querySelector('link[rel=icon]').href)"))
    check('Leiste erst nach einer Änderung', not pg.is_visible('#leiste'))
    pg.locator('.stift').first.click(); f = pg.locator('.fassung').first
    pg.keyboard.press('Control+End'); pg.keyboard.type(' Neuer <b>Satz</b>.'.replace('<b>', '').replace('</b>', '')); pg.keyboard.press('Enter')
    check('Leiste erscheint', pg.text_content('#leisteText') == '1 Text geändert')
    pg.reload(); pg.wait_for_selector('.stift'); check('Entwurf bleibt nach dem Neuladen', 'Neuer Satz.' in f.inner_text())
    pg.click('#leisteWeiter'); check('Vergleich zeigt das Neue', 'Neuer Satz.' in pg.text_content('#eVergleich ins'), pg.inner_html('#eVergleich')[-200:])
    pg.click('#eSenden'); check('ohne Begründung: Hinweis statt Absenden', pg.is_visible('#eFehler') and not gesendet)
    pg.fill('#eWarum', 'So ist der Text für die Klasse leichter zu verstehen.')
    pg.check('[name=eArt][value=inhalt]'); pg.click('#eSenden'); check('inhaltlich: Beleg nötig', 'Beleg' in pg.text_content('#eFehler') and not gesendet)
    pg.check('#eArtSprache'); antwort = 502; pg.click('#eSenden'); pg.wait_for_timeout(500)
    check('Fehler der Annahmestelle: Meldung, Entwurf bleibt', 'nicht erreichbar' in pg.text_content('#eFehler') and pg.evaluate("localStorage.getItem('cg.texte.entwurf')") != '{}')
    antwort = 202; pg.click('#eSenden'); pg.wait_for_selector('#eDanke:not([hidden])')
    t = gesendet[-1]['beitrag']['vorschlag']['texte'][0]
    check('gesendet: alter und neuer Wortlaut mit allen Belegen', t['alt'] == orig and t['neu'] == orig + ' Neuer Satz.', t['neu'][-60:])
    check('Dank sichtbar, Entwurf erledigt', 'Danke' in pg.text_content('#eStand') and pg.evaluate("localStorage.getItem('cg.texte.entwurf')") == '{}')
    pg.wait_for_selector('#eStand a', timeout=15000); check('Link zum Vorschlag', pg.get_attribute('#eStand a', 'href').endswith('/pull/7'))
    pg.click('#eDanke button'); pg.locator('.stift').first.click(); f.locator('.fnz').first.evaluate("e => e.remove()"); f.dispatch_event('input')
    check('fehlender Beleg wird gemeldet', 'Beleg 1 fehlt' in pg.locator('.warnung').first.text_content())
    pg.click('#leisteWeg'); check('Verwerfen stellt alles her', f.locator('.fnz').count() == 5 and not pg.is_visible('#leiste'))

    # Editor: ein Klick statt GitHub
    pg.goto(URL + 'editor.html'); pg.wait_for_selector('[data-start]'); pg.wait_for_timeout(800)
    with open(os.path.join(ROOT, 'beitraege', '2026-11-24-beispiel-pyramiden-im-alten-aegypten.json'), encoding='utf-8') as fh: bsp = json.load(fh)
    pg.click('#btnKi'); pg.click('#kiTab2'); pg.fill('#kiAntwort', json.dumps(bsp, ensure_ascii=False)); pg.wait_for_timeout(600); pg.click('#kiErsetzen'); pg.wait_for_timeout(1000)
    check('Editor: Einreichen-Knopf statt GitHub-Link', pg.is_visible('#aSenden') and not pg.is_visible('#aGithub') and pg.is_enabled('#aSenden'), pg.text_content('#pFehler'))
    pg.click('#aSenden'); pg.wait_for_timeout(600); check('Editor: Ebene gesendet', gesendet[-1]['beitrag']['art'] == 'neue-ebene' and 'Danke' in pg.text_content('#aStand'))

    # Ohne Annahmestelle: Weg über GitHub
    direkt = False; pg.goto(URL + 'lehrkraft.html'); pg.wait_for_selector('.stift'); pg.locator('.stift').nth(2).click(); pg.keyboard.press('Control+End'); pg.keyboard.type(' Noch ein Satz.')
    pg.evaluate("window.open = u => { window.__auf = u; }"); pg.click('#leisteWeiter'); pg.fill('#eWarum', 'So ist der Text leichter zu verstehen.'); n = len(gesendet); pg.click('#eSenden')
    check('ohne Annahmestelle: GitHub mit fertiger Datei', (pg.evaluate('window.__auf') or '').startswith('https://github.com/Datenflix007/ChronoGlobe/new/main?filename=beitraege') and len(gesendet) == n)
    pg.set_viewport_size({'width': 390, 'height': 800}); check('Handy: nichts ragt hinaus', pg.evaluate('document.documentElement.scrollWidth') <= 390)

    # Startseite: Bereiche fliegen herein
    hell = "[...document.querySelectorAll('.held-text > *, .kachel')].filter(e => !e.hidden).map(e => +getComputedStyle(e).opacity)"
    s = ctx.new_page(); s.set_viewport_size({'width': 1280, 'height': 800}); s.goto(URL + 'index.html?sync=lokal', wait_until='domcontentloaded')
    check('Start: Materialien warten noch', s.evaluate("getComputedStyle(document.querySelector('.galerie')).opacity") == '0')
    s.evaluate('scrollTo(0, 99999)'); s.wait_for_timeout(3200); check('Start: nach dem Scrollen ist alles da', all(x == 1 for x in s.evaluate(hell)), s.evaluate(hell))
    ruhig = b.new_context(reduced_motion='reduce', service_workers='block'); ruhig.route(URL + '**', serve); s = ruhig.new_page(); s.goto(URL + 'index.html?sync=lokal', wait_until='domcontentloaded')
    check('Start: bei reduzierter Bewegung sofort alles da', all(x == 1 for x in s.evaluate(hell)))
    check('keine Skriptfehler', not errs, errs[:3]); b.close()
print('\n%d bestanden, %d fehlgeschlagen' % (ok, fehl))
sys.exit(1 if fehl else 0)
