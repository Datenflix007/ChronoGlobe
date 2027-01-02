/* ChronoGlobe · Landingpage: Suche und Filter (tafelbild.json → unterricht), Galerie (tafelbilder/index.json), Bekannte Welt (data/weltbilder/index.json), Session erstellen/fortsetzen, Session beitreten */
(function () {
  'use strict';
  var S = window.CGSession, lokal = S && S.lokal ? '&sync=lokal' : '';
  function $(s) { return document.querySelector(s); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function json(u) { var v = window.cgUrl ? cgUrl(u) : u; return fetch(v, v === u ? { cache: 'no-cache' } : {}).then(function (r) { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); }); }

  var ART = { interaktiv: 'Interaktives Tafelbild', erkunden: 'Karte zum Erkunden', bild: 'Statisches Bild' };
  function artVon(t) { return t.art || 'erkunden'; }
  function karte(t, bezuege) {
    var a = el('a', 'karte'), art = el('span', 'marke-art ' + artVon(t), ART[artVon(t)]);
    a.href = t.ziel || 'app.html?tafelbild=' + encodeURIComponent(t.id);
    if (t.vorschaubild) {
      var r = el('span', 'bildrahmen'), img = el('img'); img.src = t.ordner + t.vorschaubild; img.alt = ''; img.loading = 'lazy';
      r.appendChild(img); r.appendChild(art); a.appendChild(r);
    } else a.appendChild(art);
    var tx = el('div', 'ktext'); tx.appendChild(el('b', null, t.titel));
    (bezuege || []).forEach(function (b) { tx.appendChild(el('span', 'bezug', b.lb.fach + ' · Klasse ' + b.klassen.join('/') + ' · ' + b.lb.titel)); });
    if (t.beschreibung) tx.appendChild(el('span', null, t.beschreibung));
    if (t.quelle) tx.appendChild(el('span', null, 'Quelle: ' + t.quelle + (t.lizenz ? ' (' + t.lizenz + ')' : '')));
    a.appendChild(tx); return a;
  }

  /* Lehrplan (data/lehrplan/): Ein Bezug zählt nur in Klassen, für die der Plan im laufenden Schuljahr gilt. */
  function schuljahr(d) { var j = d.getFullYear() - (d.getMonth() < 7 ? 1 : 0); return j + '/' + ('0' + (j + 1) % 100).slice(-2); }
  var SJ = schuljahr(new Date());
  function gueltigeKlassen(plan) {
    var g = plan.gueltig, jahre = Object.keys(g).sort(), j = jahre.filter(function (x) { return x <= SJ; }).pop() || jahre[0];
    return g[j];
  }
  function lehrplanVerbinden(liste, lp) {
    var nach = {}; lp.lernbereiche.forEach(function (b) { nach[b.id] = b; });
    liste.forEach(function (t) {
      t.bezuege = ((t.unterricht || {}).bezuege || []).map(function (b) {
        var lb = nach[b.lernbereich]; if (!lb) { console.warn(t.id + ': unbekannter Lernbereich ' + b.lernbereich); return null; }
        var g = gueltigeKlassen(lp.plaene[lb.plan]);
        return { lb: lb, klassen: (b.klassen || lb.klassen).filter(function (k) { return g.indexOf(k) >= 0; }) };
      }).filter(function (b) { return b && b.klassen.length; });
    });
  }

  /* Suche und Filter. Fach, Klasse und Lernbereich müssen im selben Lehrplanbezug zusammenpassen. */
  var FACH = { MBI: 'Medienbildung und Informatik (MBI)' };
  function falten(s) { return String(s).toLowerCase().replace(/ß/g, 'ss').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function suchtext(t) {
    var u = t.unterricht || {};
    return falten([t.titel, t.untertitel, t.beschreibung, ART[artVon(t)]].concat(u.themen || [], u.schlagwoerter || [],
      t.bezuege.map(function (b) { return [b.lb.fach, FACH[b.lb.fach], b.lb.titel].concat(b.lb.schlagwoerter || []).join(' '); }),
      (t.fokuspunkte || []).map(function (f) { return f.name; })).join(' '));
  }
  function bezuegeVon(t, f) {
    return t.bezuege.filter(function (b) { return (!f.fach || b.lb.fach === f.fach) && (!f.klasse || b.klassen.indexOf(+f.klasse) >= 0) && (!f.lehrplan || b.lb.id === f.lehrplan); });
  }
  function passt(t, f) {
    var s = suchtext(t);
    return falten(f.text).split(/\s+/).every(function (w) { return s.indexOf(w) >= 0; }) &&
      (!(f.fach || f.klasse || f.lehrplan) || bezuegeVon(t, f).length > 0) &&
      (!f.thema || ((t.unterricht || {}).themen || []).indexOf(f.thema) >= 0) && (!f.art || artVon(t) === f.art);
  }
  function option(wert, text) { var o = el('option', null, text); o.value = wert; return o; }
  function sortiert(o) { return Object.keys(o).sort(function (a, b) { return a.localeCompare(b, 'de', { numeric: true }); }); }
  function finderStarten(alle) {
    var felder = { fach: $('#fFach'), klasse: $('#fKlasse'), lehrplan: $('#fLehrplan'), thema: $('#fThema'), art: $('#fArt') };
    var fach = {}, klasse = {}, thema = {}, art = {}, gruppen = {};
    alle.forEach(function (t) {
      art[artVon(t)] = 1;
      ((t.unterricht || {}).themen || []).forEach(function (x) { thema[x] = 1; });
      t.bezuege.forEach(function (b) {
        fach[b.lb.fach] = 1; b.klassen.forEach(function (k) { klasse[k] = 1; });
        // Überschrift nach den Klassen des Plans, in denen er gerade gilt, nicht nach der Eingrenzung des Materials
        var g = b.lb.fach + ', Klasse ' + b.lb.klassen.join('/'); (gruppen[g] = gruppen[g] || {})[b.lb.id] = b.lb;
      });
    });
    sortiert(fach).forEach(function (w) { felder.fach.appendChild(option(w, FACH[w] || w)); });
    sortiert(klasse).forEach(function (w) { felder.klasse.appendChild(option(w, 'Klasse ' + w)); });
    sortiert(thema).forEach(function (w) { felder.thema.appendChild(option(w, w)); });
    sortiert(art).forEach(function (w) { felder.art.appendChild(option(w, ART[w] || w)); });
    $('#fArtFeld').hidden = Object.keys(art).length < 2;
    sortiert(gruppen).forEach(function (g) {
      var og = el('optgroup'); og.label = g;
      sortiert(gruppen[g]).forEach(function (id) { var b = gruppen[g][id]; og.appendChild(option(id, (b.nummer ? b.nummer + ' ' : '') + b.titel)); });
      felder.lehrplan.appendChild(og);
    });
    function lesen() { var f = { text: $('#fText').value.trim() }; Object.keys(felder).forEach(function (k) { f[k] = felder[k].value; }); return f; }
    function zeigen() {
      var f = lesen(), aktiv = Object.keys(f).some(function (k) { return f[k]; }), box = $('#fTreffer');
      var treffer = aktiv ? alle.filter(function (t) { return passt(t, f); }) : [];
      // Auswahlen, die mit den übrigen Filtern nichts mehr ergeben, sperren
      Object.keys(felder).forEach(function (k) {
        [].forEach.call(felder[k].options, function (o) {
          if (!o.value || o.selected) { o.disabled = false; return; }
          var g = Object.assign({}, f); g[k] = o.value;
          o.disabled = !alle.some(function (t) { return passt(t, g); });
        });
      });
      box.innerHTML = ''; box.hidden = !treffer.length; $('#fLeeren').hidden = !aktiv;
      treffer.forEach(function (t) { box.appendChild(karte(t, bezuegeVon(t, f))); });
      $('#fStatus').textContent = !aktiv ? alle.length + ' Materialien. Klassen nach dem Thüringer Lehrplan für das Gymnasium im Schuljahr ' + SJ + '.'
        : treffer.length === 1 ? '1 Material gefunden' : treffer.length ? treffer.length + ' Materialien gefunden' : 'Nichts gefunden. Versuche ein anderes Schlagwort oder weniger Filter.';
    }
    $('#finderForm').addEventListener('input', zeigen);
    $('#finderForm').addEventListener('submit', function (ev) { ev.preventDefault(); });
    $('#finderForm').addEventListener('reset', function () { setTimeout(function () { zeigen(); $('#fText').focus(); }, 0); });
    zeigen();
  }
  function finderLaden() {
    return Promise.all([json('data/lehrplan/thueringen_gymnasium.json'), json('materialien/index.json')]).then(function (r) {
      var alle = TB.concat(r[1].materialien.map(function (m) {
        return Object.assign({}, m, { ordner: 'materialien/', vorschaubild: m.vorschaubild || m.datei, ziel: 'materialien/' + m.datei });
      }));
      lehrplanVerbinden(alle, r[0]); finderStarten(alle);
    }).catch(function (e) { console.warn(e); $('#finder').hidden = true; });
  }

  /* Galerie und Auswahl */
  var TB = [];
  json('tafelbilder/index.json').then(function (ix) {
    return Promise.all(ix.tafelbilder.map(function (e) {
      return json('tafelbilder/' + e.id + '/tafelbild.json').then(function (t) { t.ordner = 'tafelbilder/' + e.id + '/'; return t; }, function (err) { console.warn(err); return null; });
    }));
  }).then(function (liste) {
    TB = liste.filter(Boolean);
    var g = $('#galerie'); g.innerHTML = '';
    TB.forEach(function (t) {
      g.appendChild(karte(t));
      var o = el('option', null, t.titel); o.value = t.id; $('#tbWahl').appendChild(o);
    });
    finderLaden();
    if (!TB.length) g.appendChild(el('p', 'klein', 'Noch keine Tafelbilder eingetragen (tafelbilder/index.json).'));
    return weltbilderZeigen();
  }).catch(function (e) { $('#galerie').innerHTML = ''; $('#galerie').appendChild(el('p', 'klein', 'Tafelbilder konnten nicht geladen werden: ' + e.message)); });

  /* Bekannte Welt: jedes Weltbild (data/weltbilder/index.json) öffnet das Tafelbild,
     das es zeigt (ebenen.aktiv.weltbild); ohne eigenes Tafelbild den freien Modus. */
  var WB_ART = { text: 'Beschreibung', karte: 'Weltkarte' };
  function weltbilderZeigen() {
    var w = $('#weltbilder');
    return json('data/weltbilder/index.json').then(function (ix) {
      w.innerHTML = '';
      (ix.weltbilder || []).forEach(function (wb) {
        var t = TB.filter(function (x) { return x.ebenen && x.ebenen.aktiv && x.ebenen.aktiv.weltbild === wb.id; })[0];
        var a = el('a', 'karte'); a.href = t ? 'app.html?tafelbild=' + encodeURIComponent(t.id) : 'app.html?modus=frei';
        if (t && t.vorschaubild) { var img = el('img'); img.src = t.ordner + t.vorschaubild; img.alt = ''; img.loading = 'lazy'; a.appendChild(img); }
        var tx = el('div', 'ktext'); tx.appendChild(el('b', null, wb.titel));
        tx.appendChild(el('span', null, [wb.zeit, WB_ART[wb.art] || ''].filter(Boolean).join(' · ')));
        if (!t) tx.appendChild(el('span', null, 'im freien Modus unter „Weltbilder“'));
        a.appendChild(tx); w.appendChild(a);
      });
      if (!w.children.length) w.appendChild(el('p', 'klein', 'Noch keine Weltbilder vorhanden.'));
    }).catch(function (e) { w.innerHTML = ''; w.appendChild(el('p', 'klein', 'Weltbilder konnten nicht geladen werden: ' + e.message)); });
  }

  /* Sessions nur mit eingerichtetem Supabase (oder ?sync=lokal zum Testen) */
  (S ? S.konfiguriert() : Promise.resolve(false)).then(function (ok) {
    document.querySelectorAll('.nur-mit-db').forEach(function (x) { x.hidden = !ok; });
    document.querySelectorAll('.hinweis-db').forEach(function (x) { x.hidden = !!ok; });
    if (ok) alteZeigen();
  });

  function alteZeigen() {
    var l = S.gespeicherte().filter(function (e) { return !!e.lokal === !!S.lokal; }), ul = $('#alteListe'); ul.innerHTML = '';
    $('#alteSessions').hidden = !l.length;
    l.forEach(function (e) {
      var li = el('li'), a = el('a', 'knopf', e.code); a.href = S.lehrerLink(e.code);
      li.appendChild(a); li.appendChild(el('span', 'klein', e.titel + ' · ' + new Date(e.erstellt).toLocaleDateString('de-DE')));
      var x = el('button', 'knopf klein-knopf', 'Beenden'); x.type = 'button'; x.title = 'Session sofort löschen';
      x.addEventListener('click', function () {
        if (!confirm('Session ' + e.code + ' beenden? Sie wird sofort gelöscht.')) return;
        S.beenden(e.code).then(alteZeigen, function () { S.vergessen(e.code); alteZeigen(); });
      });
      li.appendChild(x); ul.appendChild(li);
    });
  }

  $('#btnStarten').addEventListener('click', function () {
    var id = $('#tbWahl').value, t = TB.filter(function (x) { return x.id === id; })[0], b = this;
    if (!id) return;
    b.disabled = true; b.textContent = 'Wird gestartet …';
    S.erstellen(id, t ? t.titel : id).then(function (e) {
      $('#neueSession').hidden = false;
      $('#nsCode').textContent = e.code; $('#nsToken').textContent = e.token;
      var link = S.schuelerLink(e.code); $('#nsLink').textContent = link; $('#nsLink').href = link;
      $('#nsOeffnen').href = S.lehrerLink(e.code);
      S.qr($('#nsQr'), link);
      alteZeigen();
    }, function (err) { alert('Session konnte nicht gestartet werden: ' + (err.message || err)); })
      .then(function () { b.disabled = false; b.textContent = 'Session starten'; });
  });

  $('#beitreten').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var c = $('#codeFeld').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (c.length < 4) { $('#codeFeld').focus(); return; }
    location.href = 'app.html?session=' + c + '&rolle=schueler' + lokal;
  });
})();
