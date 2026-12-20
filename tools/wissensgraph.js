#!/usr/bin/env node
/* ChronoGlobe-Wissensgraph auf der Kommandozeile: dieselbe Pipeline wie wissensgraph.html (js/wissensgraph.js),
   aber als lokale Kopie – Ebene, Bericht, Abfragen und Rohantworten landen in einem Ordner und lassen sich ohne Netz
   neu bauen. Anleitung: docs/WISSENSGRAPH.md. Braucht Node ≥ 18 (fetch), keine Pakete.

   Aufrufe
     node tools/wissensgraph.js tools/wissensgraph_beispiele/jena-1500-1900.json
     node tools/wissensgraph.js --zeit 1618:1648 --raum rechteck:2,45,25,56 --kategorien schlachten,kriege --id dreissig
     node tools/wissensgraph.js --zeit -500:-100 --raum vorlage:mittelmeer --kategorien schlachten --hoechstens 100
     node tools/wissensgraph.js konfig.json --nur-abfragen                  # nur SPARQL-Dateien und Links, kein Netz
     node tools/wissensgraph.js konfig.json --import factgrid-alle-direkt=antwort.json   # Auswahl von Hand geholt
     node tools/wissensgraph.js konfig.json --aus-roh ausgabe/wissensgraph/<id>/roh.json  # offline neu bauen
     node tools/wissensgraph.js konfig.json --uebernehmen                   # zusätzlich nach data/ebenen/ übernehmen

   Optionen
     --ausgabe <ordner>   Zielordner (Standard: ausgabe/wissensgraph/<id>/, per .gitignore ausgeschlossen)
     --zeit von:bis       Jahre, v. Chr. negativ          --raum kreis:lng,lat,km | rechteck:w,s,o,n | flaeche:datei.geojson | welt | vorlage:<id>
     --kategorien a,b     schlachten, kriege, ereignisse, denkmaeler, bauwerke, fundstaetten, gebaeude
     --quellen a,b        wikidata, factgrid               --hoechstens n   je Quelle und Kategorie (Standard 300)
     --id, --name, --farbe, --sprache, --strategie auto|raum|klasse, --ohne-ort, --nur-mit-artikel, --pause ms */
'use strict';
var fs = require('fs'), path = require('path');
var W = require('../js/wissensgraph.js'), Themen = require('../js/themen.js');
var ROOT = path.join(__dirname, '..');
var UA = 'ChronoGlobe-Wissensgraph/1 (https://github.com/Datenflix007/ChronoGlobe; Bildungsprojekt)';

function fehler(t) { console.error('Fehler: ' + t); process.exit(2); }
function lies(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { fehler(p + ': ' + e.message); } }
function schreib(p, x) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof x === 'string' ? x : JSON.stringify(x, null, 1) + '\n', 'utf8'); }
function zahlen(s) { return String(s).split(',').map(Number); }

function argumente(argv) {
  var a = { flags: {}, importe: {} }, i;
  for (i = 0; i < argv.length; i++) {
    var x = argv[i];
    if (x.slice(0, 2) !== '--') { a.datei = x; continue; }
    var n = x.slice(2);
    if (['nur-abfragen', 'uebernehmen', 'ohne-ort', 'nur-mit-artikel', 'hilfe'].indexOf(n) >= 0) { a.flags[n] = true; continue; }
    var v = argv[++i]; if (v == null) fehler('Wert für --' + n + ' fehlt');
    if (n === 'import') { var t = v.split('='); if (t.length !== 2) fehler('--import schluessel=datei.json'); a.importe[t[0]] = t[1]; }
    else a.flags[n] = v;
  }
  return a;
}
function raumAus(s) {
  var t = String(s).split(':'), art = t[0];
  if (art === 'welt') return { art: 'welt' };
  if (art === 'vorlage') { var v = W.RAUM_VORLAGEN.filter(function (r) { return r.id === t[1]; })[0]; if (!v) fehler('unbekannte Raumvorlage ' + t[1] + ' (' + W.RAUM_VORLAGEN.map(function (r) { return r.id; }).join(', ') + ')'); return JSON.parse(JSON.stringify(v.raum)); }
  if (art === 'flaeche') {   // GeoJSON-Datei: Geometrie, Feature oder FeatureCollection (erstes Feature)
    var d = t.slice(1).join(':'), g = lies(d), name = path.basename(d).replace(/\.(geo)?json$/i, '');
    if (g.type === 'FeatureCollection') g = (g.features || [])[0] || {};
    if (g.type === 'Feature') { name = (g.properties && (g.properties.name || g.properties.display_name)) || name; g = g.geometry; }
    if (!W.geometriePruefen(g)) fehler(d + ': kein GeoJSON-Polygon oder -MultiPolygon');
    return { art: 'flaeche', name: name, geometrie: g };
  }
  var z = zahlen(t[1] || '');
  if (art === 'kreis' && z.length === 3) return { art: 'kreis', zentrum: [z[0], z[1]], radius_km: z[2] };
  if (art === 'rechteck' && z.length === 4) return { art: 'rechteck', box: z };
  fehler('--raum kreis:lng,lat,km | rechteck:w,s,o,n | flaeche:datei.geojson | welt | vorlage:<id>');
}
function konfiguration(a) {
  var k = a.datei ? lies(a.datei) : {}, f = a.flags;
  if (f.zeit) { var z = String(f.zeit).match(/^(-?\d+):(-?\d+)$/); if (!z) fehler('--zeit von:bis, z. B. -500:-100'); k.zeit = { von: +z[1], bis: +z[2] }; }
  if (f.raum) k.raum = raumAus(f.raum);
  if (f.kategorien) k.kategorien = String(f.kategorien).split(',');
  if (f.quellen) k.quellen = String(f.quellen).split(',');
  if (f.hoechstens) k.hoechstens = +f.hoechstens;
  ['id', 'name', 'farbe', 'sprache', 'strategie'].forEach(function (n) { if (f[n]) k[n] = f[n]; });
  if (f['ohne-ort']) k.ueber_ort = false;
  if (f['nur-mit-artikel']) k.nur_mit_artikel = true;
  return k;
}

