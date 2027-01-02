/* ChronoGlobe · Schülertexte direkt auf der Seite bearbeiten (lehrkraft.html).
   js/lehrkraft.js meldet jede Fassung mit TextEdit.fassung(…) an. Belegzeichen sind im Text feste Marken: Man kann sie
   verschieben oder löschen, aber nicht vertippen. Entwürfe liegen nur im localStorage dieses Browsers. */
(function () {
  'use strict';
  var WORTE = { A: [80, 100], B: [130, 160], C: [180, 220] }, SPEICHER = 'cg.texte.entwurf', F = [], entwurf = {};
  try { entwurf = JSON.parse(localStorage.getItem(SPEICHER)) || {}; } catch (e) { entwurf = {}; }
  function $(s) { return document.querySelector(s); }
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function knopf(x, c, f) { var b = el('button', c, x); b.type = 'button'; b.addEventListener('click', f); return b; }
  function worte(t) { return t.replace(/\[\d+\]/g, '').split(/\s+/).filter(Boolean).length; }
  function marken(t) { return t.match(/\[\d+\]/g) || []; }
  function merken() {
    entwurf = {}; F.forEach(function (f) { if (f.neu !== f.alt) entwurf[f.schluessel] = { alt: f.alt, neu: f.neu }; });
    try { localStorage.setItem(SPEICHER, JSON.stringify(entwurf)); } catch (e) {}
    leiste();
  }
  function geaendert() { return F.filter(function (f) { return f.neu !== f.alt; }); }

  function lesen(p) {   // Absatz → Text mit [n]
    var t = '';
    (function geh(k) { Array.prototype.forEach.call(k.childNodes, function (c) {
      if (c.nodeType === 3) t += c.nodeValue; else if (c.dataset && c.dataset.n) t += '[' + c.dataset.n + ']'; else if (c.nodeName === 'BR') t += ' '; else geh(c); }); })(p);
    return t.replace(/[\u00a0\s]+/g, ' ').trim();
  }
  function schreiben(f, p, text) {
    p.textContent = '';
    text.split(/(\[\d+\])/).forEach(function (x) {
      var m = /^\[(\d+)\]$/.exec(x); if (!m) { if (x) p.appendChild(document.createTextNode(x)); return; }
      var s = el('sup', 'fnz', String(f.map[m[1]] || m[1])); s.dataset.n = m[1]; if (p.lastChild && p.lastChild.dataset) s.classList.add('folgt'); s.contentEditable = 'false'; s.title = 'Beleg ' + s.textContent + ' (Anmerkung unten)'; p.appendChild(s);
    });
  }
  function zaehler(f) {
    var n = worte(f.neu), g = WORTE[f.niveau], aus = n < g[0] || n > g[1], weg = marken(f.alt).filter(function (m) { return f.neu.indexOf(m) < 0; });
    f.wz.textContent = n + ' Wörter' + (f.offen ? ', vorgesehen ' + g[0] + ' bis ' + g[1] : '');
    f.wz.classList.toggle('achtung', !!f.offen && aus);
    f.warn.hidden = !weg.length;
    f.warn.textContent = weg.length ? 'Beleg ' + weg.map(function (m) { var n = m.slice(1, -1); return f.map[n] || n; }).join(', ') + ' fehlt jetzt im Text. Mit Strg+Z kommt er zurück.' : '';
    f.box.classList.toggle('geaendert', f.neu !== f.alt); f.zurueck.hidden = f.neu === f.alt;
  }
  function oeffnen(f) {
    f.offen = true; f.p.contentEditable = 'true'; f.p.spellcheck = true; f.p.setAttribute('role', 'textbox'); f.p.setAttribute('aria-multiline', 'true');
    f.p.setAttribute('aria-label', f.titel + ', Niveau ' + f.niveau); f.box.classList.add('offen'); f.stift.textContent = 'Fertig'; zaehler(f); f.p.focus();
  }
  function schliessen(f) {
    f.offen = false; f.p.contentEditable = 'false'; f.p.removeAttribute('role'); f.p.removeAttribute('aria-multiline'); f.p.removeAttribute('aria-label');
    f.box.classList.remove('offen'); f.stift.textContent = 'Text bearbeiten'; schreiben(f, f.p, f.neu); zaehler(f);
  }

  /* o: { id, titel, niveau, text, box, p, wz, map } */
  function fassung(o) {
    var f = o; f.alt = o.text; f.schluessel = o.id + '.' + o.niveau; f.neu = f.alt;
    var e = entwurf[f.schluessel]; if (e && e.alt === f.alt && typeof e.neu === 'string') f.neu = e.neu;
    f.warn = el('p', 'warnung'); f.warn.setAttribute('role', 'status');
    f.stift = knopf('Text bearbeiten', 'stift', function () { if (f.offen) schliessen(f); else oeffnen(f); });
    f.stift.setAttribute('aria-label', 'Text bearbeiten: ' + f.titel + ', Niveau ' + f.niveau);
    f.zurueck = knopf('Zurücksetzen', 'stift leise', function () { f.neu = f.alt; schreiben(f, f.p, f.neu); zaehler(f); merken(); });
    var k = el('div', 'text-knoepfe'); k.appendChild(f.stift); k.appendChild(f.zurueck);
    f.p.after(f.warn, k);
    f.p.addEventListener('input', function () { f.neu = lesen(f.p); zaehler(f); merken(); });
    f.p.addEventListener('paste', function (ev) { ev.preventDefault(); document.execCommand('insertText', false, ev.clipboardData.getData('text/plain').replace(/\[\d+\]/g, '').replace(/\s+/g, ' ')); });
    f.p.addEventListener('drop', function (ev) { ev.preventDefault(); });
    f.p.addEventListener('beforeinput', function (ev) { if (/^(insertParagraph|insertLineBreak|format)/.test(ev.inputType)) ev.preventDefault(); });
    f.p.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { schliessen(f); f.stift.focus(); } });
    schreiben(f, f.p, f.neu); F.push(f); zaehler(f); leiste();
  }

  function leiste() {
    var n = geaendert().length, l = $('#leiste'); l.hidden = !n;
    $('#leisteText').textContent = n === 1 ? '1 Text geändert' : n + ' Texte geändert';
  }

  /* Wortweiser Vergleich: Gestrichenes und Neues markieren */
  function vergleich(alt, neu) {
    var a = alt.split(/(\s+)/), b = neu.split(/(\s+)/), i, j, T = [];
    for (i = a.length; i >= 0; i--) { T[i] = []; for (j = b.length; j >= 0; j--) T[i][j] = i === a.length || j === b.length ? 0 : a[i] === b[j] ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]); }
    var p = el('p', 'vergleich'), art = '', k = null;
    function dazu(x, t) { if (x !== art || !k) { k = el(x || 'span'); p.appendChild(k); art = x; } k.textContent += t; }
    i = j = 0;
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && a[i] === b[j]) { dazu('', a[i]); i++; j++; }
      else if (j >= b.length || (i < a.length && T[i + 1][j] >= T[i][j + 1])) dazu('del', a[i++]); else dazu('ins', b[j++]);
    }
    return p;
  }

  function beitrag() {
    var L = geaendert(), titel = L.map(function (f) { return f.titel; }).filter(function (t, i, l) { return l.indexOf(t) === i; });
    var sprache = $('#eArtSprache').checked, warum = $('#eWarum').value.trim(), beleg = $('#eBeleg').value.trim();
    return { format: 'chronoglobe-beitrag/1', art: 'aenderung',
      titel: 'Schülertext ' + titel.map(function (t) { return '„' + t + '“'; }).join(', ') + (L.length === 1 ? ', Niveau ' + L[0].niveau : ''),
      begruendung: warum, belege: !sprache && beleg ? [{ zitat: beleg }] : [],
      ziel: { bereich: 'text', datei: 'data/texte.json', id: L.length ? L[0].id : '', name: titel.join(', ') },
      vorschlag: { text: 'Neuer Wortlaut für ' + L.map(function (f) { return f.titel + ' (Niveau ' + f.niveau + ')'; }).join(', '), sprachlich: sprache || undefined,
        texte: L.map(function (f) { return { text: f.id, niveau: f.niveau, alt: f.alt, neu: f.neu }; }) } };
  }
  function fehlt(b) {
    if (!b.vorschlag.sprachlich && b.belege.length === 0 || (b.belege[0] && b.belege[0].zitat.length < 5)) return ['Bitte nenne einen Beleg, etwa Buch und Seite.', '#eBeleg'];
    if (b.begruendung.length < 20) return ['Bitte schreibe in einem Satz, was besser wird.', '#eWarum'];
    var f = Themen.beitragPruefen(b); return f.length ? [f.join(' '), '#eWarum'] : null;
  }
  function belegFeld() { $('#eBelegFeld').hidden = $('#eArtSprache').checked; }
  function verdrahten() {
    var d = $('#einreichen'), senden = $('#eSenden'), fehler = $('#eFehler'), schon = false;
    $('#leisteWeiter').addEventListener('click', function () {
      F.forEach(function (f) { if (f.offen) schliessen(f); });
      var box = $('#eVergleich'); box.textContent = '';
      geaendert().forEach(function (f) { box.appendChild(el('h3', null, f.titel + ', Niveau ' + f.niveau)); box.appendChild(vergleich(f.alt.replace(/\[\d+\]/g, ''), f.neu.replace(/\[\d+\]/g, ''))); if (!f.warn.hidden) box.appendChild(el('p', 'warnung', f.warn.textContent.split('.')[0] + '.')); });
      $('#eForm').hidden = false; $('#eDanke').hidden = true; fehler.hidden = true; senden.disabled = false;
      $('#eWeg').textContent = Einreichen.aktiv() ? 'Dein Vorschlag wird öffentlich sichtbar. Schreibe deshalb keine Namen oder andere persönliche Angaben hinein. Du brauchst kein Konto.'
        : 'Das Einreichen läuft zurzeit über GitHub und braucht dort ein kostenloses Konto. Dein Vorschlag wird öffentlich sichtbar, schreibe deshalb keine persönlichen Angaben hinein.';
      belegFeld(); d.showModal();
    });
    $('#leisteWeg').addEventListener('click', function () {
      if (!confirm('Alle deine Änderungen an den Texten verwerfen?')) return;
      F.forEach(function (f) { f.neu = f.alt; schliessen(f); }); merken();
    });
    Array.prototype.forEach.call(d.querySelectorAll('[data-zu]'), function (b) { b.addEventListener('click', function () { d.close(); }); });
    Array.prototype.forEach.call(d.querySelectorAll('[name=eArt]'), function (r) { r.addEventListener('change', belegFeld); });
    $('#eForm').addEventListener('submit', function (ev) {
      ev.preventDefault(); if (schon) return;
      var b = JSON.parse(JSON.stringify(beitrag())), x = fehlt(b);
      fehler.hidden = !x; if (x) { fehler.textContent = x[0]; $(x[1]).focus(); return; }
      if (!Einreichen.aktiv()) {
        var u = Einreichen.github(b);
        if (!u) Einreichen.laden(b);
        window.open(u || Einreichen.hochladen(), '_blank', 'noopener');
        fehler.hidden = false; fehler.textContent = u ? 'GitHub ist in einem neuen Tab offen. Klicke dort auf „Propose new file“ und dann auf „Create pull request“.' : 'Dein Vorschlag wurde als Datei gespeichert. Ziehe sie in den neuen GitHub-Tab und bestätige dort.';
        return;
      }
      schon = true; senden.disabled = true; senden.textContent = 'Wird gesendet …';
      Einreichen.senden(b, $('#eFalle').value).then(function (nr) {
        // Die gesendeten Entwürfe sind erledigt; die Seite zeigt wieder die geltende Fassung
        F.forEach(function (f) { f.neu = f.alt; schliessen(f); }); merken();
        $('#eForm').reset(); $('#eForm').hidden = true; var dk = $('#eDanke'); dk.hidden = false; Einreichen.bestaetigen($('#eStand'), nr); dk.querySelector('button').focus();
      }, function (e) { fehler.hidden = false; fehler.textContent = e.message; })
        .then(function () { schon = false; senden.disabled = false; senden.textContent = 'Vorschlag einreichen'; });
    });
    addEventListener('beforeprint', function () { F.forEach(function (f) { if (f.offen) schliessen(f); }); });
  }
  verdrahten();
  window.TextEdit = { fassung: fassung };
})();
