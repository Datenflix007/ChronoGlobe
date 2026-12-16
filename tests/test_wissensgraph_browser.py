# -*- coding: utf-8 -*-
"""Wissensgraph-Seite (wissensgraph.html) im Browser, ohne echtes Netz.

Die Abfragedienste werden mit den gespeicherten Antworten aus tests/wissensgraph/ nachgestellt (echte Wikidata-Antworten
vom 16.12.2026). FactGrid antwortet wie derzeit mit der HTML-Sicherheitsprüfung der ThULB; danach wird die Antwort von Hand
eingelesen. Geprüft werden Formular, Karte, Ablauf, Ergebnis, Downloads, Vorschau auf dem Globus, Übergabe an den Editor
und die Content-Security-Policy (die Seite darf nur Wikidata und FactGrid erreichen).

    python tests/test_wissensgraph_browser.py
"""
import json, mimetypes, os, sys, time, urllib.parse
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = 'http://localhost:8765/'
FIX = os.path.join(ROOT, 'tests', 'wissensgraph')
JENA = json.load(open(os.path.join(FIX, 'jena-schlachten.json'), encoding='utf-8'))
FG = json.load(open(os.path.join(FIX, 'factgrid-beispiel.json'), encoding='utf-8'))
LEER = {'head': {'vars': ['item']}, 'results': {'bindings': []}}
ok, fehl = 0, 0
anfragen = []


def serve(route):
    u = urllib.parse.urlparse(route.request.url)
    fp = os.path.join(ROOT, urllib.parse.unquote(u.path.lstrip('/')))
    if os.path.isfile(fp): route.fulfill(path=fp, content_type=mimetypes.guess_type(fp)[0] or 'application/octet-stream')
    else: route.fulfill(status=404, body='nicht gefunden')


def antwort(route, x):
    route.fulfill(status=200, content_type='application/sparql-results+json', body=json.dumps(x),
                  headers={'Access-Control-Allow-Origin': '*'})


def wikidata(route):
    q = urllib.parse.parse_qs(route.request.post_data or '').get('query', [''])[0]
    anfragen.append(('wikidata', q.split('\n')[12] if q.count('\n') > 12 else q[:80]))
    if 'Details zu' in q: return antwort(route, JENA['details'][0])
    if 'Auswahl: Schlachten' in q and 'eigene Koordinate' in q: return antwort(route, JENA['auswahl'])
    return antwort(route, LEER)


def factgrid(route):
    q = urllib.parse.parse_qs(route.request.post_data or '').get('query', [''])[0]
    anfragen.append(('factgrid', 'Details' if 'Details zu' in q else 'Auswahl'))
    if 'Details zu' in q: return antwort(route, FG['details'][0])
    route.fulfill(status=200, content_type='text/html', body='<html><h1>Security Check</h1></html>')   # wie die ThULB-Prüfung


def check(name, bed, info=''):
    global ok, fehl
    if bed: ok += 1; print('  ok   ' + name)
    else: fehl += 1; print('  FEHL ' + name + ('  ' + str(info) if info else ''))


def warte(pg, ausdruck, sek=20):   # ohne wait_for_function (nutzt eval, das die CSP zu Recht verbietet)
    ende = time.time() + sek
    while time.time() < ende:
        if pg.evaluate('!!(' + ausdruck + ')'): return True
        pg.wait_for_timeout(150)
    return False


