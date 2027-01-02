/* Lehrkraft-Ansicht der Schülertexte (aus lehrkraft.html ausgelagert, damit die CSP keine Inline-Skripte braucht) */
(function () {
  function load(u) { return fetch(window.cgUrl ? cgUrl(u) : u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); }); }
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  Promise.all(['data/texte.json', 'data/literatur.json', 'data/land.json', 'data/handel.json', 'data/zhenghe.json', 'tafelbilder/index.json'].map(load)).then(function (r) {   // wo steht welcher Text?
    return Promise.all(r[5].tafelbilder.map(function (t) {
      return load('tafelbilder/' + t.id + '/tafelbild.json').then(function (b) {   // Texte, die nur zu diesem Tafelbild gehören
        var d = b.daten && b.daten.texte; return d ? load('tafelbilder/' + t.id + '/' + d.datei).then(function (x) { r[0].texte = r[0].texte.concat(x.texte); return b; }) : b;
      });
    })).then(function (tb) { r[5] = tb; return r; });
  }).then(function (r) {
    var T = r[0].texte, LIT = {}; r[1].titel.forEach(function (t) { LIT[t.id] = t; });
    var land = r[2].type === 'Feature' ? r[2] : { type: 'Feature', geometry: r[2].geometry || r[2] };
    var D = { land: land, handel: r[3], zhenghe: r[4] }, box = document.getElementById('texte'), nav = document.getElementById('nav');
    T.forEach(function (t) {
      var a = el('a', null, t.titel); a.href = '#' + t.id; nav.appendChild(a);
      var s = el('section', 'text'); s.id = t.id; s.style.setProperty('--c', t.farbe);
      s.appendChild(el('h2', null, t.titel));
      r[5].filter(function (b) { return (b.schuelertexte || []).indexOf(t.id) >= 0; }).slice(0, 1).forEach(function (b) {
        var w = el('p', 'herkunft', 'Tafelbild „' + b.titel + '“. '), a = el('a', null, 'Im Tafelbild bearbeiten'); a.href = 'tafelbild-editor.html?tafelbild=' + b.id + '&text=' + t.id; w.appendChild(a); s.appendChild(w);
      });
      var niv = el('div', 'niv');
      ['A', 'B', 'C'].filter(function (n) { return t.niveaus[n]; }).forEach(function (n) {
        var d = el('div'); d.appendChild(el('h3', null, 'Niveau ' + n));
        var txt = t.niveaus[n], nm = Texte.nummerieren([txt]);
        d.appendChild(el('div', 'wz', txt.replace(/\[\d+\]/g, '').split(/\s+/).filter(Boolean).length + ' Wörter'));
        var p = el('p', 'fassung'), vor = null;
        txt.split(/(\[\d+\])/).forEach(function (x) { var m = /^\[(\d+)\]$/.exec(x); if (!m) { if (x) { p.appendChild(document.createTextNode(x)); vor = null; } return; } p.appendChild(el('sup', vor ? 'fnz folgt' : 'fnz', String(nm.map[+m[1]]))); vor = m; });
        d.appendChild(p);
        var ol = el('ol'); Texte.anmerkungen(t.fussnoten, nm.order, LIT).forEach(function (x) { ol.appendChild(el('li', null, x)); }); d.appendChild(ol);
        niv.appendChild(d);
      });
      s.appendChild(niv);
      // Gemeinsame Teile (Steckbrief, Erzählung, Abbildung, Glossar …): einmal mit Niveau B darstellen
      var g = el('div');
      var nb = t.niveaus.B ? 'B' : Object.keys(t.niveaus)[0]; Texte.render(g, t, LIT, D, { niveau: nb });
      var txtB = g.querySelector('.tx-text'); if (txtB) txtB.remove();
      s.appendChild(el('div', 'tx-h', 'Gemeinsame Bausteine (Anmerkungen hier zur Fassung ' + nb + ')'));
      s.appendChild(g);
      box.appendChild(s);
    });
    var a2 = el('a', null, 'Literatur'); a2.href = '#literatur'; nav.appendChild(a2);
    var tb = document.getElementById('litbody');
    r[1].titel.slice().sort(function (a, b) { return a.verz.localeCompare(b.verz, 'de'); }).forEach(function (t) {
      var tr = el('tr'); tr.appendChild(el('td', null, t.verz)); tr.appendChild(el('td', null, t.typ)); tr.appendChild(el('td', null, t.lizenz));
      var ab = el('td', t.ablage === 'lokal' ? 'lok' : 'ok', t.ablage === 'lokal' ? 'lokal' : 'öffentlich'); tr.appendChild(ab); tb.appendChild(tr);
    });
  }).catch(function (e) { document.getElementById('texte').textContent = 'Daten konnten nicht geladen werden (bitte über einen Webserver öffnen): ' + e.message; });
})();
