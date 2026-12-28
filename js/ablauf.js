/* ChronoGlobe · Stundenablauf für die Lehrkraft: Phasen mit durchlaufender Uhr, je Phase die Handgriffe zum Anklicken.

   - Daten: tafelbild.json → "ablauf": "ablauf.json" (Format: docs/TAFELBILD_ERSTELLEN.md, Abschnitt „Stundenablauf“).
   - Live-Session, Lehreransicht: Karte „Stundenablauf“ rechts auf dem Globus. Jeder Handgriff ruft dieselben Funktionen
     auf wie die Knöpfe im Lehrermenü (js/session.js → CGSession.moderation, js/gruppen.js → steuern). Nichts geschieht
     von allein: Die Uhr läuft durch, weiter schaltet nur die Lehrkraft.
   - Ohne Session: derselbe Ablauf im Fenster „Lehrerhinweise“ (Reiter „Stundenablauf“) und als Karte, wenn er dort
     gestartet wird. Handgriffe, die eine Session brauchen, werden dann von Hand abgehakt.
   - Nur für die Lehrkraft: Schülergeräte und das Präsentationsfenster bauen nichts auf, und nichts davon steht in
     getState (wird also nie gesendet). Der Stand der Uhr liegt nur in diesem Browser (localStorage). */