print('Wissensgraph-Seite')
with sync_playwright() as p:
    try: b = p.chromium.launch(channel='msedge', headless=True, args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    except Exception: b = p.chromium.launch(headless=True, args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = b.new_context(viewport={'width': 1400, 'height': 1000}, accept_downloads=True)
    ctx.route(URL + '**', serve)
    ctx.route('https://query.wikidata.org/**', wikidata)
    ctx.route('https://database.factgrid.de/**', factgrid)
    ctx.add_init_script("window.__csp = []; document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));")
    errs = []
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.goto(URL + 'wissensgraph.html')
    pg.evaluate("localStorage.removeItem('cg.wissensgraph.konfig')"); pg.reload()
    check('0. Seite geladen, Karte mit Land', warte(pg, "document.querySelector('#karte path.land')"))
    csp = pg.evaluate("(document.querySelector('meta[http-equiv=Content-Security-Policy]') || {}).content || ''")
    check('0. CSP: Wikidata und FactGrid erlaubt, Supabase nicht', 'query.wikidata.org' in csp and 'database.factgrid.de' in csp and 'supabase' not in csp, csp)
    check('0. CSP: fremder Server blockiert', pg.evaluate("fetch('https://example.org/x').then(() => 'erlaubt', () => 'blockiert')") == 'blockiert')
    check('0. Vorlagen und Kategorien', pg.locator('#zVorlage option').count() >= 7 and pg.locator('#kKategorien input').count() == 7)

    # --- Konfiguration über das Formular ---
    pg.select_option('#rVorlage', 'jena'); pg.fill('#zVon', '1500'); pg.fill('#zBis', '1900')
    for kat in ['kriege', 'ereignisse', 'denkmaeler', 'bauwerke']: pg.uncheck('#kat-' + kat)
    pg.check('#qFactgrid'); pg.wait_for_timeout(200)
    check('1. Suchraum auf der Karte gezeichnet', pg.locator('#karte .wg-raum path').count() == 1)
    check('1. Info: Fläche und Suchweise', 'erst Raum' in pg.text_content('#kInfo'), pg.text_content('#kInfo'))
    check('1. FactGrid-Hinweis sichtbar', pg.is_visible('#fgHinweis'))
    pg.fill('#zVon', '0'); pg.wait_for_timeout(100)
    check('1. Jahr 0 wird abgelehnt', 'Jahr 0' in pg.text_content('#kFehler') and pg.is_disabled('#btnStart'))
    pg.fill('#zVon', '1500'); pg.wait_for_timeout(100)
    check('1. gültig → Start möglich', not pg.is_disabled('#btnStart'))

    # --- Lauf ---
    pg.click('#btnStart')
    check('2. Lauf fertig, Ergebnis sichtbar', warte(pg, "!document.querySelector('#teilErgebnis').hidden && document.querySelectorAll('#eTabelle tr').length >= 5", 30))
    check('2. Zeilen im Ablauf: 2× Wikidata, 1× FactGrid', pg.locator('#vListe li').count() == 3)
    check('2. FactGrid-Sicherheitsprüfung als Fehler gemeldet', pg.locator('#vListe li.fehler').count() == 1 and 'kein JSON' in pg.text_content('#vListe li.fehler'))
    check('2. Fehlerzeile bietet „Abfrage öffnen“ und „Antwort einlesen“',
          'database.factgrid.de/query/#' in (pg.get_attribute('#vListe li.fehler a', 'href') or '') and pg.is_visible('#vListe li.fehler button'))
    check('2. Tabelle: 5 Schlachten', pg.locator('#eTabelle tr').count() == 5, pg.locator('#eTabelle tr').count())
    check('2. Karte: 5 Punkte', pg.locator('#karte .wg-punkte circle').count() == 5)
    check('2. Zeitleiste mit Epochenband', pg.locator('#zeitleiste .eplbl').count() >= 1 and pg.locator('#zeitleiste circle').count() == 5)
    check('2. Kennzahlen nennen Epoche', 'Frühe Neuzeit' in pg.text_content('#eKennzahlen'))
    check('2. Code-Befehl für die lokale Kopie', '--raum kreis:11.586,50.927,50' in pg.text_content('#eBefehl') and '--zeit 1500:1900' in pg.text_content('#eBefehl'))
    pg.fill('#eFilter', 'Roßbach'); pg.wait_for_timeout(150)
    check('2. Filter', pg.locator('#eTabelle tr').count() == 1)
    pg.fill('#eFilter', '')

    # --- FactGrid-Antwort von Hand einlesen: Lauf wiederholt sich ohne erneute Wikidata-Auswahl ---
    vorher = len([a for a in anfragen if a[0] == 'wikidata'])
    with pg.expect_file_chooser() as fc: pg.click('#vListe li.fehler button')
    pfad = os.path.join(FIX, 'factgrid-beispiel.json')
    fc.value.set_files(pfad)
    check('3. nach dem Einlesen: kein Fehler mehr', warte(pg, "document.querySelectorAll('#vListe li.fertig').length === 3", 20), pg.text_content('#vListe'))
    nachher = len([a for a in anfragen if a[0] == 'wikidata'])
    check('3. Wikidata nicht erneut abgefragt (Rohdaten wiederverwendet)', nachher == vorher, (vorher, nachher))
    check('3. FactGrid-Treffer mit Wikidata zusammengeführt', 'FG Q900001' in pg.text_content('#eTabelle') and pg.locator('#eTabelle tr').count() == 5)

    # --- Downloads ---
    with pg.expect_download() as dl: pg.click('#btnEbene')
    e = json.load(open(dl.value.path(), encoding='utf-8'))
    check('4. Ebene heruntergeladen (chronoglobe-ebene/1)', e.get('format') == 'chronoglobe-ebene/1' and len(e['objekte']) == 5 and e['id'].startswith('schlachten'), e.get('id'))
    check('4. Ebene: Quellen Wikidata und FactGrid', len(e['quellen']) == 2)
    with pg.expect_download() as dl: pg.click('#btnCsv')
    check('4. CSV heruntergeladen', 'Schlacht bei Jena und Auerstedt' in open(dl.value.path(), encoding='utf-8-sig').read())
    with pg.expect_download() as dl: pg.click('#btnRoh')
    roh = json.load(open(dl.value.path(), encoding='utf-8'))
    check('4. Rohdaten mit Auswahl und Details', roh['wikidata-schlachten-direkt']['auswahl'] and roh['wikidata-schlachten-direkt']['details'])

    # --- Vorschau auf dem Globus ---
    with ctx.expect_page() as neu: pg.click('#btnGlobus')
    g = neu.value; g_errs = []; g.on('pageerror', lambda x: g_errs.append(str(x)))
    check('5. Globus: Vorschau-Ebene aus dem Wissensgraph', warte(g, "window.__tafelbild && window.__tafelbild.themen && window.__tafelbild.themen.index && window.__tafelbild.themen.index[0] && window.__tafelbild.themen.index[0].id === 'vorschau'", 60))
    check('5. Globus: Hinweistext der Vorschau', 'Wikidata/FactGrid' in (g.evaluate("window.__tafelbild.themen.index[0].kurz") or ''))
    check('5. Globus: Vorschau eingeschaltet, 5 Objekte', g.evaluate("(window.__tafelbild.themen.daten.vorschau || {objekte: []}).objekte.length") == 5)
    check('5. Globus: keine Skriptfehler', not g_errs, g_errs[:3])
    g.close()

    # --- Übergabe an den Editor ---
    pg.evaluate("localStorage.removeItem('cg.editor.entwurf')")
    with ctx.expect_page() as neu: pg.click('#btnEditor')
    ed = neu.value; ed.wait_for_load_state()
    entwurf = json.loads(pg.evaluate("localStorage.getItem('cg.editor.entwurf')") or '{}')
    check('6. Editor-Entwurf: neue Ebene mit Belegen', entwurf.get('art') == 'neue-ebene' and len(entwurf['ebene']['objekte']) == 5 and len(entwurf['belege']) == 2)
    check('6. Editor zeigt die Ebene', warte(ed, "document.querySelector('#eName') && document.querySelector('#eName').value.length > 3", 20))
    aus = json.loads(ed.text_content('#pJson') or '{}')
    o = [x for x in aus.get('ebene', {}).get('objekte', []) if x.get('id') == 'wd-q154426']
    check('6. Editor behält den Link je Objekt', o and o[0].get('url', '').startswith('https://de.wikipedia.org/'), o[:1])
    ed.close()

    verstoesse = [v for v in pg.evaluate('window.__csp') if 'example.org' not in v]
    check('7. keine CSP-Verstöße im Betrieb', not verstoesse, verstoesse[:5])
    check('7. keine Skriptfehler', not errs, errs[:3])
    b.close()

print('\n%d bestanden, %d fehlgeschlagen' % (ok, fehl))
sys.exit(1 if fehl else 0)
