/* ChronoGlobe · Unterrichtssteuerung in Live-Sessions: Pause, Uhr, Nachrichten der Lehrkraft und Lernstand der Gruppen.
   Ablauf, Datenmodell und Datenschutz: docs/ARCHITEKTUR.md, Abschnitt „Unterrichtssteuerung“.

   - Verbindlich ist cg_sessions.steuerung (sql/schema.sql, teacher_steuerung). Die Uhr rechnet in Serverzeit: jede
     Antwort bringt „jetzt“ mit, die Geräte merken sich den Versatz ihrer eigenen Uhr.
   - Schüler-Geräte melden in der Arbeitsphase ihren Lernstand (student_fortschritt): je Vignette Sekunden, gelöste
     Quizfragen und Fehlversuche, dazu die offene Vignette und gelesene Nachrichten. Keine Antworten, keine Texte.
   - Die Lehreransicht (Dashboard in js/gruppen.js) wertet den Lernstand mit auswerten() aus.
   - steuern() und auswerten() sind rein (ohne DOM) und werden in tests/gruppen.test.js geprüft. */
(function (global) {
  'use strict';
  var MAX_NACHRICHTEN = 40, MAX_UHR = 21600;

  /* ---------- Steuerung anwenden (Testweg ?sync=lokal; gleiche Regeln wie teacher_steuerung in sql/schema.sql) ---------- */
  function fehler(t) { throw new Error(t); }
  function steuern(st, a, j, id) {
    st = JSON.parse(JSON.stringify(st || {}));
    if (!Array.isArray(st.nachrichten)) st.nachrichten = [];
    if (typeof st.pause !== 'boolean') st.pause = false;
    if (!a || typeof a !== 'object') fehler('Ungültige Steuerung');
    var u = st.uhr && typeof st.uhr === 'object' ? Object.assign({}, st.uhr) : null;
    var laeuft = !!u && typeof u.ende === 'number';
    var sek = typeof a.sekunden === 'number' ? Math.round(a.sekunden) : null;
    function rest() { return Math.max(0, Math.ceil((u.ende - j) / 1000)); }
    if (a.art === 'pause') {
      if (typeof a.an !== 'boolean') fehler('Ungültige Steuerung');
      if (a.an) { if (laeuft) { u.rest = rest(); u.ende = null; u.angehalten = true; } }
      else if (u && u.angehalten) { u.ende = j + u.rest * 1000; delete u.angehalten; }
      st.pause = a.an;
    } else if (a.art === 'uhr') {
      if (a.befehl === 'setzen') {
        if (sek == null || sek < 10 || sek > MAX_UHR) fehler('Ungültige Zeit');
        u = { dauer: sek, rest: sek, ende: null };
      } else if (a.befehl === 'start') {
        if (!u) fehler('Keine Uhr gestellt');
        if (!laeuft && (u.rest || 0) > 0) { u.ende = j + u.rest * 1000; delete u.angehalten; }
      } else if (a.befehl === 'stopp') {
        if (laeuft) { u.rest = rest(); u.ende = null; }
        if (u) delete u.angehalten;
      } else if (a.befehl === 'plus') {
        if (!u || sek == null || Math.abs(sek) > MAX_UHR) fehler('Ungültige Zeit');
        if (laeuft) u.ende = Math.max(j, u.ende + sek * 1000);
        else u.rest = Math.min(MAX_UHR, Math.max(0, (u.rest || 0) + sek));
        u.dauer = Math.min(MAX_UHR, Math.max(1, (u.dauer || 0) + sek));
      } else if (a.befehl === 'aus') u = null;
      else fehler('Ungültige Steuerung');
    } else if (a.art === 'nachricht') {
      var text = String(a.text == null ? '' : a.text).trim(), an = a.an == null ? '*' : String(a.an);
      if (!text || text.length > 500 || (an !== '*' && !/^[a-z0-9]{1,16}$/.test(an))) fehler('Ungültige Nachricht');
      var n = { id: id, an: an, text: text, t: j };
      if (typeof a.vignette === 'number' && a.vignette >= 0 && a.vignette <= 99) n.vignette = Math.round(a.vignette);
      if (/^[a-z0-9_]{1,40}$/.test(String(a.reich || ''))) n.reich = a.reich;
      st.nachrichten = st.nachrichten.slice(-(MAX_NACHRICHTEN - 1)).concat([n]);
    } else if (a.art === 'weg') st.nachrichten = st.nachrichten.filter(function (x) { return x.id !== a.id; });
    else if (a.art === 'leeren') st.nachrichten = [];
    else fehler('Ungültige Steuerung');
    if (u) st.uhr = u; else delete st.uhr;
    return st;
  }
  // Restzeit in Sekunden (null = keine Uhr). jetzt: Serverzeit in ms
  function uhrRest(u, jetzt) {
    if (!u || typeof u !== 'object') return null;
    return typeof u.ende === 'number' ? Math.max(0, Math.ceil((u.ende - jetzt) / 1000)) : Math.max(0, u.rest || 0);
  }
  function uhrText(s) {
    if (s == null) return '–';
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return (h ? h + ':' + ('0' + m).slice(-2) : m) + ':' + ('0' + x).slice(-2);
  }
  function minuten(s) { return Math.max(0, Math.round(s / 60)) + ' min'; }

  /* ---------- Lernstand einer Gruppe auswerten (rein) ----------
     mitglieder: [{ fortschritt: { r, a, v: { "<i>": [sekunden, gelöst, fehlversuche] } }, still }] (nur die Gruppe)
     vignetten:  [{ titel, quiz, leer }] des Reichs (ChronoGlobe.vignettenListe)
     opt:        { reich, erwartung (Sekunden je Vignette), uhr: { dauer, rest } (optional) }
     Zeit und Lösungen: das Beste der Geräte (eine Gruppe arbeitet zusammen), Fehlversuche: Summe. */
  function auswerten(mitglieder, vignetten, opt) {
    opt = opt || {};
    var erw = Math.max(30, opt.erwartung || 480), daten = [], still = null, aktiv = 0, offene = {};
    (mitglieder || []).forEach(function (m) {
      var f = m && m.fortschritt;
      if (typeof m.still === 'number') still = still == null ? m.still : Math.min(still, m.still);
      if (!f || typeof f !== 'object' || f.r !== opt.reich) return;
      daten.push(f);
      if (typeof m.still === 'number' && m.still < 120) aktiv++;
      if (typeof f.a === 'number') offene[f.a] = (offene[f.a] || 0) + 1;
    });
    var aktuell = null, best = 0;
    Object.keys(offene).forEach(function (k) { if (offene[k] > best) { best = offene[k]; aktuell = +k; } });
    var zeilen = [], hinweise = [], erledigt = 0, n = 0;
    (vignetten || []).forEach(function (v, i) {
      if (v.leer) return;
      n++;
      var zeit = 0, ok = 0, fehl = 0;
      daten.forEach(function (f) {
        var x = f.v && f.v[i]; if (!Array.isArray(x)) return;
        zeit = Math.max(zeit, +x[0] || 0); ok = Math.max(ok, +x[1] || 0); fehl += +x[2] || 0;
      });
      var quiz = v.quiz || 0, fertig = quiz ? ok >= quiz : zeit >= Math.min(60, erw / 2);
      var lang = !fertig && zeit > erw * 1.5;
      if (fertig) erledigt++;
      zeilen.push({ i: i, titel: v.titel, zeit: zeit, ok: Math.min(ok, quiz), quiz: quiz, fehl: fehl, fertig: fertig, lang: lang, dran: i === aktuell });
      if (lang) hinweise.push({ art: 'lang', i: i, text: (v.titel || 'Vignette ' + (i + 1)) + ': schon ' + minuten(zeit) + ' (geplant ' + minuten(erw) + ')' });
      if (!fertig && fehl >= 3) hinweise.push({ art: 'fehler', i: i, text: (v.titel || 'Vignette ' + (i + 1)) + ': ' + fehl + ' Fehlversuche' });
    });
    var plan = null;
    if (opt.uhr && opt.uhr.dauer > 0 && n) {
      var anteil = Math.min(1, Math.max(0, (opt.uhr.dauer - opt.uhr.rest) / opt.uhr.dauer));
      plan = { soll: Math.round(n * anteil * 10) / 10, ist: erledigt };
      // mindestens eine ganze Vignette hinter dem, was die abgelaufene Zeit erwarten lässt
      if (erledigt < n && n * anteil - erledigt >= 1) hinweise.push({ art: 'plan', text: 'Hinter dem Zeitplan: ' + erledigt + ' von ' + n + ' erledigt, erwartet etwa ' + Math.floor(n * anteil) });
    }
    var status = !daten.length ? 'leer' : n && erledigt >= n ? 'fertig' : still != null && still >= 180 ? 'still' : hinweise.length ? 'achtung' : 'gut';
    if (status === 'still') hinweise.unshift({ art: 'still', text: 'Seit ' + minuten(still) + ' keine Rückmeldung' });
    return { n: n, erledigt: erledigt, aktuell: aktuell, zeilen: zeilen, hinweise: hinweise, status: status, still: still, aktiv: aktiv, plan: plan };
  }

  var U = { steuern: steuern, uhrRest: uhrRest, uhrText: uhrText, auswerten: auswerten };
  if (typeof module !== 'undefined' && module.exports) { module.exports = U; return; }
  global.CGUnterricht = U;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function knopf(text, cls, fn) { var b = el('button', 'cg-gr-knopf' + (cls ? ' ' + cls : ''), text); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; }
  function tx(k, de) { return global.CGSprache ? global.CGSprache.t(k, de) : de; }
  // Pause, Uhr und Nachrichten wirken unabhängig von der Gruppenphase: Stil selbst laden (gleiche id wie in js/gruppen.js)
  function css() {
    if (document.getElementById('cgGruppenCss')) return;
    var l = document.createElement('link'); l.id = 'cgGruppenCss'; l.rel = 'stylesheet';
    l.href = global.cgUrl ? global.cgUrl('css/gruppen.css') : 'css/gruppen.css';
    document.head.appendChild(l);
  }

  /* ---------- Schüler:innen ----------
     opt: code, lokal, rpc, start (öffentlicher Stand), gruppe() → { id, reich } oder null (aus js/gruppen.js) */
  U.schueler = function (opt) {
    var st = opt.start.steuerung || null, versatz = 0, aus = !('steuerung' in opt.start);
    css();
    if (typeof opt.start.jetzt === 'number') versatz = opt.start.jetzt - Date.now();
    function jetzt() { return Date.now() + versatz; }
    var LS_GELESEN = 'cg.gelesen.' + opt.code, LS_FORT = 'cg.fort.' + opt.code;
    function lies(k, d) { try { return JSON.parse(global.localStorage.getItem(k)) || d; } catch (e) { return d; } }
    function schreib(k, v) { try { global.localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
    var gelesen = lies(LS_GELESEN, []), fort = lies(LS_FORT, null), gesendet = '', sendenAus = false, letzteSendung = 0;

    /* Pause: ganzer Bildschirm grau, großes „Pause“ */
    var pauseEl = null;
    function pauseZeigen() {
      var an = !!(st && st.pause);
      document.documentElement.classList.toggle('cg-pause', an);
      if (an && !pauseEl) {
        pauseEl = el('div', 'cg-un-pause'); pauseEl.setAttribute('role', 'alertdialog'); pauseEl.setAttribute('aria-modal', 'true');
        pauseEl.setAttribute('aria-label', tx('ui.pause', 'Pause'));
        var b = el('div', 'cg-un-pbox');
        b.appendChild(el('div', 'cg-un-pzeichen', '❚❚'));
        b.appendChild(el('div', 'cg-un-ptitel', tx('ui.pause', 'Pause')));
        b.appendChild(el('p', null, tx('ui.pauseText', 'Deine Lehrkraft hat kurz angehalten. Schau nach vorn.')));
        pauseEl.appendChild(b);
        ['keydown', 'keyup', 'pointerdown', 'wheel'].forEach(function (ev) { pauseEl.addEventListener(ev, function (e) { e.stopPropagation(); if (ev !== 'keyup') e.preventDefault(); }, { passive: false }); });
        document.body.appendChild(pauseEl);
        try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
      } else if (!an && pauseEl) { pauseEl.remove(); pauseEl = null; }
    }

    /* Uhr: kleine Anzeige oben (in der Kopfzeile der Gruppe, wenn es sie gibt) */
    var uhrEl = null;
    function uhrZeigen() {
      var u = st && st.uhr, r = uhrRest(u, jetzt());
      if (r == null) { if (uhrEl) { uhrEl.remove(); uhrEl = null; } return; }
      if (!uhrEl) { uhrEl = el('div', 'cg-un-uhr'); uhrEl.setAttribute('role', 'timer'); uhrEl.appendChild(el('i')); uhrEl.appendChild(el('b')); }
      var ort = document.querySelector('.cg-gr-kopf') || document.body;
      if (uhrEl.parentNode !== ort) ort.appendChild(uhrEl);
      uhrEl.classList.toggle('frei', ort === document.body);
      uhrEl.classList.toggle('steht', typeof u.ende !== 'number');
      uhrEl.classList.toggle('knapp', r > 0 && r <= 60);
      uhrEl.classList.toggle('um', r === 0);
      uhrEl.querySelector('b').textContent = r === 0 ? tx('ui.zeitUm', 'Zeit ist um') : uhrText(r);
      uhrEl.setAttribute('aria-label', tx('ui.restzeit', 'Restzeit') + ' ' + uhrText(r));
      uhrEl.style.setProperty('--anteil', u.dauer ? Math.max(0, Math.min(1, r / u.dauer)) : 0);
    }

    /* Nachrichten an die eigene Gruppe (oder an alle). Kommentare zu einer Vignette stehen zusätzlich in der Schriftrolle. */
    function meine() {
      var gr = opt.gruppe();
      return ((st && st.nachrichten) || []).filter(function (n) {
        if (n.an === '*') return true;
        return !!gr && n.an === gr.id;
      });
    }
    function vignetteName(n) {
      var l = n.reich && global.ChronoGlobe && global.ChronoGlobe.vignettenListe ? global.ChronoGlobe.vignettenListe(n.reich) : [];
      var v = l[n.vignette];
      return v && v.titel ? v.titel : tx('vg.vignette', 'Vignette') + ' ' + (n.vignette + 1);
    }
    var postEl = null, postKey = '', alleOffen = false;
    function postZeigen() {
      var l = meine(), neu = l.filter(function (n) { return gelesen.indexOf(n.id) < 0; });
      var k = JSON.stringify([l, gelesen, alleOffen]);
      if (k === postKey) return; postKey = k;
      if (!l.length) { if (postEl) { postEl.remove(); postEl = null; } return; }
      if (!postEl) { postEl = el('div', 'cg-un-post'); postEl.setAttribute('aria-live', 'polite'); document.body.appendChild(postEl); }
      postEl.textContent = '';
      var zeigen = alleOffen ? l.slice().reverse() : neu.slice(-3).reverse();
      zeigen.forEach(function (n) {
        var k2 = el('article', 'cg-un-brief' + (gelesen.indexOf(n.id) < 0 ? ' neu' : ''));
        k2.appendChild(el('div', 'cg-un-bkopf', (n.vignette != null ? '💬 ' + tx('ui.kommentar', 'Kommentar deiner Lehrkraft') : '✉ ' + tx('ui.nachricht', 'Nachricht von deiner Lehrkraft'))));
        if (n.vignette != null) k2.appendChild(el('div', 'cg-un-bort', tx('ui.zu', 'zu') + ': ' + vignetteName(n)));
        k2.appendChild(el('p', null, n.text));
        var r = el('div', 'cg-un-bzeile');
        if (n.vignette != null && n.reich && global.ChronoGlobe && global.ChronoGlobe.rolleOeffnen) {
          r.appendChild(knopf(tx('ui.ansehen', 'Ansehen'), '', function () { lesen(n.id); global.ChronoGlobe.rolleOeffnen(n.reich, n.vignette); }));
        }
        if (gelesen.indexOf(n.id) < 0) r.appendChild(knopf(tx('ui.gelesen', 'Gelesen ✓'), 'prim', function () { lesen(n.id); }));
        k2.appendChild(r); postEl.appendChild(k2);
      });
      var leiste = el('div', 'cg-un-bleiste');
      leiste.appendChild(knopf(alleOffen ? tx('ui.zuklappen', 'Zuklappen') : '✉ ' + (l.length === 1 ? tx('ui.eineNachricht', '1 Nachricht') : l.length + ' ' + tx('ui.nachrichten', 'Nachrichten')), 'leise', function () { alleOffen = !alleOffen; postZeigen(); }));
      postEl.appendChild(leiste);
    }
    function lesen(id) {
      if (gelesen.indexOf(id) < 0) gelesen = gelesen.concat([id]).slice(-60);
      schreib(LS_GELESEN, gelesen); postZeigen(); melden(true);
    }
    // Kommentare in der Schriftrolle (js/vignetten.js)
    if (global.Vignetten && global.Vignetten.kommentare) global.Vignetten.kommentare(function (reich, i) {
      var gr = opt.gruppe(); if (!gr) return [];
      return meine().filter(function (n) { return n.reich === reich && n.vignette === i; });
    });

    /* Lernstand: Zeit je Vignette (nur sichtbare Seite, keine Pause), gelöste Quizfragen, Fehlversuche */
    function eigenerStand() {
      var gr = opt.gruppe(); if (!gr || !gr.reich) return null;
      if (!fort || fort.r !== gr.reich || fort.g !== gr.id) fort = { r: gr.reich, g: gr.id, v: {} };
      return fort;
    }
    function zeile(f, i) { var x = f.v[i]; if (!x) x = f.v[i] = [0, [], 0]; return x; }
    if (global.Vignetten && global.Vignetten.beobachten) global.Vignetten.beobachten(function (e) {
      var f = eigenerStand(); if (!f || e.reich !== f.r || typeof e.vignette !== 'number') return;
      var x = zeile(f, e.vignette);
      if (e.ok) { if (x[1].indexOf(e.block) < 0) x[1].push(e.block); } else x[2]++;
      schreib(LS_FORT, f); melden(true);
    });
    var sekunde = 0;
    function zaehlen() {
      var f = eigenerStand(); if (!f) return;
      var rolle = global.ChronoGlobe && global.ChronoGlobe.getState ? (global.ChronoGlobe.getState().fenster || {}).rolle : null;
      var offen = rolle && rolle.reich === f.r ? (typeof rolle.vignette === 'number' ? rolle.vignette : -1) : null;
      f.a = offen;
      if (typeof offen === 'number' && offen >= 0 && !document.hidden && !(st && st.pause)) {
        zeile(f, offen)[0]++;
        if (++sekunde % 10 === 0) schreib(LS_FORT, f);
      }
    }
    function kompakt() {
      var f = eigenerStand(); if (!f) return null;
      var v = {};
      Object.keys(f.v).forEach(function (i) { var x = f.v[i]; v[i] = [x[0], x[1].length, x[2]]; });
      var ids = meine().map(function (n) { return n.id; });
      return { r: f.r, a: typeof f.a === 'number' ? f.a : null, v: v, g: gelesen.filter(function (id) { return ids.indexOf(id) >= 0; }).slice(-40) };
    }
    function melden(bald) {
      if (sendenAus) return;
      var k = kompakt(); if (!k) return;
      var j = JSON.stringify(k);
      // Zeit allein: höchstens alle 15 s; Lösungen, Fehlversuche, Gelesen, Wechsel der Vignette: nach 5 s
      var still = j === gesendet, warte = bald ? 5000 : 15000;
      if (still || Date.now() - letzteSendung < warte) return;
      gesendet = j; letzteSendung = Date.now();
      opt.rpc('student_fortschritt', { p_code: opt.code, p_geheim: opt.geheim(), p_stand: k }).catch(function (e) {
        if (/PGRST202|Could not find the function|schema cache/i.test(String((e && e.code) || '') + ' ' + String((e && e.message) || e))) sendenAus = true;
        else gesendet = '';
      });
    }
    var letzteOffen = null;
    setInterval(function () {
      zaehlen(); uhrZeigen();
      var f = eigenerStand(), a = f ? f.a : null;
      melden(a !== letzteOffen); letzteOffen = a;
    }, 1000);

    function uebernehmen(neu, jetztServer) {
      if (neu === undefined) return;
      if (typeof jetztServer === 'number') versatz = jetztServer - Date.now();
      st = neu; aus = false;
      pauseZeigen(); uhrZeigen(); postZeigen(); rolleErneuern();
    }
    // Die offene Schriftrolle nur neu zeichnen, wenn sich ihre Kommentare ändern: Neuzeichnen setzt angefangene
    // Aufgaben (Zuordnen, Lückentext …) zurück, und die Abfrage kommt alle paar Sekunden
    var rolleKey = null;
    function rolleErneuern() {
      var k = JSON.stringify(meine().filter(function (n) { return n.vignette != null; }).map(function (n) { return [n.id, n.reich, n.vignette, n.text]; }));
      if (rolleKey === null) { rolleKey = k; return; }
      if (k === rolleKey) return;
      rolleKey = k;
      if (global.ChronoGlobe && global.ChronoGlobe.rolleNeu) global.ChronoGlobe.rolleNeu();
    }
    pauseZeigen(); uhrZeigen(); postZeigen(); rolleErneuern();
    return {
      ereignis: function (p) { uebernehmen(p.steuerung, p.jetzt); },
      uebernehmen: uebernehmen,
      gruppeGeaendert: function () { postKey = ''; postZeigen(); uhrZeigen(); rolleErneuern(); },
      verfuegbar: function () { return !aus; }
    };
  };
})(typeof window !== 'undefined' ? window : this);