/* Übernahme in den Kern: Ebene nach data/ebenen/ und Register data/ebenen/index.json (Quellenregister: Hinweis) */
function uebernehmen(erg) {
  var e = erg.ebene, ziel = 'data/ebenen/' + e.id + '.json', sp = Themen.spanne(e);
  schreib(path.join(ROOT, ziel), JSON.stringify(e) + '\n');
  var ixPfad = path.join(ROOT, 'data/ebenen/index.json'), ix = lies(ixPfad);
  var eintrag = { id: e.id, name: e.name, farbe: e.farbe, datei: ziel, von: sp.von, bis: sp.bis,
    kurz: (erg.bericht.objekte + ' Objekte aus ' + e.quellen.map(function (q) { return q.zitat.split('.')[0]; }).join(' und ') + ', automatisch eingeordnet').slice(0, 160) };
  ix.ebenen = ix.ebenen.filter(function (x) { return x.id !== e.id; }).concat([eintrag]);
  fs.writeFileSync(ixPfad, JSON.stringify(ix, null, 2) + '\n', 'utf8');
  // data/sources.json ist von Hand formatiert und wird deshalb nicht automatisch umgeschrieben
  console.log('\nÜbernommen: ' + ziel + ' und Register data/ebenen/index.json.');
  console.log('Noch von Hand in data/sources.json, Eintrag „wissensgraph-wikidata-factgrid“:');
  console.log('  local_files += { "path": "' + ziel + '", "role": "Themenebene „' + e.name + '“" }');
  console.log('  used_by_layers += "' + e.id + '", usage_status = "used", stand = heutiges Datum');
  console.log('Danach: python tools/version_setzen.py, node tools/check_beitraege.js, python tools/check_sources.py – und die Ebene vor dem Commit inhaltlich prüfen.');
}

