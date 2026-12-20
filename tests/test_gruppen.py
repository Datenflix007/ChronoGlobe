# -*- coding: utf-8 -*-
"""Gruppenphase in Live-Sessions: ein Lehrkraft-Fenster, drei Schüler-Fenster und das Präsentationsfenster, über den
lokalen Übertragungsweg (?sync=lokal, ohne Supabase). Spielt eine Stunde durch: Gruppen und Reich-Pool anlegen, Vorlage,
Gruppenwahl, Umsetzen, Zuweisung mit Karussell, verankerter Globus, Reload, gesperrte Session, Gruppenwechsel, Niveau,
Pause, Uhr, Nachrichten und Kommentare, Live-Fortschritt, Export und Import, Startauswahl (Vorschlag des Tafelbilds, Datei
per Drag and Drop, neu von Hand), Ende der Gruppenphase, ältere Datenbank.

    python tests/test_gruppen.py [ordner-fuer-screenshots]

Benötigt: playwright und Microsoft Edge oder Chromium. Die RPCs in sql/schema.sql prüft dieser Test NICHT.
"""
import json, mimetypes, os, sys, tempfile, urllib.parse
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = 'http://localhost:8765/'
BILDER = sys.argv[1] if len(sys.argv) > 1 else None
CODE, TOKEN = 'GRTEST', 'test-token'
ok, fehl = 0, 0


def check(name, bed, info=''):
    global ok, fehl
    if bed: ok += 1; print('  ok   ' + name + (' – ' + str(info) if info else ''), flush=True)
    else: fehl += 1; print('  FEHL ' + name + (' – ' + str(info) if info else ''), flush=True)


def serve(route):
    u = urllib.parse.urlparse(route.request.url)
    fp = os.path.join(ROOT, urllib.parse.unquote(u.path.lstrip('/')))
    if os.path.isfile(fp): route.fulfill(path=fp, content_type=mimetypes.guess_type(fp)[0] or 'application/octet-stream')
    else: route.fulfill(status=404, body='nicht gefunden')


def warte(pg, js, ms=30000):   # großzügig: SwiftShader in der CI ist um ein Vielfaches langsamer
    try: pg.wait_for_function(js, timeout=ms); return True
    except Exception: return False


def bild(pg, name):
    if BILDER: pg.screenshot(path=os.path.join(BILDER, name + '.png'))


ST = 'ChronoGlobe.getState()'
def nahe(lng): return 'Math.abs(%s.kamera.lng - (%s)) < 3' % (ST, lng)
def kopf(text): return "(document.querySelector('.cg-gr-kopf') || {textContent: ''}).textContent.indexOf(%s) >= 0" % json.dumps(text)


