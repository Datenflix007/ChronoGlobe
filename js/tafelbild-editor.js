/* ChronoGlobe · Tafelbilder im Editor (editor.html): Tafelbilder mit ihren Schülertexten bearbeiten oder neu anlegen.
   Die Vorschau ist der echte Globus (app.html?tafelbild=<id>&vorschau=tafelbild) in einem Rahmen; der Entwurf liegt im
   localStorage dieses Browsers. Eingereicht werden nur die geänderten Felder (Format und Prüfung: js/themen.js). */
(function () {
  'use strict';
  var SPEICHER = 'cg.tafelbild.entwuerfe', VORSCHAU = 'cg.tafelbild.vorschau';
  var WORTE = { A: [80, 100], B: [130, 160], C: [180, 220] };
  var TB = ['titel', 'untertitel', 'beschreibung', 'art', 'unterricht', 'zeitraum', 'start', 'reiche', 'ebenen', 'fokuspunkte', 'schuelertexte'];
  var TX = ['titel', 'kurz', 'glossar', 'auftraege', 'fussnoten'];
  var NAMEN = { titel: 'Titel', untertitel: 'Leitfrage', beschreibung: 'Beschreibung', art: 'Art der Nutzung', unterricht: 'Lehrplan und Schlagwörter', zeitraum: 'Zeitraum', start: 'Startansicht', reiche: 'Reiche',
    ebenen: 'Ebenen', fokuspunkte: 'Stationen', schuelertexte: 'Auswahl der Schülertexte', kurz: 'Kurzbeschreibung', glossar: 'Worterklärungen', auftraege: 'Arbeitsaufträge', fussnoten: 'Belege' };
  var EBENEN = [['orte', 'Orte'], ['schlachten', 'Schlachten'], ['geo', 'Flüsse, Gebirge, Landschaften'], ['vw', 'Völkerwanderung'], ['limes', 'Grenzanlagen'], ['land', 'Handelswege zu Land', 1], ['see', 'Handelswege zur See', 1], ['waren', 'Waren', 1],
    ['gesandt', 'Gesandtschaften', 1], ['karawanen', 'Karawanen', 1], ['strassen', 'Römerstraßen', 1], ['schiff', 'Römischer Schiffsverkehr', 1], ['hanseide', 'Seidenstraße der Han', 1], ['zh', 'Fahrten des Zheng He'], ['bilder', 'Abbildungen statt Symbole']];
  var ALLE_EBENEN = EBENEN.map(function (e) { return e[0]; }).concat(['handel', 'netze', 'weltbild']);
  var WARTET = null;
  window.TafelbildEditor = { oeffnen: function (id) { WARTET = { id: id }; }, ausBeitrag: function () {}, offen: function () { return false; }, schliessen: function () {} };
  var D = {}, E = null, TXT = null, NIV = 'B', FELD = null, REITER = 'grund', BILD = null, gesendet = false;

  function $(s) { return document.querySelector(s); }
  function $$(s) { return Array.prototype.slice.call(document.querySelectorAll(s)); }
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function knopf(x, c, f, name) { var b = el('button', c, x); b.type = 'button'; if (name) b.setAttribute('aria-label', name); b.addEventListener('click', f); return b; }
  function json(u) { var v = window.cgUrl ? cgUrl(u) : u; return fetch(v, v === u ? { cache: 'no-cache' } : {}).then(function (r) { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); }); }
  function kopie(x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); }
  function gleich(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function jahr(y) { return y < 0 ? -y + ' v. Chr.' : y < 1000 ? y + ' n. Chr.' : String(y); }
  function worte(t) { return String(t || '').replace(/\[\d+\]/g, '').split(/\s+/).filter(Boolean).length; }
  function option(w, t) { var o = el('option', null, t); o.value = w; return o; }
  function freieId(t, belegt) { var b = Themen.slug(t).slice(0, 50), id = b, i = 2; while (belegt[id]) id = b + '-' + i++; return id; }

  /* ---------- Entwürfe ---------- */
  function entwuerfe() { try { return JSON.parse(localStorage.getItem(SPEICHER)) || {}; } catch (e) { return {}; } }
  function merken() {
    var a = entwuerfe(), k = E.neu ? '_neu' : E.id;
    if (E.neu ? E.angefasst : geaendert()) a[k] = { tb: E.tb, texte: E.texte, basis: E.orig, zuletzt: Date.now() }; else delete a[k];
    try { localStorage.setItem(SPEICHER, JSON.stringify(a)); } catch (e) {}
  }
  function verwerfen() { var a = entwuerfe(); delete a[E.neu ? '_neu' : E.id]; try { localStorage.setItem(SPEICHER, JSON.stringify(a)); } catch (e) {} }
  /* Wurde das Original seit dem Entwurf geändert, gilt es für alle Felder, die im Entwurf unberührt sind */
  function zusammen(entwurf, basis, jetzt) {
    var o = kopie(jetzt); if (!basis) return kopie(entwurf);
    Object.keys(Object.assign({}, entwurf, basis)).forEach(function (k) { if (!gleich(entwurf[k], basis[k])) { if (entwurf[k] === undefined) delete o[k]; else o[k] = kopie(entwurf[k]); } });
    return o;
  }
  function leeresTb() {
    return { titel: '', untertitel: '', beschreibung: '', art: 'erkunden', unterricht: { bezuege: [], themen: [], schlagwoerter: [] }, zeitraum: { von: -300, bis: 480 },
      start: { jahr: 100, ansicht: 'sat', kamera: 'ueberblick', drehen: false }, reiche: { verfuegbar: 'alle', aktiv: [] }, ebenen: { verfuegbar: 'alle', aktiv: {} },
      fokuspunkte: [{ id: 'ueberblick', name: 'Überblick', knopf: 'Überblick', lat: 32, lng: 45, alt: 'standard' }], schuelertexte: [] };
  }
  function texteVon(t) { var o = {}; D.texte.concat(D.eigene[t && t.id] || []).forEach(function (x) { o[x.id] = x; }); return o; }
  function oeffnen(id) {
    var t = id ? D.tb[id] : null, a = entwuerfe()[id || '_neu'];
    E = { id: id, neu: !id, orig: { tb: t ? kopie(t) : null, texte: kopie(texteVon(t)) }, angefasst: !!a };
    E.tb = a ? (t ? zusammen(a.tb, a.basis.tb, t) : a.tb) : t ? kopie(t) : leeresTb();
    E.texte = kopie(E.orig.texte);
    if (a) Object.keys(a.texte).forEach(function (k) { var b = a.basis.texte[k]; if (!b) E.texte[k] = a.texte[k]; else if (E.orig.texte[k]) E.texte[k] = zusammen(a.texte[k], b, E.orig.texte[k]); });
    BILD = null; TXT = null; gesendet = false; document.body.classList.remove('veraltet'); $('#eForm').hidden = false; $('#eStand').hidden = true; $('#eWarum').value = ''; $('#eBeleg').value = '';
    EditorAnsicht('tafelbild'); formular(); vorschau(); reiter('grund'); scrollTo(0, 0); $('#tbName').focus({ preventScroll: true });
  }

  /* ---------- Was hat sich geändert? ---------- */
  function niveausDiff(alt, neu) { var f = {}; ['A', 'B', 'C'].forEach(function (n) { var a = (alt || {})[n], b = (neu || {})[n]; if (a !== b) f['niveaus.' + n] = { alt: a == null ? null : a, neu: b == null ? null : b }; }); return f; }
  function felderDiff(namen, alt, neu) { var f = {}; namen.forEach(function (k) { if (!gleich(alt[k], neu[k])) f[k] = { alt: alt[k] === undefined ? null : kopie(alt[k]), neu: kopie(neu[k]) }; }); return f; }
  function diff() {
    var r = { tb: E.neu ? null : felderDiff(TB, E.orig.tb, E.tb), texte: [] };
    Object.keys(E.texte).forEach(function (id) {
      var n = E.texte[id], a = E.orig.texte[id];
      if (!a) { if ((E.tb.schuelertexte || []).indexOf(id) >= 0) r.texte.push({ id: id, name: n.titel, neu: n }); return; }
      var f = Object.assign(felderDiff(TX, a, n), niveausDiff(a.niveaus, n.niveaus)); if (Object.keys(f).length) r.texte.push({ id: id, name: a.titel, felder: f });
    });
    return r;
  }
  function geaendert() { var d = diff(); return !!(d.texte.length || (d.tb && Object.keys(d.tb).length)); }
  function aenderung() {
    E.angefasst = true; gesendet = false; merken(); kopf(); document.body.classList.add('veraltet'); $('#vStand').textContent = 'Änderungen noch nicht in der Vorschau';
  }
  function kopf() {
    $('#tbName').textContent = E.tb.titel || (E.neu ? 'Neues Tafelbild' : E.orig.tb.titel);
    $('#stand').textContent = E.neu ? (E.angefasst ? 'Entwurf, in diesem Browser gespeichert' : '') : geaendert() ? 'Geändert, in diesem Browser gespeichert' : '';
  }

  /* ---------- Vorschau ---------- */
  function vorschauId() { return E.neu ? 'entwurf' : E.id; }
  function vorschau() {
    var eigene = Object.keys(E.texte).map(function (k) { return E.texte[k]; }).filter(function (t) { return Object.keys(t.niveaus).length && !gleich(t, E.orig.texte[t.id]); });
    var tb = kopie(E.tb); tb.id = vorschauId(); tb.titel = tb.titel || 'Neues Tafelbild';
    tb.schuelertexte = (tb.schuelertexte || []).filter(function (i) { return E.texte[i] && Object.keys(E.texte[i].niveaus).length; });
    if (!E.neu) tb.daten = E.orig.tb.daten;
    try { localStorage.setItem(VORSCHAU, JSON.stringify({ id: tb.id, tafelbild: tb, texte: eigene })); if (TXT) localStorage.setItem('tafelbild.niveau', NIV); } catch (e) {}
    var f = $('#vorschau'), u = 'app.html?tafelbild=' + tb.id + '&vorschau=tafelbild';
    $('#vGross').href = u; document.body.classList.remove('veraltet'); $('#vStand').textContent = 'Globus wird geladen …';
    f.onload = function () {
      var d = f.contentDocument, da = function () {
        $('#vStand').textContent = document.body.classList.contains('veraltet') ? 'Änderungen noch nicht in der Vorschau' : ''; stillhalten();
        var b = TXT && d.querySelector('[data-text="' + TXT + '"]'), war = document.activeElement; if (b) { b.click(); if (war && war !== document.body && war !== f) war.focus({ preventScroll: true }); }   // wer gerade schreibt, schreibt weiter
      };
      if (f.contentWindow.ChronoGlobe) da(); else d.addEventListener('chronoglobe:bereit', da);
    };
    f.src = u + '&n=' + Date.now();
  }
  /* Beim Festlegen von Stationen darf sich der Globus nicht weiterdrehen */
  function stillhalten() { var g = REITER === 'stationen' && globus(); if (g) g.setState({ drehen: false }); }
  function globus() { var w = $('#vorschau').contentWindow; return w && w.ChronoGlobe || null; }
  function ansicht() {
    var g = globus(); if (!g) { $('#vStand').textContent = 'Bitte warte, bis der Globus geladen ist.'; return null; }
    var s = g.getState(); return { lat: s.kamera.lat, lng: s.kamera.lng, alt: Math.max(0.05, Math.min(6, s.kamera.alt)), jahr: s.jahr };
  }
  /* Standbild der Vorschau als JPEG (Base64), 560 × 350, höchstens 34 000 Zeichen */
  function aufnehmen() {
    var g = globus(); if (!g) return null;
    try {
      var w = g.globe, r = w.renderer(); r.render(w.scene(), w.camera());
      var q = r.domElement, b = q.width, h = q.height, zb = Math.min(b, h * 1.6), zh = zb / 1.6, c = el('canvas'); c.width = 560; c.height = 350;
      var x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 560, 350); x.drawImage(q, (b - zb) / 2, (h - zh) / 2, zb, zh, 0, 0, 560, 350);
      for (var g2 = 0.8; g2 > 0.2; g2 -= 0.1) { var s = c.toDataURL('image/jpeg', g2).split(',')[1]; if (s.length < 34000) return s; }
      return s;
    } catch (e) { console.warn(e); return null; }
  }

  /* ---------- Reiter ---------- */
  function reiter(name) {
    $$('.te-reiter [role=tab]').forEach(function (b) { var an = b.id === 'r-' + name; b.setAttribute('aria-selected', an); b.tabIndex = an ? 0 : -1; $('#' + b.getAttribute('aria-controls')).hidden = !an; });
    if (name !== 'texte') { var d = $('#vorschau').contentDocument, z = d && d.querySelector('#tinfo:not([hidden]) #tinfoClose'); if (z) z.click(); TXT = null; }   // Globus wieder frei
    if (name === 'texte') textListe(); if (name === 'fertig') fertig(); if (name === 'karte') { kameraListe(); reicheListe(); }
    REITER = name; if (document.body.classList.contains('veraltet')) vorschau(); else stillhalten();   // Vorschau beim Wechsel auf den neuen Stand bringen
  }

  /* ---------- Grundlagen, Zeit und Karte ---------- */
  function komma(s) { return s.split(',').map(function (x) { return x.trim(); }).filter(Boolean); }
  function jahrFeld(name, wert, setzen) {   // Zahl und v./n. Chr. statt negativer Jahre; wert null = leer erlaubt
    var f = el('fieldset', 'te-jahr'), d = el('div'), z = el('input'), s = el('select'); f.appendChild(el('legend', null, name));
    z.type = 'number'; z.min = 1; z.setAttribute('aria-label', name + ', Jahr'); s.setAttribute('aria-label', name + ', vor oder nach Christus'); s.appendChild(option('-', 'v. Chr.')); s.appendChild(option('+', 'n. Chr.'));
    z.value = wert == null ? '' : Math.abs(wert); s.value = wert < 0 ? '-' : '+';
    function neu() { var n = Math.round(Math.abs(Number(z.value))); setzen(z.value === '' || !n ? null : s.value === '-' ? -n : n); aenderung(); }
    z.addEventListener('input', neu); s.addEventListener('change', neu); d.appendChild(z); d.appendChild(s); f.appendChild(d); return f;
  }
  function bezuege() {
    var box = $('#bezuege'), L = (E.tb.unterricht || {}).bezuege || [], sel = $('#bezugNeu'); box.textContent = '';
    L.forEach(function (b, i) { var lb = D.lernbereich[b.lernbereich]; if (!lb) return;
      box.appendChild(knopf(lb.fach + ', Klasse ' + (b.klassen || lb.klassen).join('/') + ': ' + lb.titel, null, function () { L.splice(i, 1); aenderung(); bezuege(); }, 'Entfernen: ' + lb.titel)); });
    if (!box.children.length) box.appendChild(el('p', 'te-leer', 'Noch kein Thema gewählt.'));
    sel.textContent = ''; sel.appendChild(option('', 'Bitte wählen')); var gr = {};
    D.lehrplan.lernbereiche.forEach(function (lb) {
      if (L.some(function (b) { return b.lernbereich === lb.id; })) return;
      var k = lb.fach + ', Klasse ' + lb.klassen.join('/') + ' (' + D.lehrplan.plaene[lb.plan].kurz + ')'; if (!gr[k]) { gr[k] = el('optgroup'); gr[k].label = k; sel.appendChild(gr[k]); } gr[k].appendChild(option(lb.id, lb.titel));
    });
  }
  function reicheListe() {
    var z = E.tb.zeitraum, box = $('#reiche'), v = E.tb.reiche.verfuegbar; box.textContent = ''; E.tb.reiche.aktiv = E.tb.reiche.aktiv || [];
    Object.keys(D.reiche).forEach(function (id) {
      var r = D.reiche[id], an = E.tb.reiche.aktiv.indexOf(id) >= 0;
      if (!an && ((z.von != null && z.bis != null && (r.bis < z.von || r.von > z.bis)) || (Array.isArray(v) && v.indexOf(id) < 0 && v.length))) return;
      var l = el('label', 'te-haken'), c = el('input'), i = el('i'); c.type = 'checkbox'; c.checked = an; i.style.setProperty('--c', r.farbe || '#888');
      c.addEventListener('change', function () { var a = E.tb.reiche.aktiv, n = a.indexOf(id); if (c.checked) { if (n < 0) a.push(id); if (Array.isArray(v) && v.indexOf(id) < 0) v.push(id); } else if (n >= 0) a.splice(n, 1); aenderung(); });
      l.appendChild(c); l.appendChild(i); l.appendChild(el('span', null, r.name)); box.appendChild(l);
    });
    if (!box.children.length) box.appendChild(el('p', 'te-leer', 'Für diesen Zeitraum gibt es keine Reiche.'));
  }
  function ebenen() {
    var box = $('#ebenen'), e = E.tb.ebenen; box.textContent = ''; e.aktiv = e.aktiv || {};
    function da(k) { return e.verfuegbar === 'alle' || e.verfuegbar.indexOf(k) >= 0; }
    function anbieten(k, ja) {
      if (da(k) === ja) return;
      if (e.verfuegbar === 'alle') e.verfuegbar = ALLE_EBENEN.slice();
      if (ja) e.verfuegbar.push(k); else e.verfuegbar.splice(e.verfuegbar.indexOf(k), 1);
    }
    function zeile(name, werte, wert, f) {
      var l = el('label'), s = el('select'); l.appendChild(el('span', null, name)); werte.forEach(function (w) { s.appendChild(option(w[0], w[1])); }); s.value = wert;
      s.addEventListener('change', function () { f(s.value); aenderung(); }); l.appendChild(s); box.appendChild(l);
    }
    var DREI = [['an', 'am Anfang sichtbar'], ['menue', 'im Menü einschaltbar'], ['aus', 'nicht anbieten']];
    EBENEN.forEach(function (x) {
      var k = x[0], handel = x[2], an = !!e.aktiv[k] && (!handel || !!e.aktiv.handel);
      zeile(x[1], DREI, !da(k) ? 'aus' : an ? 'an' : 'menue', function (w) {
        if (handel && w === 'an' && !e.aktiv.handel) EBENEN.forEach(function (y) { if (y[2]) e.aktiv[y[0]] = false; });   // vorher war der ganze Handel aus
        e.aktiv[k] = w === 'an'; anbieten(k, w !== 'aus');
        if (handel) { e.aktiv.handel = EBENEN.some(function (y) { return y[2] && e.aktiv[y[0]]; }); anbieten('handel', EBENEN.some(function (y) { return y[2] && da(y[0]); })); }
      });
    });
    D.netze.forEach(function (n) {
      var L = Array.isArray(e.aktiv.netze) ? e.aktiv.netze : [];
      zeile(n.name, DREI.slice(0, 2), L.indexOf(n.id) >= 0 ? 'an' : 'menue', function (w) {
        L = (Array.isArray(e.aktiv.netze) ? e.aktiv.netze : []).filter(function (i) { return i !== n.id; }); if (w === 'an') { L.push(n.id); anbieten('netze', true); } e.aktiv.netze = L;
      });
    });
    zeile('Historische Weltkarte', [['', 'keine']].concat(D.weltbilder.map(function (w) { return [w.id, w.name || w.titel]; })), e.aktiv.weltbild || '', function (w) { e.aktiv.weltbild = w || null; if (w) anbieten('weltbild', true); });
  }
  function kameraListe() {
    var s = $('#kamera'), k = E.tb.start.kamera; s.textContent = ''; E.tb.fokuspunkte.forEach(function (f) { s.appendChild(option(f.id, f.name || 'ohne Namen')); });
    if (k && typeof k === 'object') s.appendChild(option('', 'eigene Ansicht')); s.value = typeof k === 'string' ? k : '';
  }
  function formular() {
    ['titel', 'untertitel', 'beschreibung'].forEach(function (k) { $('#' + k).value = E.tb[k] || ''; });
    $$('[name=art]').forEach(function (r) { r.checked = r.value === (E.tb.art || 'erkunden'); });
    var u = E.tb.unterricht || {}; $('#themen').value = (u.themen || []).join(', '); $('#schlagwoerter').value = (u.schlagwoerter || []).join(', ');
    $('#ansicht').value = E.tb.start.ansicht || 'sat'; $('#drehen').checked = !!E.tb.start.drehen;
    var j = $('#jahre'); j.textContent = '';
    j.appendChild(jahrFeld('Zeitleiste von', E.tb.zeitraum.von, function (w) { E.tb.zeitraum.von = w; reicheListe(); }));
    j.appendChild(jahrFeld('Zeitleiste bis', E.tb.zeitraum.bis, function (w) { E.tb.zeitraum.bis = w; reicheListe(); }));
    j.appendChild(jahrFeld('Beginnt im Jahr', E.tb.start.jahr, function (w) { E.tb.start.jahr = w; }));
    bezuege(); kameraListe(); reicheListe(); ebenen(); stationen(); textListe(); kopf();
  }

  /* ---------- Stationen ---------- */
  function stationen() {
    var ol = $('#stationen'), L = E.tb.fokuspunkte; ol.textContent = '';
    L.forEach(function (f, i) {
      var li = el('li', 'te-station'), z = el('div', 'te-zeile'), l = el('label', 'feld breit', 'Name '), n = el('input'); n.type = 'text'; n.value = f.name || ''; n.maxLength = 80;
      n.addEventListener('input', function () { f.name = n.value; f.knopf = n.value; aenderung(); kameraListe(); });
      l.appendChild(n); z.appendChild(l); li.appendChild(z);
      li.appendChild(jahrFeld('Springt ins Jahr (kann leer bleiben)', f.jahr == null ? null : f.jahr, function (w) { if (w == null) delete f.jahr; else f.jahr = w; }));
      var k = el('div', 'knoepfe'), nm = f.name || 'Station ' + (i + 1);
      k.appendChild(knopf('Ansehen', null, function () { var g = globus(); if (!g) return; var t = { kamera: { lat: f.lat, lng: f.lng, alt: typeof f.alt === 'number' ? f.alt : g.homeAlt() } }; if (f.jahr != null) t.jahr = f.jahr; g.setState(t, { dauer: 1200 }); }, 'Ansehen: ' + nm));
      k.appendChild(knopf('Aktuelle Ansicht übernehmen', null, function () { var a = ansicht(); if (!a) return; f.lat = a.lat; f.lng = a.lng; f.alt = a.alt; if (f.jahr != null) f.jahr = a.jahr; aenderung(); stationen(); }, 'Aktuelle Ansicht übernehmen: ' + nm));
      if (i) k.appendChild(knopf('Nach oben', null, function () { L.splice(i - 1, 0, L.splice(i, 1)[0]); aenderung(); stationen(); }, 'Nach oben: ' + nm));
      if (L.length > 1) k.appendChild(knopf('Entfernen', 'gefahr', function () { L.splice(i, 1); if (E.tb.start.kamera === f.id) E.tb.start.kamera = L[0].id; aenderung(); stationen(); kameraListe(); }, 'Entfernen: ' + nm));
      li.appendChild(k); ol.appendChild(li);
    });
  }

  /* ---------- Schülertexte ---------- */
  function wo(id) { return Object.keys(D.tb).filter(function (t) { return t !== E.id && (D.tb[t].schuelertexte || []).indexOf(id) >= 0; }).map(function (t) { return '„' + D.tb[t].titel + '“'; }); }
  function textListe() {
    var ul = $('#texte'), L = E.tb.schuelertexte || [], s = $('#textDazu'); ul.textContent = ''; TXT = null; $('#textForm').hidden = true; $('#textListe').hidden = false;
    L.forEach(function (id) {
      var t = E.texte[id]; if (!t) return; var li = el('li'), d = el('div'), nv = Object.keys(t.niveaus).sort();
      d.appendChild(el('b', null, t.titel || 'Ohne Titel')); d.appendChild(el('small', null, (nv.length ? 'Niveau ' + nv.join(', ') : 'noch leer') + (!E.orig.texte[id] ? ', neu' : gleich(t, E.orig.texte[id]) ? '' : ', geändert'))); li.appendChild(d);
      li.appendChild(knopf('Bearbeiten', null, function () { textOeffnen(id); }, 'Bearbeiten: ' + t.titel));
      li.appendChild(knopf('Entfernen', 'gefahr', function () {
        if (!E.orig.texte[id] && nv.length && !confirm('Den neuen Text „' + (t.titel || 'ohne Titel') + '“ löschen?')) return;
        E.tb.schuelertexte = L.filter(function (x) { return x !== id; }); if (!E.orig.texte[id]) delete E.texte[id]; aenderung(); textListe();
      }, 'Aus dem Tafelbild entfernen: ' + t.titel)); ul.appendChild(li);
    });
    if (!ul.children.length) ul.appendChild(el('li', 'te-leer', 'Dieses Tafelbild hat noch keinen Schülertext.'));
    s.textContent = ''; s.appendChild(option('', 'Bitte wählen')); Object.keys(E.texte).forEach(function (id) { if (L.indexOf(id) < 0) s.appendChild(option(id, E.texte[id].titel)); });
    $('#textDazuFeld').hidden = s.options.length < 2;
  }
  function textOeffnen(id) {
    TXT = id; var t = E.texte[id], a = E.orig.texte[id] ? wo(id) : []; $('#textListe').hidden = true; $('#textForm').hidden = false;
    $('#textAuch').hidden = !a.length; $('#textAuch').textContent = a.length ? 'Dieser Text steht auch in ' + a.join(', ') + '. Deine Änderung gilt dort mit.' : '';
    $('#tTitel').value = t.titel || ''; $('#tKurz').value = t.kurz || ''; niveau(t.niveaus.B || !Object.keys(t.niveaus).length ? 'B' : Object.keys(t.niveaus)[0]);
    reihen('#tGlossar', t, 'glossar', [['wort', 'Wort'], ['erklaerung', 'Erklärung']]); reihen('#tAuftraege', t, 'auftraege', null);
    var b = $('#vorschau').contentDocument; b = b && b.querySelector('[data-text="' + id + '"]'); if (b) b.click(); (t.titel ? FELD.fokus : function () { $('#tTitel').focus(); })();
  }
  function niveau(n) {
    NIV = n; var t = E.texte[TXT]; FELD.setzen(t.niveaus[n] || ''); $('#tText').setAttribute('aria-label', 'Text, Niveau ' + n);
    $$('[data-niveau]').forEach(function (b) { var x = b.dataset.niveau; b.setAttribute('aria-selected', x === n); b.classList.toggle('leer', !t.niveaus[x]); }); zaehler(); belege();
  }
  function zaehler() {
    var t = E.texte[TXT], x = t.niveaus[NIV] || '', n = worte(x), g = WORTE[NIV], z = $('#tWorte'), a = ((E.orig.texte[TXT] || {}).niveaus || {})[NIV] || '';
    z.textContent = (n === 1 ? '1 Wort' : n + ' Wörter') + ', gut sind ' + g[0] + ' bis ' + g[1]; z.classList.toggle('achtung', n > 0 && (n < g[0] || n > g[1]));
    var weg = x ? (a.match(/\[\d+\]/g) || []).filter(function (m) { return x.indexOf(m) < 0; }).length : 0;
    $('#tWarn').hidden = !weg; $('#tWarn').textContent = weg === 1 ? 'Ein Beleg fehlt jetzt im Text. Setze ihn unten wieder ein, wenn die Aussage noch dasteht.' : weg + ' Belege fehlen jetzt im Text. Setze sie unten wieder ein, wenn die Aussagen noch dastehen.';
  }
  function belege() {
    var t = E.texte[TXT], x = t.niveaus[NIV] || '', ul = $('#tBelege'), order = Texte.nummerieren([x]).order; ul.textContent = ''; t.fussnoten = t.fussnoten || [];
    function irgendwo(n) { return Object.keys(t.niveaus).some(function (k) { return t.niveaus[k].indexOf('[' + n + ']') >= 0; }); }
    t.fussnoten.slice().sort(function (a, b) { var i = order.indexOf(a.n), j = order.indexOf(b.n); return (i < 0 ? 999 : i) - (j < 0 ? 999 : j); }).forEach(function (f) {
      var li = el('li'), i = order.indexOf(f.n); li.appendChild(el('i', null, i < 0 ? '' : String(i + 1)));
      if (f.frei != null) { var e = el('input'); e.type = 'text'; e.value = f.frei; e.setAttribute('aria-label', 'Beleg bearbeiten'); e.addEventListener('input', function () { f.frei = e.value; aenderung(); }); li.appendChild(e); }
      else li.appendChild(el('p', null, Texte.anmerkungen([f], [f.n], D.lit)[0]));
      li.appendChild(knopf('Einsetzen', null, function () { FELD.marke(f.n); }, 'An der Schreibstelle einsetzen'));
      if (f.frei != null && !irgendwo(f.n)) li.appendChild(knopf('Löschen', 'gefahr', function () { t.fussnoten.splice(t.fussnoten.indexOf(f), 1); aenderung(); belege(); }));
      ul.appendChild(li);
    });
    if (!t.fussnoten.length) ul.appendChild(el('li', 'te-leer', 'Noch kein Beleg. Jeder Text braucht mindestens einen.'));
  }
  function reihen(wohin, t, feld, teile) {
    var box = $(wohin), L = t[feld] = t[feld] || []; box.textContent = '';
    L.forEach(function (w, i) {
      var r = el('div', 'te-reihe');
      (teile || [[null, 'Arbeitsauftrag']]).forEach(function (p, k) {
        var e = el(teile && !k ? 'input' : 'textarea'); if (e.tagName === 'TEXTAREA') e.rows = 2; else e.type = 'text'; e.value = p[0] ? w[p[0]] || '' : w; e.placeholder = p[1]; e.setAttribute('aria-label', p[1] + ' ' + (i + 1));
        e.addEventListener('input', function () { if (p[0]) w[p[0]] = e.value; else L[i] = e.value; aenderung(); }); r.appendChild(e);
      });
      r.appendChild(knopf('×', 'weg', function () { L.splice(i, 1); aenderung(); reihen(wohin, t, feld, teile); }, 'Entfernen')); box.appendChild(r);
    });
  }

  /* ---------- Einreichen ---------- */
  function fuerNeu(t) { var d = {}; ['titel', 'kurz', 'farbe', 'niveaus', 'glossar', 'auftraege', 'fussnoten'].forEach(function (k) { if (t[k] != null) d[k] = kopie(t[k]); }); return d; }
  function beitrag() {
    var d = diff(), teile = [], ohne = !E.neu && $('#eOhne').checked, beleg = $('#eBeleg').value.trim(), t;
    if (E.neu) { t = { id: freieId(E.tb.titel, D.tb), name: E.tb.titel, neu: true, daten: {} }; TB.forEach(function (k) { t.daten[k] = kopie(E.tb[k]); }); }
    else { t = { id: E.id, name: E.orig.tb.titel }; if (Object.keys(d.tb).length) { t.felder = d.tb; Object.keys(d.tb).forEach(function (k) { teile.push(NAMEN[k]); }); } }
    if (BILD) { t.bild = BILD; if (!E.neu) teile.push('Vorschaubild'); }
    d.texte.forEach(function (x) { teile.push((x.neu ? 'neuer Text „' : 'Text „') + x.name + '“'); });
    return { format: 'chronoglobe-beitrag/1', art: 'tafelbild', titel: E.neu ? 'Neues Tafelbild „' + E.tb.titel + '“' : 'Tafelbild „' + t.name + '“: ' + teile.join(', '), begruendung: $('#eWarum').value.trim(),
      belege: !ohne && beleg ? [{ zitat: beleg }] : [], ohneInhalt: ohne || undefined, tafelbild: t,
      texte: d.texte.map(function (x) { return x.neu ? { id: x.id, name: x.name, neu: true, daten: fuerNeu(x.neu) } : x; }) };
  }
  function fehlt(b) {
    if (!E.neu && !geaendert() && !BILD) return ['Du hast noch nichts geändert.'];
    var f = Themen.beitragPruefen(kopie(b)).map(function (x) {
      return /^begruendung/.test(x) ? 'Schreibe einen Satz, ' + (E.neu ? 'wofür das Tafelbild gedacht ist.' : 'was besser wird.') : /^belege/.test(x) ? (E.neu ? 'Schreibe mindestens einen Schülertext mit Beleg oder nenne unten, worauf sich das Tafelbild stützt.' : 'Nenne einen Beleg, etwa Autor, Titel und Seite.') : x;
    });
    b.texte.forEach(function (x) { if (!x.neu) Themen.textPruefen(E.texte[x.id]).forEach(function (m) { if (f.indexOf(m) < 0) f.push(m); }); });
    return f;
  }
  function belegFeld() { $('#eBelegFeld').hidden = !E.neu && $('#eOhne').checked; }
  function fertig() {
    if (gesendet) return;
    var box = $('#aenderungen'), d = diff(); box.textContent = '';
    function karte(t) { var k = el('div', 'te-aenderung'); k.appendChild(el('h3', null, t)); box.appendChild(k); return k; }
    if (E.neu) { var k = karte(E.tb.titel || 'Neues Tafelbild'); k.appendChild(el('p', null, E.tb.fokuspunkte.length + (E.tb.fokuspunkte.length === 1 ? ' Station, ' : ' Stationen, ') + (E.tb.schuelertexte.length === 1 ? '1 Schülertext' : E.tb.schuelertexte.length + ' Schülertexte') + (E.tb.zeitraum.von && E.tb.zeitraum.bis ? ', ' + jahr(E.tb.zeitraum.von) + ' bis ' + jahr(E.tb.zeitraum.bis) : ''))).style.margin = 0; }
    else if (Object.keys(d.tb).length) { var u = el('ul'); Object.keys(d.tb).forEach(function (x) { u.appendChild(el('li', null, NAMEN[x] + (typeof d.tb[x].neu === 'string' && x !== 'art' ? ': ' + d.tb[x].neu : ''))); }); karte('Im Tafelbild geändert').appendChild(u); }
    d.texte.forEach(function (x) {
      var k = karte((x.neu ? 'Neuer Text: ' : 'Text: ') + (x.name || 'ohne Titel')); if (x.neu) { k.appendChild(el('p', null, 'Niveau ' + (Object.keys(x.neu.niveaus).sort().join(', ') || 'noch leer'))).style.margin = 0; return; }
      Object.keys(x.felder).forEach(function (f) { var w = x.felder[f]; if (/^niveaus/.test(f)) { k.appendChild(el('b', null, 'Niveau ' + f.slice(-1))); k.appendChild(TextVergleich(w.alt || '', w.neu || '')); } else k.appendChild(el('p', null, NAMEN[f] + ' geändert')); });
    });
    if (!box.children.length) box.appendChild(el('p', 'te-erklaer', 'Du hast noch nichts geändert.'));
    var img = $('#bild'); if (BILD) img.src = 'data:image/jpeg;base64,' + BILD; else if (!E.neu) img.src = 'tafelbilder/' + E.id + '/' + E.orig.tb.vorschaubild; else img.removeAttribute('src');
    $('#eArtFeld').hidden = E.neu; $('#eWarumText').textContent = E.neu ? 'Wofür ist das Tafelbild gedacht? Ein Satz genügt.' : 'Was wird dadurch besser? Ein Satz genügt.';
    $('#eFehler').textContent = ''; belegFeld();
    $('#eWeg').textContent = Einreichen.aktiv() ? 'Dein Vorschlag wird öffentlich sichtbar. Schreibe keine Namen oder andere persönliche Angaben hinein. Du brauchst kein Konto.'
      : 'Das Einreichen läuft zurzeit über GitHub und braucht dort ein kostenloses Konto. Dein Vorschlag wird öffentlich sichtbar, schreibe deshalb keine persönlichen Angaben hinein.';
  }
  function melden(L) { var u = $('#eFehler'); u.textContent = ''; L.forEach(function (x) { u.appendChild(el('li', null, x)); }); }
  function absenden() {
    var b0 = $('#eSenden'); if (b0.disabled) return;
    if (E.neu && !BILD) { BILD = $('#vStand').textContent ? null : aufnehmen(); if (!BILD) { melden(['Warte, bis der Globus in der Vorschau geladen ist. Daraus entsteht das Vorschaubild.']); return; } $('#bild').src = 'data:image/jpeg;base64,' + BILD; }
    var b = kopie(beitrag());
    var f = fehlt(b); melden(f); if (f.length) return;
    if (JSON.stringify(b).length > 59000) { melden(['Der Vorschlag ist zu groß. Reiche einen Teil der Texte getrennt ein.']); return; }
    if (!Einreichen.aktiv()) {
      var u = Einreichen.github(b); if (!u) Einreichen.laden(b); window.open(u || Einreichen.hochladen(), '_blank', 'noopener');
      melden([u ? 'GitHub ist in einem neuen Tab offen. Klicke dort auf „Propose new file“ und dann auf „Create pull request“.' : 'Dein Vorschlag wurde als Datei gespeichert. Ziehe sie in den neuen GitHub-Tab und bestätige dort.']); return;
    }
    b0.disabled = true; b0.textContent = 'Wird gesendet …';
    Einreichen.senden(b, $('#eFalle').value).then(function (nr) { verwerfen(); gesendet = true; $('#eForm').hidden = true; $('#stand').textContent = ''; Einreichen.bestaetigen($('#eStand'), nr); }, function (e) { melden([e.message]); })
      .then(function () { b0.disabled = false; b0.textContent = 'Vorschlag einreichen'; });
  }

  /* Antwort einer KI (js/ki.js) als neues Tafelbild öffnen */
  function ausBeitrag(b, pruefen) {
    if (entwuerfe()._neu && !confirm('Du hast schon einen Entwurf für ein neues Tafelbild. Durch die Antwort der KI ersetzen?')) return;
    var l = leeresTb(), d = b.tafelbild.daten; Object.keys(d).forEach(function (k) { if (d[k] != null && !(Array.isArray(d[k]) && !d[k].length)) l[k] = d[k]; });
    l.unterricht.bezuege = (l.unterricht.bezuege || []).filter(function (x) { return D.lernbereich[x.lernbereich]; }); l.reiche.aktiv = (l.reiche.aktiv || []).filter(function (r) { return D.reiche[r]; }); if (!Array.isArray(l.reiche.verfuegbar)) l.reiche.verfuegbar = 'alle';
    l.ebenen = { verfuegbar: 'alle', aktiv: l.ebenen && l.ebenen.aktiv || {} }; if (!l.fokuspunkte.some(function (f) { return f.id === l.start.kamera; })) l.start.kamera = l.fokuspunkte[0].id;
    var t = {}; b.texte.forEach(function (x) { var id = D.alleTexte.indexOf(x.id) >= 0 ? x.id + '-neu' : x.id; t[id] = Object.assign({ id: id }, x.daten); l.schuelertexte = l.schuelertexte.map(function (i) { return i === x.id ? id : i; }); });
    var a = entwuerfe(); a._neu = { tb: l, texte: t, basis: { tb: null, texte: {} }, zuletzt: Date.now() }; localStorage.setItem(SPEICHER, JSON.stringify(a)); oeffnen(null); $('#eWarum').value = b.begruendung || ''; $('#eBeleg').value = (b.belege[0] || {}).zitat || '';
    if (pruefen && pruefen.length) $('#stand').textContent = 'Von der KI, bitte prüfen: ' + pruefen.join(' ');
  }
  function schliessen() { if (E) { $('#vorschau').src = 'about:blank'; E = null; } }

  /* ---------- Übersicht ---------- */
  function uebersicht() {
    var box = $('#karten'), a = entwuerfe(); box.textContent = ''; schliessen();
    if (a._neu) { var n = knopf(null, 'neu', function () { oeffnen(null); }), s = el('span'); s.appendChild(el('b', null, a._neu.tb.titel || 'Neues Tafelbild')); s.appendChild(el('small', null, 'Dein Entwurf, noch nicht eingereicht')); n.appendChild(s); box.appendChild(n); }
    D.ids.forEach(function (id) {
      var t = D.tb[id], k = knopf(null, null, function () { oeffnen(id); }), i = el('img'), x = el('span'), m = (t.schuelertexte || []).length; i.src = 'tafelbilder/' + id + '/' + t.vorschaubild; i.alt = ''; i.loading = 'lazy'; k.appendChild(i);
      x.appendChild(el('b', null, t.titel)); x.appendChild(el('small', null, jahr(t.zeitraum.von) + ' bis ' + jahr(t.zeitraum.bis) + ', ' + (m === 0 ? 'noch ohne Schülertexte' : m === 1 ? '1 Schülertext' : m + ' Schülertexte'))); if (a[id]) x.appendChild(el('em', null, 'Du hast hier einen Entwurf')); k.appendChild(x); box.appendChild(k);
    });
  }

  function verdrahten() {
    ['titel', 'untertitel', 'beschreibung'].forEach(function (k) { $('#' + k).addEventListener('input', function () { E.tb[k] = this.value; aenderung(); }); });
    $$('[name=art]').forEach(function (r) { r.addEventListener('change', function () { E.tb.art = r.value; aenderung(); }); });
    function unterricht() { return E.tb.unterricht = E.tb.unterricht || { bezuege: [], themen: [], schlagwoerter: [] }; }
    ['themen', 'schlagwoerter'].forEach(function (k) { $('#' + k).addEventListener('input', function () { unterricht()[k] = komma(this.value); aenderung(); }); });
    $('#bezugNeu').addEventListener('change', function () { if (!this.value) return; var u = unterricht(); (u.bezuege = u.bezuege || []).push({ lernbereich: this.value, geprueft: false }); aenderung(); bezuege(); });
    $('#ansicht').addEventListener('change', function () { E.tb.start.ansicht = this.value; aenderung(); });
    $('#kamera').addEventListener('change', function () { if (this.value) { E.tb.start.kamera = this.value; aenderung(); } });
    $('#drehen').addEventListener('change', function () { E.tb.start.drehen = this.checked; aenderung(); });
    $('#stationNeu').addEventListener('click', function () {
      var a = ansicht(); if (!a) return; var bel = {}; E.tb.fokuspunkte.forEach(function (f) { bel[f.id] = 1; }); var n = 'Station ' + (E.tb.fokuspunkte.length + 1);
      E.tb.fokuspunkte.push({ id: freieId(n, bel), name: n, knopf: n, lat: a.lat, lng: a.lng, alt: a.alt, jahr: a.jahr }); aenderung(); stationen(); var l = $$('#stationen li'); l = l[l.length - 1].querySelector('input'); l.focus(); l.select();
    });
    FELD = TextFeld($('#tText'), function (t) { var n = E.texte[TXT].niveaus; if (t) n[NIV] = t; else delete n[NIV]; zaehler(); belege(); aenderung(); });
    $('#tTitel').addEventListener('input', function () { E.texte[TXT].titel = this.value; aenderung(); }); $('#tKurz').addEventListener('input', function () { E.texte[TXT].kurz = this.value; aenderung(); });
    $$('[data-niveau]').forEach(function (b) { b.addEventListener('click', function () { niveau(b.dataset.niveau); }); });
    function setzen() { var t = E.texte[TXT], w = $('#tBelegNeu').value.trim(); if (w.length < 5) { $('#tBelegNeu').focus(); return; } var n = 1 + t.fussnoten.reduce(function (m, f) { return Math.max(m, f.n); }, 0); t.fussnoten.push({ n: n, frei: w }); $('#tBelegNeu').value = ''; FELD.marke(n); }
    $('#tBelegSetzen').addEventListener('click', setzen); $('#tBelegNeu').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); setzen(); } });
    function dazu(box, feld, wert, teile) { return function () { var t = E.texte[TXT]; t[feld].push(wert()); reihen(box, t, feld, teile); aenderung(); var i = $(box).lastElementChild.querySelector('input,textarea'); i.focus(); }; }
    $('#tGlossarNeu').addEventListener('click', dazu('#tGlossar', 'glossar', function () { return { wort: '', erklaerung: '' }; }, [['wort', 'Wort'], ['erklaerung', 'Erklärung']]));
    $('#tAuftragNeu').addEventListener('click', dazu('#tAuftraege', 'auftraege', function () { return ''; }, null));
    $('#textNeu').addEventListener('click', function () {
      var bel = {}; Object.keys(E.texte).concat(D.alleTexte).forEach(function (k) { bel[k] = 1; }); var id = freieId('text-' + Date.now().toString(36), bel);
      E.texte[id] = { id: id, titel: '', kurz: '', farbe: '#ffcf6b', fussnoten: [], niveaus: {}, glossar: [], auftraege: [] }; (E.tb.schuelertexte = E.tb.schuelertexte || []).push(id); aenderung(); textOeffnen(id);
    });
    $('#textDazu').addEventListener('change', function () { if (!this.value) return; (E.tb.schuelertexte = E.tb.schuelertexte || []).push(this.value); aenderung(); textListe(); });
    $('#textZurueck').addEventListener('click', textListe);
    var T = $$('.te-reiter [role=tab]'); T.forEach(function (b, i) {
      b.addEventListener('click', function () { reiter(b.id.slice(2)); });
      b.addEventListener('keydown', function (e) { var z = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : -9; if (z > -9) { z = T[(z + T.length) % T.length]; z.focus(); z.click(); } });
    });
    $('#zurStart').addEventListener('click', function () { uebersicht(); EditorAnsicht('waehlen'); }); $('#vNeu').addEventListener('click', function () { vorschau(); });
    $('#vGross').addEventListener('click', function () { if (document.body.classList.contains('veraltet')) vorschau(); });
    $('#bildNeu').addEventListener('click', function () { BILD = aufnehmen() || BILD; fertig(); });
    $$('[name=eArt]').forEach(function (r) { r.addEventListener('change', belegFeld); }); $('#eSenden').addEventListener('click', absenden);
    $('#eDatei').addEventListener('click', function () { Einreichen.laden(kopie(beitrag())); });
    $('#eWeg2').addEventListener('click', function () { if (confirm('Alle deine Änderungen an diesem Tafelbild verwerfen?')) { verwerfen(); uebersicht(); EditorAnsicht('waehlen'); } });
  }

  /* ---------- Start ---------- */
  Promise.all([json('tafelbilder/index.json'), json('data/texte.json'), json('data/literatur.json'), json('data/lehrplan/thueringen_gymnasium.json'), json('data/netze/index.json'), json('data/weltbilder/index.json')]
    .concat(['fruehe_reiche', 'reiche', 'mittelalter_reiche', 'kolonialreiche', 'neuzeit_reiche'].map(function (n) { return json('data/kern/' + n + '.json').then(function (d) { return d.meta; }); }))).then(function (r) {
    D.ids = r[0].tafelbilder.map(function (t) { return t.id; }); D.texte = r[1].texte; D.lit = {}; r[2].titel.forEach(function (t) { D.lit[t.id] = t; });
    D.lehrplan = r[3]; D.lernbereich = {}; r[3].lernbereiche.forEach(function (b) { D.lernbereich[b.id] = b; });
    D.netze = r[4].netze.filter(function (n) { return n.status === 'verfuegbar'; }); D.weltbilder = r[5].weltbilder; D.reiche = Object.assign.apply(null, [{}].concat(r.slice(6))); D.tb = {}; D.eigene = {};
    return Promise.all(D.ids.map(function (id) { return json('tafelbilder/' + id + '/tafelbild.json').then(function (t) { D.tb[id] = t; var d = t.daten && t.daten.texte; return d ? json('tafelbilder/' + id + '/' + d.datei).then(function (x) { D.eigene[id] = x.texte; }) : null; }); }));
  }).then(function () {
    D.alleTexte = D.texte.map(function (t) { return t.id; }); Object.keys(D.eigene).forEach(function (k) { D.eigene[k].forEach(function (t) { D.alleTexte.push(t.id); }); });
    verdrahten(); uebersicht();
    window.TafelbildEditor = { oeffnen: oeffnen, ausBeitrag: ausBeitrag, offen: function () { return !!E; }, schliessen: uebersicht };
    if (WARTET !== null) oeffnen(WARTET.id);   // schon geklickt, bevor die Daten da waren
    // editor.html?tafelbild=<id>&text=<id> öffnet direkt, ?neu ein neues Tafelbild
    var q = new URLSearchParams(location.search), id = q.get('tafelbild'), x = q.get('text');
    if (q.has('neu')) oeffnen(null); else if (D.tb[id]) { oeffnen(id); if (E.texte[x] && (E.tb.schuelertexte || []).indexOf(x) >= 0) { reiter('texte'); textOeffnen(x); } }
  }).catch(function (e) { console.error(e); $('#karten').textContent = 'Daten konnten nicht geladen werden (Seite über einen Webserver öffnen): ' + e.message; });
})();
