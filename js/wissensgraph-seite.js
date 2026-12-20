/* ChronoGlobe · Seite „Ort & Zeit“ (ort-und-zeit.html; intern Wissensgraph-Pipeline): Formular, Karte, Ablauf, Ergebnis.
   Die Logik steckt in js/wissensgraph.js; hier nur Oberfläche. Diese Seite darf – anders als Globus und Tafelbilder – die
   Abfragedienste von Wikidata und FactGrid erreichen (js/csp.js, docs/REGELN.md Regel 6); erst auf Knopfdruck.
   Weitergabe an den Globus wie beim Editor über den localStorage dieses Browsers:
     'cg.wissensgraph.vorschau' → app.html?modus=frei&vorschau=wissensgraph
     'cg.editor.entwurf'        → editor.html (als Beitrag „neue Ebene“)
   Ortssuche über Nominatim (OpenStreetMap): nur auf Knopfdruck, höchstens eine Anfrage pro Sekunde, Antworten zwischengespeichert.
   Aufruf aus dem Globus (Menü „Ort & Zeit prüfen“): ort-und-zeit.html?ort=…&von=…&bis=…[&zentrum=lng,lat&km=…][&start=1] */
(function () {
  'use strict';
  var W = window.Wissensgraph, KAT = W.KATEGORIEN, BREIT = 960, HOCH = 480;
  var VORSCHAU = 'cg.wissensgraph.vorschau', MERKEN = 'cg.wissensgraph.konfig', EDITOR = 'cg.editor.entwurf';
  var S = { letzt: null, roh: {}, lauf: null, sort: { feld: 'von', ab: false }, dateiZweck: null, land: null, flaeche: null };
  var ORTE = 'cg.wissensgraph.orte';   // Zwischenspeicher der Ortssuche (sessionStorage), wie Nominatim es verlangt

  function $(s) { return document.querySelector(s); }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function toast(t) { var x = $('#toast'); x.textContent = t; x.classList.add('zeigen'); clearTimeout(toast.t); toast.t = setTimeout(function () { x.classList.remove('zeigen'); }, 4200); }
  function zahl(id) { var v = parseFloat($(id).value); return isFinite(v) ? v : null; }
  function ganz(id) { var v = parseInt($(id).value, 10); return isFinite(v) ? v : null; }
  function herunterladen(name, inhalt, typ) {
    var b = new Blob([inhalt], { type: typ || 'application/json' }), a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function json(u) { return fetch(window.cgUrl ? cgUrl(u) : u).then(function (r) { if (!r.ok) throw new Error(u + ': HTTP ' + r.status); return r.json(); }); }

  /* ---------- Formular ⇄ Konfiguration ---------- */
  function raumArt() { return (document.querySelector('input[name=rArt]:checked') || {}).value || 'kreis'; }
  function konfigAusFormular() {
    var art = raumArt(), raum = art === 'welt' ? { art: 'welt' } : art === 'kreis'
      ? { art: 'kreis', zentrum: [zahl('#rLng'), zahl('#rLat')], radius_km: zahl('#rKm') }
      : art === 'flaeche' ? (S.flaeche || { art: 'flaeche' })
      : { art: 'rechteck', box: [zahl('#rW'), zahl('#rS'), zahl('#rO'), zahl('#rN')] };
    var k = {
      format: W.FORMAT, zeit: { von: ganz('#zVon'), bis: ganz('#zBis') }, raum: raum,
      kategorien: W.REIHENFOLGE.filter(function (id) { var c = $('#kat-' + id); return c && c.checked; }),
      quellen: ['wikidata', 'factgrid'].filter(function (q) { return $('#q' + q[0].toUpperCase() + q.slice(1)).checked; }),
      hoechstens: ganz('#oMax') || 300, ueber_ort: $('#oOrt').checked, nur_mit_artikel: $('#oArtikel').checked,
      strategie: $('#oStrategie').value, sprache: $('#oSprache').value
    };
    if ($('#eName').value.trim()) k.name = $('#eName').value.trim();
    if ($('#eId').value.trim()) k.id = $('#eId').value.trim();
    if ($('#eFarbe').dataset.gesetzt) k.farbe = $('#eFarbe').value;
    return k;
  }
  function formularAusKonfig(roh) {
    var k = W.konfigNormal(roh);
    $('#zVon').value = k.zeit.von; $('#zBis').value = k.zeit.bis; $('#zVorlage').value = '';
    var r = k.raum;
    if (r.art === 'flaeche') S.flaeche = r;
    $('#rArtFlaeche').hidden = !S.flaeche;
    document.querySelector('input[name=rArt][value=' + r.art + ']').checked = true;
    if (r.art === 'kreis') { $('#rLng').value = r.zentrum[0]; $('#rLat').value = r.zentrum[1]; $('#rKm').value = r.radius_km; }
    if (r.art === 'rechteck') { $('#rW').value = r.box[0]; $('#rS').value = r.box[1]; $('#rO').value = r.box[2]; $('#rN').value = r.box[3]; }
    $('#rVorlage').value = '';
    W.REIHENFOLGE.forEach(function (id) { $('#kat-' + id).checked = k.kategorien.indexOf(id) >= 0; });
    $('#qWikidata').checked = k.quellen.indexOf('wikidata') >= 0; $('#qFactgrid').checked = k.quellen.indexOf('factgrid') >= 0;
    $('#oMax').value = k.hoechstens; $('#oOrt').checked = k.ueber_ort; $('#oArtikel').checked = k.nur_mit_artikel;
    $('#oStrategie').value = k.strategie; $('#oSprache').value = k.sprache;
    $('#eName').value = roh.name || ''; $('#eId').value = roh.id || '';
    if (roh.farbe) { $('#eFarbe').value = k.farbe; $('#eFarbe').dataset.gesetzt = '1'; } else delete $('#eFarbe').dataset.gesetzt;
    aktualisieren();
  }

  function aktualisieren() {
    var art = raumArt();
    $('#rKreis').hidden = art !== 'kreis'; $('#rRechteck').hidden = art !== 'rechteck'; $('#rFlaeche').hidden = art !== 'flaeche' || !S.flaeche;
    $('#rArtFlaeche').hidden = !S.flaeche;
    if (S.flaeche) {
      $('#rFlaecheName').textContent = S.flaeche.name;
      $('#rFlaecheInfo').textContent = 'Umriss' + (S.flaeche.osm ? ' aus OpenStreetMap (' + S.flaeche.osm + ')' : '') + ' · ' +
        Math.round(W.geometrieKm2(S.flaeche.geometrie)).toLocaleString('de-DE') + ' km²' + (S.flaeche.wikidata ? ' · Wikidata ' + S.flaeche.wikidata : '');
    }
    $('#rText').textContent = art === 'rechteck' ? 'Auf der Karte ein Rechteck aufziehen (verschieben: mit gedrückter Alt-Taste ziehen).'
      : art === 'kreis' ? 'Ein Klick auf die Karte setzt die Mitte des Umkreises. Ziehen verschiebt die Karte.'
      : art === 'flaeche' ? 'Gesucht wird im umschließenden Rechteck; danach zählt nur, was innerhalb des Umrisses liegt.'
      : 'Weltweit – je Thema werden die bekanntesten Treffer genommen.';
    var fg = $('#qFactgrid').checked; $('#fgHinweis').hidden = !fg; $('#startFg').hidden = !fg;
    var k = konfigAusFormular(), f = W.konfigPruefen(W.konfigNormal(k));
    var z = k.zeit;
    $('#zText').textContent = (z.von != null && z.bis != null && z.von !== 0 && z.bis !== 0 ? W.spanneText(z.von, z.bis) + ' · ' : '') + 'v. Chr. als negative Zahl, z. B. -44 für 44 v. Chr.';
    $('#kFehler').textContent = f.length ? f.join(' · ') : '';
    $('#btnStart').disabled = !!f.length || !!S.lauf;
    if (!f.length) {
      var n = W.konfigNormal(k);
      $('#kInfo').textContent = W.raumText(n.raum) + ' · ' + Math.round(W.flaecheKm2(n.raum)).toLocaleString('de-DE') + ' km² · Suche: ' + (W.strategie(n) === 'raum' ? 'erst Raum' : 'erst Thema');
      $('#eName').placeholder = n.name; $('#eId').placeholder = W.slug(n.name);
      if (!$('#eFarbe').dataset.gesetzt) $('#eFarbe').value = n.farbe;
      try { localStorage.setItem(MERKEN, JSON.stringify(k)); } catch (e) {}
    }
    raumZeichnen();
  }

  function formularBauen() {
    W.ZEIT_VORLAGEN.forEach(function (v) { var o = el('option', null, v.name); o.value = v.id; $('#zVorlage').appendChild(o); });
    W.RAUM_VORLAGEN.forEach(function (v) { var o = el('option', null, v.name); o.value = v.id; $('#rVorlage').appendChild(o); });
    var box = $('#kKategorien');
    W.REIHENFOLGE.forEach(function (id) {
      var k = KAT[id], l = el('label', 'haken wg-kat'), c = el('input'), i = el('i');
      c.type = 'checkbox'; c.id = 'kat-' + id; c.checked = !!k.standard; i.style.background = k.farbe;
      l.appendChild(c); l.appendChild(i); l.appendChild(document.createTextNode(k.name));
      if (id === 'gebaeude') l.title = 'Sehr viele Treffer – nur für kleine Räume sinnvoll';
      box.appendChild(l);
    });
    $('#zVorlage').addEventListener('change', function () {
      var v = W.ZEIT_VORLAGEN.filter(function (x) { return x.id === this.value; }, this)[0];
      if (v) { $('#zVon').value = v.von; $('#zBis').value = v.bis; } aktualisieren();
    });
    $('#rVorlage').addEventListener('change', function () {
      var v = W.RAUM_VORLAGEN.filter(function (x) { return x.id === this.value; }, this)[0]; if (!v) return;
      var r = v.raum; document.querySelector('input[name=rArt][value=' + r.art + ']').checked = true;
      if (r.art === 'kreis') { $('#rLng').value = r.zentrum[0]; $('#rLat').value = r.zentrum[1]; $('#rKm').value = r.radius_km; }
      if (r.art === 'rechteck') { $('#rW').value = r.box[0]; $('#rS').value = r.box[1]; $('#rO').value = r.box[2]; $('#rN').value = r.box[3]; }
      aktualisieren(); einpassen();
    });
    ['#zVon', '#zBis'].forEach(function (s) { $(s).addEventListener('input', function () { $('#zVorlage').value = ''; aktualisieren(); }); });
    ['#rLng', '#rLat', '#rKm', '#rW', '#rS', '#rO', '#rN'].forEach(function (s) { $(s).addEventListener('input', function () { $('#rVorlage').value = ''; aktualisieren(); }); });
    document.querySelectorAll('input[name=rArt]').forEach(function (r) { r.addEventListener('change', function () {
      if (raumArt() === 'rechteck' && $('#rW').value === '') { var b = sichtbarerAusschnitt(); $('#rW').value = b[0]; $('#rS').value = b[1]; $('#rO').value = b[2]; $('#rN').value = b[3]; }
      $('#rVorlage').value = ''; aktualisieren(); einpassen();
    }); });
    document.querySelectorAll('.formular input, .formular select').forEach(function (x) { x.addEventListener('change', aktualisieren); });
    $('#eFarbe').addEventListener('input', function () { this.dataset.gesetzt = '1'; });
  }

  /* ---------- Karte (d3, Plattkarte) ---------- */
  var K = { svg: null, g: null, proj: null, pfad: null, k: 1, zoom: null };
  function karteBauen() {
    var svg = d3.select('#karte').attr('viewBox', '0 0 ' + BREIT + ' ' + HOCH);
    K.proj = d3.geoEquirectangular().fitSize([BREIT, HOCH], { type: 'Sphere' }); K.pfad = d3.geoPath(K.proj);
    K.svg = svg; K.g = svg.append('g');
    K.g.append('path').attr('class', 'meer').attr('d', K.pfad({ type: 'Sphere' }));
    K.g.append('path').attr('class', 'netz').attr('d', K.pfad(d3.geoGraticule10()));
    if (S.land) K.g.append('path').attr('class', 'land').attr('d', K.pfad(S.land));
    if (S.staaten) K.g.append('path').attr('class', 'grenzen').attr('d', K.pfad(S.staaten));   // heutige Grenzen zur Orientierung
    K.raum = K.g.append('g').attr('class', 'wg-raum'); K.punkte = K.g.append('g').attr('class', 'wg-punkte'); K.ziehen = K.g.append('rect').attr('class', 'wg-ziehen').attr('display', 'none');
    K.zoom = d3.zoom().scaleExtent([1, 400]).translateExtent([[0, 0], [BREIT, HOCH]]).clickDistance(4)
      .filter(function (ev) { return ev.type === 'wheel' || ev.type === 'dblclick' || ev.type.indexOf('touch') === 0 || raumArt() !== 'rechteck' || ev.altKey || ev.button === 1; })
      .on('zoom', function (ev) { K.k = ev.transform.k; K.g.attr('transform', ev.transform); punkteGroesse(); });
    svg.call(K.zoom).on('dblclick.zoom', null);
    // Rechteck aufziehen
    var start = null;
    svg.on('pointerdown.rechteck', function (ev) {
      if (raumArt() !== 'rechteck' || ev.altKey || ev.button !== 0) return;
      start = lngLat(ev); if (!start) return; svg.node().setPointerCapture(ev.pointerId);
    }).on('pointermove.rechteck', function (ev) {
      var ll = lngLat(ev);
      if (ll) $('#kInfo').dataset.maus = ll[1].toFixed(2) + '° N · ' + ll[0].toFixed(2) + '° O';
      if (!start || !ll) return;
      var a = K.proj(start), b = K.proj(ll);
      K.ziehen.attr('display', null).attr('x', Math.min(a[0], b[0])).attr('y', Math.min(a[1], b[1])).attr('width', Math.abs(a[0] - b[0])).attr('height', Math.abs(a[1] - b[1]));
    }).on('pointerup.rechteck', function (ev) {
      if (!start) return; var ll = lngLat(ev), s = start; start = null; K.ziehen.attr('display', 'none');
      if (!ll || Math.abs(ll[0] - s[0]) < 0.05 || Math.abs(ll[1] - s[1]) < 0.05) return;
      var r = function (x) { return Math.round(x * 100) / 100; };
      $('#rW').value = r(Math.min(s[0], ll[0])); $('#rO').value = r(Math.max(s[0], ll[0])); $('#rS').value = r(Math.min(s[1], ll[1])); $('#rN').value = r(Math.max(s[1], ll[1]));
      $('#rVorlage').value = ''; aktualisieren();
    });
    svg.on('click.kreis', function (ev) {
      if (raumArt() !== 'kreis' || ev.defaultPrevented) return;
      var ll = lngLat(ev); if (!ll) return;
      $('#rLng').value = Math.round(ll[0] * 1000) / 1000; $('#rLat').value = Math.round(ll[1] * 1000) / 1000; $('#rVorlage').value = ''; aktualisieren();
    });
    $('#kEinpassen').addEventListener('click', einpassen);
    $('#kWelt').addEventListener('click', function () { K.svg.transition().duration(450).call(K.zoom.transform, d3.zoomIdentity); });
  }
  function lngLat(ev) { var t = d3.zoomTransform(K.svg.node()), p = d3.pointer(ev, K.svg.node()), ll = K.proj.invert(t.invert(p)); return ll && isFinite(ll[0]) && Math.abs(ll[1]) <= 90 ? ll : null; }
  function sichtbarerAusschnitt() {
    var t = d3.zoomTransform(K.svg.node()), a = K.proj.invert(t.invert([0, HOCH])), b = K.proj.invert(t.invert([BREIT, 0])), r = function (x) { return Math.round(x * 10) / 10; };
    var w = r(Math.max(-180, a[0])), o = r(Math.min(180, b[0])), s = r(Math.max(-90, a[1])), n = r(Math.min(90, b[1]));
    return t.k < 1.5 ? [5, 45, 20, 56] : [w, s, o, n];
  }
  function raumGeo() {
    var k = W.konfigNormal(konfigAusFormular()), r = k.raum;
    if (W.konfigPruefen(k).some(function (f) { return /^raum/.test(f); })) return null;
    if (r.art === 'kreis') return d3.geoCircle().center(r.zentrum).radius(r.radius_km / 111.195).precision(2)();
    if (r.art === 'flaeche') return d3Umriss(r.geometrie);
    if (r.art === 'rechteck') {
      var b = r.box, o = b[2] >= b[0] ? b[2] : b[2] + 360, pts = [], i;
      for (i = 0; i <= 20; i++) pts.push([b[0] + (o - b[0]) * i / 20, b[1]]);
      for (i = 0; i <= 20; i++) pts.push([o - (o - b[0]) * i / 20, b[3]]);
      pts.push([b[0], b[1]]);
      return { type: 'Polygon', coordinates: [pts.map(function (p) { return [p[0] > 180 ? p[0] - 360 : p[0], p[1]]; }).reverse()] };
    }
    return null;
  }
  /* d3 erwartet Außenringe im Uhrzeigersinn (umgekehrt zu GeoJSON nach RFC 7946). Größer als die halbe Erde → umdrehen. */
  function d3Umriss(g) {
    var polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    return { type: 'MultiPolygon', coordinates: polys.map(function (poly) {
      return poly.map(function (ring, i) {
        var t = { type: 'Polygon', coordinates: [ring] }, gross = d3.geoArea(t) > 2 * Math.PI;
        return (i === 0 ? gross : !gross) ? ring.slice().reverse() : ring;   // Löcher andersherum
      });
    }) };
  }
  function raumZeichnen() {
    if (!K.raum) return;
    var g = raumGeo(); K.raum.selectAll('*').remove();
    if (g) K.raum.append('path').attr('d', K.pfad(g));
  }
  function einpassen() {
    var g = raumGeo();
    if (!g) { K.svg.transition().duration(450).call(K.zoom.transform, d3.zoomIdentity); return; }
    var b = K.pfad.bounds(g), dx = b[1][0] - b[0][0], dy = b[1][1] - b[0][1];
    var k = Math.max(1, Math.min(400, 0.8 / Math.max(dx / BREIT, dy / HOCH)));
    K.svg.transition().duration(650).call(K.zoom.transform, d3.zoomIdentity.translate(BREIT / 2 - k * (b[0][0] + b[1][0]) / 2, HOCH / 2 - k * (b[0][1] + b[1][1]) / 2).scale(k));
  }
  function punkteZeichnen(L) {
    var tip = $('#kTip');
    var p = K.punkte.selectAll('circle').data(L, function (d) { return d.quelle + d.qid; });
    p.exit().remove();
    p.enter().append('circle').merge(p)
      .attr('cx', function (d) { return K.proj(d.koordinaten)[0]; }).attr('cy', function (d) { return K.proj(d.koordinaten)[1]; })
      .attr('fill', function (d) { return KAT[d.kategorie].farbe; }).classed('unsicher', function (d) { return d.unsicher; })
      .on('pointerenter', function (ev, d) {
        tip.hidden = false; tip.textContent = '';
        tip.appendChild(el('b', null, d.name)); tip.appendChild(el('span', null, KAT[d.kategorie].einzahl + ' · ' + W.spanneText(d.von, d.bis) + ' · ' + d.epoche));
        if (d.lage === 'ort') tip.appendChild(el('span', 'warn', 'Lage über den Ort „' + (d.ort || '?') + '“'));
        var r = $('#karte').getBoundingClientRect(), box = $('.wg-kartenbox').getBoundingClientRect();
        tip.style.left = (ev.clientX - box.left + 12) + 'px'; tip.style.top = (ev.clientY - box.top + 12) + 'px'; void r;
      })
      .on('pointerleave', function () { tip.hidden = true; })
      .on('click', function (ev, d) { ev.stopPropagation(); zeileZeigen(d); });
    punkteGroesse();
    var leg = $('#kLegende'); leg.textContent = '';
    W.REIHENFOLGE.forEach(function (id) {
      var n = L.filter(function (d) { return d.kategorie === id; }).length; if (!n) return;
      var s = el('span'), i = el('i'); i.style.background = KAT[id].farbe; s.appendChild(i); s.appendChild(document.createTextNode(KAT[id].name + ' ' + n)); leg.appendChild(s);
    });
    if (L.some(function (d) { return d.unsicher; })) { var u = el('span', 'unsicher'); u.appendChild(el('i')); u.appendChild(document.createTextNode('unsicher (Ort, Datierung)')); leg.appendChild(u); }
  }
  function punkteGroesse() { if (K.punkte) K.punkte.selectAll('circle').attr('r', 4.5 / K.k); }   // gleich groß auf dem Bildschirm

  /* ---------- Zeitliche Einordnung: Streifen je Thema über den gewählten Zeitraum ---------- */
  function zeitleisteZeichnen(L, k) {
    var svg = d3.select('#zeitleiste'); svg.selectAll('*').remove();
    var kats = W.REIHENFOLGE.filter(function (id) { return L.some(function (d) { return d.kategorie === id; }); });
    var B = 900, zeile = 22, oben = 22, H = oben + Math.max(1, kats.length) * zeile + 14, links = 230;
    svg.attr('viewBox', '0 0 ' + B + ' ' + H);
    var x = d3.scaleLinear().domain([k.zeit.von, k.zeit.bis]).range([links, B - 10]).clamp(true);
    W.EPOCHEN.forEach(function (e, i) {
      var a = Math.max(e.von, k.zeit.von), b = Math.min(e.bis, k.zeit.bis); if (a > b) return;
      svg.append('rect').attr('class', 'ep ep' + (i % 2)).attr('x', x(a)).attr('y', 0).attr('width', Math.max(1, x(b) - x(a))).attr('height', H);
      svg.append('text').attr('class', 'eplbl').attr('x', x(a) + 4).attr('y', 13).text(e.name);
    });
    kats.forEach(function (id, i) {
      var y = oben + i * zeile + zeile / 2, Lk = L.filter(function (d) { return d.kategorie === id; });
      svg.append('text').attr('class', 'katlbl').attr('x', links - 8).attr('y', y + 4).attr('text-anchor', 'end').text(KAT[id].name + ' (' + Lk.length + ')');
      Lk.forEach(function (d) {
        var bis = d.bis == null ? k.zeit.bis : d.bis, a = x(d.von), b = x(bis);
        var s = b - a < 2.5 ? svg.append('circle').attr('cx', a).attr('cy', y).attr('r', 3) : svg.append('rect').attr('x', a).attr('y', y - 3).attr('width', b - a).attr('height', 6).attr('rx', 3);
        s.attr('fill', KAT[id].farbe).attr('class', d.unsicher ? 'unsicher' : null).append('title').text(d.name + ' · ' + W.spanneText(d.von, d.bis));
      });
    });
    var ax = svg.append('g').attr('class', 'achse').attr('transform', 'translate(0,' + (H - 4) + ')');
    x.ticks(8).forEach(function (t) { if (t === 0) return; ax.append('text').attr('x', x(t)).attr('y', 0).attr('text-anchor', 'middle').text(t < 0 ? -t + ' v.' : t); });
  }

  /* ---------- Ergebnis ---------- */
  function ergebnisZeigen(erg) {
    S.letzt = erg; S.roh = erg.roh;
    var b = erg.bericht, L = erg.daten;
    $('#teilErgebnis').hidden = false;
    $('#eZahl').textContent = L.length + ' Objekte';
    var kz = $('#eKennzahlen'); kz.textContent = '';
    function chip(t, farbe, cls) { var c = el('span', 'wg-chip' + (cls ? ' ' + cls : '')); if (farbe) { var i = el('i'); i.style.background = farbe; c.appendChild(i); } c.appendChild(document.createTextNode(t)); kz.appendChild(c); }
    Object.keys(b.je_kategorie).forEach(function (id) { chip(b.je_kategorie[id] + ' ' + KAT[id].name, KAT[id].farbe); });
    W.EPOCHEN.forEach(function (e) { if (b.je_epoche[e.name]) chip(b.je_epoche[e.name] + ' · ' + e.name, null, 'ep'); });
    if (b.unsicher) chip(b.unsicher + ' unsicher', null, 'warn');
    var v = b.verworfen; if (v.raum + v.zeit + v.doppelt) chip('verworfen: ' + [v.raum && v.raum + ' außerhalb des Raums', v.zeit && v.zeit + ' außerhalb der Zeit', v.doppelt && v.doppelt + ' doppelt'].filter(Boolean).join(', '), null, 'leise');
    if (b.grenze_erreicht.length) chip('Höchstzahl erreicht – es gibt vermutlich mehr', null, 'warn');
    punkteZeichnen(L); zeitleisteZeichnen(L, erg.konfiguration); tabelleZeigen();
    $('#eBefehl').textContent = befehl(erg.konfiguration);
    var dl = function (s) { $(s).disabled = !L.length; };
    ['#btnGlobus', '#btnEbene', '#btnCsv', '#btnEditor'].forEach(dl);
  }
  function tabelleZeigen() {
    if (!S.letzt) return;
    var q = $('#eFilter').value.trim().toLowerCase(), nurU = $('#eUnsicher').checked, f = S.sort.feld;
    var L = S.letzt.daten.filter(function (d) {
      return (!nurU || d.unsicher) && (!q || [d.name, d.beschreibung, d.epoche, d.land, d.ort, KAT[d.kategorie].name, d.qid].join(' ').toLowerCase().indexOf(q) >= 0);
    }).sort(function (a, b) {
      var x = a[f], y = b[f], r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x || '').localeCompare(String(y || ''), 'de');
      return S.sort.ab ? -r : r;
    });
    var tb = $('#eTabelle'); tb.textContent = '';
    L.slice(0, 1500).forEach(function (d) {
      var tr = el('tr'); tr.id = 'z-' + d.quelle + d.qid; if (d.unsicher) tr.className = 'unsicher';
      var n = el('td'), a = el('a', null, d.name); a.href = d.wikipedia || d.datensatz; a.target = '_blank'; a.rel = 'noopener'; n.appendChild(a);
      if (d.beschreibung) n.appendChild(el('small', null, d.beschreibung));
      var k = el('td'), i = el('i', 'punkt'); i.style.background = KAT[d.kategorie].farbe; k.appendChild(i); k.appendChild(document.createTextNode(KAT[d.kategorie].einzahl));
      var z = el('td', null, W.spanneText(d.von, d.bis)); z.appendChild(el('small', null, (W.GENAU[d.genau] || 'ungenau') + (d.schwankt ? ' · Angaben schwanken' : '')));
      var e = el('td', null, d.epochen.join(' – '));
      var l = el('td', null, d.lage === 'ort' ? 'über den Ort' : 'Koordinate'); if (d.lage === 'ort') l.appendChild(el('small', null, d.ort)); if (d.land) l.appendChild(el('small', null, 'heute: ' + d.land));
      var qu = el('td'); [{ quelle: d.quelle, qid: d.qid, datensatz: d.datensatz }].concat(d.auch).forEach(function (x) {
        var a2 = el('a', 'wg-qid', (x.quelle === 'wikidata' ? 'WD ' : 'FG ') + x.qid); a2.href = x.datensatz; a2.target = '_blank'; a2.rel = 'noopener'; qu.appendChild(a2);
      });
      [n, k, z, e, l, qu].forEach(function (c) { tr.appendChild(c); }); tb.appendChild(tr);
    });
    if (L.length > 1500) { var tr = el('tr'), td = el('td', 'hint', 'Weitere ' + (L.length - 1500) + ' Zeilen – bitte filtern oder die Tabelle herunterladen.'); td.colSpan = 6; tr.appendChild(td); tb.appendChild(tr); }
    document.querySelectorAll('th[data-sort]').forEach(function (th) { th.classList.toggle('sortiert', th.dataset.sort === f); th.classList.toggle('ab', th.dataset.sort === f && S.sort.ab); });
  }
  function zeileZeigen(d) {
    $('#eFilter').value = ''; $('#eUnsicher').checked = false; tabelleZeigen();
    var tr = document.getElementById('z-' + d.quelle + d.qid); if (!tr) return;
    tr.scrollIntoView({ behavior: 'smooth', block: 'center' }); tr.classList.add('blink'); setTimeout(function () { tr.classList.remove('blink'); }, 1600);
  }
  function befehl(k) {
    var r = k.raum;
    if (r.art === 'flaeche') return 'node tools/wissensgraph.js wissensgraph-' + k.id + '.json\n# Konfiguration mit Umriss über „Konfiguration speichern“ sichern\n' +
      '# (oder: --raum flaeche:umriss.geojson mit einer GeoJSON-Datei)';
    var raum = r.art === 'welt' ? 'welt' : r.art === 'kreis' ? 'kreis:' + r.zentrum.join(',') + ',' + r.radius_km : 'rechteck:' + r.box.join(',');
    var t = ['node tools/wissensgraph.js', '--zeit ' + k.zeit.von + ':' + k.zeit.bis, '--raum ' + raum, '--kategorien ' + k.kategorien.join(','), '--quellen ' + k.quellen.join(','),
      '--hoechstens ' + k.hoechstens, '--id ' + k.id];
    if (!k.ueber_ort) t.push('--ohne-ort'); if (k.nur_mit_artikel) t.push('--nur-mit-artikel');
    if (k.strategie !== 'auto') t.push('--strategie ' + k.strategie); if (k.sprache !== 'de') t.push('--sprache ' + k.sprache);
    return t.join(' \\\n  ');
  }

  /* ---------- Ablauf ---------- */
  var VER = {};
  function verlaufZeile(a) {
    var li = VER[a.schluessel];
    if (!li) {
      li = el('li', 'wartet'); li.appendChild(el('b', null, a.titel)); li.appendChild(el('span', 'st', 'wartet'));
      var t = el('div', 'tat'), o = el('a', null, 'Abfrage öffnen'); o.href = W.abfrageLink(a.quelle, a.sparql); o.target = '_blank'; o.rel = 'noopener'; t.appendChild(o);
      var imp = el('button', 'klein-knopf', 'Antwort einlesen'); imp.type = 'button'; imp.title = 'Ergebnis dieser Abfrage aus dem Query-Service als JSON einlesen';
      imp.addEventListener('click', function () { S.dateiZweck = { art: 'antwort', schluessel: a.schluessel }; $('#datei').click(); });
      t.appendChild(imp); li.appendChild(t);
      VER[a.schluessel] = li; $('#vListe').appendChild(li);
    }
    return li;
  }
  function melde(e) {
    var li = verlaufZeile(e.auftrag), st = li.querySelector('.st');
    if (e.art === 'start') { li.className = 'laeuft'; st.textContent = e.offline ? 'aus gespeicherten Antworten …' : 'läuft …'; }
    else if (e.art === 'auswahl') st.textContent = e.treffer + ' gefunden, hole Details …';
    else if (e.art === 'fertig') { li.className = 'fertig'; st.textContent = e.treffer + ' gefunden · ' + e.brauchbar + ' eingeordnet'; }
    else if (e.art === 'fehler') { li.className = 'fehler'; st.textContent = e.fehler; }
    $('#vStatus').textContent = e.nr + ' von ' + e.von;
  }
  function starten(rohVorhanden) {
    var k = W.konfigNormal(konfigAusFormular()), f = W.konfigPruefen(k);
    if (f.length) { toast(f[0]); return; }
    S.lauf = { abbruch: false }; var lauf = S.lauf;
    $('#btnStart').disabled = true; $('#btnAbbruch').hidden = false; $('#teilVerlauf').hidden = false;
    $('#vListe').textContent = ''; VER = {};
    W.auftraege(k).forEach(verlaufZeile);
    var holenNetz = W.holenMitFetch({ zeitlimit: 90000 });
    var holen = function (a) { return lauf.abbruch ? Promise.reject(new Error('abgebrochen')) : holenNetz(a); };
    W.ausfuehren(k, { holen: holen, roh: rohVorhanden || null, fortschritt: melde, pause_ms: 600 }).then(function (erg) {
      ergebnisZeigen(erg);
      var kaputt = erg.bericht.abfragen.filter(function (x) { return !x.ok; }).length;
      toast(erg.daten.length + ' Objekte eingeordnet' + (kaputt ? ' · ' + kaputt + ' Abfrage(n) gescheitert – siehe Liste' : '') + '.');
      $('#vStatus').textContent = kaputt ? kaputt + ' gescheitert' : 'alle fertig';
    }, function (e) { toast(e.message); }).then(function () {
      S.lauf = null; $('#btnAbbruch').hidden = true; aktualisieren();
      $('#teilErgebnis').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  /* ---------- Ortssuche (Nominatim) ---------- */
  var SUCHE = { letzte: 0, laeuft: false };
  function orteCache() { try { return JSON.parse(sessionStorage.getItem(ORTE) || '{}') || {}; } catch (e) { return {}; } }
  function orteMerken(url, j) {
    var c = orteCache(); c[url] = j;
    var k = Object.keys(c); while (k.length > 30) delete c[k.shift()];
    try { sessionStorage.setItem(ORTE, JSON.stringify(c)); } catch (e) { /* zu groß: dann eben ohne Zwischenspeicher */ }
  }
  function ortSuchen(text) {
    var a = W.ortsucheAnfrage(text, $('#oSprache').value);
    if (a.fehler) { toast(a.fehler); return Promise.resolve([]); }
    if (a.raum) return Promise.resolve([{ name: a.name, art: 'Koordinate', bezeichnung: a.name, raum: a.raum, umriss: false }]);
    var c = orteCache()[a.url];
    if (c) return Promise.resolve(W.ortsucheAuswerten(c));
    if (SUCHE.laeuft) return Promise.reject(new Error('Die Suche läuft noch.'));
    SUCHE.laeuft = true;
    var warten = Math.max(0, SUCHE.letzte + 1100 - Date.now());   // Nominatim: höchstens eine Anfrage pro Sekunde
    return new Promise(function (r) { setTimeout(r, warten); }).then(function () {
      SUCHE.letzte = Date.now();
      return fetch(a.url, { headers: { 'Accept': 'application/json' }, referrerPolicy: 'strict-origin-when-cross-origin' });
    }).then(function (r) {
      if (!r.ok) throw new Error('Ortssuche: HTTP ' + r.status + (r.status === 429 ? ' – zu viele Anfragen, bitte kurz warten' : ''));
      return r.json();
    }, function () { throw new Error('Ortssuche nicht erreichbar (Netz oder Werbeblocker?).'); }).then(function (j) {
      orteMerken(a.url, j); return W.ortsucheAuswerten(j);
    }).then(function (x) { SUCHE.laeuft = false; return x; }, function (e) { SUCHE.laeuft = false; throw e; });
  }
  function trefferZeigen(L) {
    var ul = $('#rTreffer'); ul.textContent = ''; ul.hidden = false;
    if (!L.length) { ul.appendChild(el('li', 'leer', 'Nichts gefunden. Anders schreiben oder eine größere Einheit versuchen (Stadt, Kreis, Land).')); return; }
    L.forEach(function (t, i) {
      var li = el('li'), b = el('button'); b.type = 'button';
      b.appendChild(el('b', null, t.name));
      b.appendChild(el('span', 'art' + (t.umriss ? ' umriss' : ''), t.art + (t.umriss ? ' · Umriss' : t.raum.art === 'kreis' ? ' · Umkreis ' + t.raum.radius_km + ' km' : ' · Rechteck')));
      b.appendChild(el('small', null, t.bezeichnung)); b.title = t.bezeichnung;
      b.addEventListener('click', function () { trefferWaehlen(t); ul.querySelectorAll('button').forEach(function (x) { x.classList.remove('gewaehlt'); }); b.classList.add('gewaehlt'); });
      if (i === 0) b.classList.add('gewaehlt');
      li.appendChild(b); ul.appendChild(li);
    });
  }
  function trefferWaehlen(t) {
    var r = JSON.parse(JSON.stringify(t.raum));
    if (r.art === 'flaeche') S.flaeche = r;
    if (r.art === 'kreis') { $('#rLng').value = r.zentrum[0]; $('#rLat').value = r.zentrum[1]; $('#rKm').value = r.radius_km; }
    if (r.art === 'rechteck') { $('#rW').value = r.box[0]; $('#rS').value = r.box[1]; $('#rO').value = r.box[2]; $('#rN').value = r.box[3]; }
    $('#rArtFlaeche').hidden = !S.flaeche;
    document.querySelector('input[name=rArt][value=' + r.art + ']').checked = true;
    $('#rVorlage').value = ''; aktualisieren(); einpassen();
  }
  function sucheAusfuehren() {
    var t = $('#rSuche').value; $('#rSucheKnopf').disabled = true;
    return ortSuchen(t).then(function (L) {
      trefferZeigen(L); if (L.length) trefferWaehlen(L[0]);
      return L;
    }, function (e) { toast(e.message); return []; }).then(function (L) { $('#rSucheKnopf').disabled = false; return L; });
  }

  /* Aufruf aus dem Globus: ?ort=…&von=…&bis=…&zentrum=lng,lat&km=…&start=1 */
  function ausAdresse() {
    var q = new URLSearchParams(location.search), von = parseInt(q.get('von'), 10), bis = parseInt(q.get('bis'), 10), da = false;
    if (isFinite(von) && isFinite(bis)) { $('#zVon').value = von; $('#zBis').value = bis; $('#zVorlage').value = ''; da = true; }
    var z = (q.get('zentrum') || '').split(',').map(parseFloat), km = parseFloat(q.get('km'));
    if (z.length === 2 && z.every(isFinite)) {
      document.querySelector('input[name=rArt][value=kreis]').checked = true;
      $('#rLng').value = Math.round(z[0] * 1000) / 1000; $('#rLat').value = Math.round(z[1] * 1000) / 1000; $('#rKm').value = isFinite(km) && km > 0 ? Math.min(km, 5000) : 50;
      $('#rVorlage').value = ''; da = true;
    }
    if (da) aktualisieren();
    var ort = (q.get('ort') || '').trim(), start = q.get('start') === '1';
    if (!ort) { if (da) einpassen(); if (start && da) starten(null); return; }
    $('#rSuche').value = ort.slice(0, 200);
    sucheAusfuehren().then(function (L) { if (start && L.length) starten(null); });
  }

  /* ---------- Weitergabe ---------- */
  function csv(erg) {
    var kopf = 'id;quelle;kategorie;name;von;bis;genauigkeit;epoche;lage;ort;laenge;breite;land;unsicher;url';
    return '﻿' + kopf + '\n' + erg.daten.map(function (d, i) {
      var o = erg.ebene.objekte[i];
      return [o.id, d.quelle + ':' + d.qid, d.kategorie, d.name, d.von, d.bis == null ? '' : d.bis, W.GENAU[d.genau] || d.genau, d.epoche, d.lage, d.ort,
        d.koordinaten[0], d.koordinaten[1], d.land, d.unsicher ? 'ja' : '', o.url].map(function (x) { return '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"'; }).join(';');
    }).join('\n') + '\n';
  }
  function verdrahten() {
    $('#btnStart').addEventListener('click', function () { starten(null); });
    $('#rSucheForm').addEventListener('submit', function (ev) { ev.preventDefault(); sucheAusfuehren(); });
    $('#btnAbbruch').addEventListener('click', function () { if (S.lauf) { S.lauf.abbruch = true; toast('Wird nach der laufenden Abfrage abgebrochen.'); } });
    $('#eFilter').addEventListener('input', tabelleZeigen); $('#eUnsicher').addEventListener('change', tabelleZeigen);
    document.querySelectorAll('th[data-sort]').forEach(function (th) { th.addEventListener('click', function () {
      S.sort.ab = S.sort.feld === th.dataset.sort ? !S.sort.ab : false; S.sort.feld = th.dataset.sort; tabelleZeigen();
    }); });
    var konfigSpeichern = function () { var k = W.konfigNormal(konfigAusFormular()); herunterladen('wissensgraph-' + k.id + '.json', JSON.stringify(k, null, 2) + '\n'); };
    $('#btnKonfigSpeichern').addEventListener('click', konfigSpeichern); $('#btnKonfig2').addEventListener('click', konfigSpeichern);
    $('#btnKonfigLaden').addEventListener('click', function () { S.dateiZweck = { art: 'konfig' }; $('#datei').click(); });
    $('#btnRohLaden').addEventListener('click', function () { S.dateiZweck = { art: 'roh' }; $('#datei').click(); });
    $('#datei').addEventListener('change', function () {
      var f = this.files && this.files[0], zweck = S.dateiZweck || { art: 'konfig' }; this.value = ''; if (!f) return;
      f.text().then(function (t) {
        var j = JSON.parse(t);
        if (j && j.format === W.FORMAT) { formularAusKonfig(j); einpassen(); toast('Konfiguration geladen.'); return; }
        if (zweck.art === 'antwort' || (j && j.results && j.results.bindings)) {
          if (!zweck.schluessel) throw new Error('Bitte „Antwort einlesen“ in der Zeile der passenden Abfrage benutzen.');
          var roh = Object.assign({}, S.roh); roh[zweck.schluessel] = j.auswahl ? j : { auswahl: j, details: [] };
          toast('Antwort übernommen – die Pipeline läuft mit den vorhandenen Antworten erneut.'); starten(roh); return;
        }
        if (j && typeof j === 'object' && Object.keys(j).every(function (s) { return j[s] && j[s].auswahl; })) { toast('Rohdaten geladen – Auswertung ohne Netz.'); starten(j); return; }
        throw new Error('Unbekanntes Format (erwartet: Konfiguration, Rohdaten oder SPARQL-JSON).');
      }).catch(function (e) { toast('Datei: ' + e.message); });
    });
    $('#btnEbene').addEventListener('click', function () { herunterladen(S.letzt.ebene.id + '.json', JSON.stringify(S.letzt.ebene, null, 1) + '\n'); });
    $('#btnBericht').addEventListener('click', function () { herunterladen(S.letzt.ebene.id + '.bericht.json', JSON.stringify(S.letzt.bericht, null, 1) + '\n'); });
    $('#btnRoh').addEventListener('click', function () { herunterladen(S.letzt.ebene.id + '.roh.json', JSON.stringify(S.letzt.roh) + '\n'); });
    $('#btnCsv').addEventListener('click', function () { herunterladen(S.letzt.ebene.id + '.csv', csv(S.letzt), 'text/csv;charset=utf-8'); });
    $('#btnBefehl').addEventListener('click', function () {
      var t = $('#eBefehl').textContent;
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast('Befehl kopiert.'); }, function () { toast('Kopieren nicht möglich – bitte markieren.'); });
    });
    $('#btnGlobus').addEventListener('click', function () {
      try { localStorage.setItem(VORSCHAU, JSON.stringify(S.letzt.ebene)); }
      catch (e) { toast('Vorschau nicht möglich: Der Browser erlaubt keinen (so großen) lokalen Speicher. Höchstzahl senken.'); return; }
      window.open('app.html?modus=frei&vorschau=wissensgraph', '_blank', 'noopener');
    });
    $('#btnEditor').addEventListener('click', function () {
      var alt = null; try { alt = JSON.parse(localStorage.getItem(EDITOR) || 'null'); } catch (e) {}
      if (alt && alt.art && !window.confirm('Im Editor liegt schon ein Entwurf („' + (alt.titel || 'ohne Titel') + '“). Ersetzen?')) return;
      var e = S.letzt.ebene, k = S.letzt.konfiguration;
      var beitrag = { format: 'chronoglobe-beitrag/1', art: 'neue-ebene', titel: e.name,
        begruendung: 'Automatisch mit „Ort & Zeit“ (ort-und-zeit.html) erzeugt (' + W.spanneText(k.zeit.von, k.zeit.bis) + ', ' + W.raumText(k.raum) + '). Lage und Datierung bitte vor dem Einreichen prüfen.',
        belege: e.quellen.map(function (q) { return { zitat: q.zitat, url: q.url || '' }; }), ebene: e };
      try { localStorage.setItem(EDITOR, JSON.stringify(beitrag)); } catch (x) { toast('Lokaler Speicher nicht verfügbar.'); return; }
      window.open('editor.html', '_blank', 'noopener');
    });
  }

  /* ---------- Start ---------- */
  formularBauen(); verdrahten();
  Promise.all([json('data/land.json').catch(function () { return null; }), json('data/staaten_heute.json').catch(function () { return null; })]).then(function (x) {
    var l = x[0]; if (l) S.land = l.type === 'Feature' ? l : { type: 'Feature', geometry: l.geometry || l };
    if (x[1] && x[1].features) S.staaten = { type: 'FeatureCollection', features: x[1].features };
  }).then(function () {
    karteBauen();
    var alt = null; try { alt = JSON.parse(localStorage.getItem(MERKEN) || 'null'); } catch (e) {}
    if (alt && alt.zeit) formularAusKonfig(alt); else aktualisieren();
    setTimeout(einpassen, 50);
    if (location.search) ausAdresse();
  });
})();
