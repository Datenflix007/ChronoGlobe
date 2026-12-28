# -*- coding: utf-8 -*-
"""Stundenablauf (js/ablauf.js) mit einem Lehrkraft- und einem Schülerfenster über den lokalen Übertragungsweg:
Uhr, Phasen, Handgriffe (Ansicht, QR-Code, Rechte, Gruppenwahl, Auslosen, Uhr, Pause, alle zurückholen), Reload,
Reiter in den Lehrerhinweisen, Tafelbild ohne Session, nichts davon beim Schüler oder im Präsentationsfenster.

    python tests/test_ablauf.py [ordner-fuer-screenshots]
"""
import json, mimetypes, os, sys, urllib.parse
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = 'http://localhost:8765/'
BILDER = sys.argv[1] if len(sys.argv) > 1 else None
CODE, TOKEN = 'ABTEST', 'test-token'
ok, fehl = 0, 0


def check(name, bed, info=''):
    global ok, fehl
    if bed: ok += 1
    else: fehl += 1
    print(('  ok   ' if bed else '  FEHL ') + name + (' – ' + str(info) if info != '' else ''), flush=True)


def serve(route):
    fp = os.path.join(ROOT, urllib.parse.unquote(urllib.parse.urlparse(route.request.url).path.lstrip('/')))
    if os.path.isfile(fp): route.fulfill(path=fp, content_type=mimetypes.guess_type(fp)[0] or 'application/octet-stream')
    else: route.fulfill(status=404, body='nicht gefunden')


def warte(pg, js, ms=30000):
    try: pg.wait_for_function(js, timeout=ms); return True
    except Exception: return False


def bild(pg, name):
    if BILDER: pg.screenshot(path=os.path.join(BILDER, name + '.png'))