function main() {
  var a = argumente(process.argv.slice(2));
  if (a.flags.hilfe || (!a.datei && !a.flags.zeit)) {
    console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^#!.*\n/, '').replace(/^\/\* ?/, ''));
    process.exit(a.flags.hilfe ? 0 : 2);
  }
  var k = W.konfigNormal(konfiguration(a)), f = W.konfigPruefen(k);
  if (f.length) fehler('Konfiguration:\n  - ' + f.join('\n  - '));
  var ordner = path.resolve(a.flags.ausgabe || path.join(ROOT, 'ausgabe', 'wissensgraph', k.id));
  var A = W.auftraege(k);
  console.log('Wissensgraph „' + k.name + '“: ' + W.spanneText(k.zeit.von, k.zeit.bis) + ', ' + W.raumText(k.raum) +
    ' (' + Math.round(W.flaecheKm2(k.raum)).toLocaleString('de-DE') + ' km², Suche: ' + W.strategie(k) + ' zuerst)');
  schreib(path.join(ordner, 'konfiguration.json'), k);
  A.forEach(function (x) { schreib(path.join(ordner, 'abfragen', x.schluessel + '.rq'), x.sparql + '\n'); });
  schreib(path.join(ordner, 'abfragen', 'LINKS.md'), '# Abfragen zum Ausprobieren im Query-Service\n\n' +
    A.map(function (x) { return '- [' + x.titel + '](' + W.abfrageLink(x.quelle, x.sparql) + ')'; }).join('\n') + '\n');
  if (a.flags['nur-abfragen']) { console.log(A.length + ' Abfragen geschrieben: ' + path.join(ordner, 'abfragen')); return; }

  var roh = a.flags['aus-roh'] ? lies(a.flags['aus-roh']) : {};
  Object.keys(a.importe).forEach(function (s) {
    if (!A.some(function (x) { return x.schluessel === s; })) fehler('--import: unbekannter Schlüssel ' + s + ' (' + A.map(function (x) { return x.schluessel; }).join(', ') + ')');
    var j = lies(a.importe[s]); roh[s] = j.auswahl ? j : { auswahl: j, details: [] };
  });
  var t0 = Date.now();
  W.ausfuehren(k, {
    roh: roh, pause_ms: a.flags.pause != null ? +a.flags.pause : 1000,
    holen: W.holenMitFetch({ userAgent: UA, zeitlimit: 120000 }),
    fortschritt: function (e) {
      var kopf = '  [' + e.nr + '/' + e.von + '] ' + e.auftrag.titel;
      if (e.art === 'auswahl') console.log(kopf + ': ' + e.treffer + ' gefunden' + (e.treffer ? ', hole Details …' : ''));
      else if (e.art === 'fertig') console.log(kopf + ': ' + e.brauchbar + ' brauchbar');
      else if (e.art === 'fehler') console.log(kopf + ': FEHLER ' + e.fehler + '\n      Zum Ausprobieren: abfragen/' + e.auftrag.schluessel + '.rq');
      else if (e.art === 'start' && e.offline) console.log(kopf + ': aus gespeicherten Antworten');
    }
  }).then(function (erg) {
    var b = erg.bericht, e = erg.ebene;
    schreib(path.join(ordner, k.id + '.json'), e);
    schreib(path.join(ordner, 'bericht.json'), b);
    schreib(path.join(ordner, 'roh.json'), erg.roh);
    schreib(path.join(ordner, 'objekte.csv'), 'id;quelle;kategorie;name;von;bis;genauigkeit;epoche;lage;ort;laenge;breite;land;unsicher;url\n' +
      erg.daten.map(function (d, i) {
        return [e.objekte[i].id, d.quelle + ':' + d.qid, d.kategorie, d.name, d.von, d.bis == null ? '' : d.bis, W.GENAU[d.genau] || d.genau, d.epoche, d.lage, d.ort,
          d.koordinaten[0], d.koordinaten[1], d.land, d.unsicher ? 'ja' : '', e.objekte[i].url].map(function (x) { return '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"'; }).join(';');
      }).join('\n') + '\n');
    var pruef = Themen.ebenePruefen(e);
    console.log('\n' + b.objekte + ' Objekte in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s · ' +
      Object.keys(b.je_kategorie).map(function (x) { return b.je_kategorie[x] + ' ' + W.KATEGORIEN[x].name; }).join(', ') +
      ' · unsicher: ' + b.unsicher + ' · verworfen: ' + b.verworfen.raum + ' Raum, ' + b.verworfen.zeit + ' Zeit, ' + b.verworfen.doppelt + ' doppelt');
    Object.keys(b.je_epoche).forEach(function (x) { console.log('  ' + x + ': ' + b.je_epoche[x]); });
    if (b.grenze_erreicht.length) console.log('Höchstzahl erreicht bei: ' + b.grenze_erreicht.join('; ') + ' – es gibt vermutlich mehr (--hoechstens erhöhen).');
    var kaputt = b.abfragen.filter(function (x) { return !x.ok; });
    if (kaputt.length) console.log(kaputt.length + ' Abfrage(n) gescheitert; Bericht: ' + path.join(ordner, 'bericht.json'));
    if (pruef.length) console.log('Prüfung der Ebene (js/themen.js): ' + pruef.join('; '));
    console.log('Lokale Kopie: ' + ordner + path.sep + ' (' + k.id + '.json, bericht.json, objekte.csv, roh.json, abfragen/)');
    if (a.flags.uebernehmen) { if (!e.objekte.length) fehler('leere Ebene wird nicht übernommen'); if (pruef.length) fehler('Ebene ungültig, nicht übernommen'); uebernehmen(erg); }
    process.exit(kaputt.length && !b.objekte ? 1 : 0);
  }, function (err) { fehler(err.message); });
}
main();