with sync_playwright() as p:
    args = ['--use-gl=swiftshader', '--enable-unsafe-swiftshader']
    try: b = p.chromium.launch(channel='msedge', headless=True, args=args)
    except Exception: b = p.chromium.launch(headless=True, args=args)
    ctx = b.new_context(viewport={'width': 1280, 'height': 860}, bypass_csp=True); ctx.route(URL + '**', serve)
    errs, antworten = [], []
    def neu():
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        def dialog(d):
            if d.type == 'prompt': d.accept(antworten.pop(0) if antworten else '')
            else: d.accept()
        pg.on('dialog', dialog); return pg
    lehrer_url = URL + 'app.html?session=%s&rolle=lehrer&sync=lokal&detail=niedrig' % CODE
    def schueler():
        pg = neu(); pg.goto(URL + 'app.html?session=%s&rolle=schueler&sync=lokal&detail=niedrig' % CODE)
        warte(pg, 'window.ChronoGlobe', 60000); return pg
    def weiter(pg):   # Karussell schließen, falls es noch offen ist
        pg.evaluate("var k = document.querySelector('.cg-gr-karussell'); k && k.cgSchliessen()")
    print('ChronoGlobe – Gruppenphase (lokal)')

    T = neu(); T.goto(URL + 'LIZENZEN.txt')
    T.evaluate("""([c, t]) => {
      localStorage.setItem('cg.lokal.' + c, JSON.stringify({ code: c, tafelbild_id: 'rom-zentrum-der-welt', token: t, state: {},
        rechte: { zeit: 'lehrer', globus: 'lehrer', reiche: 'lehrer', routen: 'lehrer', sprache: 'lehrer' }, fenster_mitsenden: true, is_open: true, seq: 0 }));
      localStorage.setItem('chronoglobe.sessions', JSON.stringify([{ code: c, token: t, lokal: true }]));
    }""", [CODE, TOKEN])
    T.goto(lehrer_url); warte(T, 'window.ChronoGlobe', 60000)
    T.evaluate("ChronoGlobe.setState({ drehen: false })")
    check('Lehrkraft: Abschnitt „Gruppenphase“ im Lehrermenü', warte(T, "!!document.querySelector('.cg-gr-menue .cg-gr-oeffnen')"))
    S1 = schueler(); S2 = schueler()
    check('Ohne Gruppenphase: kein Pop-up, keine Kopfzeile', not S1.locator('.cg-gr-modal').count() and not S1.locator('.cg-gr-kopf').count())
    T.evaluate("ChronoGlobe.setState({ jahr: -50 })")
    check('Ohne Gruppenphase: Schüler:innen folgen wie bisher', warte(S1, ST + '.jahr === -50'))
    T.evaluate("document.querySelector('.cg-gr-menue .cg-un-pausek').click()")
    check('Ohne Gruppenphase: Pause macht den Schülerbildschirm grau mit großem „Pause“',
          warte(S1, "!!document.querySelector('.cg-un-pause') && getComputedStyle(document.querySelector('.cg-un-pause')).position === 'fixed' && document.documentElement.classList.contains('cg-pause') && getComputedStyle(document.getElementById('globe')).filter.includes('grayscale')"))
    S1.bring_to_front(); S1.wait_for_timeout(900); bild(S1, '00-pause-ohne-gruppen'); T.bring_to_front()
    T.evaluate("document.querySelector('.cg-gr-menue .cg-un-pausek').click()")
    check('Ohne Gruppenphase: Pause beendet, Bildschirm wieder frei', warte(S1, "!document.querySelector('.cg-un-pause') && !document.documentElement.classList.contains('cg-pause')"))

    # --- 1. Konfiguration ---
    T.bring_to_front()
    T.click('.cg-gr-oeffnen')
    check('Dashboard beginnt mit der Startauswahl: Vorschlag, Datei, selbst erstellen',
          warte(T, "document.querySelectorAll('.cg-gr-skarte').length === 3 && !document.querySelector('.cg-gr-weg') && /6 Gruppen/.test(document.querySelector('.cg-gr-svorschlag').textContent) && !document.querySelector('.cg-gr-svorschlag').disabled"),
          T.evaluate("[...document.querySelectorAll('.cg-gr-skarte')].map(x => x.textContent).join(' | ')"))
    bild(T, '00a-start')
    T.click('.cg-gr-smanuell')
    check('„Selbst erstellen“ führt zu Schritt 1', warte(T, "!!document.querySelector('.cg-gr-anzahl') && !!document.querySelector('.cg-gr-weg')"))
    T.fill('.cg-gr-anzahl', '3'); T.click('.cg-gr-nummeriert')
    check('Gruppen als Anzahl: Gruppe 1–3', warte(T, "[...document.querySelectorAll('.cg-gr-name')].map(x => x.value).join() === 'Gruppe 1,Gruppe 2,Gruppe 3'"))
    T.fill('.cg-gr-name >> nth=0', 'Karawane'); T.press('.cg-gr-name >> nth=0', 'Enter')
    check('Gruppe umbenennen', warte(T, "JSON.parse(localStorage.getItem('cg.lokal.GRTEST.gruppen')).gruppen.gruppen[0].name === 'Karawane'"))
    T.click('.cg-gr-neu')
    check('Gruppe hinzufügen', warte(T, "document.querySelectorAll('.cg-gr-name').length === 4"))
    T.click('.cg-gr-gzeile >> nth=3 >> .cg-gr-loeschen')
    check('Gruppe löschen', warte(T, "document.querySelectorAll('.cg-gr-name').length === 3"))
    T.fill('.cg-gr-max >> nth=0', '1'); T.dispatch_event('.cg-gr-max >> nth=0', 'change')
    check('Maximalgröße gespeichert', warte(T, "JSON.parse(localStorage.getItem('cg.lokal.GRTEST.gruppen')).gruppen.gruppen[0].max === 1"))
    T.click('[data-reiter="reiche"]'); T.click('.cg-gr-vorschlag')
    check('Reich-Pool: Vorschlag Han, Parther, Kuschana', warte(T, "[...document.querySelectorAll('.cg-gr-poolkarte')].map(x => x.dataset.reich).join() === 'han,parth,kusch'"))
    T.fill('.cg-gr-suche', 'zzzz-gibt-es-nicht')
    check('Reich-Pool: Suchfeld filtert die Checkboxen', T.locator('.cg-gr-reichwahl .cg-gr-chip:visible').count() == 0)
    T.fill('.cg-gr-suche', '')
    T.check('.cg-gr-reichwahl input[value="xianb"]')
    check('Reich-Pool: weiteres Reich aus den vorhandenen', warte(T, "document.querySelectorAll('.cg-gr-poolkarte').length === 4"))
    T.click('.cg-gr-poolkarte[data-reich="xianb"] .cg-gr-entfernen')
    check('Reich-Pool: Reich entfernen', warte(T, "document.querySelectorAll('.cg-gr-poolkarte').length === 3"))
    bild(T, '01-reiche')
    gespeicherte = "JSON.parse(localStorage.getItem('cg.lokal.GRTEST.gruppen')).gruppen.gruppen"
    T.click('.cg-gr-weiter')
    check('„Weiter“ führt zu den Regeln je Gruppe', warte(T, "document.querySelectorAll('.cg-gr-regel').length === 3"))
    T.click('.cg-gr-regel >> nth=0 >> [data-nicht="true"]')
    check('Operator „bekommt nicht“', warte(T, gespeicherte + "[0].regel && " + gespeicherte + "[0].regel.nicht === true"))
    T.click('.cg-gr-regel >> nth=0 >> input[value="han"]')
    check('Regel „nicht Han“ gespeichert', warte(T, "JSON.stringify(" + gespeicherte + "[0].regel) === JSON.stringify({ nicht: true, reiche: ['han'] })"))
    bild(T, '01b-regeln')
    T.click('.cg-gr-weiter')
    check('„Weiter“ führt zur Gruppenarbeit', warte(T, "document.querySelectorAll('.cg-gr-option').length === 6"))
    check('Standard: Schriftrolle öffnen ist für die Gruppenarbeit freigegeben', warte(T, gespeicherte + ".every(x => (x.frei || []).join() === 'reiche')"))
    T.click('[data-frei="zeit"]')
    check('Freigabe für die Gruppenarbeit an allen Gruppen', warte(T, gespeicherte + ".every(x => (x.frei || []).slice().sort().join() === 'reiche,zeit')"))
    plan = "(JSON.parse(localStorage.getItem('cg.lokal.GRTEST.gruppen')).gruppen.plan || {})"
    T.click('.cg-gr-minwahl >> text=20 min')
    check('Ablauf: Arbeitszeit 20 Minuten, Uhr startet automatisch', warte(T, plan + ".minuten === 20 && !!document.querySelector('.cg-gr-autostart input:checked')"))
    T.evaluate("ChronoGlobe.setState({ handel: { on: true } })"); T.click('.cg-gr-ebenen')
    check('Ablauf: Ebenen der Lehrkraft für die Gruppen übernommen', warte(T, plan + ".ebenen && " + plan + ".ebenen.handel.on === true"))
    T.evaluate("ChronoGlobe.setState({ handel: { on: false } })")
    bild(T, '01c-arbeitsphase')
    T.click('.cg-gr-weiter')
    check('Letzter Schritt: Prüfliste mit Startknopf', warte(T, "document.querySelectorAll('.cg-gr-ppunkt').length === 4 && !!document.querySelector('.cg-gr-starten')"))
    with T.expect_download() as dl: T.click('.cg-gr-seite .cg-gr-exportieren')
    datei = os.path.join(tempfile.mkdtemp(), 'vorbereitung.json'); dl.value.save_as(datei)
    exp = json.load(open(datei, encoding='utf-8'))
    check('Export: Gruppen, Reiche, Ablauf, Ansicht und Rechte, ohne Schlüssel und Namen',
          exp['format'] == 'chronoglobe-unterricht' and len(exp['gruppen']) == 3 and len(exp['pool']) == 3 and exp['plan']['minuten'] == 20
          and 'jahr' in exp['ansicht'] and exp['rechte']['zeit'] == 'lehrer' and 'schluessel' not in json.dumps(exp) and 'fenster' not in exp['ansicht'], list(exp))
    bild(T, '01d-start')
    T.click('[data-reiter="gruppen"]'); bild(T, '00-gruppen'); antworten.append('Seidenstraße 7b'); T.click('.cg-gr-vorlage-neu')
    check('Vorlage gespeichert, ohne Namen von Schüler:innen', warte(T, "(() => { const v = JSON.parse(localStorage.getItem('chronoglobe.gruppenvorlagen') || '[]'); return v.length === 1 && v[0].name === 'Seidenstraße 7b' && v[0].pool.length === 3 && !('teilnehmer' in v[0]); })()"))
    check('Vor dem Start: kein Pop-up bei Schüler:innen', not S1.locator('.cg-gr-modal').count())

    # --- 2. Gruppenwahl ---
    T.click('[data-reiter="wahl"]'); T.click('.cg-gr-starten')
    check('„Gruppenwahl starten“: Pop-up bei Schüler 1 sofort', warte(S1, "!!document.querySelector('.cg-gr-modal input')", 5000))
    check('„Gruppenwahl starten“: Pop-up bei Schüler 2 sofort', warte(S2, "!!document.querySelector('.cg-gr-modal input')", 5000))
    check('Nach dem Start: Laufzeitansicht statt Einrichtungs-Reitern', warte(T, "!!document.querySelector('.cg-gr-schritte') && !document.querySelector('.cg-gr-weg') && document.querySelector('.cg-gr-schritte li.jetzt').textContent === 'Gruppenwahl'"))
    check('Nach dem Start: Erfolgsmeldung im Dashboard', warte(T, "/Gruppenwahl läuft/.test((document.querySelector('.cg-gr-meldung.ok') || {textContent: ''}).textContent)"))
    S1.bring_to_front(); S1.keyboard.press('Escape'); S1.mouse.click(20, 400); S1.wait_for_timeout(400)
    check('Pop-up lässt sich nicht wegklicken (Esc, Klick daneben)', S1.locator('.cg-gr-modal').count() == 1)
    S1.reload(); warte(S1, 'window.ChronoGlobe', 60000)
    check('Reload vor der Wahl: Pop-up ist wieder da', warte(S1, "!!document.querySelector('.cg-gr-modal input')"))
    S1.fill('.cg-gr-modal input', 'Mia'); S1.press('.cg-gr-modal input', 'Enter')
    check('Schüler 1: nach dem Namen kommen die Gruppen', warte(S1, "document.querySelectorAll('.cg-gr-wahl button').length === 3"))
    bild(S1, '02-gruppenwahl')
    S1.click('.cg-gr-wahl button >> nth=0')
    check('Schüler 1: gewählt, Pop-up zu, Kopfzeile zeigt die Gruppe', warte(S1, "!document.querySelector('.cg-gr-modal') && " + kopf('Karawane')))
    S2.bring_to_front(); S2.fill('.cg-gr-modal input', 'Ben'); S2.press('.cg-gr-modal input', 'Enter')
    check('Volle Gruppe ist ausgegraut', warte(S2, "(() => { const b = document.querySelectorAll('.cg-gr-wahl button'); return b.length === 3 && b[0].disabled && /voll/.test(b[0].textContent); })()"))
    S2.click('.cg-gr-wahl button >> nth=1')
    check('Schüler 2: in Gruppe 2', warte(S2, "!document.querySelector('.cg-gr-modal') && " + kopf('Gruppe 2')))
    T.bring_to_front()
    spalten = "[...document.querySelectorAll('.cg-gr-spalte')].map(s => [...s.querySelectorAll('.cg-gr-person span')].map(x => x.textContent).join('+')).join('|')"
    check('Lehrkraft sieht live, wer wo ist', warte(T, spalten + " === '|Mia|Ben|'"), T.evaluate(spalten))
    gespeichert = T.evaluate("Object.keys(localStorage).filter(k => k.startsWith('cg.lokal.GRTEST.tn.')).map(k => JSON.parse(localStorage.getItem(k)).name)")
    check('Gespeichert ist nur Chiffrat', len(gespeichert) == 2 and all(n.startswith('e1.') and len(n) == 300 for n in gespeichert), gespeichert)
    roh = T.evaluate("CGGruppen.lokalRpc('teacher_teilnehmer', { p_code: 'GRTEST', p_token: 'test-token' }).then(JSON.stringify)")
    check('Der Server liefert keinen Namen im Klartext', 'Mia' not in roh and 'Ben' not in roh)
    check('Öffentlicher Stand enthält nur den öffentlichen Schlüssel', T.evaluate("(() => { const s = localStorage.getItem('cg.lokal.GRTEST.gruppen'); return /\"schluessel\":\"[\\w-]{87}\"/.test(s) && !s.includes('\"d\"'); })()"))
    check('Klartext wird abgelehnt', T.evaluate("CGGruppen.lokalRpc('student_beitreten', { p_code: 'GRTEST', p_geheim: 'x', p_name: 'Tom' }).then(() => 'angenommen', e => e.message)").startswith('Der Name kam nicht verschlüsselt'))
    schluessel = T.evaluate("localStorage.getItem('cg.schluessel.GRTEST')")
    T.evaluate("localStorage.removeItem('cg.schluessel.GRTEST')"); T.reload(); warte(T, 'window.ChronoGlobe', 60000)
    T.click('.cg-gr-oeffnen')
    check('Reload mitten in der Wahl: wieder die Laufzeitansicht', warte(T, "!!document.querySelector('.cg-gr-schritte')"))
    check('Ohne privaten Schlüssel: keine Namen, nur „Gerät 1, 2“', warte(T, spalten + " === '|Gerät 1|Gerät 2|'"), T.evaluate(spalten))
    check('Ohne privaten Schlüssel: Hinweis für die Lehrkraft', T.locator('.cg-gr-ohneschluessel').count() == 1)
    T.evaluate("k => localStorage.setItem('cg.schluessel.GRTEST', k)", schluessel); T.reload(); warte(T, 'window.ChronoGlobe', 60000)
    T.evaluate("ChronoGlobe.setState({ drehen: false })")
    T.click('.cg-gr-oeffnen')
    check('Mit dem Schlüssel: Namen wieder lesbar, auch nach Reload', warte(T, spalten + " === '|Mia|Ben|'"), T.evaluate(spalten))
    check('Lehrkraft sieht verbundene Geräte neben den Anmeldungen', warte(T, "/2 Geräte verbunden · 2 Personen angemeldet/.test(document.querySelector('.cg-gr-stand').textContent)"))

    S3 = schueler(); S3.bring_to_front()
    check('Nachzügler sieht das Pop-up', warte(S3, "!!document.querySelector('.cg-gr-modal input')"))
    S3.fill('.cg-gr-modal input', 'Lea'); S3.press('.cg-gr-modal input', 'Enter')
    warte(S3, "document.querySelectorAll('.cg-gr-wahl button').length === 3")
    T.bring_to_front()
    check('Lehrkraft sieht, wer noch nicht gewählt hat', warte(T, spalten + " === 'Lea|Mia|Ben|'"), T.evaluate(spalten))
    balken = "(() => { const f = document.querySelector('%s .cg-gr-fortschritt'); return f ? f.querySelector('.cg-gr-ftext').textContent + ' / ' + f.querySelector('.cg-gr-balken i').style.width : ''; })()"
    check('Fortschritt: 2 von 3', warte(T, balken % '.cg-gr-dash' + " === '2 von 3 haben eine Gruppe / 67%'"), T.evaluate(balken % '.cg-gr-dash'))
    check('Fortschritt auch im Lehrermenü', warte(T, balken % '.cg-gr-menue' + " === '2 von 3 haben eine Gruppe / 67%'"), T.evaluate(balken % '.cg-gr-menue'))
    T.select_option('.cg-gr-spalte.offen .cg-gr-person select', label='Gruppe 3')
    check('Umsetzen per Auswahl', warte(T, spalten + " === '|Mia|Ben|Lea'"), T.evaluate(spalten))
    check('Umgesetzte Schülerin: Pop-up zu, Kopfzeile Gruppe 3', warte(S3, "!document.querySelector('.cg-gr-modal') && " + kopf('Gruppe 3')))
    T.drag_and_drop('.cg-gr-person:has-text("Lea") span', '.cg-gr-spalte >> nth=2')
    check('Umsetzen per Drag & Drop', warte(T, spalten + " === '|Mia|Ben+Lea|'"), T.evaluate(spalten))
    T.select_option('.cg-gr-person:has-text("Lea") select', label='Gruppe 3'); warte(T, spalten + " === '|Mia|Ben|Lea'")
    bild(T, '03-dashboard-wahl')

    # --- Pause und Uhr ---
    T.click('.cg-gr-dkopf .cg-un-pausek')
    check('Pause: Schülerbildschirm grau mit „Pause“', warte(S1, "!!document.querySelector('.cg-un-pause') && document.documentElement.classList.contains('cg-pause') && /Pause/.test(document.querySelector('.cg-un-ptitel').textContent)"))
    check('Pause: Lehrkraft sieht die Erinnerung', warte(T, "!!document.querySelector('.cg-un-lpause')"))
    S1.bring_to_front(); bild(S1, '02b-pause'); T.bring_to_front()
    T.click('.cg-un-lpause .cg-gr-knopf')
    check('Pause beendet: Bildschirm wieder frei', warte(S1, "!document.querySelector('.cg-un-pause') && !document.documentElement.classList.contains('cg-pause')"))
    T.click('.cg-gr-dkopf .cg-un-min[data-min="5"]')
    check('Uhr: 5 Minuten laufen bei den Schüler:innen', warte(S1, "/^[45]:\\d\\d$/.test((document.querySelector('.cg-un-uhr b') || {textContent: ''}).textContent)"), S1.evaluate("(document.querySelector('.cg-un-uhr') || {textContent: '–'}).textContent"))
    T.click('.cg-gr-dkopf .cg-un-pausek'); warte(S1, "!!document.querySelector('.cg-un-pause')")
    check('Pause hält die Uhr an', warte(T, "(() => { const u = JSON.parse(localStorage.getItem('cg.lokal.GRTEST.gruppen')).steuerung.uhr; return u.ende === null && u.angehalten === true; })()"))
    T.click('.cg-un-lpause .cg-gr-knopf'); warte(S1, "!document.querySelector('.cg-un-pause')")
    T.click('.cg-gr-dkopf .cg-un-aus')
    check('Uhr ausblenden', warte(S1, "!document.querySelector('.cg-un-uhr')"))

    # --- 3. Zuweisung ---
    T.click('.cg-gr-beenden')
    check('Wahl beendet: kein Wechselknopf bei Schüler:innen', warte(S1, kopf('Gleich bekommt ihr euer Reich') + " && !document.querySelector('.cg-gr-wechsel')"))
    check('Nach der Wahl: Schritt „Reiche zuweisen“', warte(T, "document.querySelector('.cg-gr-schritte li.jetzt').textContent === 'Reiche zuweisen'"))
    T.click('.cg-gr-wuerfeln')
    check('Würfeln: Regel „nicht Han“ wird eingehalten', warte(T, "(() => { const d = JSON.parse(localStorage.getItem('cg.lokal.GRTEST.gruppen')); return d.entwurf && d.entwurf[d.gruppen.gruppen[0].id] !== 'han'; })()"))
    check('Würfeln: Entwurf mit drei verschiedenen Reichen', warte(T, "(() => { const e = JSON.parse(localStorage.getItem('cg.lokal.GRTEST.gruppen')).entwurf; return e && new Set(Object.values(e)).size === 3; })()"))
    T.wait_for_timeout(1500)
    check('Entwurf erreicht die Schüler:innen nicht', not S1.locator('.cg-gr-karussell').count() and S1.evaluate("JSON.stringify(JSON.parse(localStorage.getItem('cg.lokal.GRTEST.gruppen')).gruppen.zuweisung)") == '{}')
    for i, reich in enumerate(['han', 'parth', 'kusch']):
        T.select_option('.cg-gr-zuw >> nth=%d' % i, reich)
        warte(T, "Object.values(JSON.parse(localStorage.getItem('cg.lokal.GRTEST.gruppen')).entwurf)[%d] !== undefined" % i)
        T.wait_for_timeout(250)
    check('Manuell ändern', T.evaluate("[...document.querySelectorAll('.cg-gr-zuw')].map(s => s.value).join()") == 'han,parth,kusch')
    bild(T, '04-zuweisung')
    with ctx.expect_page() as info: T.click('.cg-gr-zu'); T.click('#btnPraes')
    P = info.value; P.on('pageerror', lambda e: errs.append(str(e)))
    warte(P, 'window.ChronoGlobe', 60000); P.wait_for_timeout(2500)
    T.bring_to_front(); T.click('.cg-gr-oeffnen')
    # Das Karussell schließt sich von selbst: in jedem Fenster mitschreiben, statt auf den richtigen Moment zu warten
    for pg in (T, P, S1, S2):
        pg.evaluate("""() => { window.__kar = null; new MutationObserver(() => {
          if (!document.querySelector('.cg-gr-karussell')) return;
          window.__kar = [...document.querySelectorAll('.cg-gr-kkarte.gelandet .cg-gr-kreich')].map(x => x.textContent).join('|') || window.__kar || 'läuft';
        }).observe(document.body, { subtree: true, childList: true, attributes: true }); }""")
    T.click('.cg-gr-bestaetigen')
    check('Karussell bei der Lehrkraft', warte(T, '!!window.__kar', 15000))
    check('Karussell im Präsentationsfenster (Beamer)', warte(P, '!!window.__kar', 15000))
    check('Präsentationsfenster zeigt keine Namen', not any(n in P.inner_text('body') for n in ('Mia', 'Ben', 'Lea')))
    check('Karussell bei Schüler 1', warte(S1, '!!window.__kar', 15000))
    check('Karussell bei Schüler 2', warte(S2, '!!window.__kar', 15000))
    S1.bring_to_front()
    check('Karussell landet auf dem gespeicherten Ergebnis', warte(S1, "window.__kar === ['han', 'parth', 'kusch'].map(id => ChronoGlobe.reicheListe().filter(r => r.id === id)[0].name).join('|')", 25000), S1.evaluate('window.__kar'))
    bild(S1, '05-karussell')
    for pg in (T, P, S1, S2, S3): weiter(pg)
    P.close()

    # --- 4. Verankerung ---
    check('Schüler 1 fliegt zu Han', warte(S1, nahe(98) + ' && ' + ST + '.jahr === 100'), S1.evaluate(ST + '.kamera'))
    S2.bring_to_front()
    check('Schüler 2 fliegt zu den Parthern', warte(S2, nahe(53) + ' && ' + ST + '.jahr === 100'), S2.evaluate(ST + '.kamera'))
    S3.bring_to_front()
    check('Schülerin 3 fliegt zu den Kuschana', warte(S3, nahe(71) + ' && ' + ST + '.jahr === 100'), S3.evaluate(ST + '.kamera'))
    check('Handelsrouten des Reichs sind hervorgehoben', warte(S3, "ChronoGlobe.globe.pathsData().filter(d => d.gf === 'kern').length === 1"))
    check('Eigenes Reich ist eingeblendet', S3.evaluate(ST + '.reiche.kusch') is True)
    S1.bring_to_front()
    check('Kopfzeile: Gruppe und Reich', warte(S1, kopf('Karawane') + ' && ' + kopf('Han-Reich')))
    check('Arbeitsphase: Freigabe „Zeitriegel“ gilt auf dem Schülergerät', warte(S1, "CGSession.schueler.rechte().zeit === 'selbst'"))
    check('Arbeitsphase: Ebenen aus dem Ablauf gelten bei der Gruppe', warte(S1, ST + ".handel.on === true") and T.evaluate(ST + ".handel.on") is False)
    check('Arbeitsphase: Uhr ist automatisch gestartet', warte(S1, "/^(20|19):\\d\\d$/.test((document.querySelector('.cg-un-uhr b') || {textContent: ''}).textContent)"))
    check('Verankert: drehen und zoomen erlaubt', S1.evaluate('ChronoGlobe.globe.controls().enabled') is True)
    S1.wait_for_timeout(2500)
    bild(S1, '06-verankert')
    T.bring_to_front()
    T.evaluate("ChronoGlobe.setState({ jahr: 250, kamera: { lat: 10, lng: -60, alt: 1.8 } })"); T.wait_for_timeout(2500)
    check('Lehrkraft bewegt sich: verankerter Globus bleibt', S1.evaluate(nahe(98)), S1.evaluate(ST + '.kamera'))
    check('Lehrkraft wechselt das Jahr: Jahr des Reichs bleibt', S1.evaluate(ST + '.jahr') == 100)
    T.click('.cg-zumir'); T.wait_for_timeout(1800)
    check('„Alle zu mir“ weist auf die Verankerung hin', 'verankert' in T.inner_text('#toast'))
    check('„Alle zu mir“ bewegt verankerte Geräte nicht', S1.evaluate(nahe(98)))
    S1.bring_to_front()
    S1.evaluate("ChronoGlobe.globe.pointOfView({ lat: 45, lng: 10, altitude: 2 }, 0); 0"); S1.wait_for_timeout(800)
    check('Eigene Drehung bleibt stehen', S1.evaluate(nahe(10)))
    S1.click('.cg-gr-heim')
    check('„Zurück zu meinem Reich“', warte(S1, nahe(98)))
    S1.reload(); warte(S1, 'window.ChronoGlobe', 60000)
    check('Reload: Gruppe und Reich sofort wieder da', warte(S1, kopf('Karawane') + ' && ' + kopf('Han-Reich')))
    check('Reload: Globus wieder beim Reich, Jahr stimmt', warte(S1, nahe(98) + ' && ' + ST + '.jahr === 100'), S1.evaluate(ST + '.kamera'))
    check('Reload: kein zweites Karussell, kein Pop-up', not S1.locator('.cg-gr-karussell, .cg-gr-modal').count())

    # --- Nachrichten, Kommentare, Live-Fortschritt ---
    T.bring_to_front()
    # Früher baute jede Abfrage (alle 2–4 s) das Menü neu auf; ein Neuaufbau wegen echter Änderungen ist erlaubt.
    # Erst abwarten, bis sich das neu geladene Schülergerät wieder angemeldet hat (die Geräteanzahl ändert sich echt)
    T.wait_for_timeout(6000)
    T.evaluate("""() => { window.__neu = 0; new MutationObserver(ms => { for (const m of ms) for (const n of m.removedNodes) if (n.classList && n.classList.contains('cg-gr-oeffnen')) window.__neu++; })
      .observe(document.getElementById('cgGruppenOrt'), { childList: true }); }"""); T.wait_for_timeout(12000)
    check('Lehrermenü wird bei laufender Uhr nicht ständig neu aufgebaut', T.evaluate('window.__neu') <= 1, T.evaluate('window.__neu'))
    T.click('.cg-gr-oeffnen')
    karawane = T.evaluate("JSON.parse(localStorage.getItem('cg.lokal.GRTEST.gruppen')).gruppen.gruppen[0].id")
    check('Live-Ansicht: eine Karte je Gruppe', warte(T, "document.querySelectorAll('.cg-gr-lkarte').length === 3"))
    T.select_option('.cg-gr-postan', karawane); T.fill('.cg-gr-posttext', 'Noch fünf Minuten!'); T.click('.cg-gr-postsenden')
    S1.bring_to_front()
    check('Nachricht kommt bei der Gruppe an', warte(S1, "/Noch fünf Minuten!/.test((document.querySelector('.cg-un-brief.neu') || {textContent: ''}).textContent)"))
    check('Nachricht kommt bei anderen Gruppen nicht an', not S2.locator('.cg-un-brief').count())
    bild(S1, '06b-nachricht')
    S1.click('.cg-un-brief.neu >> text=Gelesen ✓')
    T.bring_to_front()
    check('Lehrkraft sieht die Lesebestätigung', warte(T, "/gelesen 1\\/1/.test((document.querySelector('.cg-gr-brief .cg-gr-gelesen') || {textContent: ''}).textContent)", 30000),
          T.evaluate("(document.querySelector('.cg-gr-brief .cg-gr-gelesen') || {textContent: ''}).textContent"))
    T.click('.cg-gr-lkarte[data-gruppe="%s"] .cg-gr-kommentieren' % karawane)
    T.select_option('.cg-gr-postvig', '1'); T.fill('.cg-gr-posttext', 'Schaut euch die Quelle genau an.'); T.click('.cg-gr-postsenden')
    S1.bring_to_front()
    check('Kommentar zu einer Vignette kommt an', warte(S1, "/Quelle genau/.test((document.querySelector('.cg-un-brief.neu') || {textContent: ''}).textContent)"))
    S1.click('.cg-un-brief.neu >> text=Ansehen')
    check('„Ansehen“ öffnet die Vignette mit dem Kommentar in der Schriftrolle', warte(S1, "/Quelle genau/.test((document.querySelector('#vigView .vg-kommentar') || {textContent: ''}).textContent) && ChronoGlobe.getState().fenster.rolle.vignette === 1"))
    S1.wait_for_timeout(3000)
    bild(S1, '06c-kommentar')
    S1.evaluate("window.__rolle = document.querySelector('#vigView').firstElementChild"); S1.wait_for_timeout(9000)
    check('Schriftrolle wird während der Bearbeitung nicht neu aufgebaut (Aufgaben bleiben stehen)',
          S1.evaluate("!!window.__rolle && window.__rolle.isConnected && window.__rolle === document.querySelector('#vigView').firstElementChild"))
    T.bring_to_front()
    lk = "document.querySelector('.cg-gr-lkarte[data-gruppe=\"%s\"]')" % karawane
    check('Live-Fortschritt: Lehrkraft sieht, an welcher Vignette die Gruppe ist', warte(T, lk + " && !!" + lk + ".querySelector('.cg-gr-vseg.dran') && /Gerade:/.test(" + lk + ".textContent)", 40000),
          T.evaluate("(" + lk + " || {textContent: ''}).textContent"))
    check('Live-Fortschritt: kein Neuaufbau beim Tippen (Text bleibt stehen)', (T.fill('.cg-gr-posttext', 'Entwurf …') or True) and (T.wait_for_timeout(5000) or True) and T.input_value('.cg-gr-posttext') == 'Entwurf …')
    T.fill('.cg-gr-posttext', '')
    bild(T, '08a-live')
    T.click('.cg-gr-zu')

    T.bring_to_front(); T.click('text=Session sperren')
    warte(T, "JSON.parse(localStorage.getItem('cg.lokal.GRTEST')).is_open === false")
    S2.bring_to_front(); S2.reload(); warte(S2, 'window.ChronoGlobe', 60000)
    check('Gesperrte Session: Reload eines angemeldeten Geräts klappt', warte(S2, kopf('Gruppe 2') + " && !document.querySelector('.cg-sperre')"))
    F = schueler()
    check('Gesperrte Session: fremdes Gerät bleibt draußen', warte(F, "/gesperrt/i.test((document.querySelector('.cg-sperre') || {textContent: ''}).textContent)"))
    F.close()
    T.bring_to_front(); T.click('text=Session öffnen')
    warte(T, "JSON.parse(localStorage.getItem('cg.lokal.GRTEST')).is_open === true")

    T.click('.cg-gr-menue >> text=Verankerung aufheben')
    S1.bring_to_front()
    check('Verankerung aufgehoben: Schüler folgen der Lehrkraft', warte(S1, nahe(-60) + ' && ' + ST + '.jahr === 250'), S1.evaluate(ST + '.kamera'))
    check('Verankerung aufgehoben: Steuerung wieder bei der Lehrkraft', S1.evaluate('ChronoGlobe.globe.controls().enabled') is False)
    T.bring_to_front(); T.click('.cg-gr-menue >> text=Globus wieder verankern')
    S1.bring_to_front()
    check('Wieder verankert: zurück bei Han', warte(S1, nahe(98) + ' && ' + ST + '.jahr === 100'), S1.evaluate(ST + '.kamera'))

    # --- 5. Gruppenwechsel ---
    T.bring_to_front(); T.click('.cg-gr-oeffnen')
    check('Arbeitsphase: letzter Schritt, Reich steht bei jeder Gruppe', warte(T, "document.querySelector('.cg-gr-schritte li.jetzt').textContent === 'Arbeitsphase' && document.querySelectorAll('.cg-gr-sreich').length === 3"))
    if not T.evaluate("document.querySelector('.cg-gr-einteilung').open"): T.click('.cg-gr-einteilung summary')
    bild(T, '08-laufzeit')
    T.click('.cg-gr-wechselfrei')
    S2.bring_to_front()
    check('Wechsel freigegeben: Knopf „Gruppe wechseln“', warte(S2, "!!document.querySelector('.cg-gr-wechsel')"))
    S2.click('.cg-gr-wechsel')
    check('Wechsel: Abbrechen ist möglich', warte(S2, "[...document.querySelectorAll('.cg-gr-modal button')].some(b => b.textContent === 'Abbrechen')"))
    S2.click('.cg-gr-wahl button >> nth=2')
    check('Wechsel: Globus springt zum neuen Reich', warte(S2, nahe(71) + ' && ' + kopf('Gruppe 3')), S2.evaluate(ST + '.kamera'))
    T.bring_to_front()
    check('Wechsel erscheint live im Dashboard', warte(T, spalten + " === '|Mia||Ben+Lea'"), T.evaluate(spalten))
    check('Wechsel steht im Verlauf', warte(T, "[...document.querySelectorAll('.cg-gr-verlauf li')].some(x => x.textContent === 'Ben → Gruppe 3')"))
    T.click('.cg-gr-wechselfrei')
    S2.bring_to_front()
    check('Wechsel gesperrt: Knopf verschwindet', warte(S2, "!document.querySelector('.cg-gr-wechsel')"))
    T.bring_to_front(); T.select_option('.cg-gr-person:has-text("Mia") select', label='Gruppe 2')
    S1.bring_to_front()
    check('Lehrkraft setzt direkt um: Globus springt zu den Parthern', warte(S1, nahe(53) + ' && ' + kopf('Gruppe 2')), S1.evaluate(ST + '.kamera'))

    # --- 6. Differenzierung ---
    T.bring_to_front(); T.click('.cg-gr-einstellungen')
    check('Einstellungen bleiben während der Gruppenphase erreichbar', warte(T, "!!document.querySelector('.cg-gr-name') && !!document.querySelector('.cg-gr-zurlauf')"))
    T.select_option('.cg-gr-gzeile >> nth=1 >> select', 'C')
    S1.bring_to_front()
    check('Niveau „Experte“ der Gruppe stellt die Schülertexte auf C', warte(S1, ST + ".niveau === 'C'"))

    # --- Tablet ---
    T.bring_to_front(); T.click('.cg-gr-zu')
    S3.bring_to_front(); S3.set_viewport_size({'width': 390, 'height': 780}); S3.wait_for_timeout(1200)
    box = S3.locator('.cg-gr-kopf').bounding_box()
    check('Schmaler Bildschirm: Kopfzeile passt ins Bild', box and box['x'] >= 0 and box['x'] + box['width'] <= 390, box)
    bild(S3, '07-handy')
    S3.set_viewport_size({'width': 1024, 'height': 768})

    # --- Ende und Vorlage ---
    T.bring_to_front(); T.click('.cg-gr-oeffnen'); T.click('.cg-gr-aus')
    check('Gruppenphase beendet: Namen gelöscht', warte(T, "!Object.keys(localStorage).some(k => k.startsWith('cg.lokal.GRTEST.tn.'))"))
    check('Gruppenphase beendet: öffentlicher und privater Schlüssel weg', warte(T, "!localStorage.getItem('cg.schluessel.GRTEST') && !('schluessel' in JSON.parse(localStorage.getItem('cg.lokal.GRTEST.gruppen')).gruppen)"))
    S1.bring_to_front()
    check('Gruppenphase beendet: Kopfzeile weg, Schüler folgen wieder', warte(S1, "!document.querySelector('.cg-gr-kopf') && " + nahe(-60) + ' && ' + ST + '.jahr === 250'), S1.evaluate(ST + '.kamera'))
    check('Gruppenphase beendet: Freigabe „Zeitriegel“ ist wieder weg', warte(S1, "CGSession.schueler.rechte().zeit === 'lehrer'"))
    check('Gruppenphase beendet: keine Hervorhebung mehr', warte(S1, "!ChronoGlobe.globe.pathsData().some(d => d.gf)"))
    T.bring_to_front(); T.click('.cg-gr-oeffnen')
    check('Startauswahl bietet die bisherige Vorbereitung zum Weiterbearbeiten an', warte(T, "document.querySelectorAll('.cg-gr-skarte').length === 4 && /Karawane|3 Gruppen/.test(document.querySelector('.cg-gr-sweiter').textContent)"))
    T.click('.cg-gr-sweiter'); T.click('.cg-gr-weg [data-reiter="gruppen"]')
    T.click('.cg-gr-vorlage-laden')
    check('Vorlage laden', warte(T, "[...document.querySelectorAll('.cg-gr-name')].map(x => x.value).join() === 'Karawane,Gruppe 2,Gruppe 3'"))
    T.fill('.cg-gr-anzahl', '2'); T.click('.cg-gr-nummeriert')
    warte(T, "document.querySelectorAll('.cg-gr-name').length === 2")
    with T.expect_file_chooser() as fc: T.click('.cg-gr-dkopf .cg-gr-importieren')
    fc.value.set_files(datei)
    check('Import: Auswahl, was geladen wird', warte(T, "document.querySelectorAll('.cg-gr-import input[data-teil]').length === 3"))
    T.click('.cg-gr-importladen')
    check('Import: Gruppen, Reiche und Ablauf wieder da', warte(T, "[...document.querySelectorAll('.cg-gr-name')].map(x => x.value).join() === 'Karawane,Gruppe 2,Gruppe 3' && " + plan + ".minuten === 20"))
    T.click('.cg-gr-weg [data-reiter="wahl"]')
    bild(T, '09-import')

    # --- Datenbank vor der Verschlüsselung: Start scheitert sichtbar, ohne Vor- und Zurückspringen ---
    V = neu(); V.goto(URL + 'LIZENZEN.txt')
    V.evaluate("""([c, t]) => {
      localStorage.setItem('cg.lokal.' + c, JSON.stringify({ code: c, tafelbild_id: 'rom-zentrum-der-welt', token: t, state: {},
        rechte: { zeit: 'lehrer', globus: 'lehrer', reiche: 'lehrer', routen: 'lehrer', sprache: 'lehrer' }, fenster_mitsenden: true, is_open: true, seq: 0 }));
      localStorage.setItem('chronoglobe.sessions', JSON.stringify([{ code: c, token: t, lokal: true }].concat(JSON.parse(localStorage.getItem('chronoglobe.sessions') || '[]'))));
    }""", ['ALTDB', TOKEN])
    V.goto(URL + 'app.html?session=ALTDB&rolle=lehrer&sync=lokal&detail=niedrig&db=vorSchluessel'); warte(V, 'window.ChronoGlobe', 60000)
    V.click('.cg-gr-oeffnen'); V.click('.cg-gr-smanuell'); V.click('.cg-gr-weg [data-reiter="wahl"]')
    V.evaluate("() => { window.__lauf = false; new MutationObserver(() => { if (document.querySelector('.cg-gr-schritte')) window.__lauf = true; }).observe(document.body, { subtree: true, childList: true }); }")
    check('Ohne Gruppen: Startknopf legt Standardgruppen an', '6 Gruppen' in V.inner_text('.cg-gr-starten'), V.inner_text('.cg-gr-starten'))
    V.click('.cg-gr-starten')
    check('Start abgelehnt: Fehlermeldung im Dashboard nennt schema.sql', warte(V, "/schema\\.sql/.test((document.querySelector('.cg-gr-meldung.fehler') || {textContent: ''}).textContent)", 15000))
    check('Start abgelehnt: Ansicht springt nicht vor und zurück', V.evaluate('window.__lauf') is False and V.evaluate("JSON.parse(localStorage.getItem('cg.lokal.ALTDB.gruppen')).gruppen.phase") == 'aus')
    check('Start abgelehnt: Standardgruppen sind trotzdem angelegt', V.evaluate("JSON.parse(localStorage.getItem('cg.lokal.ALTDB.gruppen')).gruppen.gruppen.length") == 6)
    bild(V, '10-startfehler')
    V.close()

    # --- Startauswahl: Vorschlag des Tafelbilds, Datei per Drag and Drop, neu von Hand ---
    W = neu(); W.goto(URL + 'LIZENZEN.txt')
    W.evaluate("""([c, t]) => {
      localStorage.setItem('cg.lokal.' + c, JSON.stringify({ code: c, tafelbild_id: 'rom-zentrum-der-welt', token: t, state: {},
        rechte: { zeit: 'lehrer', globus: 'lehrer', reiche: 'lehrer', routen: 'lehrer', sprache: 'lehrer' }, fenster_mitsenden: true, is_open: true, seq: 0 }));
      localStorage.setItem('chronoglobe.sessions', JSON.stringify([{ code: c, token: t, lokal: true }].concat(JSON.parse(localStorage.getItem('chronoglobe.sessions') || '[]'))));
    }""", ['VORSCH', TOKEN])
    W.goto(URL + 'app.html?session=VORSCH&rolle=lehrer&sync=lokal&detail=niedrig'); warte(W, 'window.ChronoGlobe', 60000)
    WG = "JSON.parse(localStorage.getItem('cg.lokal.VORSCH.gruppen') || '{\"gruppen\":{\"gruppen\":[]}}').gruppen"
    W.click('.cg-gr-oeffnen'); warte(W, "!document.querySelector('.cg-gr-svorschlag').disabled")
    W.click('.cg-gr-svorschlag')
    check('Vorschlag: Ladefenster mit Auswahl', warte(W, "/Vorschlag laden/.test((document.querySelector('.cg-gr-import') || {textContent: ''}).textContent)"))
    W.click('.cg-gr-importladen')
    check('Vorschlag geladen: sechs Tische, Arbeitszeit 26 min, danach der Überblick',
          warte(W, WG + ".gruppen.map(x => x.name).join() === 'Tisch 1,Tisch 2,Tisch 3,Tisch 4,Tisch 5,Tisch 6' && " + WG + ".plan.minuten === 26 && document.querySelectorAll('.cg-gr-ppunkt').length === 4"))
    W.click('.cg-gr-neubeginn')
    check('„Anders beginnen“ führt zurück zur Startauswahl', warte(W, "document.querySelectorAll('.cg-gr-skarte').length === 4"))
    W.evaluate("""t => { const dt = new DataTransfer(); dt.items.add(new File([t], 'vorbereitung.json', { type: 'application/json' }));
      document.querySelector('.cg-gr-simport').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }""",
      open(datei, encoding='utf-8').read())
    check('Datei per Drag and Drop: Importfenster', warte(W, "/Vorbereitung importieren/.test((document.querySelector('.cg-gr-import') || {textContent: ''}).textContent)"))
    W.click('.cg-gr-importladen')
    check('Datei per Drag and Drop geladen', warte(W, WG + ".gruppen.map(x => x.name).join() === 'Karawane,Gruppe 2,Gruppe 3' && " + WG + ".plan.minuten === 20"))
    W.click('.cg-gr-neubeginn'); W.click('.cg-gr-smanuell')
    check('„Neu von Hand“ verwirft die Vorbereitung und beginnt bei Schritt 1', warte(W, WG + ".gruppen.length === 0 && " + WG + ".pool.length === 0 && !!document.querySelector('.cg-gr-anzahl')"))
    W.close()

    # --- Datenbank ohne Migration ---
    A = neu(); A.goto(lehrer_url + '&db=alt'); warte(A, 'window.ChronoGlobe', 60000)
    check('Ältere Datenbank: Hinweis statt Gruppenphase', warte(A, "/Gruppenphase ist noch nicht verfügbar/.test((document.querySelector('.cg-warnung') || {textContent: ''}).textContent)"))
    check('Ältere Datenbank: kein Startknopf, übriges Lehrermenü da', not A.locator('.cg-gr-oeffnen').count() and A.locator('.cg-rechte').count() == 1)

    check('keine Skriptfehler', not errs, errs[:5])
    b.close()

print('\n%d bestanden, %d fehlgeschlagen' % (ok, fehl))
sys.exit(1 if fehl else 0)
