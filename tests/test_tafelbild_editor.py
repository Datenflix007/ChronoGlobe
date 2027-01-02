# -*- coding: utf-8 -*-
"""Tafelbilder im Editor (editor.html): bearbeiten, neu anlegen, Schülertexte, Vorschau, einreichen und übernehmen.
Dazu: Einreichen im Karten-Editor und Einflug der Startseite.

    python tests/test_tafelbild_editor.py

Die Annahmestelle wird nachgestellt, es geht nichts ins Netz. Die eingereichten Vorschläge werden in einer Kopie des
Projekts mit tools/beitrag_uebernehmen.py wirklich übernommen. Benötigt playwright, node und Edge oder Chromium.
"""
import json, mimetypes, os, shutil, subprocess, sys, tempfile, urllib.parse
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL, STELLE = 'http://localhost:8765/', 'https://annahme.example/'
ok, fehl, gesendet, direkt, antwort, wurzel = 0, 0, [], True, 202, ROOT


def serve(route):
    u = urllib.parse.urlparse(route.request.url); rel = urllib.parse.unquote(u.path.lstrip('/')); fp = os.path.join(wurzel, rel)
    if rel == 'js/csp.js':
        with open(fp, encoding='utf-8') as f: s = f.read()
        return route.fulfill(body=s.replace("var BEITRAG = ''", "var BEITRAG = '" + STELLE + "'") if direkt else s, content_type='text/javascript')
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


def lade(*p):
    with open(os.path.join(*p), encoding='utf-8') as f: return json.load(f)


def uebernehmen(kopie, beitrag, nr):
    p = os.path.join(kopie, '_b.json')
    with open(p, 'w', encoding='utf-8') as f: json.dump(beitrag, f)
    r = subprocess.run([sys.executable, 'tools/beitrag_uebernehmen.py', p, nr, os.path.join(kopie, '_pr.md')], cwd=kopie, capture_output=True, text=True, encoding='utf-8')
    return r.returncode, (r.stdout + r.stderr).strip()


