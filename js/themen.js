/* ChronoGlobe: Themenebenen und Beiträge – reine Logik ohne Oberfläche.
   Genutzt von js/app.js (Anzeige auf dem Globus), js/editor.js (Editor) und tools/check_beitraege.js (CI).
   Format und Ablauf: docs/EDITOR.md.

   Themenebene (data/ebenen/<id>.json oder im Beitrag unter "ebene"):
     { format: 'chronoglobe-ebene/1', id, name, farbe: '#rrggbb', beschreibung, hinweis?,
       quellen: [{ zitat, url?, lizenz? }],                        // mindestens eine (docs/GRUNDREGELN.md)
       objekte: [{ id, typ: 'punkt'|'linie'|'flaeche', name, von, bis?, beschreibung?, beleg?, url?, link?, unsicher?,
                   koordinaten }] }                                 // punkt [lng, lat] · linie [[lng, lat], …] · flaeche [[lng, lat], …] (Ring)
     von/bis: Jahre (negativ = v. Chr.). Ohne bis bleibt ein Objekt bis zum Ende der Zeitleiste sichtbar.

   Beitrag (beitraege/<name>.json), entsteht im Editor und kommt als Pull Request ins Projekt:
     { format: 'chronoglobe-beitrag/1', art: 'neue-ebene'|'aenderung', titel, begruendung,
       belege: [{ zitat, url? }],                                   // mindestens einer
       ebene?: Themenebene,                                         // art 'neue-ebene'
       ziel?: { bereich, datei, id, name },                         // art 'aenderung': was geändert werden soll
       vorschlag?: { text, felder?: { name?, von?, bis? }, geometrie?: { typ, koordinaten },
                     gebiete?: [{ aktion: 'grenze'|'jahre'|'entfernen'|'neu', id?, datei?, name, von, bis, bisher?, teil?, ring?, beleg? }] } }
         // bereich 'reich-gebiet': ziel.id = Reich; gebiete = Änderungen über die Zeit. bis: null = heute. ring: [[lng, lat], …];
         // teil: welche Teilfläche des bisherigen Gebiets der Ring ersetzt

   Tafelbild mit Schülertexten (editor.html), ebenfalls als Beitrag:
     { format, art: 'tafelbild', titel, begruendung, belege, ohneInhalt?: true,    // nur Sprache/Einstellungen: kein Beleg nötig
       tafelbild: { id, name, neu?: true, daten?, felder?: { <feld>: { alt, neu } }, bild? },   // neu → daten, sonst nur Geändertes
       texte: [{ id, name, neu?: true, daten?, felder?: { <feld>: { alt, neu } } }] }             // felder auch 'niveaus.A' usw.
     tools/beitrag_uebernehmen.py schreibt neue Ebenen und Tafelbilder direkt in die Daten, alles andere liegt in beitraege/. */