(function (global) {
  'use strict';

  /* ---------- Zeitrechnung (rein, ohne DOM: tests/ablauf.test.js) ----------
     stand: { start, halt, pausen, phase, seit, schritt: { i, seit, min }, getan: { phase: [i, …] } }
       start, halt: Zeitpunkte in ms (halt = angehalten seit, sonst null) · pausen: Summe der Unterbrechungen in ms
       seit: Laufzeit in Sekunden, bei der die Phase (oder der Schritt) begann */
  function anfaenge(phasen) { var s = 0; return phasen.map(function (p) { var a = s; s += p.minuten || 0; return a; }); }
  function gesamt(phasen) { return phasen.reduce(function (s, p) { return s + (p.minuten || 0); }, 0); }
  function laufzeit(st, jetzt) { return st && st.start ? Math.max(0, ((st.halt || jetzt) - st.start - (st.pausen || 0)) / 1000) : 0; }
  // Rest der laufenden Phase in Sekunden (negativ = überzogen)
  function phasenRest(phasen, st, jetzt) { return (phasen[st.phase].minuten || 0) * 60 - (laufzeit(st, jetzt) - (st.seit || 0)); }
  function schrittRest(st, jetzt) { return st.schritt ? st.schritt.min * 60 - (laufzeit(st, jetzt) - st.schritt.seit) : null; }
  /* Verzug gegenüber dem Plan in Sekunden: > 0 = später, < 0 = früher. Endet die laufende Phase voraussichtlich nach
     ihrem geplanten Ende? Eine schon überzogene Phase zählt bis jetzt. */
  function verzug(phasen, st, jetzt) {
    var p = phasen[st.phase], ende = Math.max((st.seit || 0) + (p.minuten || 0) * 60, laufzeit(st, jetzt));
    return ende - (anfaenge(phasen)[st.phase] + (p.minuten || 0)) * 60;
  }
  function zeitText(s) {
    var minus = s < 0; s = Math.floor(Math.abs(s));
    return (minus ? '+' : '') + Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2);
  }
  function verzugText(s) {
    var m = Math.round(Math.abs(s) / 60);
    return m < 1 ? 'im Plan' : m + ' min ' + (s > 0 ? 'hinter' : 'vor') + ' dem Plan';
  }
  var A = { anfaenge: anfaenge, gesamt: gesamt, laufzeit: laufzeit, phasenRest: phasenRest, schrittRest: schrittRest, verzug: verzug, zeitText: zeitText, verzugText: verzugText };
  if (typeof module !== 'undefined' && module.exports) { module.exports = A; return; }
  global.CGAblauf = A;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function knopf(text, cls, fn) { var b = el('button', cls || '', text); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function css() {
    if (document.getElementById('cgAblaufCss')) return;
    var l = document.createElement('link'); l.id = 'cgAblaufCss'; l.rel = 'stylesheet';
    l.href = global.cgUrl ? global.cgUrl('css/ablauf.css') : 'css/ablauf.css';
    document.head.appendChild(l);
  }
  function toast(text) {
    var t = document.getElementById('toast'); if (!t) return;
    t.textContent = text; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('show'); }, 4500);
  }

  document.addEventListener('chronoglobe:bereit', function () {
    var CG = global.CG || {}, tb = CG.tafelbild, P = global.CGPraesentation;
    if (!tb || !tb.ablauf || !tb.ordner || (P && P.aktiv) || (CG.modus === 'session' && CG.rolle !== 'lehrer')) return;
    var url = tb.ordner + tb.ablauf;
    fetch(global.cgUrl ? global.cgUrl(url) : url).then(function (r) { if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); })
      .then(function (d) { aufbauen(d, tb, CG); }, function (e) {
        console.warn(e); var p = document.getElementById('lp-ablauf'); if (p) { p.textContent = ''; p.appendChild(el('p', 'hint', 'Der Stundenablauf konnte nicht geladen werden.')); }
      });
  });

  function aufbauen(daten, tb, CG) {
    css();
    var CGL = global.ChronoGlobe, PH = daten.phasen, VON = anfaenge(PH), ALLE = gesamt(PH);
    var SITZUNG = CG.modus === 'session', LS = 'cg.ablauf.' + (SITZUNG ? CG.code : tb.id);
    // Mit Infokarten rechts ("infokarten": true) ist kaum Platz: dann öffnet erst der Knopf im Lehrermenü die Karte
    var OHNEBAND = document.documentElement.classList.contains('ohne-infoband');
    var st = lesen(), karte = null, tafel = document.getElementById('lp-ablauf'), fahrt = null, gemeldet = null;

    function leer() { return { start: null, halt: null, pausen: 0, phase: 0, seit: 0, schritt: null, getan: {}, klein: false, offen: SITZUNG && OHNEBAND }; }
    function lesen() {
      try { var s = JSON.parse(localStorage.getItem(LS) || 'null'); if (s && PH[s.phase]) return Object.assign(leer(), s); } catch (e) {}
      return leer();
    }
    function sichern() { try { localStorage.setItem(LS, JSON.stringify(st)); } catch (e) {} }
    function mod() { return (global.CGSession && CGSession.moderation) || null; }
    function lz() { return laufzeit(st, Date.now()); }

    /* ---------- Uhr und Phasen ---------- */
    function beginnen() { st = Object.assign(leer(), { start: Date.now(), offen: true, getan: st.getan, phase: st.phase }); if (!PH[st.phase].minuten) weiter(1); else { sichern(); zeigen(); } }
    function anhalten() {
      if (st.halt) { st.pausen += Date.now() - st.halt; st.halt = null; } else st.halt = Date.now();
      sichern(); zeigen();
    }
    function zuPhase(i) {
      if (i < 0 || i >= PH.length || i === st.phase) return;
      st.phase = i; st.seit = lz(); st.schritt = null; gemeldet = null; fahrtStopp(); sichern(); zeigen();
    }
    function weiter(d) { zuPhase(st.phase + d); }
    function neu() {
      if (!global.confirm('Ablauf zurücksetzen? Uhr und Häkchen beginnen von vorn. Die Session läuft weiter.')) return;
      var k = st.klein; st = leer(); st.klein = k; st.offen = true; sichern(); zeigen();
    }
    function getan(i) { return (st.getan[PH[st.phase].id] || []).indexOf(i) >= 0; }
    function haken(i, an) {
      var id = PH[st.phase].id, l = (st.getan[id] || []).filter(function (x) { return x !== i; });
      if (an) l.push(i); st.getan[id] = l; sichern(); zeigen();
    }

    /* ---------- Handgriffe ---------- */
    // Teilzustand für setState aus der Kurzform: jahr, fokus (id), reiche (Liste = genau diese, "alle") und dazu (Liste)
    function teilzustand(a) {
      var t = Object.assign({}, a.zustand || {}), r = CGL.getState().reiche, f;
      if (a.jahr != null) t.jahr = a.jahr;
      if (a.reiche || a.dazu) {
        t.reiche = {};
        if (a.reiche) Object.keys(r).forEach(function (k) { t.reiche[k] = a.reiche === 'alle' || a.reiche.indexOf(k) >= 0; });
        (a.dazu || []).forEach(function (k) { t.reiche[k] = true; });
      }
      if (typeof a.fokus === 'string') f = (tb.fokuspunkte || []).filter(function (x) { return x.id === a.fokus; })[0];
      else if (a.fokus) f = a.fokus;
      if (f) { t.kamera = { lat: f.lat, lng: f.lng, alt: f.alt == null || f.alt === 'standard' ? CGL.homeAlt() : f.alt }; t.drehen = false; }
      return t;
    }
    function fahrtStopp() { if (fahrt) { clearInterval(fahrt.t); fahrt = null; } }
    // Zeitleiste langsam ziehen; ein zweiter Klick hält an, eine eigene Bewegung am Zeitriegel ebenso
    function zeitfahrt(a) {
      if (fahrt) { fahrtStopp(); return; }
      var n = a.bis - a.von, dauer = (a.sekunden || 50) * 1000, los = Date.now(), zuletzt = a.von;
      CGL.setState({ jahr: a.von }); zuletzt = CGL.getState().jahr;
      fahrt = { t: setInterval(function () {
        if (CGL.getState().jahr !== zuletzt) { fahrtStopp(); zeigen(); return; }
        var anteil = Math.min(1, (Date.now() - los) / dauer), j = Math.round(a.von + n * anteil) || 1;
        if (j !== zuletzt) { CGL.setState({ jahr: j }); zuletzt = CGL.getState().jahr; }
        if (anteil >= 1) { fahrtStopp(); zeigen(); }
      }, 150) };
    }
    // Ausführung: true/Promise(true) = erledigt, false = noch nicht (kein Haken)
    var TUN = {
      ansicht: function (a) { var t = teilzustand(a), M = mod(); if (M && a.alle) M.fokus(t); else CGL.setState(t, { dauer: 1400 }); return true; },
      zeitfahrt: function (a) { zeitfahrt(a); return true; },
      rolle: function (a) { CGL.rolleOeffnen(a.reich, a.vignette || 0); return true; },
      hinweise: function (a) { hinweise(a.reiter); return true; },
      qr: function () { return mod().qr(); },
      rechte: function (a) { return mod().rechte(a.werte); },
      zurueckholen: function () { return mod().zurueckholen(); },
      gruppen: function () { return mod().gruppen().dashboard(); },
      gruppenwahl: function () { return mod().gruppen().wahl(); },
      auslosen: function () { return mod().gruppen().auslosen(); },
      uhr: function (a) { return mod().gruppen().uhr(a.minuten); },
      'uhr-aus': function () { return mod().gruppen().uhrAus(); },
      pause: function (a) { return mod().gruppen().pause(a.an !== false); },
      beenden: function () { return mod().beenden(); }
    };
    var OHNE = { ansicht: 1, zeitfahrt: 1, rolle: 1, hinweise: 1 };   // geht auch ohne Session
    function kann(s) { return !!(s.tun && s.tun.length) && s.tun.every(function (a) { return OHNE[a.art] || mod(); }); }
    function ausfuehren(i) {
      var s = PH[st.phase].schritte[i], phase = st.phase;
      if (s.minuten) { st.schritt = { i: i, seit: lz(), min: s.minuten }; gemeldet = null; sichern(); }
      if (!kann(s)) { haken(i, s.minuten ? true : !getan(i)); return; }
      s.tun.reduce(function (k, a) { return k.then(function (ok) { return ok === false ? false : TUN[a.art](a); }); }, Promise.resolve(true))
        .then(function (ok) { if (ok !== false && st.phase === phase) haken(i, true); else zeigen(); }, function (e) {
          console.warn(e); toast('Das hat nicht geklappt: ' + (e && e.message || e) + ' Du kannst es auch im Lehrermenü auslösen.');
        });
    }

    /* ---------- Karte auf dem Globus ---------- */
    function zeigen() { karteZeigen(); tafelZeigen(); ticken(); }
    function karteZeigen() {
      var fokus = karte && karte.contains(document.activeElement) ? document.activeElement.dataset.f : null;
      if (karte) { karte.remove(); karte = null; }
      if (!st.offen) return;
      var p = PH[st.phase], laeuft = !!st.start, letzte = st.phase === PH.length - 1;
      karte = el('aside', 'cg-ablauf' + (st.klein ? ' klein' : '')); karte.setAttribute('aria-label', 'Stundenablauf'); karte.setAttribute('data-i18n-aus', '');
      // Tasten in der Karte gelten nicht dem Globus (Leertaste, Pfeile)
      karte.addEventListener('keydown', function (e) { if (e.key !== 'Escape') e.stopPropagation(); });
      var kopf = el('div', 'cg-ab-kopf');
      kopf.appendChild(el('span', 'cg-ab-nr', laeuft || p.minuten ? VON[st.phase] + '–' + (VON[st.phase] + (p.minuten || 0)) + ' min' : 'vorher'));
      var gz = el('span', 'cg-ab-gesamt'); gz.dataset.ab = 'gesamt'; kopf.appendChild(gz);
      var kl = knopf(st.klein ? '▾' : '▴', 'cg-ab-ico', function () { st.klein = !st.klein; sichern(); zeigen(); }); kl.dataset.f = 'klein';
      kl.title = st.klein ? 'Ablauf aufklappen' : 'Ablauf zuklappen (nur Phase und Uhr)'; kl.setAttribute('aria-label', kl.title); kl.setAttribute('aria-expanded', !st.klein); kopf.appendChild(kl);
      var zu = knopf('✕', 'cg-ab-ico', function () { st.offen = false; sichern(); zeigen(); }); zu.title = 'Ausblenden. Die Uhr läuft weiter; zurück über „Stundenablauf“.'; zu.setAttribute('aria-label', 'Ablauf ausblenden'); kopf.appendChild(zu);
      karte.appendChild(kopf);
      var tz = el('div', 'cg-ab-titel'); tz.appendChild(el('h2', null, p.titel));
      if (p.minuten) { var uz = el('b', 'cg-ab-uhr'); uz.dataset.ab = 'phase'; tz.appendChild(uz); }
      karte.appendChild(tz);
      var bal = el('div', 'cg-ab-balken'); PH.forEach(function (x, i) {
        if (!x.minuten) return;
        var b = el('i', i < st.phase ? 'war' : i === st.phase ? 'ist' : ''); b.style.flexGrow = x.minuten; b.title = x.titel; if (i === st.phase) { var f = el('u'); f.dataset.ab = 'balken'; b.appendChild(f); } bal.appendChild(b);
      });
      karte.appendChild(bal);
      if (!st.klein) {
        var k = el('div', 'cg-ab-inhalt');
        if (p.form) k.appendChild(el('p', 'cg-ab-form', p.form));
        k.appendChild(schritte(p));
        if (p.kuerzen) { var kz = el('p', 'cg-ab-kuerzen', 'Zeit knapp? ' + p.kuerzen); kz.dataset.ab = 'kuerzen'; kz.hidden = true; k.appendChild(kz); }
        if (p.sagen && p.sagen.length) {
          var d = el('details', 'cg-ab-sagen'); d.open = !!st.sagen; d.addEventListener('toggle', function () { st.sagen = d.open; sichern(); });
          var sm = el('summary', null, 'Das kannst du sagen'); sm.dataset.f = 'sagen'; d.appendChild(sm);
          p.sagen.forEach(function (t) { d.appendChild(el('p', null, '„' + t + '“')); }); k.appendChild(d);
        }
        karte.appendChild(k);
      }
      var fuss = el('div', 'cg-ab-fuss'), b;
      if (!laeuft) {
        b = knopf('Stunde beginnen', 'cg-ab-prim', beginnen); b.dataset.f = 'weiter'; b.title = 'Startet die Uhr bei Minute 0'; fuss.appendChild(b);
      } else {
        b = knopf('‹', 'cg-ab-zurueck', function () { weiter(-1); }); b.disabled = st.phase === 0; b.title = 'Zur vorigen Phase'; b.setAttribute('aria-label', b.title); b.dataset.f = 'zurueck'; fuss.appendChild(b);
        b = knopf(st.halt ? '▶' : '❚❚', 'cg-ab-halt' + (st.halt ? ' an' : ''), anhalten); b.title = st.halt ? 'Ablauf-Uhr weiterlaufen lassen' : 'Ablauf-Uhr anhalten (z. B. bei einer Störung). Die Schülergeräte bleiben, wie sie sind.'; b.setAttribute('aria-label', b.title); b.dataset.f = 'halt'; fuss.appendChild(b);
        if (!letzte) { b = knopf('Weiter: ' + (PH[st.phase + 1].kurz || PH[st.phase + 1].titel), 'cg-ab-weiter', function () { weiter(1); }); b.dataset.f = 'weiter'; fuss.appendChild(b); }
        else fuss.appendChild(el('span', 'cg-ab-letzte', 'Letzte Phase'));
      }
      karte.appendChild(fuss);
      document.body.appendChild(karte);
      // Bei wenig Platz (viele Spuren in der Zeitleiste): laufenden oder nächsten Handgriff in den Blick rücken
      var inh = karte.querySelector('.cg-ab-inhalt'), ziel = karte.querySelector('.cg-ab-schritte .laeuft') || karte.querySelector('.cg-ab-schritte .dran');
      if (inh && ziel) inh.scrollTop = Math.max(0, ziel.offsetTop - inh.offsetTop - 44);
      if (fokus) { var z = karte.querySelector('[data-f="' + fokus + '"]'); if (z) z.focus({ preventScroll: true }); }
    }
    function schritte(p) {
      var l = el('ol', 'cg-ab-schritte'), dran = -1;
      p.schritte.some(function (s, i) { if (!getan(i)) { dran = i; return true; } return false; });
      p.schritte.forEach(function (s, i) {
        var mache = kann(s), fertig = getan(i), jetzt = st.schritt && st.schritt.i === i;
        var li = el('li', (fertig ? 'fertig' : i === dran ? 'dran' : '') + (jetzt ? ' laeuft' : ''));
        var h = knopf(fertig ? '✓' : '', 'cg-ab-haken', function () { haken(i, !getan(i)); }); h.dataset.f = 'h' + i;
        h.setAttribute('role', 'checkbox'); h.setAttribute('aria-checked', fertig); h.setAttribute('aria-label', 'Erledigt: ' + s.text); li.appendChild(h);
        if (mache || s.minuten) {
          var b = knopf(s.text, 'cg-ab-tun', function () { ausfuehren(i); }); b.dataset.f = 's' + i; if (s.hinweis) b.title = s.hinweis;
          if (jetzt) { var u = el('b', 'cg-ab-suhr'); u.dataset.ab = 'schritt'; b.appendChild(u); }
          else if (s.minuten) b.appendChild(el('small', null, String(s.minuten).replace('.', ',') + ' min'));
          li.appendChild(b);
        } else {
          var t = el('span', 'cg-ab-text', s.text); if (s.tun && s.tun.length) t.title = 'Geht nur in einer Live-Session'; li.appendChild(t);
        }
        l.appendChild(li);
      });
      return l;
    }

    /* ---------- Reiter „Stundenablauf“ in den Lehrerhinweisen ---------- */
    function uhrzeit(ms) { var d = new Date(ms); return d.getHours() + ':' + ('0' + d.getMinutes()).slice(-2); }
    function tafelZeigen() {
      if (!tafel) return;
      tafel.textContent = '';
      tafel.appendChild(el('h3', null, daten.titel || 'Stundenablauf'));
      tafel.appendChild(el('p', null, SITZUNG
        ? 'Die Uhr läuft durch, weiter schaltest nur du. Rechts auf dem Globus steht die laufende Phase mit ihren Handgriffen. Ein Klick löst sie aus. Schülergeräte und das Präsentationsfenster zeigen den Ablauf nicht. Spiegelst du deinen eigenen Bildschirm, klappe die Karte zu.'
        : 'Ohne Live-Session kannst du den Ablauf hier durchspielen: Ansichten, Jahre und Reiche schalten um, Handgriffe für die Tablets hakst du von Hand ab. In einer Live-Session lösen dieselben Knöpfe auch QR-Code, Rechte, Gruppenwahl und Pause aus.'));
      var z = el('div', 'cg-ab-zeile');
      if (!st.start) z.appendChild(knopf('Stunde beginnen', 'small prim', function () { beginnen(); schliessen(); }));
      else { z.appendChild(knopf(st.halt ? 'Uhr weiterlaufen lassen' : 'Uhr anhalten', 'small', anhalten)); z.appendChild(knopf('Zurücksetzen', 'small', neu)); }
      z.appendChild(knopf(st.offen ? 'Karte ausblenden' : 'Karte auf dem Globus zeigen', 'small', function () { st.offen = !st.offen; sichern(); zeigen(); if (st.offen) schliessen(); }));
      if (st.start) { var g = el('span', 'cg-ab-stand'); g.dataset.ab = 'stand'; z.appendChild(g); }
      tafel.appendChild(z);
      // Mit laufender Uhr steht statt der Minute die voraussichtliche Uhrzeit; der Verzug ist eingerechnet
      var t = el('table', 'cg-ab-plan'), kopf = el('tr'); [st.start ? 'Uhrzeit' : 'min', 'Phase', 'Handgriffe'].forEach(function (x) { kopf.appendChild(el('th', null, x)); });
      var th = el('thead'); th.appendChild(kopf); t.appendChild(th); var tk = el('tbody');
      PH.forEach(function (p, i) {
        var r = el('tr', st.start ? (i < st.phase ? 'war' : i === st.phase ? 'ist' : '') : ''); if (r.className === 'ist') r.setAttribute('aria-current', 'step');
        var zt = el('td', 'cg-ab-min', p.minuten ? VON[i] + '–' + (VON[i] + p.minuten) : 'vorher'); if (p.minuten) zt.dataset.phase = i; r.appendChild(zt);
        var ph = el('td'); ph.appendChild(st.start && p.minuten ? knopf(p.titel, 'cg-ab-sprung', function () { zuPhase(i); }) : el('b', null, p.titel)); if (p.form) ph.appendChild(el('small', null, p.form)); r.appendChild(ph);
        var hg = el('td'), ul = el('ul'); p.schritte.forEach(function (s) { ul.appendChild(el('li', null, s.text + (s.minuten ? ' (' + String(s.minuten).replace('.', ',') + ' min)' : ''))); }); hg.appendChild(ul); r.appendChild(hg);
        tk.appendChild(r);
      });
      t.appendChild(tk); var w = el('div', 'cg-ab-rahmen'); w.appendChild(t); tafel.appendChild(w);
    }
    function schliessen() { var x = document.getElementById('lmodalClose'); if (x && !document.getElementById('lmodal').hidden) x.click(); }
    function hinweise(reiter) {
      var b = document.getElementById('btnLehrer'), t = document.getElementById('lt-' + (reiter || 'ablauf')); if (t) t.click(); if (b) b.click();
    }

    /* ---------- Anzeige jede Sekunde ---------- */
    function setze(wo, name, text, klasse) {
      wo.querySelectorAll('[data-ab="' + name + '"]').forEach(function (x) { x.textContent = text; if (klasse != null) x.dataset.s = klasse; });
    }
    function ticken() {
      var jetzt = Date.now(), laeuft = !!st.start, p = PH[st.phase], r = laeuft ? phasenRest(PH, st, jetzt) : (p.minuten || 0) * 60;
      var v = laeuft ? verzug(PH, st, jetzt) : 0, art = Math.abs(v) < 30 ? 'plan' : v > 0 ? 'spaet' : 'frueh';
      if (karte) {
        setze(karte, 'gesamt', laeuft ? 'Minute ' + Math.floor(lz() / 60) + (st.halt ? ' · angehalten' : ' · ' + verzugText(v)) : ALLE + ' Minuten', st.halt ? 'halt' : art);
        setze(karte, 'phase', zeitText(r), r < 0 ? 'um' : r <= 60 && laeuft ? 'knapp' : '');
        var bk = karte.querySelector('[data-ab="balken"]'); if (bk) bk.style.width = (laeuft && p.minuten ? Math.max(0, Math.min(100, 100 * (1 - r / (p.minuten * 60)))) : 0) + '%';
        var kz = karte.querySelector('[data-ab="kuerzen"]'); if (kz) kz.hidden = !(laeuft && v >= 60);
        var sr = schrittRest(st, jetzt); if (sr != null) setze(karte, 'schritt', zeitText(sr), sr < 0 ? 'um' : sr <= 20 ? 'knapp' : '');
        if (sr != null && sr <= 0 && gemeldet !== 's' + st.schritt.i) { gemeldet = 's' + st.schritt.i; if (sr > -3) toast('Zeit um: ' + PH[st.phase].schritte[st.schritt.i].text); }
      }
      if (tafel && laeuft) {
        setze(tafel, 'stand', 'Minute ' + Math.floor(lz() / 60) + ' · ' + (st.halt ? 'angehalten' : verzugText(v)), st.halt ? 'halt' : art);
        // Beginn der Stunde als Uhrzeit, um Unterbrechungen verschoben; ab der laufenden Phase mit dem Verzug
        var null0 = st.start + (st.pausen || 0) + (st.halt ? jetzt - st.halt : 0);
        tafel.querySelectorAll('[data-phase]').forEach(function (x) {
          var i = +x.dataset.phase; if (i < st.phase) return;
          x.textContent = i === st.phase ? 'jetzt' : 'ab ' + uhrzeit(null0 + (VON[i] * 60 + v) * 1000);
        });
      }
    }
    setInterval(ticken, 1000);

    // Knopf im Lehrermenü (js/session.js legt den Platz an)
    var ort = document.getElementById('cgAblaufOrt');
    if (ort) ort.appendChild(knopf('Stundenablauf', 'small voll cg-ab-oeffnen', function () { st.offen = !st.offen; st.klein = false; sichern(); zeigen(); }));
    A.stand = function () { return JSON.parse(JSON.stringify(st)); };
    A.zuPhase = zuPhase;
    zeigen();
  }
})(typeof window !== 'undefined' ? window : this);