def warten(pg, ausdruck, ms=90000):   # wait_for_function bräuchte eval, das die Content-Security-Policy verbietet
    for _ in range(ms // 250):
        try:
            if pg.evaluate(ausdruck): return
        except Exception: pass
        pg.wait_for_timeout(250)
    raise SystemExit('Zeit überschritten: ' + ausdruck)
def globus(pg): warten(pg, "!!document.querySelector('#vorschau').contentWindow.ChronoGlobe && !document.querySelector('#vStand').textContent")


print('Tafelbild-Editor')
with sync_playwright() as p:
    arg = ['--use-gl=swiftshader', '--enable-unsafe-swiftshader']
    try: b = p.chromium.launch(channel='msedge', headless=True, args=arg)
    except Exception: b = p.chromium.launch(headless=True, args=arg)
    ctx = b.new_context(viewport={'width': 1200, 'height': 720}, service_workers='block'); ctx.route(URL + '**', serve); ctx.route(STELLE + '**', annahme)
    errs = []; pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())

    # --- 1. Übersicht und vorhandenes Tafelbild ---
    pg.goto(URL + 'editor.html'); pg.wait_for_timeout(1200); pg.click('[data-start=waehlen]'); pg.wait_for_selector('.te-karten img')
    n = len(lade(ROOT, 'tafelbilder', 'index.json')['tafelbilder'])
    check('1. Auswahl zeigt alle Tafelbilder', pg.locator('.te-karten button').count() == n)
    check('1. Icon im Kopf und im Tab', pg.evaluate("document.querySelector('.marke img').naturalWidth > 0 && /favicon/.test(document.querySelector('link[rel=icon]').href)"))
    pg.locator('.te-karten button', has_text='Rom – Zentrum').click(); pg.click('#r-texte')
    check('1. Schülertexte des Tafelbilds', pg.locator('#texte li').count() == 3, pg.text_content('#texte'))
    globus(pg); fr = pg.frame_locator('#vorschau')
    check('1. Texte stehen im Menü des Globus', fr.locator('#txBtns button').count() == 3)
    for r in ('grund', 'karte', 'stationen', 'fertig'): pg.click('#r-' + r)
    check('1. nur ansehen ändert nichts', 'noch nichts geändert' in pg.text_content('#aenderungen') and pg.evaluate("localStorage.getItem('cg.tafelbild.entwuerfe')") in (None, '{}'))

    # --- 2. Text ändern, Beleg ergänzen, Vorschau ---
    orig = lade(ROOT, 'data', 'texte.json')['texte'][0]
    pg.click('#r-texte'); pg.locator('#texte button', has_text='Bearbeiten').first.click(); pg.click('[data-niveau=A]')
    pg.click('#tText'); pg.keyboard.press('Control+End'); pg.keyboard.type(' Neuer Satz.'); pg.keyboard.press('Enter')
    pg.fill('#tBelegNeu', 'Hansen, Valerie, The Silk Road, Oxford 2012, S. 4'); pg.click('#tBelegSetzen')
    nr = max(f['n'] for f in orig['fussnoten']) + 1
    check('2. Beleg sitzt an der Schreibstelle', pg.evaluate("document.querySelector('#tText').lastElementChild.dataset.n") == str(nr))
    pg.click('#vNeu'); globus(pg)
    check('2. Vorschau zeigt den neuen Wortlaut und Beleg', 'Neuer Satz.' in fr.locator('#tinfoBody').inner_text() and 'Hansen, Valerie' in fr.locator('#tinfoBody').inner_text())
    pg.click('#tText'); pg.keyboard.press('Control+End'); pg.keyboard.type(' '); pg.click('#vNeu'); pg.click('#tText'); globus(pg); pg.wait_for_timeout(300)
    check('2. beim Laden der Vorschau bleibt der Schreibplatz', pg.evaluate("document.activeElement.id") == 'tText')
    pg.click('#r-stationen'); check('2. Textkarte geht beim Wechsel zu, Globus ist frei', fr.locator('#tinfo').is_hidden())

    # --- 3. Station aus der Ansicht ---
    globus(pg); pg.evaluate("document.querySelector('#vorschau').contentWindow.ChronoGlobe.setState({ jahr: 166, kamera: { lat: 10, lng: 76, alt: 0.9 } })"); pg.wait_for_timeout(4000)
    k = pg.locator('#stationen li').count(); pg.click('#stationNeu'); pg.keyboard.type('Muziris')
    check('3. neue Station', pg.locator('#stationen li').count() == k + 1)
    pg.reload(); pg.wait_for_timeout(1200); pg.click('[data-start=waehlen]'); check('3. Entwurf bleibt nach dem Neuladen', pg.locator('.te-karten em').count() == 1)
    pg.locator('.te-karten button', has_text='Rom – Zentrum').click(); pg.click('#r-fertig')
    check('3. Übersicht der Änderungen', 'Stationen' in pg.text_content('#aenderungen') and 'Neuer Satz.' in pg.text_content('#aenderungen ins'))

    # --- 4. Einreichen mit Fehlerfällen ---
    pg.click('#eSenden'); check('4. ohne Begründung: Hinweis', 'Satz' in pg.text_content('#eFehler') and not gesendet, pg.text_content('#eFehler'))
    pg.fill('#eWarum', 'Die Hafenstadt Muziris fehlte bisher im Tafelbild.'); antwort = 502; pg.click('#eSenden'); pg.wait_for_timeout(500)
    check('4. Annahmestelle gestört: Meldung, Entwurf bleibt', 'nicht erreichbar' in pg.text_content('#eFehler') and 'rom-zentrum' in pg.evaluate("localStorage.getItem('cg.tafelbild.entwuerfe')"))
    antwort = 202; pg.click('#eSenden'); pg.wait_for_selector('#eStand:not([hidden])'); alt = gesendet[-1]['beitrag']
    check('4. gesendet wird nur das Geänderte', list(alt['tafelbild']['felder']) == ['fokuspunkte'] and sorted(alt['texte'][0]['felder']) == ['fussnoten', 'niveaus.A'] and alt['texte'][0]['felder']['niveaus.A']['alt'] == orig['niveaus']['A'])
    s = [x for x in alt['tafelbild']['felder']['fokuspunkte']['neu'] if x['name'] == 'Muziris']
    check('4. Station mit Lage und Jahr aus der Vorschau', len(s) == 1 and abs(s[0]['lat'] - 10) < 1 and abs(s[0]['lng'] - 76) < 4 and s[0]['jahr'] == 166, s)
    check('4. Dank, Entwurf erledigt', 'Danke' in pg.text_content('#eStand') and pg.evaluate("localStorage.getItem('cg.tafelbild.entwuerfe')") == '{}')
    pg.wait_for_selector('#eStand a', timeout=15000); check('4. Link zum Vorschlag', pg.get_attribute('#eStand a', 'href').endswith('/pull/7'))

    # --- 5. Neues Tafelbild mit eigenem Text ---
    pg.click('#zurUebersicht'); pg.click('[data-start=tafelbild]'); pg.fill('#titel', 'Alexander und die Perser'); pg.fill('#untertitel', 'Warum zog Alexander bis nach Indien?')
    pg.fill('#beschreibung', 'Der Zug Alexanders von Makedonien bis an den Indus.'); pg.select_option('#bezugNeu', index=2)
    pg.click('#r-karte')
    def jahr(i, z, chr_): f = pg.locator('#jahre .te-jahr').nth(i); f.locator('input').fill(str(z)); f.locator('select').select_option(chr_)
    jahr(0, 360, '-'); jahr(1, 300, '-'); jahr(2, 333, '-'); pg.locator('#reiche label', has_text='Makedonien').locator('input').check()
    pg.locator('#ebenen label', has_text='Schlachten').locator('select').select_option('an'); pg.locator('#ebenen label', has_text='Karawanen').locator('select').select_option('aus')
    pg.click('#r-texte'); pg.click('#textNeu'); pg.fill('#tTitel', 'Die Schlacht bei Issos'); pg.click('[data-niveau=A]'); pg.click('#tText')
    pg.keyboard.type('Im Jahr 333 vor Christus trafen Alexander und der Großkönig Dareios bei Issos aufeinander. Alexander gewann.'); pg.click('#r-fertig'); globus(pg)
    pg.fill('#eWarum', 'Für die Klasse 5, Einstieg in den Hellenismus.'); pg.click('#eSenden')
    check('5. Text ohne Beleg: verständlicher Hinweis', 'Beleg' in pg.text_content('#eFehler') and len(gesendet) == 2, pg.text_content('#eFehler'))
    pg.click('#r-texte'); pg.locator('#texte button', has_text='Bearbeiten').click(); pg.click('[data-niveau=A]'); pg.fill('#tBelegNeu', 'Demandt, Alexander, Alexander der Große, München 2009, S. 140'); pg.click('#tBelegSetzen')
    pg.click('#tGlossarNeu'); pg.keyboard.type('Großkönig'); pg.keyboard.press('Tab'); pg.keyboard.type('Titel des persischen Herrschers')
    pg.click('#tAuftragNeu'); pg.keyboard.type('Beschreibe, wer bei Issos gewann.')
    pg.click('#vNeu'); globus(pg); pg.wait_for_timeout(1500)
    check('5. Vorschau des neuen Tafelbilds', 'Alexander' in fr.locator('#h1sub').inner_text() and 'Großkönig' in fr.locator('#tinfoBody').inner_text())
    check('5. Vorschau beginnt im gewählten Jahr', pg.evaluate("document.querySelector('#vorschau').contentWindow.ChronoGlobe.getState().jahr") == -333)
    pg.click('#r-fertig'); pg.click('#eSenden'); pg.wait_for_selector('#eStand:not([hidden])', timeout=10000); neu = gesendet[-1]['beitrag']
    check('5. Vorschaubild entsteht von selbst', len(neu['tafelbild'].get('bild', '')) > 2000 and len(json.dumps(neu)) < 60000, len(json.dumps(neu)))

    # --- 6. Übernahme in einer Kopie des Projekts ---
    kopie = tempfile.mkdtemp()
    for rel in subprocess.run(['git', 'ls-files', '-co', '--exclude-standard'], cwd=ROOT, capture_output=True, text=True).stdout.split('\n'):
        rel = rel.strip('"')
        if not rel or not os.path.isfile(os.path.join(ROOT, rel)) or rel.startswith('img/tiles'): continue
        os.makedirs(os.path.dirname(os.path.join(kopie, rel)) or kopie, exist_ok=True); shutil.copy(os.path.join(ROOT, rel), os.path.join(kopie, rel))
    c, aus = uebernehmen(kopie, alt, 'abcdef1234'); check('6. Änderung übernommen', c == 0, aus[-400:])
    c, aus = uebernehmen(kopie, neu, 'abcdef1235'); check('6. neues Tafelbild übernommen', c == 0, aus[-400:])
    with open(os.path.join(kopie, '_pr.md'), encoding='utf-8') as f: pr = f.read()
    check('6. Pull Request ist lesbar', 'Die Schlacht bei Issos' in pr and 'Demandt' in pr and '/9j/' not in pr)
    gr = {'format': 'chronoglobe-beitrag/1', 'art': 'aenderung', 'titel': 'Rom: Dakien', 'begruendung': 'Die Provinz endete früher als gezeigt.', 'belege': [{'zitat': 'Der Neue Pauly, Art. Dacia.'}], 'ziel': {'bereich': 'reich-gebiet', 'id': 'rom', 'name': 'Römisches Reich'},
          'vorschlag': {'text': 'Grenze der Provinz Dacia anpassen', 'gebiete': [{'aktion': 'grenze', 'id': 1, 'datei': 'data/reiche.json', 'name': 'Dacia | <b>', 'von': 106, 'bis': None, 'bisher': {'name': 'Dacia', 'von': 106, 'bis': 271}, 'ring': [[22.5, 44.6], [25.1, 44.2], [26.2, 45.9]]}]}}
    c, aus = uebernehmen(kopie, gr, 'abcdef1238'); karten = [x for x in os.listdir(os.path.join(kopie, 'beitraege')) if x.endswith('.geojson')]
    with open(os.path.join(kopie, '_pr.md'), encoding='utf-8') as f: pr = f.read()
    check('6. Grenzvorschlag: Karte als GeoJSON und Tabelle im Pull Request', c == 0 and len(karten) == 1 and lade(kopie, 'beitraege', karten[0])['features'][0]['geometry']['coordinates'][0][3] == [22.5, 44.6] and '106 n. Chr. bis heute' in pr and '<b>' not in pr, (aus[-300:], pr[-500:]))
    c, aus = uebernehmen(kopie, alt, 'abcdef1236'); check('6. veralteter Vorschlag wird abgelehnt', c != 0 and 'inzwischen geändert' in aus, aus[-200:])
    reg = os.path.join(kopie, 'tafelbilder', 'index.json'); vorher = open(reg, encoding='utf-8').read()
    boese = json.loads(json.dumps(neu)); boese['tafelbild']['bild'] = 'A' * 400; c, aus = uebernehmen(kopie, boese, 'abcdef1237'); check('6. falsches Bild wird abgelehnt', c != 0 and 'JPEG' in aus, aus[-200:])
    shutil.rmtree(os.path.join(kopie, 'tafelbilder', 'alexander-und-die-perser-2'), ignore_errors=True)
    with open(reg, 'w', encoding='utf-8') as f: f.write(vorher)   # abgebrochene Übernahme zurücknehmen (der Workflow committet dann nichts)
    wurzel = kopie; direkt = False; s = ctx.new_page(); s.on('pageerror', lambda e: errs.append(str(e))); s.goto(URL + 'app.html?tafelbild=alexander-und-die-perser'); warten(s, '!!window.ChronoGlobe')
    s.evaluate("document.querySelector('#txBtns button').click()")
    check('6. übernommenes Tafelbild läuft, Text mit Beleg', 'Demandt' in s.inner_text('#tinfoBody') and s.evaluate('ChronoGlobe.getState().reiche.makedonien') is True)
    s.goto(URL + 'lehrkraft.html'); s.wait_for_selector('.herkunft'); check('6. Leseansicht zeigt auch den neuen Text', s.locator('section.text h2', has_text='Issos').count() == 1)
    s.close(); wurzel = ROOT; direkt = True; shutil.rmtree(kopie, ignore_errors=True)

    # --- 7. Karten-Editor: ein Klick statt GitHub ---
    pg.goto(URL + 'editor.html'); pg.wait_for_timeout(1500); pg.click('[data-start=ki]')
    bsp = lade(ROOT, 'beitraege', '2026-11-24-beispiel-pyramiden-im-alten-aegypten.json')
    pg.click('#kiTab2'); pg.fill('#kiAntwort', json.dumps(bsp, ensure_ascii=False)); pg.wait_for_timeout(600); pg.click('#kiErsetzen'); pg.wait_for_timeout(1000)
    check('7. Einreichen-Knopf statt GitHub-Link', pg.is_visible('#aSenden') and not pg.is_visible('#aGithub') and pg.is_enabled('#aSenden'), pg.text_content('#pFehler'))
    pg.click('#aSenden'); pg.wait_for_timeout(600); check('7. Ebene gesendet', gesendet[-1]['beitrag']['art'] == 'neue-ebene' and 'Danke' in pg.text_content('#aStand'))

    # --- 8. Ohne Annahmestelle: Weg über GitHub; Handy ---
    direkt = False; pg.goto(URL + 'editor.html?tafelbild=aufbruch-aus-europa&text=zhenghe'); pg.wait_for_selector('#textForm:not([hidden])')
    pg.fill('#tKurz', 'Sieben Fahrten über den Indischen Ozean'); pg.evaluate("window.open = u => { window.__auf = u; }"); pg.click('#r-fertig'); pg.fill('#eWarum', 'So ist klarer, worum es geht.'); n = len(gesendet); pg.click('#eSenden')
    check('8. GitHub mit fertiger Datei', (pg.evaluate('window.__auf') or '').startswith('https://github.com/Datenflix007/ChronoGlobe/new/main?filename=beitraege') and len(gesendet) == n, pg.text_content('#eFehler'))
    pg.set_viewport_size({'width': 390, 'height': 800})
    for r in ('grund', 'karte', 'stationen', 'texte', 'fertig'):
        pg.click('#r-' + r); w = pg.evaluate('document.documentElement.scrollWidth'); check('8. Handy, %s: nichts ragt hinaus' % r, w <= 390, w)
    pg.goto(URL + 'lehrkraft.html'); pg.wait_for_selector('.herkunft'); check('8. Handy, Leseansicht', pg.evaluate('document.documentElement.scrollWidth') <= 390)

    # --- 9. Startseite: Bereiche fliegen herein ---
    hell = "[...document.querySelectorAll('.held-text > *, .kachel')].filter(e => !e.hidden).map(e => +getComputedStyle(e).opacity)"
    s = ctx.new_page(); s.set_viewport_size({'width': 1280, 'height': 800}); s.goto(URL + 'index.html?sync=lokal', wait_until='domcontentloaded')
    check('9. Materialien warten noch', s.evaluate("getComputedStyle(document.querySelector('.galerie')).opacity") == '0')
    s.wait_for_timeout(2500); check('9. ohne Scrollen warten auch die Nutzungsmodi', s.evaluate("getComputedStyle(document.querySelector('.kachel.frei')).opacity") == '0')
    s.evaluate("scrollTo(0, document.querySelector('.kachel.frei').getBoundingClientRect().top - 420)"); s.wait_for_timeout(1500)
    check('9. erst die Nutzungsmodi, die Materialien warten weiter', s.evaluate("getComputedStyle(document.querySelector('.kachel.frei')).opacity") == '1' and s.evaluate("getComputedStyle(document.querySelector('.galerie')).opacity") == '0')
    s.evaluate('scrollTo(0, 99999)'); s.wait_for_timeout(2000); check('9. unten ist alles da', all(x == 1 for x in s.evaluate(hell)), s.evaluate(hell))
    ruhig = b.new_context(reduced_motion='reduce', service_workers='block'); ruhig.route(URL + '**', serve); s = ruhig.new_page(); s.goto(URL + 'index.html?sync=lokal', wait_until='domcontentloaded')
    check('9. bei reduzierter Bewegung sofort alles da', all(x == 1 for x in s.evaluate(hell)))
    check('keine Skriptfehler', not errs, errs[:3]); b.close()
print('\n%d bestanden, %d fehlgeschlagen' % (ok, fehl))
sys.exit(1 if fehl else 0)