ST = 'ChronoGlobe.getState()'
with sync_playwright() as p:
    args = ['--use-gl=swiftshader', '--enable-unsafe-swiftshader']
    try: b = p.chromium.launch(channel='msedge', headless=True, args=args)
    except Exception: b = p.chromium.launch(headless=True, args=args)
    ctx = b.new_context(viewport={'width': 1366, 'height': 860}, bypass_csp=True); ctx.route(URL + '**', serve)
    errs = []
    def neu():
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept()); return pg
    def tun(text): T.locator('.cg-ab-tun', has_text=text).first.click()
    def fertig(text): return warte(T, "[].some.call(document.querySelectorAll('.cg-ab-schritte li.fertig'), l => l.textContent.indexOf(%s) >= 0)" % json.dumps(text))
    def phase(pid): T.evaluate("id => fetch('tafelbilder/rom-zentrum-der-welt/ablauf.json').then(r => r.json()).then(d => CGAblauf.zuPhase(d.phasen.findIndex(p => p.id === id)))", pid)
    print('ChronoGlobe – Stundenablauf (lokal)')

    T = neu(); T.goto(URL + 'LIZENZEN.txt')
    T.evaluate("""([c, t]) => {
      localStorage.setItem('cg.lokal.' + c, JSON.stringify({ code: c, tafelbild_id: 'rom-zentrum-der-welt', token: t, state: {},
        rechte: { zeit: 'lehrer', globus: 'lehrer', reiche: 'lehrer', routen: 'lehrer', sprache: 'lehrer' }, fenster_mitsenden: true, is_open: true, seq: 0 }));
      localStorage.setItem('chronoglobe.sessions', JSON.stringify([{ code: c, token: t, lokal: true }]));
    }""", [CODE, TOKEN])
    lehrer = URL + 'app.html?session=%s&rolle=lehrer&sync=lokal&detail=niedrig' % CODE
    T.goto(lehrer)
    check('Karte erscheint in der Lehreransicht', warte(T, "document.querySelector('.cg-ablauf')", 90000))
    check('Beginn: „Vor der Stunde“', T.inner_text('.cg-ablauf h2') == 'Vor der Stunde')
    bild(T, '1_vorher')

    # Vorschlag laden
    tun('Gruppen vorbereiten')
    check('Handgriff öffnet das Gruppen-Dashboard', warte(T, "document.querySelector('.cg-gr-dash .cg-gr-svorschlag.empfohlen')"))
    T.click('.cg-gr-svorschlag'); T.wait_for_timeout(500)
    T.locator('.cg-gr-import button.prim').first.click(); T.wait_for_timeout(1500)
    T.keyboard.press('Escape'); T.wait_for_timeout(300)
    if T.locator('.cg-gr-dash').count(): T.click('.cg-gr-zu')

    T.click('.cg-ab-prim')
    check('Stunde beginnt mit der Begrüßung', T.inner_text('.cg-ablauf h2') == 'Begrüßung')
    check('Uhr läuft', warte(T, "/^1:5\\d$/.test(document.querySelector('.cg-ab-uhr').textContent)", 5000), T.inner_text('.cg-ab-uhr'))
    T.click('.cg-ab-weiter'); T.click('.cg-ab-weiter')
    check('Weiter: Anmeldung, noch vor dem Plan', 'Anmeldung' in T.inner_text('.cg-ablauf h2') and 'vor dem Plan' in T.inner_text('.cg-ab-gesamt'), T.inner_text('.cg-ab-gesamt'))
    tun('QR-Code zeigen')
    check('QR-Code geht auf und ist abgehakt', warte(T, "document.querySelector('.cg-qr-box')") and fertig('QR-Code'))
    T.click('.cg-qr-box .cg-knopf')

    S = neu(); S.goto(URL + 'app.html?session=%s&rolle=schueler&sync=lokal&detail=niedrig' % CODE); warte(S, 'window.ChronoGlobe', 90000); S.wait_for_timeout(1500)
    check('Schülergerät: keine Karte, kein Reiter', S.evaluate("!document.querySelector('.cg-ablauf') && !document.querySelector('.cg-ab-plan')"))

    T.bring_to_front(); phase('ueberblick'); T.wait_for_timeout(500)
    tun('Kuschan einblenden')
    check('Kuschan kommt dazu, Parther noch nicht', warte(S, ST + '.reiche.kusch && ' + ST + '.reiche.rom && !' + ST + '.reiche.parth'))
    bild(T, '2_ueberblick')
    tun('Zeitleiste läuft durch')
    check('Alle Reiche an, Zeitleiste läuft ab 200 v. Chr.', warte(T, ST + '.reiche.gupta && ' + ST + '.jahr > -200 && ' + ST + '.jahr < 0'), T.evaluate(ST + '.jahr'))
    T.evaluate('ChronoGlobe.setState({ jahr: 100 })'); T.wait_for_timeout(1200)
    check('Eigene Bewegung hält die Zeitleiste an', T.evaluate(ST + '.jahr') == 100, T.evaluate(ST + '.jahr'))

    phase('auftrag'); T.wait_for_timeout(400); tun('Gruppenwahl starten')
    check('Gruppenwahl läuft', warte(T, "/Gruppenwahl läuft/.test((document.querySelector('.cg-gr-status') || {}).textContent)"))
    check('Sechs vorbereitete Tische', warte(S, "document.querySelectorAll('.cg-gr-modal').length > 0"))
    T.click('.cg-gr-zu')
    tun('Reiche auslosen')
    check('Auslosen beendet die Wahl und öffnet das Dashboard', warte(T, "/Wahl beendet/.test(document.querySelector('.cg-gr-status').textContent) && document.querySelector('.cg-gr-dash')"))
    T.locator('.cg-gr-dash button', has_text='auslosen').first.click(); T.wait_for_timeout(1000)
    T.locator('.cg-gr-dash button', has_text='Bestätigen').first.click()
    check('Arbeitsphase', warte(T, "/Arbeitsphase/.test(document.querySelector('.cg-gr-status').textContent)"))
    T.evaluate("var k = document.querySelector('.cg-gr-karussell'); k && k.cgSchliessen()"); T.wait_for_timeout(800)

    phase('think'); T.wait_for_timeout(400); tun('Tablets freigeben')
    check('Rechte frei, Uhr 12 Minuten', fertig('Tablets freigeben') and T.evaluate("document.querySelectorAll('.cg-seg button.on[data-wert=selbst]').length") == 4
          and warte(T, "/^1[12]:\\d\\d$/.test((document.querySelector('.cg-gr-menue [data-uhr]') || {}).textContent)"))
    bild(T, '3_think')
    phase('check'); T.wait_for_timeout(400); tun('Alle zurückholen')
    check('Rechte zurück, Verankerung gelöst, Pause', fertig('Alle zurückholen') and T.evaluate("document.querySelectorAll('.cg-seg button.on[data-wert=selbst]').length") == 0
          and 'Globus frei' in T.inner_text('.cg-gr-status') and warte(S, "document.documentElement.classList.contains('cg-pause')"))
    phase('share'); T.wait_for_timeout(400); tun('Pause beenden')
    check('Pause beendet', warte(S, "!document.documentElement.classList.contains('cg-pause')"))
    tun('Steppe: Xiongnu')
    check('Station: Schülergerät folgt (Jahr 1, Steppe)', warte(S, ST + '.jahr === 1 && Math.abs(' + ST + '.kamera.lng - 104) < 4'), S.evaluate(ST + '.jahr'))
    check('Stationsuhr läuft', warte(T, "/^2:[012]\\d$/.test((document.querySelector('.cg-ab-suhr') || {}).textContent)"))
    bild(T, '4_share')

    vor = T.evaluate('CGAblauf.stand()'); T.reload(); warte(T, "document.querySelector('.cg-ablauf')", 90000)
    nach = T.evaluate('CGAblauf.stand()')
    check('Nach dem Neuladen: gleiche Phase, gleiche Uhr', (vor['phase'], vor['start'], vor['seit']) == (nach['phase'], nach['start'], nach['seit']))
    T.click('.cg-ab-halt'); check('Uhr angehalten', warte(T, "/angehalten/.test(document.querySelector('.cg-ab-gesamt').textContent)")); T.click('.cg-ab-halt')

    T.click('#btnLehrer'); T.wait_for_timeout(800)
    check('Lehrerhinweise: Reiter „Stundenablauf“ mit allen Phasen', T.evaluate("document.querySelectorAll('.cg-ab-plan tbody tr').length") == 13)
    check('Laufende Phase markiert, danach Uhrzeiten', T.evaluate("/^Share/.test(document.querySelector('.cg-ab-plan tr.ist b, .cg-ab-plan tr.ist button').textContent) && /^ab \\d+:\\d\\d$/.test(document.querySelector('.cg-ab-plan tr.ist + tr .cg-ab-min').textContent)"))
    bild(T, '5_hinweise')
    check('Lehrerhinweise nicht beim Schüler', S.evaluate("document.querySelector('#lmodal').hidden || getComputedStyle(document.querySelector('#lmodal')).display === 'none'"))
    T.click('#lmodalClose')
    check('Nichts vom Ablauf im gesendeten Zustand', 'ablauf' not in json.dumps(T.evaluate(ST)))
    T.click('.cg-ab-kopf [data-f=klein]'); check('Zugeklappt: nur Phase und Uhr', T.locator('.cg-ab-schritte').count() == 0 and T.locator('.cg-ab-uhr').count() == 1)
    bild(T, '6_klein')
    phase('exit'); T.wait_for_timeout(300); T.click('.cg-ab-kopf [data-f=klein]'); tun('Session beenden')
    check('Session beendet, zurück auf der Startseite', warte(T, "/index\\.html$/.test(location.pathname)"))
    S.close()

    # Tafelbild ohne Session: nur über die Lehrerhinweise
    T.goto(URL + 'app.html?tafelbild=rom-zentrum-der-welt&detail=niedrig'); warte(T, "document.querySelector('.cg-ab-plan')", 90000)
    check('Ohne Session: Karte erst auf Wunsch', T.locator('.cg-ablauf').count() == 0)
    T.click('#btnLehrer'); T.locator('#lp-ablauf button', has_text='Stunde beginnen').click()
    phase('anmeldung'); T.wait_for_timeout(300)
    check('Ohne Session: QR-Code nur zum Abhaken', T.locator('.cg-ab-tun', has_text='QR-Code').count() == 0 and T.locator('.cg-ab-text', has_text='QR-Code').count() == 1)
    P = neu(); P.goto(URL + 'app.html?tafelbild=rom-zentrum-der-welt&praesentation=abtest&detail=niedrig'); warte(P, 'window.ChronoGlobe', 90000); P.wait_for_timeout(1500)
    check('Präsentationsfenster: keine Karte', P.locator('.cg-ablauf').count() == 0)
    P.goto(URL + 'app.html?tafelbild=welt-nach-plinius&detail=niedrig'); warte(P, 'window.ChronoGlobe', 90000); P.wait_for_timeout(1000)
    check('Tafelbild ohne Ablauf: kein Reiter', P.locator('#lt-ablauf').count() == 0)
    check('keine Skriptfehler', not errs, errs[:3] if errs else '')
    b.close()
print('%d bestanden, %d fehlgeschlagen' % (ok, fehl)); sys.exit(1 if fehl else 0)
