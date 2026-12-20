/* Tests für die Wissensgraph-Pipeline (js/wissensgraph.js) – ohne Netz, mit gespeicherten Antworten in tests/wissensgraph/.
   Die Wikidata-Antworten stammen aus echten Abfragen vom 16.12.2026 (siehe docs/WISSENSGRAPH.md); die FactGrid-Antwort ist
   ein ausgedachtes Beispiel im Format des Dienstes.
   Aufruf:  node tests/wissensgraph.test.js   (keine Abhängigkeiten) */
'use strict';
var assert = require('assert'), fs = require('fs'), path = require('path');
var W = require('../js/wissensgraph.js'), Themen = require('../js/themen.js');
var lies = function (f) { return JSON.parse(fs.readFileSync(path.join(__dirname, 'wissensgraph', f), 'utf8')); };
var ok = 0, fehler = 0, offen = [];
function test(name, fn) {
  try {
    var r = fn();
    if (r && typeof r.then === 'function') { offen.push(r.then(function () { ok++; console.log('  ok   ' + name); }, function (e) { fehler++; console.log('  FEHL ' + name + '\n       ' + (e && e.stack || e)); })); return; }
    ok++; console.log('  ok   ' + name);
  } catch (e) { fehler++; console.log('  FEHL ' + name + '\n       ' + e.message); }
}
var JENA = { id: 'test-jena', zeit: { von: 1500, bis: 1900 }, raum: { art: 'kreis', zentrum: [11.586, 50.927], radius_km: 50 }, kategorien: ['schlachten'], hoechstens: 5 };

console.log('Wissensgraph-Pipeline');

test('1. Jahreszählung: historisch ↔ astronomisch (XSD 1.1), kein Jahr 0', function () {
  assert.strictEqual(W.astro(-44), -43); assert.strictEqual(W.astro(-1), 0); assert.strictEqual(W.astro(1), 1);
  assert.strictEqual(W.histJahr(-43), -44); assert.strictEqual(W.histJahr(0), -1); assert.strictEqual(W.histJahr(1806), 1806);
  assert.strictEqual(W.jahrAus('-0215-07-29T00:00:00Z'), -216);            // Cannae
  assert.strictEqual(W.jahrAus('+1806-10-14T00:00:00Z'), 1806);
  assert.strictEqual(W.datumLit(-500, false), '"-0499-01-01T00:00:00Z"^^xsd:dateTime');
  assert.strictEqual(W.datumLit(-1, false), '"-0001-01-01T00:00:00Z"^^xsd:dateTime');   // 0000 vermeiden, Grenze nach außen
  assert.strictEqual(W.datumLit(-1, true), '"0001-12-31T23:59:59Z"^^xsd:dateTime');
});

test('2. Konfiguration: Standardwerte und Prüfung', function () {
  var k = W.konfigNormal({ zeit: { von: 1618, bis: 1648 }, raum: { art: 'welt' } });
  assert.deepStrictEqual(k.kategorien, ['schlachten', 'kriege', 'ereignisse', 'denkmaeler', 'bauwerke']);
  assert.deepStrictEqual(k.quellen, ['wikidata']); assert.strictEqual(k.hoechstens, 300);
  assert.ok(/^[a-z0-9-]+$/.test(k.id), k.id);
  assert.deepStrictEqual(W.konfigPruefen(k), []);
  var f = W.konfigPruefen({ zeit: { von: 0, bis: -5 }, raum: { art: 'rechteck', box: [10, 50, 12, 49] }, kategorien: ['quatsch'], quellen: ['x'] });
  assert.ok(f.some(function (x) { return /Jahr 0/.test(x); }), f.join(' | '));
  assert.ok(f.some(function (x) { return /zeit.bis muss/.test(x); }));
  assert.ok(f.some(function (x) { return /nord muss/.test(x); }));
  assert.ok(f.some(function (x) { return /Kategorie unbekannt/.test(x); }));
  assert.ok(f.some(function (x) { return /Quelle unbekannt/.test(x); }));
});

