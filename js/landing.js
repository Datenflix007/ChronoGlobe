/* ChronoGlobe · Landingpage: Suche und Filter (tafelbild.json → unterricht), Galerie (tafelbilder/index.json), Bekannte Welt (data/weltbilder/index.json), Session erstellen/fortsetzen, Session beitreten */
(function () {
  'use strict';
  var S = window.CGSession, lokal = S && S.lokal ? '&sync=lokal' : '';
  function $(s) { return document.querySelector(s); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function json(u) { var v = window.cgUrl ? cgUrl(u) : u; return fetch(v, v === u ? { cache: 'no-cache' } : {}).then(function (r) { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); }); }

  function karte(t, bezuege) {
    var a = el('a', 'karte'); a.href = 'app.html?tafelbild=' + encodeURIComponent(t.id);
    if (t.vorschaubild) { var img = el('img'); img.src = t.ordner + t.vorschaubild; img.alt = ''; img.loading = 'lazy'; a.appendChild(img); }
    var tx = el('div', 'ktext'); tx.appendChild(el('b', null, t.titel));
    (bezuege || []).forEach(function (b) { tx.appendChild(el('span', 'bezug', b.fach + ' · Klasse ' + b.klassen.join('/') + ' · ' + b.lernbereich)); });
    if (t.beschreibung) tx.appendChild(el('span', null, t.beschreibung));
    a.appendChild(tx); return a;
  }

  /* Suche und Filter. Fach und Klasse müssen im selben Lehrplanbezug zusammenpassen. */
  var FACH = { MBI: 'Medienbildung und Informatik (MBI)' };
  function falten(s) { return String(s).toLowerCase().replace(/ß/g, 'ss').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function suchtext(t) {
    var u = t.unterricht || {};
    return falten([t.titel, t.untertitel, t.beschreibung].concat(u.themen || [], u.schlagwoerter || [],
      (u.bezuege || []).map(function (b) { return b.fach + ' ' + (FACH[b.fach] || '') + ' ' + b.lernbereich; }),
      (t.fokuspunkte || []).map(function (f) { return f.name; })).join(' '));
  }
  function bezuegeVon(t, f) {
    return ((t.unterricht || {}).bezuege || []).filter(function (b) { return (!f.fach || b.fach === f.fach) && (!f.klasse || b.klassen.indexOf(+f.klasse) >= 0); });
  }
  function passt(t, f) {
    var s = suchtext(t);
    return falten(f.text).split(/\s+/).every(function (w) { return s.indexOf(w) >= 0; }) &&
      (!(f.fach || f.klasse) || bezuegeVon(t, f).length > 0) &&
      (!f.thema || ((t.unterricht || {}).themen || []).indexOf(f.thema) >= 0);
  }
  function finderStarten() {
    var felder = { fach: $('#fFach'), klasse: $('#fKlasse'), thema: $('#fThema') }, werte = { fach: {}, klasse: {}, thema: {} };
    TB.forEach(function (t) {
      var u = t.unterricht || {};
      (u.bezuege || []).forEach(function (b) { werte.fach[b.fach] = 1; b.klassen.forEach(function (k) { werte.klasse[k] = 1; }); });
      (u.themen || []).forEach(function (x) { werte.thema[x] = 1; });
    });
    Object.keys(felder).forEach(function (k) {
      Object.keys(werte[k]).sort(function (a, b) { return k === 'klasse' ? a - b : a.localeCompare(b, 'de'); }).forEach(function (w) {
        var o = el('option', null, k === 'klasse' ? 'Klasse ' + w : k === 'fach' ? FACH[w] || w : w); o.value = w; felder[k].appendChild(o);
      });
    });
    function zeigen() {
      var f = { text: $('#fText').value.trim(), fach: felder.fach.value, klasse: felder.klasse.value, thema: felder.thema.value };
      var aktiv = !!(f.text || f.fach || f.klasse || f.thema), box = $('#fTreffer');
      var treffer = aktiv ? TB.filter(function (t) { return passt(t, f); }) : [];
      // Auswahlen, die mit den übrigen Filtern nichts mehr ergeben, sperren
      Object.keys(felder).forEach(function (k) {
        [].forEach.call(felder[k].options, function (o) {
          if (!o.value || o.selected) { o.disabled = false; return; }
          var g = { text: f.text, fach: f.fach, klasse: f.klasse, thema: f.thema }; g[k] = o.value;
          o.disabled = !TB.some(function (t) { return passt(t, g); });
        });
      });
      box.innerHTML = ''; box.hidden = !treffer.length; $('#fLeeren').hidden = !aktiv;
      treffer.forEach(function (t) { box.appendChild(karte(t, bezuegeVon(t, f))); });
      $('#fStatus').textContent = !aktiv ? TB.length + ' Tafelbilder durchsuchbar. Klassen nach dem Thüringer Lehrplan für das Gymnasium.'
        : treffer.length === 1 ? '1 Tafelbild gefunden' : treffer.length ? treffer.length + ' Tafelbilder gefunden' : 'Kein Tafelbild gefunden. Versuche ein anderes Schlagwort oder weniger Filter.';
    }
    $('#finderForm').addEventListener('input', zeigen);
    $('#finderForm').addEventListener('submit', function (ev) { ev.preventDefault(); });
    $('#finderForm').addEventListener('reset', function () { setTimeout(function () { zeigen(); $('#fText').focus(); }, 0); });
    zeigen();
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
    finderStarten();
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