(function (wurzel) {
  'use strict';

  var TYPEN = { punkt: 'Ort (Punkt)', linie: 'Linie (Weg, Grenze, Mauer)', flaeche: 'Fläche (Gebiet)' };
  /* Alles, wozu man eine Änderung vorschlagen kann (Dateien und Listen: js/bestand.js), gruppiert für die Auswahl im Editor */
  var GRUPPEN = [
    ['Reiche und Grenzen', 'Gebiete in jedem Jahr ansehen, Grenzen verschieben, Jahre ändern', { 'reich-gebiet': 'Reiche und ihre Grenzen', 'bund': 'Bündnisse und Provinzen', 'limes': 'Grenzanlagen (Limes)' }],
    ['Orte und Ereignisse', 'Städte, Schlachten, Infoband und Züge ganzer Völker', { 'reich-ort': 'Städte und Orte', 'reich-ereignis': 'Ereignisse', 'schlacht': 'Schlachten', 'wanderung': 'Wanderungen und Feldzüge', 'kolonie': 'Griechische Kolonien' }],
    ['Handel, Wege und Netze', 'Von der Seidenstraße bis zum Seekabel', { 'handelsroute': 'Handelsrouten', 'handelsort': 'Handelsorte', 'ware': 'Waren', 'kontakt': 'Gesandtschaften', 'strasse': 'Straßen und Schiffswege', 'netz': 'Netze (Kabel, Satelliten, Straßen)', 'zhenghe': 'Zheng He und Entdeckungsfahrten' }],
    ['Landschaft und alte Weltkarten', 'Flüsse, Gebirge, Meere, Plinius und Ebstorf', { 'geographie': 'Flüsse, Gebirge, Landschaften', 'weltbild': 'Plinius und Ebstorfer Weltkarte' }],
    ['Themen und Material', 'Themenebenen, Schriftrollen, Lehrerhinweise und Lehrplan', { 'ebene': 'Themenebenen', 'vignette': 'Schriftrollen', 'text': 'Schülertexte', 'lehrerhinweis': 'Lehrerhinweise und Stundenablauf', 'lehrplan': 'Zuordnung zum Lehrplan' }],
    ['Quellen und alles Übrige', 'Literatur, Bedienung, Übersetzung oder eine Idee', { 'quelle': 'Datensätze und Literatur', 'sonstiges': 'Etwas anderes' }]
  ];
  var BEREICHE = {}; GRUPPEN.forEach(function (g) { Object.keys(g[2]).forEach(function (k) { BEREICHE[k] = g[2][k]; }); });
  var ID = /^[a-z0-9][a-z0-9-]{1,59}$/;

  function zahl(x) { return typeof x === 'number' && isFinite(x); }
  function jahrOk(x) { return zahl(x) && Math.round(x) === x && x >= -10000 && x <= 2100; }
  function lngLat(p) { return Array.isArray(p) && p.length >= 2 && zahl(p[0]) && zahl(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90; }
  function text(x, min) { return typeof x === 'string' && x.trim().length >= (min || 1); }
  function belegeOk(L) { return Array.isArray(L) && L.some(function (q) { return q && text(q.zitat, 5); }); }

  /* Verweise nur mit http(s): verhindert javascript:-Adressen in fremden Beiträgen */
  function verweiseOk(x) {
    if (Array.isArray(x)) return x.every(verweiseOk);
    if (!x || typeof x !== 'object') return true;
    return Object.keys(x).every(function (k) { return k === 'url' ? x[k] == null || x[k] === '' || /^https?:\/\/[^\s"<>]+$/i.test(x[k]) : verweiseOk(x[k]); });
  }

  function geometriePruefen(typ, k, wo, f) {
    if (typ === 'punkt') { if (!lngLat(k)) f.push(wo + ': Koordinaten [Länge, Breite] fehlen oder sind ungültig'); return; }
    if (!Array.isArray(k) || !k.every(lngLat)) { f.push(wo + ': Koordinaten ungültig'); return; }
    if (typ === 'linie' && k.length < 2) f.push(wo + ': eine Linie braucht mindestens 2 Punkte');
    if (typ === 'flaeche' && k.length < 3) f.push(wo + ': eine Fläche braucht mindestens 3 Punkte');
  }

  /* Themenebene prüfen → Liste von Fehlern (leer = in Ordnung) */
  function ebenePruefen(d) {
    var f = [];
    if (!d || typeof d !== 'object') return ['keine Ebene'];
    if (d.format !== 'chronoglobe-ebene/1') f.push('format muss "chronoglobe-ebene/1" sein');
    if (!ID.test(d.id || '')) f.push('id: nur Kleinbuchstaben, Ziffern und Bindestriche (2–60 Zeichen)');
    if (!text(d.name, 3)) f.push('name fehlt');
    if (!/^#[0-9a-fA-F]{6}$/.test(d.farbe || '')) f.push('farbe: Hex-Farbe wie #c08a2e');
    if (!text(d.beschreibung, 10)) f.push('beschreibung fehlt (mindestens ein Satz)');
    if (!belegeOk(d.quellen)) f.push('quellen: mindestens eine Quelle mit Zitat (docs/GRUNDREGELN.md)');
    if (!Array.isArray(d.objekte) || !d.objekte.length) { f.push('objekte: mindestens ein Objekt'); return f; }
    var ids = {};
    d.objekte.forEach(function (o, i) {
      var wo = 'Objekt ' + (i + 1) + (o && o.name ? ' „' + o.name + '“' : '');
      if (!o || typeof o !== 'object') { f.push(wo + ': ungültig'); return; }
      if (!ID.test(o.id || '')) f.push(wo + ': id ungültig');
      else if (ids[o.id]) f.push(wo + ': id „' + o.id + '“ doppelt'); else ids[o.id] = 1;
      if (!TYPEN[o.typ]) f.push(wo + ': typ muss punkt, linie oder flaeche sein');
      if (!text(o.name, 2)) f.push(wo + ': name fehlt');
      if (!jahrOk(o.von)) f.push(wo + ': von muss eine ganze Jahreszahl sein (v. Chr. negativ)');
      if (o.bis != null && (!jahrOk(o.bis) || o.bis < o.von)) f.push(wo + ': bis muss eine Jahreszahl ≥ von sein');
      if (TYPEN[o.typ]) geometriePruefen(o.typ, o.koordinaten, wo, f);
    });
    return f;
  }

  var AKTIONEN = { grenze: 'Grenze verschoben', jahre: 'Name oder Jahre geändert', entfernen: 'Gebiet entfernen', neu: 'Neues Gebiet' };
  function gebietePruefen(L) {
    var f = [];
    if (!Array.isArray(L) || !L.length || L.length > 80) return ['vorschlag.gebiete: 1 bis 80 Gebiete'];
    L.forEach(function (g) {
      if (!g || !AKTIONEN[g.aktion]) { f.push('vorschlag.gebiete: unbekannte Aktion'); return; }
      var wo = 'vorschlag: Gebiet „' + (g.name || 'ohne Namen') + '“: ';
      if (!text(g.name, 2) || g.name.length > 200) f.push(wo + 'der Name fehlt');
      if (!jahrOk(g.von) || (g.bis != null && (!jahrOk(g.bis) || g.bis < g.von))) f.push(wo + 'Anfangs- und Endjahr prüfen');
      if (g.aktion !== 'neu' && g.id == null) f.push(wo + 'das bisherige Gebiet fehlt');
      if (g.aktion === 'neu' || g.aktion === 'grenze') {
        if (!Array.isArray(g.ring) || g.ring.length > 400 || !g.ring.every(lngLat)) f.push(wo + 'die Grenze fehlt oder ist ungültig');
        else if (g.ring.length < 3) f.push(wo + 'bitte mindestens drei Grenzpunkte setzen');
      }
    });
    return f;
  }

  /* ---------- Tafelbilder und Schülertexte ---------- */
  function jahrTb(x) { return jahrOk(x) && x !== 0; }
  function liste(x, ok) { return Array.isArray(x) && x.length <= 120 && x.every(ok); }
  function wort(x) { return typeof x === 'string' && x.length > 0 && x.length <= 80; }
  function objekt(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  var TB_FELDER = {
    titel: ['Der Titel fehlt', function (x) { return text(x, 3) && x.length <= 120; }],
    kopf: ['Kopfzeile ungültig', function (x) { return typeof x === 'string' && x.length <= 80; }],
    untertitel: ['Die Leitfrage fehlt', function (x) { return text(x, 3) && x.length <= 160; }],
    beschreibung: ['Die Beschreibung fehlt (ein Satz genügt)', function (x) { return text(x, 10) && x.length <= 800; }],
    art: ['Bitte wählen, ob die Lernenden Aufgaben bearbeiten', function (x) { return x === 'interaktiv' || x === 'erkunden'; }],
    unterricht: ['Angaben zum Unterricht ungültig', function (x) { return objekt(x) && liste(x.bezuege || [], function (b) { return b && ID.test(b.lernbereich || ''); }) && liste(x.themen || [], wort) && liste(x.schlagwoerter || [], wort); }],
    zeitraum: ['Zeitraum: Anfang und Ende als Jahreszahlen, Anfang vor Ende, kein Jahr 0', function (x) { return objekt(x) && jahrTb(x.von) && jahrTb(x.bis) && x.von < x.bis; }],
    start: ['Startjahr fehlt', function (x) { return objekt(x) && jahrTb(x.jahr); }],
    reiche: ['Auswahl der Reiche ungültig', function (x) { return objekt(x) && (x.verfuegbar === 'alle' || liste(x.verfuegbar, wort)) && liste(x.aktiv || [], wort); }],
    ebenen: ['Auswahl der Ebenen ungültig', function (x) { return objekt(x) && (x.verfuegbar === 'alle' || liste(x.verfuegbar, wort)) && objekt(x.aktiv || {}); }],
    fokuspunkte: ['Mindestens eine Station auf dem Globus, jede mit Namen', function (x) { return liste(x, function (p) { return p && ID.test(p.id || '') && text(p.name, 2) && lngLat([p.lng, p.lat]) && (p.jahr == null || jahrTb(p.jahr)); }) && x.length > 0; }],
    schuelertexte: ['Liste der Schülertexte ungültig', function (x) { return liste(x, function (i) { return ID.test(i || ''); }); }]
  };
  var TX_FELDER = {
    titel: ['der Titel fehlt', function (x) { return text(x, 3) && x.length <= 120; }],
    kurz: ['Kurzbeschreibung ungültig', function (x) { return typeof x === 'string' && x.length <= 120; }],
    farbe: ['Farbe ungültig', function (x) { return /^#[0-9a-fA-F]{6}$/.test(x); }],
    glossar: ['Glossar: Wort und Erklärung ausfüllen', function (x) { return liste(x, function (g) { return g && text(g.wort) && text(g.erklaerung); }); }],
    auftraege: ['ein Arbeitsauftrag ist leer', function (x) { return liste(x, function (a) { return text(a, 3); }); }],
    fussnoten: ['ein Beleg ist leer', function (x) { return liste(x, function (q) { return q && Math.round(q.n) === q.n && q.n > 0 && (q.frei != null ? text(q.frei, 5) && q.frei.length <= 600 : wort(q.q)); }); }]
  };
  function niveauOk(x) { return text(x, 20) && x.length <= 6000; }
  function marken(t) { return (String(t).match(/\[\d+\]/g) || []).map(function (m) { return +m.slice(1, -1); }); }
  /* Ganzes Tafelbild bzw. ganzer Text → verständliche Hinweise für den Editor */
  function tafelbildPruefen(t) {
    var f = [];
    ['titel', 'untertitel', 'beschreibung', 'art', 'unterricht', 'zeitraum', 'start', 'reiche', 'ebenen', 'fokuspunkte'].forEach(function (k) { if (!TB_FELDER[k][1](t[k])) f.push(TB_FELDER[k][0]); });
    if (!f.length && (t.start.jahr < t.zeitraum.von || t.start.jahr > t.zeitraum.bis)) f.push('Das Startjahr liegt außerhalb des Zeitraums');
    if (t.schuelertexte != null && !TB_FELDER.schuelertexte[1](t.schuelertexte)) f.push(TB_FELDER.schuelertexte[0]);
    return f;
  }
  function textPruefen(t) {
    var wo = 'Text „' + (t.titel || 'ohne Titel') + '“: ', f = [], niv = objekt(t.niveaus) ? Object.keys(t.niveaus) : [], da = (t.fussnoten || []).map(function (x) { return x.n; }), genutzt = 0;
    Object.keys(TX_FELDER).forEach(function (k) { if ((k === 'titel' || t[k] != null) && !TX_FELDER[k][1](t[k])) f.push(wo + TX_FELDER[k][0]); });
    if (!niv.length) f.push(wo + 'mindestens ein Niveau schreiben');
    niv.forEach(function (n) {
      if ('ABC'.indexOf(n) < 0 || n.length !== 1 || !niveauOk(t.niveaus[n])) f.push(wo + 'Niveau ' + n + ' ist noch zu kurz');
      else marken(t.niveaus[n]).forEach(function (m) { genutzt++; if (da.indexOf(m) < 0) f.push(wo + 'Belegzeichen ' + m + ' ohne Beleg'); });
    });
    if (niv.length && !genutzt) f.push(wo + 'mindestens einen Beleg in den Text setzen');
    return f;
  }
  function felderPruefen(wo, felder, regeln, niveaus) {
    var f = [], k = objekt(felder) ? Object.keys(felder) : [];
    if (!k.length) return [wo + 'keine Änderung'];
    k.forEach(function (x) {
      var w = felder[x], r = regeln[x];
      if (!objekt(w) || !('neu' in w)) f.push(wo + x + ' ist unvollständig');
      else if (niveaus && /^niveaus\.[ABC]$/.test(x)) { if (w.neu !== null && !niveauOk(w.neu)) f.push(wo + 'Niveau ' + x.slice(-1) + ' ist zu kurz oder zu lang'); }
      else if (!r) f.push(wo + 'unbekanntes Feld ' + x); else if (!r[1](w.neu)) f.push(wo + r[0]);
    });
    return f;
  }
  function neueBelege(b) {
    return Array.isArray(b.texte) && b.texte.some(function (t) { var l = t && (t.neu ? (t.daten || {}).fussnoten : ((t.felder || {}).fussnoten || {}).neu); return Array.isArray(l) && l.some(function (x) { return x && x.frei; }); });
  }
  function tafelbildBeitragPruefen(b) {
    var f = [], t = b.tafelbild, L = b.texte || [];
    if (!objekt(t) || !ID.test(t.id || '')) return ['tafelbild: id fehlt'];
    if (!Array.isArray(L) || L.length > 12) return ['texte: höchstens 12 auf einmal'];
    if (t.neu) { if (!objekt(t.daten)) return ['tafelbild: daten fehlen']; f = f.concat(tafelbildPruefen(t.daten)); Object.keys(t.daten).forEach(function (k) { if (!TB_FELDER[k]) f.push('tafelbild: unbekanntes Feld ' + k); }); }
    else if (t.felder) f = f.concat(felderPruefen('Tafelbild: ', t.felder, TB_FELDER));
    if (!t.neu && !t.felder && !t.bild && !L.length) f.push('Es gibt noch keine Änderung');
    if (t.bild != null && !/^[A-Za-z0-9+/]{200,50000}={0,2}$/.test(t.bild)) f.push('Vorschaubild ungültig oder zu groß');
    L.forEach(function (x) {
      if (!x || !ID.test(x.id || '')) { f.push('texte: id fehlt'); return; }
      if (!x.neu) { f = f.concat(felderPruefen('Text „' + (x.name || x.id) + '“: ', x.felder, TX_FELDER, true)); return; }
      if (!objekt(x.daten)) { f.push('texte: daten fehlen'); return; }
      f = f.concat(textPruefen(x.daten)); Object.keys(x.daten).forEach(function (k) { if (k !== 'niveaus' && !TX_FELDER[k]) f.push('texte: unbekanntes Feld ' + k); });
    });
    if (/[<>]/.test(JSON.stringify([t.daten, t.felder, L]))) f.push('Bitte ohne spitze Klammern (< >) schreiben');
    return f;
  }

  /* Beitrag prüfen → Liste von Fehlern */
  function beitragPruefen(b) {
    var f = [];
    if (!b || typeof b !== 'object') return ['kein Beitrag'];
    if (b.format !== 'chronoglobe-beitrag/1') f.push('format muss "chronoglobe-beitrag/1" sein');
    if (!text(b.titel, 5)) f.push('titel fehlt');
    if (!verweiseOk(b)) f.push('url: Internetadressen müssen mit https:// beginnen');
    if (!text(b.begruendung, 20)) f.push('begruendung: bitte in ein, zwei Sätzen erklären, warum (mindestens 20 Zeichen)');
    if (!belegeOk(b.belege) && !(b.art === 'tafelbild' && (b.ohneInhalt === true || neueBelege(b)))) f.push('belege: mindestens ein Beleg mit Zitat (Literatur, Quelle oder Datensatz)');
    if (b.art === 'neue-ebene') {
      ebenePruefen(b.ebene).forEach(function (x) { f.push('Ebene: ' + x); });
    } else if (b.art === 'aenderung') {
      var z = b.ziel || {};
      if (!BEREICHE[z.bereich]) f.push('ziel.bereich unbekannt');
      if (z.bereich !== 'sonstiges' && !text(z.name)) f.push('ziel: bitte das Objekt auswählen, das geändert werden soll');
      var v = b.vorschlag || {};
      if (!text(v.text, 10)) f.push('vorschlag.text: beschreiben, was geändert werden soll');
      var fe = v.felder || {};
      if (fe.von != null && !jahrOk(fe.von)) f.push('vorschlag.felder.von: ganze Jahreszahl');
      if (fe.bis != null && !jahrOk(fe.bis)) f.push('vorschlag.felder.bis: ganze Jahreszahl');
      if (v.gebiete != null) gebietePruefen(v.gebiete).forEach(function (x) { f.push(x); });
      if (v.geometrie) geometriePruefen(v.geometrie.typ, v.geometrie.koordinaten, 'vorschlag.geometrie', f);
    } else if (b.art === 'tafelbild') {
      tafelbildBeitragPruefen(b).forEach(function (x) { f.push(x); });
    } else f.push('art muss "neue-ebene", "aenderung" oder "tafelbild" sein');
    return f;
  }

  /* Anzeige */
  function sichtbar(o, y) { return o.von <= y && (o.bis == null || y <= o.bis); }
  function imJahr(d, y) { return d && Array.isArray(d.objekte) ? d.objekte.filter(function (o) { return sichtbar(o, y); }) : []; }
  function spanne(d) {
    var von = Infinity, bis = -Infinity, offen = false;
    (d.objekte || []).forEach(function (o) { von = Math.min(von, o.von); if (o.bis == null) offen = true; else bis = Math.max(bis, o.bis); });
    return { von: von, bis: offen ? null : bis };
  }
  function jahrText(y) { return y < 0 ? (-y) + ' v. Chr.' : y + ' n. Chr.'; }
  function zeitText(o) { return o.bis == null ? 'ab ' + jahrText(o.von) : o.von === o.bis ? jahrText(o.von) : jahrText(o.von) + ' bis ' + jahrText(o.bis); }
  function schluessel(d, y) { return imJahr(d, y).map(function (o) { return o.id; }).join('.'); }
  /* Flächen als geschlossener Umriss (für die Linienebene des Globus) */
  function umriss(o) { var k = o.koordinaten.slice(); if (k.length && (k[0][0] !== k[k.length - 1][0] || k[0][1] !== k[k.length - 1][1])) k.push(k[0]); return k; }

  /* Dateiname und GitHub-Adresse für einen Pull Request (ohne Server: GitHubs „Neue Datei“-Seite mit Inhalt).
     Wer keine Schreibrechte hat, bekommt von GitHub automatisch eine Kopie (Fork) und einen Pull Request angeboten. */
  function slug(t) {
    return String(t || 'beitrag').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'beitrag';
  }
  function dateiname(b, heute) { return 'beitraege/' + (heute || new Date().toISOString().slice(0, 10)) + '-' + slug(b.titel) + '.json'; }
  var URL_GRENZE = 7500;   // längere Adressen schneiden Browser bzw. GitHub ab → dann Datei hochladen
  function githubAdresse(repo, zweig, b, heute) {
    var u = 'https://github.com/' + repo + '/new/' + zweig + '?filename=' + encodeURIComponent(dateiname(b, heute)) +
      '&value=' + encodeURIComponent(JSON.stringify(b, null, 2) + '\n');
    return u.length <= URL_GRENZE ? u : null;
  }
  function githubHochladen(repo, zweig) { return 'https://github.com/' + repo + '/upload/' + zweig + '/beitraege'; }

  var Themen = {
    TYPEN: TYPEN, BEREICHE: BEREICHE, GRUPPEN: GRUPPEN, AKTIONEN: AKTIONEN,
    ebenePruefen: ebenePruefen, beitragPruefen: beitragPruefen, tafelbildPruefen: tafelbildPruefen, textPruefen: textPruefen, TB_FELDER: TB_FELDER, TX_FELDER: TX_FELDER,
    imJahr: imJahr, sichtbar: sichtbar, spanne: spanne, zeitText: zeitText, jahrText: jahrText, schluessel: schluessel, umriss: umriss,
    slug: slug, dateiname: dateiname, githubAdresse: githubAdresse, githubHochladen: githubHochladen
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Themen; else wurzel.Themen = Themen;
})(typeof self !== 'undefined' ? self : this);