test('3. Strategie: kleine Räume räumlich, große über die Klassen, Datumsgrenze immer über die Klassen', function () {
  assert.strictEqual(W.strategie(W.konfigNormal(JENA)), 'raum');                         // 50 km ≈ 7 850 km²
  assert.strictEqual(W.strategie(W.konfigNormal({ zeit: JENA.zeit, raum: { art: 'rechteck', box: [-10, 29, 42, 47] } })), 'klasse');
  assert.strictEqual(W.strategie(W.konfigNormal({ zeit: JENA.zeit, raum: { art: 'rechteck', box: [170, -50, -170, -30] } })), 'klasse');
  assert.strictEqual(W.strategie(W.konfigNormal({ zeit: JENA.zeit, raum: { art: 'welt' }, strategie: 'raum' })), 'klasse');
  assert.ok(Math.abs(W.flaecheKm2({ art: 'kreis', radius_km: 50 }) - 7854) < 1);
});

test('4. Abfragen: je Kategorie eine Auswahl, „über den Ort“ nur bei Ereignissen, FactGrid gebündelt', function () {
  var A = W.auftraege({ zeit: JENA.zeit, raum: JENA.raum, kategorien: ['schlachten', 'bauwerke'], quellen: ['wikidata', 'factgrid'] });
  assert.deepStrictEqual(A.map(function (a) { return a.schluessel; }),
    ['wikidata-schlachten-direkt', 'wikidata-schlachten-ort', 'wikidata-bauwerke-direkt', 'factgrid-alle-direkt']);
  var s = A[0].sparql;
  assert.ok(/hint:optimizer "None"/.test(s), 'feste Reihenfolge');
  assert.ok(/SERVICE wikibase:around/.test(s) && /"Point\(11\.586 50\.927\)"/.test(s) && /radius "50"/.test(s));
  assert.ok(/wd:Q178561 wd:Q188055/.test(s), 'Klassen Schlacht und Belagerung');
  assert.ok(/"1900-12-31T23:59:59Z"\^\^xsd:dateTime/.test(s) && /"1500-01-01T00:00:00Z"\^\^xsd:dateTime/.test(s));
  assert.ok(/LIMIT 300$/.test(s));
  var o = A[1].sparql;
  assert.ok(/wdt:P276 \?o0/.test(o) && /FILTER NOT EXISTS \{ \?item wdt:P625/.test(o) && /geof:distance/.test(o));
  var f = A[3].sparql;
  assert.ok(/PREFIX wdt: <https:\/\/database\.factgrid\.de\/prop\/direct\/>/.test(f) && /wdt:P48/.test(f) && /wdt:P2 \?t0/.test(f));
  assert.ok(/schlacht\|battle/.test(f) && /burg\|castle/.test(f));
  var gross = W.auftraege({ zeit: { von: -500, bis: -100 }, raum: { art: 'rechteck', box: [-10, 29, 42, 47] }, kategorien: ['schlachten'], ueber_ort: false });
  assert.strictEqual(gross.length, 1);
  assert.ok(/\?inst wdt:P279\* \?klasse \.\n  \?item wdt:P31 \?inst \./.test(gross[0].sparql), 'Klasse zuerst: erst Unterklassen, dann Instanzen');
  assert.ok(/geof:latitude/.test(gross[0].sparql) && /"-0099-12-31T23:59:59Z"/.test(gross[0].sparql) && /"-0499-01-01T00:00:00Z"/.test(gross[0].sparql));
  assert.ok(/^https:\/\/query\.wikidata\.org\/#/.test(W.abfrageLink('wikidata', s)));
});

test('5. Detailabfrage: VALUES mit Ort, Datumsangaben mit Genauigkeit', function () {
  var d = W.detailsSparql('wikidata', [{ qid: 'Q2487', ort: 'Q27509' }, { qid: 'Q154426' }], 'de');
  assert.ok(/VALUES \(\?item \?ortItem\) \{ \(wd:Q2487 wd:Q27509\) \(wd:Q154426 UNDEF\) \}/.test(d));
  assert.ok(/wikibase:timePrecision/.test(d) && /"P585" p:P585 psv:P585/.test(d) && /de\.wikipedia\.org/.test(d));
  var f = W.detailsSparql('factgrid', [{ qid: 'Q1' }], 'de');
  assert.ok(/wikibase:propertyType wikibase:Time/.test(f) && /wdt:P2 \?typ/.test(f) && !/wikipedia/.test(f));
});

test('6. Auswerten (echte Antwort Jena): Datierung taggenau, Lage direkt, Wikipedia-Link', function () {
  var r = lies('jena-schlachten.json'), a = W.auftraege(JENA)[0];
  var L = W.auswerten(a, r.auswahl, r.details, JENA);
  assert.strictEqual(L.length, 5);
  var j = L.filter(function (d) { return d.qid === 'Q154426'; })[0];
  assert.strictEqual(j.name, 'Schlacht bei Jena und Auerstedt'); assert.strictEqual(j.von, 1806); assert.strictEqual(j.bis, 1806);
  assert.strictEqual(j.genau, 11); assert.strictEqual(j.lage, 'direkt'); assert.strictEqual(j.kategorie, 'schlachten');
  assert.deepStrictEqual(j.koordinaten, [11.575, 50.95]);
  assert.strictEqual(j.wikipedia, 'https://de.wikipedia.org/wiki/Schlacht_bei_Jena_und_Auerstedt');
  var e = L.filter(function (d) { return d.qid === 'Q2636580'; })[0];
  assert.strictEqual(e.wikipedia, '', 'ohne Artikel'); assert.strictEqual(e.name, 'Battle of Auerstädt');
});

test('7. Vor Christus (echte Antwort Antike): Cannae 216, Thermopylen 480, Marathon 490 v. Chr.', function () {
  var k = { zeit: { von: -500, bis: -100 }, raum: { art: 'rechteck', box: [-10, 29, 42, 47] }, kategorien: ['schlachten'] };
  var r = lies('antike-schlachten.json'), L = W.auswerten(W.auftraege(k)[0], r.auswahl, r.details, k);
  var jahr = {}; L.forEach(function (d) { jahr[d.qid] = [d.von, d.bis, d.genau]; });
  assert.deepStrictEqual(jahr.Q179591, [-216, -216, 11]);
  assert.deepStrictEqual(jahr.Q131969, [-480, -480, 11], 'zwei Angaben im selben Jahr: kein Schwanken');
  assert.deepStrictEqual(jahr.Q31900, [-490, -490, 11]);
  var erg = W.zusammenfuehren([L], k);
  assert.deepStrictEqual(erg.daten.map(function (d) { return d.qid; }), ['Q31900', 'Q131969', 'Q179591'], 'nach Zeit sortiert');
  assert.ok(erg.daten.every(function (d) { return d.epoche === 'Frühe Hochkulturen' || d.epoche === 'Antike'; }));
  assert.strictEqual(erg.daten[2].epoche, 'Antike'); assert.strictEqual(erg.daten[0].epoche, 'Frühe Hochkulturen');
});

test('8. Über den Ort (echte Auswahl): Kriege als Zeitspanne, unsicher, Ort genannt', function () {
  var k = { zeit: { von: 1618, bis: 1648 }, raum: { art: 'rechteck', box: [2, 45, 25, 56] }, kategorien: ['kriege'] };
  var a = W.auftraege(k).filter(function (x) { return x.zweig === 'ort'; })[0], r = lies('mitteleuropa-kriege-ort.json');
  var erg = W.zusammenfuehren([W.auswerten(a, r.auswahl, r.details, k)], k);
  var d = erg.daten.filter(function (x) { return x.qid === 'Q2487'; })[0];
  assert.strictEqual(d.von, 1618); assert.strictEqual(d.bis, 1648); assert.strictEqual(d.lage, 'ort'); assert.ok(d.unsicher);
  assert.strictEqual(d.ort, 'Heiliges Römisches Reich'); assert.strictEqual(d.datumArt, 'Beginn'); assert.strictEqual(d.endeArt, 'Ende');
  var n = erg.daten.filter(function (x) { return x.qid === 'Q164432'; })[0];
  assert.strictEqual(n.von, 1568); assert.strictEqual(n.genau, 9);
  assert.deepStrictEqual(n.epochen, ['Frühe Neuzeit']);
});

test('9. Zeitspanne: Bauwerke offen bis heute, Ereignisse ohne Ende = Anfangsjahr, Abriss beendet', function () {
  var bau = W.zeitspanne([{ p: 'P571', jahr: 1028, genau: 9 }], 'wikidata', true);
  assert.strictEqual(bau.von, 1028); assert.strictEqual(bau.bis, null); assert.strictEqual(bau.art, 'Gründung bzw. Bau');
  var abriss = W.zeitspanne([{ p: 'P571', jahr: 1200, genau: 7 }, { p: 'P576', jahr: 1945, genau: 9 }], 'wikidata', true);
  assert.deepStrictEqual([abriss.von, abriss.bis, abriss.genau, abriss.endeArt], [1200, 1945, 7, 'Auflösung bzw. Abriss']);
  var ev = W.zeitspanne([{ p: 'P580', jahr: 1525, genau: 9 }], 'wikidata', false);
  assert.deepStrictEqual([ev.von, ev.bis], [1525, 1525]);
  var zwei = W.zeitspanne([{ p: 'P571', jahr: 1150, genau: 9 }, { p: 'P571', jahr: 1213, genau: 9 }], 'wikidata', true);
  assert.deepStrictEqual([zwei.von, zwei.schwankt], [1150, [1150, 1213]]);
  var fg = W.zeitspanne([{ p: 'P49', jahr: 1643, genau: 9 }, { p: 'P106', jahr: 1700, genau: 9 }], 'factgrid', true);
  assert.deepStrictEqual([fg.von, fg.bis], [1643, null]);
  assert.strictEqual(W.zeitspanne([], 'wikidata', false), null);
});

test('10. FactGrid: Kategorie über den Typ, Personen fallen weg, Doppelte mit Wikidata zusammengeführt', function () {
  var k = { zeit: { von: 1500, bis: 1900 }, raum: { art: 'rechteck', box: [9.87, 50.2, 12.66, 51.65] }, kategorien: ['schlachten', 'bauwerke'], quellen: ['wikidata', 'factgrid'] };
  var A = W.auftraege(k), fg = lies('factgrid-beispiel.json'), jena = lies('jena-schlachten.json');
  var Lf = W.auswerten(A.filter(function (a) { return a.quelle === 'factgrid'; })[0], fg.auswahl, fg.details, k);
  assert.deepStrictEqual(Lf.map(function (d) { return d.kategorie; }).sort(), ['bauwerke', 'schlachten']);
  var Lw = W.auswerten(A[0], jena.auswahl, jena.details, k);
  var erg = W.zusammenfuehren([Lw, Lf], k);
  var jen = erg.daten.filter(function (d) { return d.qid === 'Q154426'; })[0];
  assert.strictEqual(jen.auch.length, 1); assert.strictEqual(jen.auch[0].qid, 'Q900001');
  assert.ok(!erg.daten.some(function (d) { return d.quelle === 'factgrid' && d.qid === 'Q900001'; }));
  var schloss = erg.daten.filter(function (d) { return d.qid === 'Q900002'; })[0];
  assert.strictEqual(schloss.von, 1643); assert.strictEqual(schloss.bis, null);
  assert.ok(erg.verworfen.doppelt >= 1);
});

test('11. Genaue Nachprüfung: außerhalb von Raum oder Zeit wird verworfen', function () {
  var r = lies('jena-schlachten.json'), k = Object.assign({}, JENA, { zeit: { von: 1800, bis: 1900 }, raum: { art: 'kreis', zentrum: [11.586, 50.927], radius_km: 20 } });
  var erg = W.zusammenfuehren([W.auswerten(W.auftraege(JENA)[0], r.auswahl, r.details, k)], k);
  assert.ok(!erg.daten.some(function (d) { return d.qid === 'Q573972'; }), 'Roßbach 1757 liegt vor 1800 (und außerhalb)');
  assert.ok(!erg.daten.some(function (d) { return d.qid === 'Q909154'; }), 'Schleiz liegt mehr als 20 km entfernt');
  assert.ok(erg.verworfen.raum + erg.verworfen.zeit >= 2);
});

test('12. Ebene: gültig nach js/themen.js, Texte nennen Datierung, Epoche und Lage', function () {
  var r = lies('jena-schlachten.json'), a = W.auftraege(JENA)[0];
  var erg = W.zusammenfuehren([W.auswerten(a, r.auswahl, r.details, JENA)], JENA);
  var e = W.ebeneBauen(JENA, erg, { datum: '2026-12-16' });
  assert.deepStrictEqual(Themen.ebenePruefen(e), []);
  assert.strictEqual(e.id, 'test-jena'); assert.strictEqual(e.objekte.length, 5);
  var o = e.objekte.filter(function (x) { return x.id === 'wd-q154426'; })[0];
  assert.strictEqual(o.von, 1806); assert.strictEqual(o.bis, 1806); assert.ok(!o.unsicher);
  assert.ok(/Datierung: 1806 n\. Chr\. \(Zeitpunkt, taggenau\)/.test(o.beschreibung), o.beschreibung);
  assert.ok(/Epoche: Frühe Neuzeit/.test(o.beschreibung) && /Koordinate des Datensatzes/.test(o.beschreibung) && /Heute: Deutschland/.test(o.beschreibung));
  assert.strictEqual(o.beleg, 'Wikidata Q154426 (abgefragt am 2026-12-16)');
  assert.strictEqual(o.link, 'Artikel in der Wikipedia');
  var ohne = e.objekte.filter(function (x) { return x.id === 'wd-q2636580'; })[0];
  assert.strictEqual(ohne.url, 'https://www.wikidata.org/wiki/Q2636580'); assert.strictEqual(ohne.link, 'Datensatz bei Wikidata');
  assert.strictEqual(e.quellen[0].lizenz, 'CC0'); assert.ok(/2026-12-16/.test(e.hinweis));
  var sp = Themen.spanne(e); assert.deepStrictEqual(sp, { von: 1757, bis: 1806 });
});

test('13. Ganze Pipeline offline (roh) und mit nachgebautem Netz, Fehler einer Abfrage stoppt nichts', function () {
  var r = lies('jena-schlachten.json'), ereignisse = [];
  var k = Object.assign({}, JENA, { kategorien: ['schlachten', 'kriege'] });
  var holen = function (a) {
    if (/Details zu/.test(a.sparql)) return Promise.resolve(r.details[0]);
    if (/Auswahl: Schlachten.*eigene Koordinate/.test(a.sparql)) return Promise.resolve(r.auswahl);
    if (/Auswahl: Kriege \(eigene/.test(a.sparql)) return Promise.reject(new Error('HTTP 500 – Zeitüberschreitung'));
    return Promise.resolve({ results: { bindings: [] } });
  };
  return W.ausfuehren(k, { holen: holen, datum: '2026-12-16', fortschritt: function (e) { ereignisse.push(e.art); } }).then(function (x) {
    assert.strictEqual(x.ebene.objekte.length, 5);
    assert.deepStrictEqual(Themen.ebenePruefen(x.ebene), []);
    var b = x.bericht;
    assert.strictEqual(b.abfragen.length, 4); assert.strictEqual(b.objekte, 5);
    assert.ok(b.abfragen.some(function (q) { return !q.ok && /Zeitüberschreitung/.test(q.fehler); }));
    assert.strictEqual(b.je_kategorie.schlachten, 5); assert.strictEqual(b.je_epoche['Frühe Neuzeit'], 5);
    assert.ok(ereignisse.indexOf('fehler') >= 0 && ereignisse.indexOf('fertig') >= 0 && ereignisse.indexOf('auswahl') >= 0);
    // dieselben Rohdaten noch einmal, ohne Netz
    return W.ausfuehren(k, { roh: x.roh, datum: '2026-12-16', holen: function () { return Promise.reject(new Error('kein Netz')); } }).then(function (y) {
      assert.deepStrictEqual(y.ebene.objekte, x.ebene.objekte);
    });
  });
});

test('14. Holen: HTML statt JSON (Sicherheitsprüfung) wird klar gemeldet', function () {
  var holen = W.holenMitFetch({ fetch: function () {
    return Promise.resolve({ ok: true, status: 200, headers: { get: function () { return 'text/html'; } }, text: function () { return Promise.resolve('<html>Security Check</html>'); } });
  } });
  return holen({ quelle: 'factgrid', sparql: 'SELECT * {}' }).then(function () { throw new Error('hätte scheitern sollen'); }, function (e) {
    assert.ok(/kein JSON/.test(e.message) && /importieren/.test(e.message), e.message);
  });
});

var KREIS = { art: 'flaeche', name: 'Testkreis', osm: 'relation/900001',
  geometrie: { type: 'Polygon', coordinates: [[[11.4, 50.85], [11.75, 50.85], [11.75, 51.15], [11.4, 51.15], [11.4, 50.85]]] } };

test('15. Fläche: Box, Prüfung, Punkt im Umriss (mit Loch), Fläche auf der Kugel', function () {
  var k = W.konfigNormal({ zeit: { von: 1500, bis: 1900 }, raum: KREIS });
  assert.deepStrictEqual(k.raum.box, [11.399, 50.849, 11.751, 51.151]);
  assert.deepStrictEqual(W.konfigPruefen(k), []);
  assert.ok(W.imRaum([11.575, 50.95], k.raum) && W.imRaum([11.5875, 51.0994], k.raum));     // Jena, Auerstedt
  assert.ok(!W.imRaum([11.8944, 51.2694], k.raum) && !W.imRaum([11.367, 50.65], k.raum));   // Roßbach, Saalfeld
  var loch = { art: 'flaeche', geometrie: { type: 'Polygon', coordinates: KREIS.geometrie.coordinates.concat([[[11.5, 50.9], [11.5, 51.0], [11.65, 51.0], [11.65, 50.9], [11.5, 50.9]]]) } };
  assert.ok(!W.imRaum([11.575, 50.95], loch) && W.imRaum([11.5875, 51.0994], loch));
  var multi = { art: 'flaeche', geometrie: { type: 'MultiPolygon', coordinates: [KREIS.geometrie.coordinates, [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]]] } };
  assert.ok(W.imRaum([0.5, 0.5], multi) && W.imRaum([11.575, 50.95], multi) && !W.imRaum([5, 5], multi));
  var grad = W.geometrieKm2({ type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] });
  assert.ok(Math.abs(grad - 12364) < 60, grad);                                                // 1° × 1° am Äquator
  assert.ok(Math.abs(W.flaecheKm2(k.raum) - 0.35 * 0.3 * 12364 * Math.cos(51 * Math.PI / 180)) < 40, W.flaecheKm2(k.raum));
  assert.ok(/Testkreis/.test(W.raumText(k.raum)) && /OpenStreetMap/.test(W.raumText(k.raum)));
  assert.ok(W.konfigPruefen({ zeit: { von: 1500, bis: 1900 }, raum: { art: 'flaeche', geometrie: { type: 'Point', coordinates: [1, 2] } } })
    .some(function (f) { return /raum.geometrie/.test(f); }));
  var rund = W.geometrieRunden({ type: 'Polygon', coordinates: [[[11.123456, 50.1], [11.123459, 50.1], [11.2, 50.1], [11.2, 50.2], [11.123456, 50.1]]] });
  assert.deepStrictEqual(rund.coordinates[0][0], [11.1235, 50.1]); assert.strictEqual(rund.coordinates[0].length, 4);
});

test('16. Fläche: Abfrage über das umschließende Rechteck', function () {
  var k = W.konfigNormal({ zeit: { von: 1500, bis: 1900 }, raum: KREIS, kategorien: ['schlachten'] });
  assert.strictEqual(W.strategie(k), 'raum');
  var q = W.wikidataSparql(k, 'schlachten', 'direkt');
  assert.ok(/wikibase:box/.test(q) && /cornerSouthWest "Point\(11\.399 50\.849\)"/.test(q), q);
  var o = W.wikidataSparql(k, 'schlachten', 'ort');
  assert.ok(/\?lat0 >= 50\.849/.test(o) && /\?lng0 <= 11\.751/.test(o));
  assert.ok(/Testkreis/.test(W.factgridSparql(k, ['schlachten'])));
});

test('17. Fläche: ganze Pipeline offline, nur Treffer im Umriss, OSM als Quelle', function () {
  var J = lies('jena-schlachten.json');
  var k = { id: 'testkreis', zeit: { von: 1500, bis: 1900 }, raum: KREIS, kategorien: ['schlachten'], ueber_ort: false };
  var holen = function (a) { return Promise.resolve(/Details zu/.test(a.sparql) ? J.details[0] : J.auswahl); };
  return W.ausfuehren(k, { holen: holen, datum: '2026-12-20' }).then(function (x) {
    var namen = x.daten.map(function (d) { return d.name; }).sort();
    assert.deepStrictEqual(namen, ['Battle of Auerstädt', 'Schlacht bei Jena und Auerstedt']);
    assert.strictEqual(x.bericht.verworfen.raum, 3);
    assert.deepStrictEqual(Themen.ebenePruefen(x.ebene), []);
    var osm = x.ebene.quellen.filter(function (q) { return /OpenStreetMap/.test(q.zitat); })[0];
    assert.ok(osm && osm.lizenz === 'ODbL 1.0' && osm.url === 'https://www.openstreetmap.org/relation/900001', JSON.stringify(x.ebene.quellen));
  });
});

test('18. Ortssuche: Anfrage (PLZ, Freitext, Koordinate) und Auswertung der Nominatim-Antwort', function () {
  var plz = W.ortsucheAnfrage('06618');
  assert.ok(/postalcode=06618/.test(plz.url) && /countrycodes=de/.test(plz.url) && !/[?&]q=/.test(plz.url) && /polygon_geojson=1/.test(plz.url));
  var t = W.ortsucheAnfrage('  Burgenlandkreis ');
  assert.ok(t.url.indexOf(W.NOMINATIM + '?q=Burgenlandkreis&') === 0 && /extratags=1/.test(t.url));
  assert.deepStrictEqual(W.ortsucheAnfrage('50,927; 11,586').raum, { art: 'kreis', zentrum: [11.586, 50.927], radius_km: 10 });
  assert.ok(W.ortsucheAnfrage('').fehler);
  var L = W.ortsucheAuswerten(lies('nominatim-beispiel.json'));
  assert.strictEqual(L.length, 3);
  assert.ok(L[0].umriss && L[0].raum.art === 'flaeche' && L[0].raum.wikidata === 'Q900001' && L[0].raum.osm === 'relation/900001' && L[0].art === 'Landkreis bzw. Kreis');
  assert.deepStrictEqual(W.konfigPruefen(W.konfigNormal({ zeit: { von: 1500, bis: 1900 }, raum: L[0].raum })), []);
  assert.deepStrictEqual(L[1].raum, { art: 'kreis', zentrum: [11.5812, 51.1005], radius_km: 4 });
  assert.deepStrictEqual(L[2].raum, { art: 'rechteck', box: [11.3, 50.4, 11.9, 51.3] });
  assert.deepStrictEqual(W.ortsucheAuswerten({ error: 'x' }), []);
});

Promise.all(offen).then(function () {
  console.log('\n' + ok + ' bestanden, ' + fehler + ' fehlgeschlagen');
  process.exit(fehler ? 1 : 0);
});
