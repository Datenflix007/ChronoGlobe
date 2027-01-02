/* ChronoGlobe · Textfeld für Schülertexte (Tafelbild-Editor). Belegzeichen [n] sind feste Marken: Man kann sie löschen oder
   neu setzen, aber nicht vertippen. TextFeld(element, beiAenderung) → { setzen(text), lesen(), marke(n), fokus() } */
(function () {
  'use strict';
  window.TextFeld = function (p, melden) {
    var stelle = null;
    p.contentEditable = 'true'; p.spellcheck = true; p.setAttribute('role', 'textbox'); p.setAttribute('aria-multiline', 'true');
    function marke(n) { var s = document.createElement('sup'); s.className = 'fnz'; s.dataset.n = n; s.contentEditable = 'false'; return s; }
    function nummern() {   // angezeigt wird die Reihenfolge im Text, gespeichert bleibt die Nummer des Belegs
      var m = {}, i = 0; Array.prototype.forEach.call(p.querySelectorAll('.fnz'), function (s) { var n = s.dataset.n; if (!m[n]) m[n] = ++i; if (s.textContent !== String(m[n])) s.textContent = m[n]; s.title = 'Beleg ' + m[n]; });
    }
    function lesen() {
      var t = '';
      (function geh(k) { Array.prototype.forEach.call(k.childNodes, function (c) {
        if (c.nodeType === 3) t += c.nodeValue; else if (c.dataset && c.dataset.n) t += '[' + c.dataset.n + ']'; else if (c.nodeName === 'BR') t += ' '; else { if (c.nodeName === 'DIV' || c.nodeName === 'P') t += ' '; geh(c); } }); })(p);
      return t.replace(/[\u00a0\s]+/g, ' ').trim();
    }
    function setzen(text) {
      p.textContent = ''; stelle = null;
      String(text || '').split(/(\[\d+\])/).forEach(function (x) { var m = /^\[(\d+)\]$/.exec(x); if (m) p.appendChild(marke(m[1])); else if (x) p.appendChild(document.createTextNode(x)); });
      nummern();
    }
    function geaendert() { nummern(); melden(lesen()); }
    document.addEventListener('selectionchange', function () { var s = getSelection(); if (s.rangeCount && p.contains(s.anchorNode)) stelle = s.getRangeAt(0).cloneRange(); });
    p.addEventListener('input', geaendert);
    p.addEventListener('paste', function (ev) { ev.preventDefault(); document.execCommand('insertText', false, ev.clipboardData.getData('text/plain').replace(/\[\d+\]/g, '').replace(/\s+/g, ' ')); });
    p.addEventListener('drop', function (ev) { ev.preventDefault(); });
    p.addEventListener('beforeinput', function (ev) { if (/^(insertParagraph|insertLineBreak|format)/.test(ev.inputType)) ev.preventDefault(); });
    return { setzen: setzen, lesen: lesen, fokus: function () { p.focus(); },
      marke: function (n) {   // an der letzten Schreibstelle, sonst am Ende
        var s = marke(n), r = stelle && p.contains(stelle.startContainer) ? stelle : null;
        if (r && r.startContainer.parentElement && r.startContainer.parentElement.closest('.fnz')) r = null;
        if (r) { r.collapse(false); r.insertNode(s); } else p.appendChild(s);
        r = document.createRange(); r.setStartAfter(s); r.collapse(true); p.focus(); var g = getSelection(); g.removeAllRanges(); g.addRange(r); geaendert();
      } };
  };

  /* Wortweiser Vergleich: Gestrichenes und Neues markieren */
  window.TextVergleich = function (alt, neu) {
    var a = alt.replace(/\[\d+\]/g, '').split(/(\s+)/), b = neu.replace(/\[\d+\]/g, '').split(/(\s+)/), i, j, T = [];
    for (i = a.length; i >= 0; i--) { T[i] = []; for (j = b.length; j >= 0; j--) T[i][j] = i === a.length || j === b.length ? 0 : a[i] === b[j] ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]); }
    var p = document.createElement('p'), art = '', k = null; p.className = 'vergleich';
    function dazu(x, t) { if (x !== art || !k) { k = document.createElement(x || 'span'); p.appendChild(k); art = x; } k.textContent += t; }
    i = j = 0;
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && a[i] === b[j]) { dazu('', a[i]); i++; j++; }
      else if (j >= b.length || (i < a.length && T[i + 1][j] >= T[i][j + 1])) dazu('del', a[i++]); else dazu('ins', b[j++]);
    }
    return p;
  };
})();
