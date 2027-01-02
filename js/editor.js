/* ChronoGlobe · Editor (editor.html): Ansichten der Seite, Änderungen an allen Beständen, Reiche über die Zeit, neue Themenebenen, KI.
   Tafelbilder bearbeitet js/tafelbild-editor.js auf derselben Seite; was es alles zu ändern gibt, steht in js/bestand.js.
   Ergebnis ist ein Beitrag im Format von js/themen.js (docs/EDITOR.md). Er wird im Browser als Entwurf gemerkt
   (localStorage 'cg.editor.entwurf') und über js/einreichen.js eingereicht. Der Editor sendet nichts an eine KI. */
(function () {
  'use strict';
  var SPEICHER = 'cg.editor.entwurf', W = 960, H = 480;
  var SYMBOL = { punkt: '●', linie: '╱', flaeche: '▰' };
  var D = {}, E = null, AKT = -1, REF = null, LISTE = {};
  var G = { reiche: null, reich: null, jahr: null, wahl: null, teil: 0 };   // Reiche über die Zeit
  var UI = { zeichnen: true, jahr: null, suche: '', sort: 'liste', zSuche: '', ansicht: 'start', dateiZweck: null, kiErgebnis: null };
  var HIST = { stapel: [], pos: -1, timer: null, still: false };

  function $(s) { return document.querySelector(s); }
  function $$(s) { return Array.prototype.slice.call(document.querySelectorAll(s)); }
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function json(u) { return fetch(window.cgUrl ? cgUrl(u) : u).then(function (r) { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); }); }
  function jahr(y) { return y == null ? '…' : Themen.jahrText(y); }
  function zahlOderNull(v) { if (v === '' || v == null) return null; var n = Number(v); return isFinite(n) ? Math.round(n) : null; }
  function r3(x) { return Math.round(x * 1000) / 1000; }
  function toast(t, lang) {
    var x = $('#toast'); x.textContent = t; x.classList.add('zeigen');
    clearTimeout(toast.t); toast.t = setTimeout(function () { x.classList.remove('zeigen'); }, lang ? 6500 : 3200);
  }
  function herunterladen(name, inhalt, typ) {
    var a = el('a'); a.href = URL.createObjectURL(new Blob([inhalt], { type: typ })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function kopieren(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (ok, nein) {   // Rückfall für http:// im Schulnetz
      var t = el('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select();
      try { document.execCommand('copy') ? ok() : nein(); } catch (e) { nein(e); } t.remove();
    });
  }

  /* ---------- Entwurf ---------- */
  function leer() {
    return { format: 'chronoglobe-beitrag/1', art: null, titel: '', begruendung: '', belege: [{ zitat: '', url: '' }],
      ebene: { format: 'chronoglobe-ebene/1', id: '', name: '', farbe: '#e0b040', beschreibung: '', hinweis: '', quellen: [{ zitat: '', url: '', lizenz: '' }], objekte: [] },
      ziel: { bereich: 'reich-gebiet', datei: '', id: '', name: '' },
      vorschlag: { text: '', felder: {}, geometrie: null, gebiete: [] }, _ki: null, _g: -1 };
  }
  function objektNormal(o) {
    return { id: o.id || '', typ: SYMBOL[o.typ] ? o.typ : 'punkt', name: o.name || '', von: o.von == null ? null : o.von, bis: o.bis == null ? null : o.bis,
      beschreibung: o.beschreibung || '', beleg: o.beleg || '', url: o.url || '', link: o.link || '', unsicher: !!o.unsicher,
      koordinaten: o.typ === 'punkt' ? (Array.isArray(o.koordinaten) && typeof o.koordinaten[0] === 'number' ? [o.koordinaten] : (o.koordinaten || []).slice(0, 1)) : (o.koordinaten || []) };
  }
  function normalisieren(x) {   // alte oder fremde Entwürfe auf die aktuelle Form bringen
    var l = leer();
    x = Object.assign(l, x || {});
    x.ebene = Object.assign(leer().ebene, x.ebene || {});
    x.ebene.objekte = (x.ebene.objekte || []).map(objektNormal);
    if (!x.ebene.quellen || !x.ebene.quellen.length) x.ebene.quellen = [{ zitat: '', url: '', lizenz: '' }];
    x.ebene.quellen = x.ebene.quellen.map(function (q) { return { zitat: q.zitat || '', url: q.url || '', lizenz: q.lizenz || '' }; });
    if (!x.belege || !x.belege.length) x.belege = [{ zitat: '', url: '' }];
    x.belege = x.belege.map(function (q) { return { zitat: q.zitat || '', url: q.url || '' }; });
    x.ziel = Object.assign(leer().ziel, x.ziel || {});
    x.vorschlag = Object.assign({ text: '', felder: {}, geometrie: null, gebiete: [] }, x.vorschlag || {});
    x.vorschlag.gebiete = (x.vorschlag.gebiete || []).map(function (g) { var y = Object.assign({ typ: 'flaeche', beleg: '' }, g); y.koordinaten = g.koordinaten || g.ring || []; delete y.ring; return y; });
    if (x._g == null) x._g = -1;
    if (!x.vorschlag.felder) x.vorschlag.felder = {};
    var g = x.vorschlag.geometrie;
    if (g && g.typ === 'punkt' && Array.isArray(g.koordinaten) && typeof g.koordinaten[0] === 'number') g.koordinaten = [g.koordinaten];
    return x;
  }
  function laden() { try { var x = JSON.parse(localStorage.getItem(SPEICHER) || 'null'); if (x && x.format === 'chronoglobe-beitrag/1') return normalisieren(x); } catch (e) {} return leer(); }
  function speichern() { try { localStorage.setItem(SPEICHER, JSON.stringify(E)); } catch (e) {} }

  /* Der Beitrag, wie er eingereicht wird: leere Felder und der jeweils andere Teil fallen weg */
  function beitrag() {
    var b = { format: E.format, art: E.art, titel: E.titel.trim(), begruendung: E.begruendung.trim(),
      belege: E.belege.filter(function (q) { return q.zitat.trim(); }).map(function (q) { var o = { zitat: q.zitat.trim() }; if (q.url.trim()) o.url = q.url.trim(); return o; }) };
    if (E.art === 'neue-ebene') {
      var e = E.ebene, x = { format: e.format, id: e.id, name: e.name.trim(), farbe: e.farbe, beschreibung: e.beschreibung.trim() };
      if (e.hinweis.trim()) x.hinweis = e.hinweis.trim();
      x.quellen = e.quellen.filter(function (q) { return q.zitat.trim(); }).map(function (q) {
        var o = { zitat: q.zitat.trim() }; if (q.url.trim()) o.url = q.url.trim(); if (q.lizenz.trim()) o.lizenz = q.lizenz.trim(); return o; });
      x.objekte = e.objekte.map(function (o) {
        var y = { id: o.id, typ: o.typ, name: o.name.trim(), von: o.von };
        if (o.bis != null) y.bis = o.bis;
        if (o.beschreibung && o.beschreibung.trim()) y.beschreibung = o.beschreibung.trim();
        if (o.beleg && o.beleg.trim()) y.beleg = o.beleg.trim();
        if (o.url && /^https:\/\//.test(o.url.trim())) { y.url = o.url.trim(); if (o.link && o.link.trim()) y.link = o.link.trim(); }   // z. B. aus ort-und-zeit.html
        if (o.unsicher) y.unsicher = true;
        y.koordinaten = o.typ === 'punkt' ? (o.koordinaten[0] || null) : o.koordinaten;
        return y;
      });
      b.ebene = x;
    } else if (E.art === 'aenderung') {
      b.ziel = E.ziel;
      var v = { text: E.vorschlag.text.trim() }, f = {}, L = istZeit() ? E.vorschlag.gebiete : [];
      if (!b.titel && E.ziel.name) b.titel = istZeit() ? E.ziel.name + ': Gebiete und Grenzen' : Themen.BEREICHE[E.ziel.bereich] + ': ' + E.ziel.name;
      if (L.length) {
        v.gebiete = L.map(function (g) { var y = { aktion: g.aktion }; ['id', 'datei'].forEach(function (k) { if (g[k] != null) y[k] = g[k]; }); y.name = (g.name || '').trim(); y.von = g.von; y.bis = g.bis;
          if (g.bisher) y.bisher = g.bisher; if (g.aktion === 'grenze' && g.teil != null) y.teil = g.teil; if (g.aktion === 'grenze' || g.aktion === 'neu') y.ring = g.koordinaten; if ((g.beleg || '').trim()) y.beleg = g.beleg.trim(); return y; });
        if (!v.text) v.text = L.map(function (g) { return Themen.AKTIONEN[g.aktion] + ': ' + (g.name || 'ohne Namen'); }).join('; ').slice(0, 900);
        if (!b.belege.length) L.forEach(function (g) { var q = (g.beleg || '').trim(); if (q.length >= 5 && !b.belege.some(function (x) { return x.zitat === q; })) b.belege.push({ zitat: q }); });
      }
      ['name', 'von', 'bis'].forEach(function (k) { var w = E.vorschlag.felder[k]; if (w != null && w !== '') f[k] = w; });
      if (Object.keys(f).length) v.felder = f;
      var g = E.vorschlag.geometrie;
      if (g && g.typ && g.koordinaten.length) v.geometrie = { typ: g.typ, koordinaten: g.typ === 'punkt' ? g.koordinaten[0] : g.koordinaten };
      b.vorschlag = v;
    }
    return b;
  }

  /* ---------- Verlauf (Rückgängig / Wiederholen) ---------- */
  function schnappschuss() { return JSON.stringify({ E: E, AKT: AKT }); }
  function verlaufJetzt() {
    clearTimeout(HIST.timer); HIST.timer = null;
    var s = schnappschuss(); if (HIST.stapel[HIST.pos] === s) return;
    HIST.stapel = HIST.stapel.slice(0, HIST.pos + 1); HIST.stapel.push(s);
    if (HIST.stapel.length > 150) HIST.stapel.shift();
    HIST.pos = HIST.stapel.length - 1; undoKnoepfe();
  }
  function verlaufMerken() { if (HIST.still) return; clearTimeout(HIST.timer); HIST.timer = setTimeout(verlaufJetzt, 350); }
  function verlaufGehe(d) {
    if (HIST.timer) verlaufJetzt();
    var p = HIST.pos + d; if (p < 0 || p >= HIST.stapel.length) return;
    HIST.pos = p; var s = JSON.parse(HIST.stapel[p]);
    HIST.still = true; E = s.E; AKT = s.AKT; speichern(); formularFuellen(true); artSetzen(E.art); HIST.still = false;
    undoKnoepfe(); toast(d < 0 ? 'Rückgängig' : 'Wiederholt');
  }
  function undoKnoepfe() { $('#btnUndo').disabled = HIST.pos <= 0; $('#btnRedo').disabled = HIST.pos >= HIST.stapel.length - 1; }

  /* ---------- Bestand für „Änderung“ (js/bestand.js): wird beim Öffnen eines Bereichs geladen ---------- */
  function auswahl(bereich) { return LISTE[bereich] || []; }
  function bestandLaden(bereich) {
    if (bereich === 'reich-gebiet') return reicheLaden();
    return LISTE[bereich] ? Promise.resolve() : Bestand.laden(bereich).then(function (L) { LISTE[bereich] = L; });
  }
  function reicheLaden() { return G.reiche ? Promise.resolve() : Bestand.reiche().then(function (R) { G.reiche = R; }); }
  function ladefehler(e) { console.error(e); toast('Die Daten konnten nicht geladen werden. Prüfe die Verbindung und versuche es noch einmal.', true); }

  function zielAnzeigen(fokus) {
    var b = E.ziel.bereich, sel = $('#zObjekt'), such = UI.zSuche.toLowerCase(), zt = b === 'reich-gebiet';
    $('#zBereich').value = b; $('#teilZeit').hidden = !zt; $('#vWerte').hidden = $('#vGeo').hidden = zt; $('#zeitZeile').hidden = $('#zeitHinweis').hidden = zt; $('#arbeit').classList.toggle('zeit', zt);
    $('#vTextName').textContent = zt ? 'Anmerkung (optional)' : b === 'sonstiges' ? 'Was möchtest du ändern oder ergänzen?' : 'Was ist falsch, was soll stattdessen gelten?';
    if (!zt && !LISTE[b]) {
      sel.innerHTML = ''; sel.appendChild(el('option', null, 'Wird geladen …')); $('#zObjektFeld').hidden = b === 'sonstiges'; $('#zAktuell').hidden = true;
      bestandLaden(b).then(function () { if (E.ziel.bereich === b) zielAnzeigen(fokus); }, ladefehler); return;
    }
    if (zt) { $('#zObjektFeld').hidden = $('#zAktuell').hidden = true; $('#zTextHinweis').hidden = true; REF = null; zeitAnzeigen(fokus); return; }
    var L = auswahl(b);
    $('#zObjektFeld').hidden = b === 'sonstiges'; $('#zTextHinweis').hidden = b !== 'text';
    sel.innerHTML = '';
    var gefiltert = L.filter(function (x) { return !such || (x.text + ' ' + (x.gruppe || '')).toLowerCase().indexOf(such) >= 0 || x.wert === E.ziel.id; });
    if (!gefiltert.length) sel.appendChild(el('option', null, 'Nichts gefunden')).disabled = true;
    var gruppen = {}, mehr = gefiltert.length - 400;
    if (mehr > 0) gefiltert = gefiltert.filter(function (x, i) { return i < 400 || x.wert === E.ziel.id; });
    gefiltert.forEach(function (x) {
      var o = el('option', null, x.text); o.value = x.wert;
      if (x.gruppe) { if (!gruppen[x.gruppe]) { gruppen[x.gruppe] = el('optgroup'); gruppen[x.gruppe].label = x.gruppe; sel.appendChild(gruppen[x.gruppe]); } gruppen[x.gruppe].appendChild(o); }
      else sel.appendChild(o);
    });
    if (mehr > 0) sel.appendChild(el('option', null, '… ' + mehr + ' weitere, bitte oben suchen')).disabled = true;
    sel.value = E.ziel.id || '';
    var akt = L.filter(function (x) { return x.wert === E.ziel.id; })[0];
    REF = akt && akt.geo ? akt.geo : null;
    var box = $('#zAktuell'); box.innerHTML = ''; box.hidden = !akt;
    if (akt) {
      box.appendChild(el('h3', null, 'Bisher: ' + akt.text));
      var dl = el('dl');
      ['name', 'titel', 'label', 'von', 'bis', 'jahr', 'note', 'hinweis', 'beschreibung', 'quelle', 'belegt', 'kurz'].forEach(function (k) {
        var w = akt.roh[k]; if (w == null || w === '') return;
        dl.appendChild(el('dt', null, k)); dl.appendChild(el('dd', null, typeof w === 'number' && /von|bis|jahr/.test(k) ? jahr(w) + ' (' + w + ')' : String(w)));
      });
      box.appendChild(dl);
      var det = el('details'); det.appendChild(el('summary', null, 'Alle Felder'));
      det.appendChild(el('pre', null, JSON.stringify(akt.roh, function (k, v) { return /^(pfad|pfade|kaemme|teile|rand|route|p|koordinaten)$/.test(k) && v ? '[' + (v.length || 0) + ' Punkte oder Teile]' : v; }, 2)));
      box.appendChild(det);
      $('#vName').placeholder = akt.roh.name || akt.roh.titel || '';
    }
    $('#vGeoAlt').hidden = !REF;
    karteZeichnen(fokus);
  }

  /* ---------- Neue Ebene: Objekte ---------- */
  function eindeutig(basis, ausser) {
    var id = Themen.slug(basis).slice(0, 50) || 'objekt', n = 1, x = id;
    while (E.ebene.objekte.some(function (o, i) { return i !== ausser && o.id === x; })) x = id + '-' + (++n);
    return x.length < 2 ? x + '-1' : x;
  }
  function objektNeu(typ) {
    E.ebene.objekte.push(objektNormal({ id: eindeutig('objekt-' + (E.ebene.objekte.length + 1)), typ: typ }));
    AKT = E.ebene.objekte.length - 1; UI.suche = ''; $('#oSuche').value = '';
    zeichnenSetzen(true); objekteAnzeigen(); $('#oName').focus(); aenderung();
  }
  function objekteAnhaengen(liste) {
    var erster = E.ebene.objekte.length;
    liste.forEach(function (o) { var x = objektNormal(o); E.ebene.objekte.push(x); x.id = eindeutig(x.id || x.name || 'objekt', E.ebene.objekte.length - 1); });
    AKT = liste.length ? erster : AKT;
    objekteAnzeigen(); aenderung(); fitAlle();
  }
  var GEO_HINWEIS = { punkt: 'Klick auf die Karte setzt den Ort – oder Breite/Länge eingeben. Den Punkt kannst du danach ziehen.',
    linie: 'Nacheinander die Punkte der Linie anklicken. Punkte ziehen verschiebt sie, Rechtsklick löscht einen Punkt.',
    flaeche: 'Die Eckpunkte der Fläche anklicken; sie wird automatisch geschlossen. Punkte ziehen verschiebt sie.' };
  function objektProbleme(o) {
    var p = [];
    if (!o.name.trim()) p.push('Name');
    if (o.von == null) p.push('Jahr');
    if (o.typ === 'punkt' ? !o.koordinaten.length : o.koordinaten.length < (o.typ === 'flaeche' ? 3 : 2)) p.push('Geometrie');
    return p;
  }
  function reihenfolge() {
    var idx = E.ebene.objekte.map(function (_, i) { return i; }), s = UI.suche.toLowerCase();
    if (s) idx = idx.filter(function (i) { var o = E.ebene.objekte[i]; return (o.name + ' ' + o.beschreibung).toLowerCase().indexOf(s) >= 0; });
    if (UI.sort === 'zeit') idx.sort(function (a, b) { var x = E.ebene.objekte[a].von, y = E.ebene.objekte[b].von; return (x == null ? 1e9 : x) - (y == null ? 1e9 : y); });
    if (UI.sort === 'name') idx.sort(function (a, b) { return E.ebene.objekte[a].name.localeCompare(E.ebene.objekte[b].name, 'de'); });
    return idx;
  }
  function objekteAnzeigen() { objektListe(); objektFormular(); }
  function objektListe() {
    var box = $('#oListe'); box.innerHTML = '';
    var n = E.ebene.objekte.length, idx = reihenfolge();
    $('#oAnzahl').textContent = n ? '(' + (idx.length < n ? idx.length + ' von ' : '') + n + ')' : '';
    $('#oFilter').hidden = n < 6;
    if (!n) box.appendChild(el('p', 'leer', 'Noch keine Objekte. Lege einen Ort, eine Linie oder eine Fläche an – oder importiere eine Datei.'));
    idx.forEach(function (i) {
      var o = E.ebene.objekte[i], prob = objektProbleme(o);
      var b = el('button', 'objekt' + (i === AKT ? ' aktiv' : '') + (prob.length ? ' unfertig' : '')); b.type = 'button';
      b.style.setProperty('--c', E.ebene.farbe);
      b.appendChild(el('i', 'sym', SYMBOL[o.typ]));
      var t = el('span', 'text'); t.appendChild(el('b', null, o.name || '(ohne Namen)'));
      t.appendChild(el('small', null, (o.von != null ? Themen.zeitText(o) : 'Jahr fehlt') + ' · ' + o.koordinaten.length + ' Pkt.' + (o.unsicher ? ' · unsicher' : '')));
      b.appendChild(t);
      if (prob.length) { var w = el('em', 'fehlt', prob.join(', ') + ' fehlt'); b.appendChild(w); }
      b.addEventListener('click', function () { AKT = i; objekteAnzeigen(); karteZeichnen(); verlaufMerken(); });
      box.appendChild(b);
    });
    var o = E.ebene.objekte[AKT];
    $('#kTitel').textContent = o ? (SYMBOL[o.typ] + ' ' + (o.name || 'Objekt')) : 'Karte';
  }
  function objektFormular() {
    var o = E.ebene.objekte[AKT];
    $('#oForm').hidden = !o;
    if (!o) return;
    $('#oName').value = o.name; $('#oTyp').value = o.typ; $('#oVon').value = o.von == null ? '' : o.von; $('#oBis').value = o.bis == null ? '' : o.bis;
    $('#oBeschreibung').value = o.beschreibung || ''; $('#oBeleg').value = o.beleg || ''; $('#oUnsicher').checked = !!o.unsicher;
    $('#oPunkt').hidden = o.typ !== 'punkt';
    var p = o.koordinaten[0]; $('#oLat').value = o.typ === 'punkt' && p ? p[1] : ''; $('#oLng').value = o.typ === 'punkt' && p ? p[0] : '';
    $('#oGeoHinweis').textContent = GEO_HINWEIS[o.typ];
    jahrTexte();
  }
  function jahrTexte() {
    [['#oVon', '#oVonTxt'], ['#oBis', '#oBisTxt'], ['#vVon', '#vVonTxt'], ['#vBis', '#vBisTxt']].forEach(function (p) {
      var v = zahlOderNull($(p[0]).value); $(p[1]).textContent = v == null ? '' : '= ' + jahr(v);
    });
  }

  /* Listen mit Zitat/URL(/Lizenz) – Quellen der Ebene und Belege des Beitrags */
  function listeAnzeigen(box, L, felder) {
    box.innerHTML = '';
    L.forEach(function (q, i) {
      var z = el('div', 'listenzeile');
      felder.forEach(function (f) {
        var inp = el('input'); inp.type = 'text'; inp.placeholder = f[1]; inp.value = q[f[0]] || ''; inp.setAttribute('aria-label', f[1]);
        if (f[0] === 'zitat') inp.className = 'breit';
        inp.addEventListener('input', function () { q[f[0]] = inp.value; aenderung(); });
        z.appendChild(inp);
      });
      var x = el('button', 'weg', '×'); x.type = 'button'; x.title = 'Entfernen'; x.setAttribute('aria-label', 'Eintrag entfernen');
      x.addEventListener('click', function () { L.splice(i, 1); if (!L.length) L.push(felder.reduce(function (o, f) { o[f[0]] = ''; return o; }, {})); listeAnzeigen(box, L, felder); aenderung(); });
      z.appendChild(x); box.appendChild(z);
    });
  }
  var QF = [['zitat', 'Zitat, z. B. Lehner, Mark: The Complete Pyramids. London 1997'], ['url', 'Link (optional)'], ['lizenz', 'Lizenz bei Datensätzen (optional)']];
  var BF = [['zitat', 'Beleg: Autor, Titel, Jahr, Seite'], ['url', 'Link (optional)']];

  /* ---------- Karte (d3, Plattkarte mit Zoom, Zeichnen, Ziehen) ---------- */
  var K = { svg: null, g: null, proj: null, pfad: null, k: 1 };
  function karteEinrichten() {
    var svg = d3.select('#karte');
    svg.attr('viewBox', '0 0 ' + W + ' ' + H);
    K.proj = d3.geoEquirectangular().fitSize([W, H], { type: 'Sphere' });
    K.pfad = d3.geoPath(K.proj);
    K.svg = svg; K.g = svg.append('g');
    K.g.append('path').attr('class', 'meer').attr('d', K.pfad({ type: 'Sphere' }));
    K.g.append('path').attr('class', 'netz').attr('d', K.pfad(d3.geoGraticule10()));
    K.g.append('path').attr('class', 'land').attr('d', K.pfad(D.land.type === 'Feature' ? D.land : { type: 'Feature', geometry: D.land.geometry || D.land }));
    K.reiche = K.g.append('g').attr('class', 'reiche'); K.ref = K.g.append('g'); K.obj = K.g.append('g'); K.lbl = K.g.append('g').attr('class', 'beschriftung');
    K.zoom = d3.zoom().scaleExtent([1, 80]).translateExtent([[0, 0], [W, H]]).clickDistance(5)
      .on('zoom', function (ev) { K.k = ev.transform.k; K.g.attr('transform', ev.transform); massstab(); });
    svg.call(K.zoom).on('dblclick.zoom', null);
    svg.on('click', function (ev) {
      if (!UI.zeichnen) return;
      var ll = lngLat(ev); if (ll) punktSetzen(ll);
    });
    svg.on('mousemove', function (ev) { var ll = lngLat(ev); $('#kKoord').textContent = ll ? ll[1].toFixed(2) + '° ' + (ll[1] >= 0 ? 'N' : 'S') + ' · ' + Math.abs(ll[0]).toFixed(2) + '° ' + (ll[0] >= 0 ? 'O' : 'W') : ''; });
    svg.on('mouseleave', function () { $('#kKoord').textContent = ''; });
  }
  function lngLat(ev) {
    var t = d3.zoomTransform(K.svg.node()), p = d3.pointer(ev, K.svg.node()), ll = K.proj.invert(t.invert(p));
    return ll && isFinite(ll[0]) ? [r3(ll[0]), r3(ll[1])] : null;
  }
  function massstab() {
    var k = K.k;
    K.svg.selectAll('circle[data-r]').attr('r', function () { return this.getAttribute('data-r') / k; });
    K.lbl.selectAll('text').attr('font-size', 11 / k).attr('dx', 7 / k).attr('dy', 3.5 / k).attr('stroke-width', 3 / k);
    K.lbl.classed('aus', k < 2.5 && E.ebene.objekte.length > 25);
  }
  function aktiveGeometrie() {
    if (istZeit()) { var a = gAkt(); return a && (a.aktion === 'grenze' || a.aktion === 'neu') ? a : null; }
    if (E.art === 'neue-ebene') return E.ebene.objekte[AKT] || null;
    if (E.art === 'aenderung' && E.vorschlag.geometrie && E.vorschlag.geometrie.typ) return E.vorschlag.geometrie;
    return null;
  }
  function punktSetzen(ll) {
    var g = aktiveGeometrie();
    if (!g && istZeit()) { toast('Klicke zuerst ein Gebiet an oder wähle „Fehlendes Gebiet einzeichnen“.'); return; }
    if (!g) { toast(E.art === 'aenderung' ? 'Zum Zeichnen zuerst den Typ der neuen Geometrie wählen.' : 'Zuerst ein Objekt anlegen: + Ort, + Linie oder + Fläche.'); return; }
    if (g.typ === 'punkt') g.koordinaten = [ll];
    else if ((g.aktion === 'grenze' || g.bearbeitet) && g.koordinaten.length > 1) g.koordinaten.splice(naechsteKante(g.koordinaten, ll, g.typ === 'flaeche'), 0, ll);   // bestehende Form: Punkt in die nächste Kante
    else g.koordinaten.push(ll);
    if (E.art === 'neue-ebene') objekteAnzeigen();
    aenderung();
  }
  function geoFeature(typ, k) {
    if (typ === 'punkt') return { type: 'Point', coordinates: k[0] || k };
    if (typ === 'linie') return { type: 'LineString', coordinates: k };
    // d3 rechnet auf der Kugel: ein Ring in der „falschen“ Richtung meint alles außer dem Gebiet. Dann umdrehen.
    var r = k.concat([k[0]]), poly = { type: 'Polygon', coordinates: [r] };
    if (d3.geoArea(poly) > 2 * Math.PI) poly.coordinates = [r.slice().reverse()];
    return poly;
  }
  /* Stelle, an der ein neuer Punkt die nächstgelegene Kante teilt */
  function naechsteKante(k, p, ring) {
    var best = k.length, d0 = Infinity, n = ring ? k.length : k.length - 1;
    for (var i = 0; i < n; i++) {
      var a = k[i], b = k[(i + 1) % k.length], dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
      var x = a[0] + t * dx - p[0], y = a[1] + t * dy - p[1], d = x * x + y * y; if (d < d0) { d0 = d; best = i + 1; }
    }
    return best;
  }
  /* Linie oder Ring auf höchstens max Punkte ausdünnen (Douglas-Peucker mit wachsender Toleranz) */
  function ausduennen(k, max) {
    function dp(a, tol) {
      if (a.length < 3) return a; var m = 0, i0 = 0, p = a[0], q = a[a.length - 1], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy);
      for (var i = 1; i < a.length - 1; i++) { var d = l ? Math.abs(dy * (a[i][0] - p[0]) - dx * (a[i][1] - p[1])) / l : Math.hypot(a[i][0] - p[0], a[i][1] - p[1]); if (d > m) { m = d; i0 = i; } }
      return m <= tol ? [p, q] : dp(a.slice(0, i0 + 1), tol).slice(0, -1).concat(dp(a.slice(i0), tol));
    }
    var out = k, tol = 0.01; while (out.length > max && tol < 20) { out = dp(k, tol); tol *= 1.5; }
    return out.map(function (q) { return [r3(q[0]), r3(q[1])]; });
  }
  function offenerRing(r) { var n = r.length - 1; return n > 2 && r[0][0] === r[n][0] && r[0][1] === r[n][1] ? r.slice(0, n) : r.slice(); }
  function imJahr(f, y) { return f.properties.von <= y && y < f.properties.bis; }
  function reicheZeichnen() {
    K.reiche.selectAll('*').remove();
    var y = istZeit() ? G.jahr : UI.jahr; if (y == null) return;
    if (!G.reiche) { reicheLaden().then(reicheZeichnen, ladefehler); return; }
    G.reiche.forEach(function (r) {
      if (istZeit() && G.reich && r.id === G.reich.id) return;
      r.gebiete.forEach(function (f) { if (imJahr(f, y)) K.reiche.append('path').attr('class', istZeit() ? 'andere' : null).attr('d', K.pfad(f)).style('--c', r.farbe).append('title').text(r.name + ': ' + f.properties.name); });
    });
    if (!istZeit() || !G.reich) return;
    G.reich.gebiete.forEach(function (f) {
      if (!imJahr(f, y)) return; var c = aenderungZu(f);
      K.reiche.append('path').attr('class', 'gebiet' + (f === G.wahl ? ' gewaehlt' : '') + (c ? ' ' + c.aktion : '')).attr('d', K.pfad(f)).style('--c', G.reich.farbe)
        .on('click', function (ev) { if (UI.zeichnen && aktiveGeometrie()) return; ev.stopPropagation(); gebietWaehlen(f, lngLat(ev)); })
        .append('title').text(f.properties.name + ' (' + Bestand.jahr(f.properties.von) + ' bis ' + Bestand.jahr(f.properties.bis) + ')');
    });
  }

  /* ---------- Reiche und ihre Grenzen über die Zeit ---------- */
  function istZeit() { return !!E && E.art === 'aenderung' && E.ziel.bereich === 'reich-gebiet'; }
  function gAkt() { return E.vorschlag.gebiete[E._g] || null; }
  function aenderungZu(f) { return E.vorschlag.gebiete.filter(function (g) { return g.id === f.properties.id && g.datei === f.datei; })[0]; }
  function bisJahr(b) { return b == null || b >= 9999 ? null : b; }
  function zeitAnzeigen(fokus) {
    var sel = $('#gReich');
    if (!G.reiche) { sel.innerHTML = ''; sel.appendChild(el('option', null, 'Reiche werden geladen …')); reicheLaden().then(function () { if (istZeit()) zeitAnzeigen(true); }, ladefehler); return; }
    if (sel.options.length < 5) {
      sel.innerHTML = ''; var gr = {}; var o0 = el('option', null, 'Bitte wählen'); o0.value = ''; sel.appendChild(o0);
      G.reiche.slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'de'); }).forEach(function (r) { var o = el('option', null, r.name); o.value = r.id; (gr[r.abschnitt] = gr[r.abschnitt] || []).push(o); });
      ['Frühe Hochkulturen', 'Antike', 'Mittelalter', 'Kolonialreiche', 'Neuzeit'].forEach(function (k) { if (!gr[k]) return; var g = el('optgroup'); g.label = k; gr[k].forEach(function (o) { g.appendChild(o); }); sel.appendChild(g); });
    }
    var neu = G.reiche.filter(function (r) { return r.id === E.ziel.id; })[0] || null;
    if (neu !== G.reich) { G.reich = neu; G.wahl = null; G.jahr = null; }
    sel.value = neu ? neu.id : ''; $$('#teilZeit .g-zeit, #teilZeit [data-g=neu]').forEach(function (x) { x.hidden = !neu; });
    if (!neu) { $('#gInfo').textContent = 'Wähle ein Reich. Danach siehst du seine Gebiete in jedem Jahr.'; $('#gGebiet').hidden = $('#gForm').hidden = true; gListe(); karteZeichnen(); return; }
    var heute = new Date().getFullYear(), m = {}; neu.gebiete.forEach(function (f) { m[f.properties.von] = 1; if (f.properties.bis < 9999) m[f.properties.bis] = 1; });
    G.marken = Object.keys(m).map(Number).sort(function (a, b) { return a - b; }); G.min = neu.von; G.max = Math.min(neu.bis, heute);
    if (G.jahr == null) { var a = gAkt(); G.jahr = a && a.von != null ? a.von : G.min <= 117 && G.max > 117 ? 117 : G.min; fokus = true; }
    var x = $('#gJahr'); x.min = G.min; x.max = G.max; $('#gMarken').innerHTML = '';
    G.marken.forEach(function (j) { if (j > G.max) return; var i = el('i'); i.style.left = 100 * (j - G.min) / Math.max(1, G.max - G.min) + '%'; $('#gMarken').appendChild(i); });
    zeitJahr(G.jahr, fokus); gListe();
  }
  function zeitJahr(y, fokus) {
    G.jahr = Math.max(G.min, Math.min(G.max, y || 1)); $('#gJahr').value = G.jahr; $('#gJahrTxt').textContent = Bestand.jahr(G.jahr); $('#gJahr').setAttribute('aria-valuetext', Bestand.jahr(G.jahr));
    var n = G.reich.gebiete.filter(function (f) { return imJahr(f, G.jahr); });
    $('#gInfo').textContent = n.length ? (n.length === 1 ? '1 Gebiet' : n.length + ' Gebiete') + ' in diesem Jahr. Klicke auf der Karte eines an.' : 'In diesem Jahr ist nichts eingezeichnet.';
    $('#gVor').disabled = !G.marken.some(function (j) { return j < G.jahr; }); $('#gNach').disabled = !G.marken.some(function (j) { return j > G.jahr && j <= G.max; });
    if (G.wahl && !imJahr(G.wahl, G.jahr)) G.wahl = null;
    gebietAnzeigen(); reicheZeichnen(); karteZeichnen(); if (fokus && n.length) zuGeometrie({ type: 'FeatureCollection', features: n });
  }
  function gebietWaehlen(f, ll) {
    G.wahl = f; var P = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates, best = -1, gross = 0;
    P.forEach(function (p, i) { if (ll && best < 0 && d3.polygonContains(p[0], ll)) best = i; if (Math.abs(d3.polygonArea(p[0])) > Math.abs(d3.polygonArea(P[gross][0]))) gross = i; });
    G.teil = best < 0 ? gross : best; E._g = E.vorschlag.gebiete.indexOf(aenderungZu(f)); gebietAnzeigen(); gListe(); reicheZeichnen(); karteZeichnen();
  }
  function gebietAnzeigen() {
    var f = G.wahl; $('#gGebiet').hidden = !f; if (!f) return; var p = f.properties, n = f.geometry.type === 'Polygon' ? 1 : f.geometry.coordinates.length;
    $('#gName').textContent = p.name; $('#gDaten').textContent = Bestand.jahr(p.von) + ' bis ' + Bestand.jahr(p.bis) + (n > 1 ? ', ' + n + ' Teile' : '') + (p.beleg ? ' · ' + p.beleg : '');
  }
  function gAktion(a) {
    var L = E.vorschlag.gebiete, g, f = G.wahl;
    if (a === 'neu') {
      var v = G.marken.filter(function (j) { return j <= G.jahr; }).pop(), b = G.marken.filter(function (j) { return j > G.jahr; })[0];
      g = { aktion: 'neu', name: '', von: v == null ? G.jahr : v, bis: b == null ? null : b, typ: 'flaeche', koordinaten: [], beleg: '' }; G.wahl = null;
    } else {
      if (!f) return; var alt = aenderungZu(f), p = f.properties; if (alt) L.splice(L.indexOf(alt), 1);
      g = { aktion: a, id: p.id, datei: f.datei, name: alt && a !== 'entfernen' ? alt.name : p.name, von: alt && a !== 'entfernen' ? alt.von : p.von, bis: alt && a !== 'entfernen' ? alt.bis : bisJahr(p.bis), bisher: { name: p.name, von: p.von, bis: bisJahr(p.bis) }, typ: 'flaeche', koordinaten: [], beleg: alt ? alt.beleg : '' };
      if (a === 'grenze') { var P = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates; g.teil = G.teil; g.koordinaten = ausduennen(offenerRing(P[G.teil][0]), 70); }
    }
    L.push(g); E._g = L.length - 1; zeichnenSetzen(a === 'neu' || a === 'grenze'); gebietAnzeigen(); gListe(); reicheZeichnen(); aenderung();
    if (a === 'grenze') zuGeometrie(geoFeature('flaeche', g.koordinaten)); if (a === 'neu') $('#gfName').focus();
  }
  function gText(g) { return Themen.AKTIONEN[g.aktion] + ', ' + (g.von == null ? 'Anfang fehlt' : Bestand.jahr(g.von)) + ' bis ' + Bestand.jahr(g.bis); }
  function gListe() {
    var box = $('#gListe'), L = E.vorschlag.gebiete; box.innerHTML = ''; $('#gTitel').hidden = !L.length;
    L.forEach(function (g, i) {
      var b = el('button', 'objekt' + (i === E._g ? ' aktiv' : '')), t = el('span', 'text'); b.type = 'button'; b.style.setProperty('--c', '#5cc2ff'); b.appendChild(el('i', 'sym', { grenze: '⬠', jahre: '↔', entfernen: '−', neu: '+' }[g.aktion]));
      t.appendChild(el('b', null, g.name || '(ohne Namen)')); t.appendChild(el('small', null, gText(g))); b.appendChild(t);
      b.addEventListener('click', function () { E._g = i; G.wahl = G.reich ? G.reich.gebiete.filter(function (f) { return f.properties.id === g.id && f.datei === g.datei; })[0] || null : null;
        if (G.reich && g.von != null && !(g.von <= G.jahr && (g.bis == null || G.jahr < g.bis))) zeitJahr(g.von); gebietAnzeigen(); gListe(); reicheZeichnen(); karteZeichnen(); if (g.koordinaten.length > 2) zuGeometrie(geoFeature('flaeche', g.koordinaten)); });
      box.appendChild(b);
    });
    var g = gAkt(), z = $('#gfJahre'); $('#gForm').hidden = !g; if (!g) return;
    $('#gfName').value = g.name; $('#gfName').disabled = g.aktion === 'entfernen'; $('#gfBeleg').value = g.beleg || ''; $('#gfPunkt').hidden = g.aktion !== 'neu'; z.innerHTML = '';
    if (g.aktion !== 'entfernen') { z.appendChild(jahrFeld('Gilt von', g.von, false, function (w) { g.von = w; })); z.appendChild(jahrFeld('bis', g.bis, true, function (w) { g.bis = w; })); }
    $('#gfHilfe').textContent = { grenze: 'Ziehe die Punkte auf der Karte. Ein Klick fügt einen Punkt in die Grenze ein, Rechtsklick oder langes Drücken löscht ihn. Soll die Grenze nur zeitweise anders verlaufen, grenze die Jahre ein.' + (G.wahl && G.wahl.geometry.type === 'MultiPolygon' ? ' Geändert wird der angeklickte Teil, die übrigen bleiben.' : ''),
      neu: 'Klicke die Grenze auf der Karte Punkt für Punkt ab. Die Fläche schließt sich von selbst.', jahre: 'Trage ein, was stattdessen gelten soll.', entfernen: 'Das Gebiet soll in diesem Reich nicht mehr erscheinen. Soll es nur kürzer dazugehören, ändere stattdessen die Jahre.' }[g.aktion];
  }
  function jahrFeld(name, wert, offen, setzen) {
    var f = el('fieldset', 'te-jahr'), d = el('div'), z = el('input'), s = el('select'); f.appendChild(el('legend', null, name + (offen ? ' (leer = bis heute)' : ''))); z.type = 'number'; z.min = 1;
    z.setAttribute('aria-label', name + ', Jahr'); s.setAttribute('aria-label', name + ', vor oder nach Christus'); [['-', 'v. Chr.'], ['+', 'n. Chr.']].forEach(function (x) { var o = el('option', null, x[1]); o.value = x[0]; s.appendChild(o); });
    z.value = wert == null ? '' : Math.abs(wert); s.value = wert < 0 ? '-' : '+';
    function neu() { var n = Math.round(Math.abs(Number(z.value))); setzen(z.value === '' || !n ? null : s.value === '-' ? -n : n); var a = $('#gListe .aktiv small'); if (a) a.textContent = gText(gAkt()); aenderung(); }
    z.addEventListener('input', neu); s.addEventListener('change', neu); d.appendChild(z); d.appendChild(s); f.appendChild(d); return f;
  }
  var ZIEHEN = d3.drag()
    .on('start', function () { d3.select(this).classed('zieht', true); })
    .on('drag', function (ev) {
      var ll = K.proj.invert([ev.x, ev.y]); if (!ll) return;
      var i = +this.getAttribute('data-i'), g = aktiveGeometrie(); if (!g) return;
      g.koordinaten[i] = [r3(ll[0]), r3(ll[1])];
      d3.select(this).attr('cx', ev.x).attr('cy', ev.y);
      var grp = d3.select(this.parentNode);
      grp.select('path.linie').attr('d', g.typ === 'linie' || g.koordinaten.length === 2 ? K.pfad(geoFeature('linie', g.koordinaten)) : null);
      grp.select('path.flaeche').attr('d', g.koordinaten.length > 2 ? K.pfad(geoFeature('flaeche', g.koordinaten)) : null);
      $('#kKoord').textContent = r3(ll[1]) + '° / ' + r3(ll[0]) + '°';
    })
    .on('end', function () { d3.select(this).classed('zieht', false); if (E.art === 'neue-ebene') objekteAnzeigen(); aenderung(); });
  function karteZeichnen(fokus) {
    if (!K.g) return;
    K.ref.selectAll('*').remove(); K.obj.selectAll('*').remove(); K.lbl.selectAll('*').remove();
    K.svg.classed('zeichnen', UI.zeichnen);
    if (E.art === 'aenderung' && REF) {
      if (REF.flaeche) K.ref.append('path').attr('class', 'ref').attr('d', K.pfad(REF.flaeche));
      (REF.linien || []).forEach(function (l) { K.ref.append('path').attr('class', 'ref offen').attr('d', K.pfad({ type: 'LineString', coordinates: l })); });
      if (REF.linie) K.ref.append('path').attr('class', 'ref offen').attr('d', K.pfad({ type: 'LineString', coordinates: REF.linie }));
      if (REF.punkt) K.ref.append('circle').attr('class', 'ref').attr('data-r', 6).attr('cx', K.proj(REF.punkt)[0]).attr('cy', K.proj(REF.punkt)[1]);
      if (fokus) zuGeometrie(REF.flaeche || (REF.linien ? { type: 'MultiLineString', coordinates: REF.linien } : null) || (REF.linie ? { type: 'LineString', coordinates: REF.linie } : { type: 'Point', coordinates: REF.punkt }));
    }
    if (!E.art) return;
    var liste = E.art === 'neue-ebene' ? E.ebene.objekte.map(function (o, i) { return { g: o, i: i, aktiv: i === AKT }; })
      : istZeit() ? E.vorschlag.gebiete.map(function (g, i) { return { g: g, i: i, aktiv: i === E._g }; }).filter(function (x) { return x.aktiv || x.g.von == null || G.jahr == null || (x.g.von <= G.jahr && (x.g.bis == null || G.jahr < x.g.bis)); })
      : (E.vorschlag.geometrie && E.vorschlag.geometrie.typ ? [{ g: E.vorschlag.geometrie, i: -1, aktiv: true }] : []);
    var farbe = E.art === 'neue-ebene' ? E.ebene.farbe : '#5cc2ff';
    liste.sort(function (a, b) { return a.aktiv - b.aktiv; });   // aktives Objekt oben
    liste.forEach(function (x) {
      var g = x.g, k = g.koordinaten || []; if (!k.length) return;
      var blass = UI.jahr != null && E.art === 'neue-ebene' && g.von != null && !Themen.sichtbar(g, UI.jahr);
      var grp = K.obj.append('g').attr('class', 'obj' + (x.aktiv ? ' aktiv' : '') + (blass ? ' blass' : '')).style('--c', farbe);
      if (!x.aktiv) grp.on('click', function (ev) { if (UI.zeichnen) return; ev.stopPropagation(); if (istZeit()) { E._g = x.i; gListe(); karteZeichnen(); return; } AKT = x.i; objekteAnzeigen(); karteZeichnen(); verlaufMerken(); });
      grp.append('path').attr('class', 'flaeche').attr('d', g.typ === 'flaeche' && k.length > 2 ? K.pfad(geoFeature('flaeche', k)) : null);
      grp.append('path').attr('class', 'linie').attr('d', (g.typ === 'linie' && k.length > 1) || (g.typ === 'flaeche' && k.length === 2) ? K.pfad(geoFeature('linie', k)) : null);
      k.forEach(function (p, j) {
        var xy = K.proj(p), c = grp.append('circle').attr('class', g.typ === 'punkt' ? 'ort' : 'ecke')
          .attr('data-r', g.typ === 'punkt' ? (x.aktiv ? 7 : 5) : x.aktiv ? 4.5 : 2.2).attr('data-i', j).attr('cx', xy[0]).attr('cy', xy[1]);
        c.append('title').text((g.name ? g.name + ' · ' : '') + (g.typ === 'punkt' ? '' : 'Punkt ' + (j + 1) + ': ') + p[1] + '° N, ' + p[0] + '° O');
        if (x.aktiv) {
          c.call(ZIEHEN).on('click', function (ev) { ev.stopPropagation(); })
            .on('contextmenu', function (ev) { ev.preventDefault(); ev.stopPropagation(); g.koordinaten.splice(j, 1); if (E.art === 'neue-ebene') objekteAnzeigen(); aenderung(); toast('Punkt gelöscht'); });
        }
      });
      if (g.typ === 'punkt' && g.name) {
        var xy = K.proj(k[0]);
        K.lbl.append('text').attr('x', xy[0]).attr('y', xy[1]).attr('class', blass ? 'blass' : null).text(g.name);
      }
    });
    massstab();
  }
  function zuGeometrie(geo) {
    if (!geo || !K.zoom) return;
    var b = K.pfad.bounds(geo), dx = b[1][0] - b[0][0], dy = b[1][1] - b[0][1];
    if (!isFinite(dx)) return;
    var k = Math.max(1, Math.min(40, 0.8 / Math.max(dx / W, dy / H, 0.01)));
    var t = d3.zoomIdentity.translate(W / 2 - k * (b[0][0] + b[1][0]) / 2, H / 2 - k * (b[0][1] + b[1][1]) / 2).scale(k);
    K.svg.transition().duration(550).call(K.zoom.transform, t);
  }
  function fitAlle() {
    var f = E.ebene.objekte.filter(function (o) { return o.koordinaten.length; }).map(function (o) {
      return { type: 'Feature', geometry: o.typ === 'punkt' ? { type: 'Point', coordinates: o.koordinaten[0] } : { type: 'LineString', coordinates: o.koordinaten.length > 1 ? o.koordinaten : [o.koordinaten[0], o.koordinaten[0]] } };
    });
    if (istZeit()) { if (G.reich) zeitJahr(G.jahr, true); return; }
    if (E.art === 'aenderung' && REF) return karteZeichnen(true);
    if (f.length) zuGeometrie({ type: 'FeatureCollection', features: f });
  }
  function karteAuf(zentrum, zoom) {
    if (!K.zoom || !Array.isArray(zentrum)) return;
    var k = Math.max(1, Math.min(80, Number(zoom) || 4)), p = K.proj(zentrum);
    K.svg.transition().duration(650).call(K.zoom.transform, d3.zoomIdentity.translate(W / 2 - k * p[0], H / 2 - k * p[1]).scale(k));
  }
  function zeichnenSetzen(v) {
    UI.zeichnen = v; var b = $('#kZeichnen'); b.classList.toggle('an', v); b.setAttribute('aria-pressed', String(v));
    $('#kHilfe').textContent = v ? 'Klicken setzt Punkte · Punkte ziehen verschiebt sie · Rechtsklick auf einen Punkt löscht ihn'
      : 'Auswählen: Objekt anklicken, um es zu bearbeiten · ✎ oder Esc schaltet das Zeichnen wieder ein';
    if (K.svg) K.svg.classed('zeichnen', v);
  }
  function zeitSetzen(an, wert) {
    UI.jahr = an ? Number(wert) : null;
    $('#zeitAn').checked = an; $('#zeitJahr').disabled = !an; if (wert != null) $('#zeitJahr').value = wert;
    $('#zeitTxt').textContent = an ? jahr(UI.jahr) : 'alle Jahre';
    reicheZeichnen(); karteZeichnen();
  }

  /* ---------- Ausgabe, Status, Schritte ---------- */
  /* Meldungen aus js/themen.js ohne Feldnamen */
  function klartext(f) {
    var K = [[/^begruendung/, 'Schreibe in ein, zwei Sätzen, warum (mindestens 20 Zeichen)'], [/^belege/, 'Nenne einen Beleg: Literatur, Quelle oder Datensatz'], [/^titel/, 'Gib dem Vorschlag einen Titel'], [/^vorschlag\.text/, istZeit() ? 'Ändere mindestens ein Gebiet oder beschreibe die Änderung' : 'Beschreibe, was geändert werden soll'], [/^ziel/, istZeit() ? 'Wähle ein Reich' : 'Wähle aus der Liste, worum es geht']];
    for (var i = 0; i < K.length; i++) if (K[i][0].test(f)) return K[i][1];
    f = f.replace(/^(vorschlag|Ebene)(\.\w+)?: /, ''); return f.charAt(0).toUpperCase() + f.slice(1);
  }
  function ausgabe() {
    var b = beitrag(), fehler = Themen.beitragPruefen(b);
    var ul = $('#pFehler'); ul.innerHTML = '';
    fehler.forEach(function (f) { ul.appendChild(el('li', null, klartext(f))); });
    $('#pOk').hidden = !!fehler.length;
    $('#pJson').textContent = JSON.stringify(b, null, 2);
    var a = $('#aGithub'), url = fehler.length ? null : Einreichen.github(b);
    a.classList.toggle('aus', !url); a.setAttribute('aria-disabled', String(!url));
    if (url) a.href = url; else a.removeAttribute('href');
    $('#aGithubHinweis').textContent = fehler.length ? 'Einreichen kannst du, sobald die Punkte oben erledigt sind.'
      : url ? 'GitHub öffnet sich mit der fertigen Datei ' + Themen.dateiname(b) + '. Unten auf „Propose new file“ bzw. „Commit changes“ klicken, dann „Create pull request“.'
      : 'Der Beitrag ist zu groß für einen Link. Bitte „Als Datei“ herunterladen und hier hochladen: ' + Einreichen.hochladen();
    // Mit Annahmestelle genügt ein Klick (js/einreichen.js); der Weg über GitHub mit eigenem Konto entfällt dann
    var direkt = Einreichen.aktiv();
    a.hidden = direkt; $('#aSenden').hidden = !direkt; $('#aSenden').disabled = !!fehler.length || UI.sendet; $('#aKonto').hidden = direkt;
    if (direkt) $('#aGithubHinweis').textContent = fehler.length ? 'Einreichen kannst du, sobald die Punkte oben erledigt sind.' : 'Ein Klick genügt. Das Projektteam prüft deinen Vorschlag, bevor er auf dem Globus erscheint.';
    $('#aVorschau').hidden = E.art !== 'neue-ebene';
    var offenKi = E._ki ? E._ki.pruefen.filter(function (_, i) { return !(E._ki.erledigt || [])[i]; }).length : 0;
    var st = $('#status');
    st.textContent = fehler.length ? fehler.length + ' offen' + (offenKi ? ' · ' + offenKi + ' prüfen' : '') : offenKi ? '✓ vollständig · ' + offenKi + ' prüfen' : '✓ bereit';
    st.className = 'status ' + (fehler.length ? 'offen' : offenKi ? 'pruefen' : 'bereit');
    kiPruefenAnzeigen();
    schritte(fehler);
  }
  function schritte(fehler) {
    var inhalt = fehler.filter(function (f) { return /^(Ebene|ziel|vorschlag)/.test(f); }).length === 0 &&
      (E.art === 'neue-ebene' ? E.ebene.objekte.length > 0 : !!E.vorschlag.text.trim() || E.vorschlag.gebiete.length > 0);
    var belege = fehler.filter(function (f) { return /^(titel|begruendung|belege)/.test(f); }).length === 0;
    var zustand = { art: !!E.art, inhalt: inhalt, belege: belege, einreichen: !fehler.length };
    $$('[data-schritt]').forEach(function (b) { b.classList.toggle('fertig', !!zustand[b.getAttribute('data-schritt')]); });
  }
  function kiPruefenAnzeigen() {
    var k = E._ki, box = $('#kiPruefen');
    box.hidden = !(k && (k.pruefen.length || k.ausgelassen.length));
    if (box.hidden) return;
    var ul = $('#kiListe'); ul.innerHTML = '';
    k.erledigt = k.erledigt || [];
    k.pruefen.forEach(function (t, i) {
      var li = el('li'), lab = el('label'), cb = el('input'); cb.type = 'checkbox'; cb.checked = !!k.erledigt[i];
      cb.addEventListener('change', function () { k.erledigt[i] = cb.checked; aenderung(); });
      lab.appendChild(cb); lab.appendChild(el('span', null, t)); li.appendChild(lab); ul.appendChild(li);
    });
    if (!k.pruefen.length) ul.appendChild(el('li', 'hint', 'Keine Prüfhinweise.'));
    $('#kiAusgelassenBox').hidden = !k.ausgelassen.length;
    var ua = $('#kiAusgelassen'); ua.innerHTML = ''; k.ausgelassen.forEach(function (t) { ua.appendChild(el('li', null, t)); });
  }
  function aenderung() { speichern(); karteZeichnen(); ausgabe(); verlaufMerken(); }

  /* ---------- Ansicht wechseln ---------- */
  /* Eine Seite, vier Ansichten: start, waehlen (was ändern?), karte (Werkstatt mit Karte), tafelbild */
  function ansicht(name, still) {
    UI.ansicht = name; if (name !== 'karte' && name !== 'tafelbild') document.body.classList.remove('veraltet');
    [['start', '#start'], ['waehlen', '#waehlen'], ['karte', '#arbeit'], ['tafelbild', '#tbArbeit']].forEach(function (x) { $(x[1]).hidden = x[0] !== name; });
    $$('.nur-karte').forEach(function (b) { b.hidden = name !== 'karte'; }); $('#schritte').hidden = name !== 'karte';
    if (name === 'start' && E) { var w = E.art && (E.titel || E.ebene.name || E.ziel.name || E.vorschlag.text); $('#weiter').hidden = !w; $('#weiterKnopf').textContent = 'Entwurf weiterbearbeiten: ' + String(E.titel || (E.art === 'neue-ebene' ? E.ebene.name : E.ziel.name) || 'ohne Titel').slice(0, 70); }
    if (!still) { try { if (!history.state || history.state.ansicht !== name) history.pushState({ ansicht: name }, ''); } catch (e) {} scrollTo(0, 0); }
  }
  window.EditorAnsicht = ansicht;
  function startZeigen() { ansicht('start'); }
  /* Bereich aus der Auswahl öffnen; ein anderer angefangener Vorschlag bleibt über Strg+Z erreichbar */
  function bereichOeffnen(b) {
    if (E.art !== 'aenderung' || E.ziel.bereich !== b) { var voll = E.art && (E.titel || E.ebene.objekte.length || E.vorschlag.text || E.vorschlag.gebiete.length); E = leer(); AKT = -1; E.ziel.bereich = b; UI.zSuche = ''; $('#zSuche').value = ''; G.reich = null; formularFuellen(); if (voll) toast('Neuer Vorschlag. Strg+Z holt den vorigen Entwurf zurück.', true); }
    artSetzen('aenderung'); verlaufJetzt();
  }
  function artSetzen(art) {
    E.art = art || null;
    ansicht(art ? 'karte' : 'start', HIST.still);
    $('#teilAenderung').hidden = art !== 'aenderung';
    $('#teilEbene').hidden = $('#teilObjekte').hidden = art !== 'neue-ebene';
    $('#teilGemeinsam').hidden = !art;
    if (!art) return;
    if (art === 'aenderung') zielAnzeigen();
    if (art === 'neue-ebene') { $('#arbeit').classList.remove('zeit'); $('#zeitZeile').hidden = $('#zeitHinweis').hidden = false; ebeneKopf(); objekteAnzeigen(); reicheZeichnen(); karteZeichnen(); } else { zeichnenSetzen(!istZeit() || !!aktiveGeometrie()); if (!istZeit()) reicheZeichnen(); }
    aenderung();
  }
  function ebeneKopf() {
    $('#eFarbpunkt').style.background = E.ebene.farbe;
    $('#eZusammen').textContent = E.ebene.name ? E.ebene.name : '';
  }

  /* ---------- KI-Assistent ---------- */
  function kiSeite(n) {
    $('#kiSeite1').hidden = n !== 1; $('#kiSeite2').hidden = n !== 2;
    $('#kiTab1').setAttribute('aria-selected', String(n === 1)); $('#kiTab2').setAttribute('aria-selected', String(n === 2));
    if (n === 2) $('#kiAntwort').focus();
  }
  function kiModus() { var r = $('input[name=kiModus]:checked'); return r ? r.value : 'neue-ebene'; }
  function kiOeffnen(seite) { if (!$('#kiDialog').open) $('#kiDialog').showModal(); kiSeite(seite || 1); kiPromptAktualisieren(); }
  function kiPromptAktualisieren() {
    var m = kiModus(), q = ($('input[name=kiQuelle]:checked') || {}).value || 'daten', daten = $('#kiDaten').value, sel = $('#kiReich');
    $('#kiReichFeld').hidden = m !== 'reiche';
    if ((m === 'reiche' || m === 'tafelbild') && !G.reiche) reicheLaden().then(kiPromptAktualisieren, ladefehler);
    if (G.reiche && sel.options.length < 2) { G.reiche.slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'de'); }).forEach(function (r) { var o = el('option', null, r.name); o.value = r.id; sel.appendChild(o); }); if (istZeit() && E.ziel.id) sel.value = E.ziel.id; }
    var re = m === 'reiche' && G.reiche && G.reiche.filter(function (r) { return r.id === sel.value; })[0];
    var p = KI.prompt({ modus: m, quelle: q, datensatz: daten, dateiname: daten.trim() ? UI.kiDateiname || '' : '', thema: $('#kiThema').value, hinweise: $('#kiWuensche').value,
      reich: re ? { id: re.id, name: re.name, gebiete: re.gebiete.map(function (f) { var x = f.properties; return { id: x.id, datei: f.datei, name: x.name, von: x.von, bis: x.bis >= 9999 ? 'heute' : x.bis }; }) } : null,
      reiche: m === 'tafelbild' && G.reiche ? G.reiche.map(function (r) { return { id: r.id, name: r.name }; }) : null });
    $('#kiPrompt').value = p; $('#kiKopieren').disabled = m === 'reiche' && !re;
    $('#kiAnhang').textContent = daten.trim() ? 'Der Datensatz steht schon im Prompt, ein Anhang ist nicht nötig.' : { karte: 'Häng dort die Atlasseite oder Karte als Foto, Scan oder PDF an.', daten: 'Häng dort deinen Datensatz an, zum Beispiel als CSV, Excel, GeoJSON oder PDF.', text: 'Häng dort den Text oder die Buchseiten an.' }[q];
    $('#kiGroesse').textContent = m === 'reiche' && !re ? 'Wähle zuerst das Reich. Dann kennt die KI alle bisher gezeichneten Gebiete.' : p.length > 120000 ? 'Der Prompt ist sehr lang. Häng den Datensatz lieber als Datei an.' : '';
    $('#kiGroesse').classList.toggle('warn', p.length > 120000);
  }
  function kiAntwortPruefen() {
    var t = $('#kiAntwort').value, box = $('#kiErgebnis');
    UI.kiErgebnis = null; $('#kiErsetzen').disabled = $('#kiAnhaengen').disabled = true;
    if (!t.trim()) { box.hidden = true; return; }
    var r = KI.antwortLesen(t); box.hidden = false; box.innerHTML = '';
    if (!r.beitrag) { box.className = 'ki-ergebnis schlecht'; box.appendChild(el('b', null, 'Kein brauchbares JSON gefunden')); r.fehler.forEach(function (f) { box.appendChild(el('p', null, f)); }); return; }
    UI.kiErgebnis = r;
    var b = r.beitrag, o = b.ebene ? b.ebene.objekte : [];
    box.className = 'ki-ergebnis ' + (r.fehler.length ? 'mittel' : 'gut');
    box.appendChild(el('b', null, b.art === 'neue-ebene' ? 'Themenebene „' + (b.ebene.name || '?') + '“' : b.art === 'tafelbild' ? 'Tafelbild „' + (b.tafelbild.name || '?') + '“' : 'Änderung: ' + (b.titel || '?')));
    if (b.art === 'tafelbild') box.appendChild(el('p', null, (b.tafelbild.daten.fokuspunkte || []).length + ' Stationen, ' + b.texte.length + ' Schülertexte'));
    if (b.vorschlag && b.vorschlag.gebiete) box.appendChild(el('p', null, b.vorschlag.gebiete.length + ' Gebiete: ' + b.vorschlag.gebiete.slice(0, 6).map(function (g) { return g.name; }).join(', ') + (b.vorschlag.gebiete.length > 6 ? ' …' : '')));
    if (b.art === 'neue-ebene') {
      var z = { punkt: 0, linie: 0, flaeche: 0 }; o.forEach(function (x) { z[x.typ] = (z[x.typ] || 0) + 1; });
      var sp = o.length ? Themen.spanne(b.ebene) : null;
      box.appendChild(el('p', null, o.length + ' Objekte (' + z.punkt + ' Orte, ' + z.linie + ' Linien, ' + z.flaeche + ' Flächen)' + (sp && isFinite(sp.von) ? ' · ab ' + jahr(sp.von) : '')));
    }
    var ed = r.editor;
    if (ed.pruefen.length || ed.ausgelassen.length) box.appendChild(el('p', null, '✦ ' + ed.pruefen.length + ' Prüfhinweise, ' + ed.ausgelassen.length + ' ausgelassene Einträge – sie erscheinen im Editor als Checkliste.'));
    if (r.hinweise.length) { var h = el('ul', 'hinweise'); r.hinweise.forEach(function (x) { h.appendChild(el('li', null, x)); }); box.appendChild(h); }
    if (r.fehler.length) { box.appendChild(el('p', 'warn', 'Noch offen (kannst du im Editor ergänzen):')); var f = el('ul'); r.fehler.slice(0, 8).forEach(function (x) { f.appendChild(el('li', null, x)); }); if (r.fehler.length > 8) f.appendChild(el('li', null, '… und ' + (r.fehler.length - 8) + ' weitere')); box.appendChild(f); }
    $('#kiErsetzen').disabled = false;
    $('#kiAnhaengen').disabled = b.art !== 'neue-ebene' || E.art !== 'neue-ebene' || !o.length;
  }
  function kiUebernehmen(nurObjekte) {
    var r = UI.kiErgebnis; if (!r) return;
    var b = r.beitrag, ed = r.editor;
    if (b.art === 'tafelbild') { $('#kiDialog').close(); TafelbildEditor.ausBeitrag(b, ed.pruefen); return; }
    if (b.art === 'aenderung' && !r.geladen) { var be = Themen.BEREICHE[(b.ziel || {}).bereich] ? b.ziel.bereich : 'sonstiges'; bestandLaden(be).then(function () { r.geladen = true; kiUebernehmen(nurObjekte); }, ladefehler); return; }
    if (nurObjekte) objekteAnhaengen(b.ebene.objekte);
    else {
      E = normalisieren(b); AKT = E.ebene.objekte.length ? 0 : -1;
      if (E.art === 'aenderung') zielZuordnen();
      formularFuellen(true); artSetzen(E.art);
    }
    var alt = E._ki || { pruefen: [], ausgelassen: [], erledigt: [] };
    E._ki = nurObjekte ? { pruefen: alt.pruefen.concat(ed.pruefen), ausgelassen: alt.ausgelassen.concat(ed.ausgelassen), erledigt: alt.erledigt }
      : { pruefen: ed.pruefen, ausgelassen: ed.ausgelassen, erledigt: [] };
    $('#kiDialog').close();
    if (istZeit()) { if (G.reich && KI.zahl(ed.jahr)) zeitJahr(Math.round(KI.zahl(ed.jahr)), true); }
    else if (ed.jahr != null && KI.zahl(ed.jahr) != null) zeitSetzen(true, Math.max(-3500, Math.min(2000, Math.round(KI.zahl(ed.jahr)))));
    if (ed.karte && Array.isArray(ed.karte.zentrum)) setTimeout(function () { karteAuf(ed.karte.zentrum, ed.karte.zoom); }, 50);
    else if (!istZeit()) setTimeout(fitAlle, 50);
    aenderung(); verlaufJetzt();
    toast('✦ Übernommen' + (r.fehler.length ? ' – ' + r.fehler.length + ' Punkte noch offen' : '') + (ed.pruefen.length ? ', ' + ed.pruefen.length + ' Prüfhinweise' : ''), true);
  }
  function zielZuordnen() {   // die KI kennt oft nur Namen: passendes Objekt im Bestand suchen
    var z = E.ziel; if (!Themen.BEREICHE[z.bereich]) z.bereich = 'sonstiges';
    var n = String(z.name || '').toLowerCase(), i;
    if (z.bereich === 'reich-gebiet') {
      var R = G.reiche, r = R.filter(function (x) { return x.id === z.id; })[0] || (n && (R.filter(function (x) { return x.name.toLowerCase() === n; })[0] || R.filter(function (x) { return x.name.toLowerCase().indexOf(n) >= 0; })[0])), f = null;
      if (!r && n) R.some(function (x) { f = x.gebiete.filter(function (g) { return g.properties.name.toLowerCase().indexOf(n) >= 0; })[0]; if (f) r = x; return !!f; });
      G.reich = null; z.id = r ? r.id : ''; if (r) z.name = r.name; var v = E.vorschlag;
      if (f && !v.gebiete.length) {   // einzelnes Gebiet gemeint: gleich als Änderung anlegen
        var p = f.properties; v.gebiete.push({ aktion: v.geometrie && v.geometrie.typ === 'flaeche' ? 'grenze' : 'jahre', id: p.id, datei: f.datei, name: v.felder.name || p.name, von: v.felder.von != null ? v.felder.von : p.von, bis: v.felder.bis != null ? v.felder.bis : bisJahr(p.bis), bisher: { name: p.name, von: p.von, bis: bisJahr(p.bis) }, teil: 0, typ: 'flaeche', koordinaten: v.geometrie ? v.geometrie.koordinaten : [], beleg: '' });
        v.felder = {}; v.geometrie = null;
      }
      v.gebiete.forEach(function (g) { var o = r && r.gebiete.filter(function (x) { return x.properties.id === g.id && (!g.datei || x.datei === g.datei); })[0]; if (o) { g.datei = o.datei; g.bisher = { name: o.properties.name, von: o.properties.von, bis: bisJahr(o.properties.bis) }; } });
      E._g = v.gebiete.length ? 0 : -1; return;
    }
    var L = auswahl(z.bereich), x = L.filter(function (a) { return z.id && a.wert === z.id; })[0] || (n && (L.filter(function (a) { return a.text.toLowerCase() === n; })[0] || L.filter(function (a) { return a.text.toLowerCase().indexOf(n) >= 0; })[0]));
    z.id = x ? x.wert : ''; if (x) { z.name = x.text; z.datei = x.datei || ''; }
  }

  /* ---------- Dateien (Import, KI-Datensatz, KI-Antwort) ---------- */
  function dateiWaehlen(zweck) { UI.dateiZweck = zweck; var f = $('#datei'); f.value = ''; f.click(); }
  function dateiGelesen(name, text) {
    if (UI.dateiZweck === 'kiDaten') {
      UI.kiDateiname = name; $('#kiDaten').value = text; $('#kiDateiInfo').textContent = name + ' · ' + text.length.toLocaleString('de-DE') + ' Zeichen';
      kiPromptAktualisieren(); return;
    }
    if (UI.dateiZweck === 'kiAntwort') { $('#kiAntwort').value = text; kiAntwortPruefen(); return; }
    var r = KI.importieren(text, name);
    if (r.fehler) { toast(r.fehler.join(' '), true); return; }
    if (E.art !== 'neue-ebene') artSetzen('neue-ebene');
    if (!E.ebene.name) { E.ebene.name = name.replace(/\.[a-z]+$/i, '').replace(/[_-]+/g, ' '); E.ebene.id = Themen.slug(E.ebene.name); $('#eName').value = E.ebene.name; ebeneKopf(); }
    objekteAnhaengen(r.objekte);
    toast('⇪ ' + r.objekte.length + ' Objekte aus ' + name + ' übernommen' + (r.hinweise.length ? ' · ' + r.hinweise.join(' · ') : ''), true);
  }

  /* ---------- Oberfläche verdrahten ---------- */
  function binde(sel, fn, ev) { var x = $(sel); x.addEventListener(ev || 'input', function () { fn(x); aenderung(); }); }
  function verdrahten() {
    $$('[data-start]').forEach(function (b) { b.addEventListener('click', function () {
      var s = b.getAttribute('data-start');
      if (s === 'ki') kiOeffnen(1);
      else if (s === 'waehlen') { ansicht('waehlen'); $('#hWaehlen').focus({ preventScroll: true }); }
      else if (s === 'tafelbild') TafelbildEditor.oeffnen(null);
      else { artSetzen(s); verlaufJetzt(); }
    }); });
    $('#zurUebersicht').addEventListener('click', startZeigen); $('#weiterKnopf').addEventListener('click', function () { artSetzen(E.art); if (E.art === 'neue-ebene') setTimeout(fitAlle, 60); });
    window.addEventListener('popstate', function (ev) { var a = ev.state && ev.state.ansicht || 'start'; if ((a === 'karte' && !E.art) || (a === 'tafelbild' && !TafelbildEditor.offen())) a = 'start'; if (a !== 'tafelbild') TafelbildEditor.schliessen(); ansicht(a, true); });
    // „Was möchtest du ändern?“: Gruppen aus js/themen.js
    Themen.GRUPPEN.forEach(function (g) {
      var s = el('section', 'gruppe'), k = el('div', 'gruppe-knoepfe'); s.appendChild(el('h3', null, g[0])); s.appendChild(el('p', null, g[1]));
      Object.keys(g[2]).forEach(function (b) { if (b === 'text') return; var x = el('button', null, g[2][b]); x.type = 'button'; x.dataset.bereich = b; x.addEventListener('click', function () { bereichOeffnen(b); }); k.appendChild(x); });
      s.appendChild(k); $('#gruppen').appendChild(s);
    });
    $('#zTextLink').addEventListener('click', function () { ansicht('waehlen'); });
    // Reiche über die Zeit
    $('#gReich').addEventListener('change', function () {
      if (E.vorschlag.gebiete.length && !confirm('Deine Änderungen an diesem Reich verwerfen und ein anderes wählen? Strg+Z macht es rückgängig.')) { this.value = E.ziel.id; return; }
      var r = G.reiche.filter(function (x) { return x.id === $('#gReich').value; })[0]; E.ziel.id = r ? r.id : ''; E.ziel.name = r ? r.name : ''; E.ziel.datei = r ? r.gebiete[0].datei : ''; E.vorschlag.gebiete = []; E._g = -1; zeitAnzeigen(true); aenderung();
    });
    $('#gJahr').addEventListener('input', function () { zeitJahr(+this.value); });
    $('#gVor').addEventListener('click', function () { zeitJahr(G.marken.filter(function (j) { return j < G.jahr; }).pop()); }); $('#gNach').addEventListener('click', function () { zeitJahr(G.marken.filter(function (j) { return j > G.jahr; })[0]); });
    $$('[data-g]').forEach(function (b) { b.addEventListener('click', function () { gAktion(b.dataset.g); }); });
    $('#gfName').addEventListener('input', function () { var g = gAkt(); if (!g) return; g.name = this.value; var b = $('#gListe .aktiv b'); if (b) b.textContent = g.name || '(ohne Namen)'; aenderung(); });
    $('#gfBeleg').addEventListener('input', function () { var g = gAkt(); if (g) { g.beleg = this.value; aenderung(); } });
    $('#gfWeg').addEventListener('click', function () { E.vorschlag.gebiete.splice(E._g, 1); E._g = -1; zeichnenSetzen(false); gListe(); reicheZeichnen(); aenderung(); });
    $('#vGeoAlt').addEventListener('click', function () {
      if (!REF) return; var l = REF.linie || (REF.linien && REF.linien.slice().sort(function (a, b) { return b.length - a.length; })[0]), P = REF.flaeche && (REF.flaeche.type === 'Polygon' ? [REF.flaeche.coordinates] : REF.flaeche.coordinates).slice().sort(function (a, b) { return b[0].length - a[0].length; })[0];
      E.vorschlag.geometrie = { typ: P ? 'flaeche' : l ? 'linie' : 'punkt', koordinaten: P ? ausduennen(offenerRing(P[0]), 70) : l ? ausduennen(l, 70) : [REF.punkt.slice()], bearbeitet: true }; $('#vGeoTyp').value = E.vorschlag.geometrie.typ; zeichnenSetzen(true); aenderung();
    });
    $('#btnStart').addEventListener('click', function () { ansicht(E.art === 'aenderung' ? 'waehlen' : 'start'); });
    $$('[data-schritt]').forEach(function (b) { b.addEventListener('click', function () {
      var z = { inhalt: E.art === 'aenderung' ? '#teilAenderung' : '#teilObjekte', belege: '#teilGemeinsam', einreichen: '#ausgabe' }[b.getAttribute('data-schritt')];
      var x = $(z); if (x) x.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }); });
    $('#btnUndo').addEventListener('click', function () { verlaufGehe(-1); });
    $('#btnRedo').addEventListener('click', function () { verlaufGehe(1); });
    // Änderung
    var bs = $('#zBereich'); Themen.GRUPPEN.forEach(function (g) { var og = el('optgroup'); og.label = g[0]; Object.keys(g[2]).forEach(function (k) { var o = el('option', null, g[2][k]); o.value = k; og.appendChild(o); }); bs.appendChild(og); });
    bs.addEventListener('change', function () { var b = bs.value; if (E.vorschlag.gebiete.length && !confirm('Deine Änderungen an den Gebieten verwerfen? Strg+Z macht es rückgängig.')) { bs.value = E.ziel.bereich; return; } E.vorschlag.gebiete = []; E._g = -1; E.ziel = { bereich: b, datei: '', id: '', name: '' }; UI.zSuche = ''; $('#zSuche').value = ''; zielAnzeigen(); reicheZeichnen(); aenderung(); });
    $('#zSuche').addEventListener('input', function () { UI.zSuche = this.value; zielAnzeigen(); });
    $('#zObjekt').addEventListener('change', function () {
      var s = $('#zObjekt'), x = auswahl(E.ziel.bereich).filter(function (a) { return a.wert === s.value; })[0];
      E.ziel.id = s.value; E.ziel.name = x ? x.text : ''; E.ziel.datei = (x && x.datei) || '';
      zielAnzeigen(true); aenderung();
    });
    binde('#vText', function (x) { E.vorschlag.text = x.value; });
    binde('#vName', function (x) { E.vorschlag.felder.name = x.value.trim() || null; });
    binde('#vVon', function (x) { E.vorschlag.felder.von = zahlOderNull(x.value); jahrTexte(); });
    binde('#vBis', function (x) { E.vorschlag.felder.bis = zahlOderNull(x.value); jahrTexte(); });
    binde('#vGeoTyp', function (x) { E.vorschlag.geometrie = x.value ? { typ: x.value, koordinaten: [] } : null; if (x.value) zeichnenSetzen(true); }, 'change');
    // Neue Ebene
    binde('#eName', function (x) { E.ebene.name = x.value; E.ebene.id = Themen.slug(x.value); ebeneKopf(); });
    binde('#eFarbe', function (x) { E.ebene.farbe = x.value; ebeneKopf(); objektListe(); });
    binde('#eBeschreibung', function (x) { E.ebene.beschreibung = x.value; });
    binde('#eHinweis', function (x) { E.ebene.hinweis = x.value; });
    $('#eQuelleNeu').addEventListener('click', function () { E.ebene.quellen.push({ zitat: '', url: '', lizenz: '' }); listeAnzeigen($('#eQuellen'), E.ebene.quellen, QF); });
    $$('[data-neu]').forEach(function (b) { b.addEventListener('click', function () { objektNeu(b.getAttribute('data-neu')); }); });
    $('#oImport').addEventListener('click', function () { dateiWaehlen('import'); });
    $('#oSuche').addEventListener('input', function () { UI.suche = this.value; objektListe(); });
    $('#oSort').addEventListener('change', function () { UI.sort = this.value; objektListe(); });
    function obj(fn) { return function (x) { var o = E.ebene.objekte[AKT]; if (o) { fn(o, x); objektListe(); } }; }
    binde('#oName', obj(function (o, x) { o.name = x.value; o.id = eindeutig(x.value || 'objekt', AKT); }));
    binde('#oTyp', obj(function (o, x) { o.typ = x.value; if (o.typ === 'punkt') o.koordinaten = o.koordinaten.slice(0, 1); objektFormular(); }), 'change');
    binde('#oVon', obj(function (o, x) { o.von = zahlOderNull(x.value); jahrTexte(); }));
    binde('#oBis', obj(function (o, x) { o.bis = zahlOderNull(x.value); jahrTexte(); }));
    binde('#oBeschreibung', obj(function (o, x) { o.beschreibung = x.value; }));
    binde('#oBeleg', obj(function (o, x) { o.beleg = x.value; }));
    binde('#oUnsicher', obj(function (o, x) { o.unsicher = x.checked; }), 'change');
    function latLng() { var o = E.ebene.objekte[AKT], la = Number($('#oLat').value), ln = Number($('#oLng').value);
      if (o && $('#oLat').value !== '' && $('#oLng').value !== '' && Math.abs(la) <= 90 && Math.abs(ln) <= 180) { o.koordinaten = [[r3(ln), r3(la)]]; objektListe(); aenderung(); } }
    $('#oLat').addEventListener('change', latLng); $('#oLng').addEventListener('change', latLng);
    $('#oZeigen').addEventListener('click', function () { var o = E.ebene.objekte[AKT]; if (o && o.koordinaten.length) zuGeometrie(geoFeature(o.typ === 'flaeche' && o.koordinaten.length < 3 ? 'linie' : o.typ, o.koordinaten)); });
    $('#oKopie').addEventListener('click', function () {
      var o = E.ebene.objekte[AKT]; if (!o) return;
      var k = JSON.parse(JSON.stringify(o)); k.name = o.name + ' (Kopie)'; E.ebene.objekte.splice(AKT + 1, 0, k); AKT++; k.id = eindeutig(k.name, AKT);
      objekteAnzeigen(); aenderung(); toast('Objekt dupliziert');
    });
    $('#oLoeschen').addEventListener('click', function () {
      if (AKT < 0) return; var n = E.ebene.objekte[AKT].name || 'ohne Namen';
      E.ebene.objekte.splice(AKT, 1); AKT = Math.min(AKT, E.ebene.objekte.length - 1); objekteAnzeigen(); aenderung();
      toast('„' + n + '“ gelöscht – Strg+Z holt es zurück');
    });
    $('#oTauschen').addEventListener('click', function () { KI.tauschen(E.ebene.objekte); objekteAnzeigen(); aenderung(); fitAlle(); toast('Länge und Breite getauscht'); });
    $('#oAlleLoeschen').addEventListener('click', function () {
      if (!E.ebene.objekte.length || !confirm('Alle ' + E.ebene.objekte.length + ' Objekte löschen?')) return;
      E.ebene.objekte = []; AKT = -1; objekteAnzeigen(); aenderung();
    });
    $$('[data-geo]').forEach(function (b) { b.addEventListener('click', function () {
      var g = aktiveGeometrie(); if (!g) return;
      if (b.getAttribute('data-geo') === 'zurueck') g.koordinaten.pop(); else g.koordinaten = [];
      if (E.art === 'neue-ebene') objekteAnzeigen(); aenderung();
    }); });
    // Karte
    $('#kZeichnen').addEventListener('click', function () { zeichnenSetzen(!UI.zeichnen); karteZeichnen(); });
    $('#kPlus').addEventListener('click', function () { K.svg.transition().duration(250).call(K.zoom.scaleBy, 1.8); });
    $('#kMinus').addEventListener('click', function () { K.svg.transition().duration(250).call(K.zoom.scaleBy, 1 / 1.8); });
    $('#kFit').addEventListener('click', fitAlle);
    $('#kWelt').addEventListener('click', function () { K.svg.transition().duration(450).call(K.zoom.transform, d3.zoomIdentity); });
    $('#zeitAn').addEventListener('change', function () {
      var start = $('#zeitJahr').value;
      if (this.checked && E.art === 'neue-ebene') { var sp = Themen.spanne({ objekte: E.ebene.objekte.filter(function (o) { return o.von != null; }) }); if (isFinite(sp.von)) start = Math.max(-3500, sp.von); }
      zeitSetzen(this.checked, start);
    });
    $('#zeitJahr').addEventListener('input', function () { zeitSetzen(true, this.value); });
    // gemeinsam
    binde('#bTitel', function (x) { E.titel = x.value; });
    binde('#bBegruendung', function (x) { E.begruendung = x.value; });
    $('#bBelegNeu').addEventListener('click', function () { E.belege.push({ zitat: '', url: '' }); listeAnzeigen($('#bBelege'), E.belege, BF); });
    // Ausgabe
    $('#aVorschau').addEventListener('click', function () {
      try { localStorage.setItem('cg.editor.vorschau', JSON.stringify(beitrag().ebene)); } catch (e) { toast('Vorschau nicht möglich: Der Browser erlaubt keinen lokalen Speicher.'); return; }
      window.open('app.html?modus=frei&vorschau=editor', '_blank', 'noopener');
    });
    $('#aGithub').addEventListener('click', function (ev) { if (this.classList.contains('aus')) { ev.preventDefault(); toast('Erst die offenen Punkte erledigen.'); } });
    $('#aLaden').addEventListener('click', function () { var b = beitrag(); herunterladen(Themen.dateiname(b).split('/').pop(), JSON.stringify(b, null, 2) + '\n', 'application/json'); });
    $('#aKopieren').addEventListener('click', function () { kopieren(JSON.stringify(beitrag(), null, 2)).then(function () { toast('JSON kopiert'); }, function () { toast('Kopieren nicht möglich'); }); });
    $('#aNeu').addEventListener('click', function () {
      if (!confirm('Den ganzen Entwurf verwerfen?')) return;
      E = leer(); AKT = -1; speichern(); formularFuellen(); zeitSetzen(false); startZeigen(); verlaufJetzt();
    });
    // KI-Assistent
    $('#btnKi').addEventListener('click', function () { kiOeffnen(1); });
    $$('input[name=kiQuelle]').forEach(function (r) { r.addEventListener('change', kiPromptAktualisieren); }); $('#kiReich').addEventListener('change', kiPromptAktualisieren);
    $('#kiZu').addEventListener('click', function () { $('#kiDialog').close(); });
    $$('[data-ki]').forEach(function (b) { b.addEventListener('click', function () { kiSeite(+b.getAttribute('data-ki')); }); });
    ['#kiThema', '#kiDaten', '#kiWuensche'].forEach(function (s) { $(s).addEventListener('input', kiPromptAktualisieren); });
    $$('input[name=kiModus]').forEach(function (r) { r.addEventListener('change', kiPromptAktualisieren); });
    $('#kiDatei').addEventListener('click', function () { dateiWaehlen('kiDaten'); });
    $('#kiAntwortDatei').addEventListener('click', function () { dateiWaehlen('kiAntwort'); });
    $('#kiKopieren').addEventListener('click', function () {
      kopieren($('#kiPrompt').value).then(function () { toast('Prompt kopiert. Füge ihn jetzt in die KI ein.'); $('#kiKopieren').textContent = '✓ Kopiert'; setTimeout(function () { $('#kiKopieren').textContent = 'Prompt kopieren'; }, 2000); },
        function () { $('#kiPrompt').select(); toast('Bitte mit Strg+C kopieren'); });
    });
    $('#kiSpeichern').addEventListener('click', function () { herunterladen('chronoglobe-prompt.txt', $('#kiPrompt').value, 'text/plain'); });
    $('#kiWeiter').addEventListener('click', function () { kiSeite(2); });
    var kiT = null; $('#kiAntwort').addEventListener('input', function () { clearTimeout(kiT); kiT = setTimeout(kiAntwortPruefen, 250); });
    $('#kiErsetzen').addEventListener('click', function () {
      if (E.art && (E.ebene.objekte.length || E.vorschlag.text) && !confirm('Den aktuellen Entwurf durch die Antwort der KI ersetzen? (Strg+Z macht es rückgängig)')) return;
      kiUebernehmen(false);
    });
    $('#kiAnhaengen').addEventListener('click', function () { kiUebernehmen(true); });
    // Datei-Auswahl
    $('#aSenden').addEventListener('click', function () {
      if (UI.sendet) return;
      var b = beitrag(), st = $('#aStand'); UI.sendet = true; this.disabled = true; this.textContent = 'Wird gesendet …';
      Einreichen.senden(b).then(function (nr) { Einreichen.bestaetigen(st, nr); }, function (e) { st.hidden = false; st.textContent = e.message; })
        .then(function () { UI.sendet = false; $('#aSenden').textContent = 'Vorschlag einreichen'; ausgabe(); });
    });
    $('#datei').addEventListener('change', function () {
      var f = this.files && this.files[0]; if (!f) return;
      if (f.size > 25e6) { toast('Die Datei ist größer als 25 MB.'); return; }
      var r = new FileReader(); r.onload = function () { dateiGelesen(f.name, String(r.result)); }; r.readAsText(f);
    });
    // Tastatur
    document.addEventListener('keydown', function (ev) {
      var feld = /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName) || $('#kiDialog').open;
      if ((ev.ctrlKey || ev.metaKey) && !feld && (ev.key === 'z' || ev.key === 'Z')) { ev.preventDefault(); verlaufGehe(ev.shiftKey ? 1 : -1); }
      else if ((ev.ctrlKey || ev.metaKey) && !feld && ev.key === 'y') { ev.preventDefault(); verlaufGehe(1); }
      else if (ev.key === 'Escape' && !$('#kiDialog').open && !feld) { zeichnenSetzen(!UI.zeichnen); karteZeichnen(); }
    });
  }
  function formularFuellen(behalteAkt) {
    $('#zBereich').value = E.ziel.bereich;
    $('#vText').value = E.vorschlag.text; $('#vName').value = E.vorschlag.felder.name || '';
    $('#vVon').value = E.vorschlag.felder.von == null ? '' : E.vorschlag.felder.von; $('#vBis').value = E.vorschlag.felder.bis == null ? '' : E.vorschlag.felder.bis;
    $('#vGeoTyp').value = E.vorschlag.geometrie ? E.vorschlag.geometrie.typ : '';
    $('#eName').value = E.ebene.name; $('#eFarbe').value = E.ebene.farbe; $('#eBeschreibung').value = E.ebene.beschreibung; $('#eHinweis').value = E.ebene.hinweis;
    $('#bTitel').value = E.titel; $('#bBegruendung').value = E.begruendung;
    listeAnzeigen($('#eQuellen'), E.ebene.quellen, QF); listeAnzeigen($('#bBelege'), E.belege, BF);
    if (!behalteAkt || AKT >= E.ebene.objekte.length) AKT = E.ebene.objekte.length ? 0 : -1;
    $('#eMeta').open = !E.ebene.name || !E.ebene.beschreibung;
    ebeneKopf(); jahrTexte();
  }

  /* ---------- Start ---------- */
  E = laden();
  try { history.replaceState({ ansicht: 'start' }, ''); } catch (e) {}
  json('data/land.json').then(function (d) { D.land = d; karteEinrichten(); }).then(function () {
    verdrahten(); formularFuellen(); zeichnenSetzen(true); ausgabe(); verlaufJetzt();
    // Aufruf aus dem Globus: editor.html?ziel=<bereich>:<id>; Tafelbilder öffnet js/tafelbild-editor.js (?tafelbild=, ?neu)
    var q = new URLSearchParams(location.search), z = q.get('ziel'); if (!q.has('tafelbild') && !q.has('neu')) ansicht('start', true);
    if (q.has('ki')) kiOeffnen(1);
    if (!z || !Themen.BEREICHE[z.split(':')[0]]) return;
    var bereich = z.split(':')[0], id = z.split(':').slice(1).join(':');
    return bestandLaden(bereich).then(function () {
      bereichOeffnen(bereich); E.ziel.id = id; var x = bereich === 'reich-gebiet' ? G.reiche.filter(function (a) { return a.id === id; })[0] : auswahl(bereich).filter(function (a) { return a.wert === id; })[0];
      E.ziel.name = x ? x.text || x.name : ''; E.ziel.datei = x && x.datei || ''; zielAnzeigen(true); aenderung(); verlaufJetzt();
    });
  }).catch(function (e) {
    console.error(e);
    document.body.insertBefore(el('p', 'ladefehler', 'Daten konnten nicht geladen werden (Seite über einen Webserver öffnen): ' + e.message), document.body.children[1]);
  });
})();
