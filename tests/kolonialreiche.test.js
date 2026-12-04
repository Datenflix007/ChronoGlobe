/* Kolonialreiche (data/kolonialreiche.json, build_kolonialreiche.py) und Staaten der Neuzeit (data/neuzeit_staaten.json,
   build_neuzeit_staaten.py): Format, Jahre, Flächen.
   Prüft vor allem, dass keine Fläche „umgedreht“ ist (Außenlinie falsch herum oder Ring über die Datumsgrenze):
   Eine solche Fläche deckt auf dem Globus alles außer sich selbst.

     node tests/kolonialreiche.test.js
*/
'use strict';
var fs = require('fs'), path = require('path'), assert = require('assert');
var d3 = require('../vendor/d3.min.js');
var ROOT = path.join(__dirname, '..');
var K = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'kolonialreiche.json'), 'utf8'));
var ok = 0, fehler = 0;
function test(name, fn) {
  try { fn(); ok++; console.log('  ok   ' + name); }
  catch (e) { fehler++; console.log('  FEHL ' + name + '\n       ' + e.message); }
}

test('1. Abschnitt „neuzeit“, Reihen = meta', function () {
  assert.strictEqual(K.abschnitt, 'neuzeit');
  assert.deepStrictEqual(K.reihen.slice().sort(), Object.keys(K.meta).sort());
});
test('2. Jede Fläche: eindeutige id, bekanntes Reich, von < bis, innerhalb der Lebenszeit, angedeutet', function () {
  var ids = {};
  K.regionen.forEach(function (f) {
    var p = f.properties, m = K.meta[p.reich];
    assert.ok(!ids[p.id], 'id doppelt: ' + p.id); ids[p.id] = 1;
    assert.ok(m, 'unbekanntes Reich: ' + p.reich);
    assert.ok(p.von < p.bis, p.name + ': von/bis');
    assert.ok(p.von >= m.von && p.bis <= m.bis, p.name + ': außerhalb ' + m.name);
    assert.strictEqual(p.angedeutet, true, p.name + ': angedeutet fehlt');
  });
});
test('3. Keine umgedrehte Fläche (Kugelfläche kleiner als ein Achtel der Erde)', function () {
  var gross = K.regionen.filter(function (f) { return d3.geoArea(f) > Math.PI / 2; }).map(function (f) { return f.properties.name; });
  assert.deepStrictEqual(gross, []);
});
test('4. Jedes Reich hat ein Mutterland und mindestens eine Kolonie', function () {
  K.reihen.forEach(function (r) {
    var fl = K.regionen.filter(function (f) { return f.properties.reich === r; });
    assert.ok(fl.some(function (f) { return f.properties.mutterland; }), r + ': kein Mutterland');
    assert.ok(fl.some(function (f) { return !f.properties.mutterland; }), r + ': keine Kolonie');
  });
});
test('5. Ereignisse gehören zu bekannten Reichen und liegen in deren Lebenszeit', function () {
  K.ereignisse.forEach(function (e) {
    var m = K.meta[e.reich]; assert.ok(m, e.titel);
    assert.ok(e.jahr >= m.von - 10 && e.jahr <= m.bis, e.titel + ' (' + e.jahr + ')');
  });
});

// Staaten der Neuzeit (data/neuzeit_staaten.json, build_neuzeit_staaten.py) – gleiche Prüfungen
var N = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'neuzeit_staaten.json'), 'utf8'));
test('6. Neuzeit-Staaten: Phasen gültig, ohne Überlappung, Zugehörigkeit bekannt', function () {
  N.staaten.forEach(function (s) {
    var ende = -9999;
    s.phasen.forEach(function (p) {
      assert.ok(p.von < (p.bis || 9999), s.name + ': von/bis');
      assert.ok(p.von >= ende, s.name + ': Phasen überlappen');
      ende = p.bis || 9999;
      assert.ok(p.reich === 'eigen' || N.meta[p.reich], s.name + ': unbekannt ' + p.reich);
    });
  });
});
test('7. Neuzeit-Staaten: keine umgedrehte Fläche (auch an der Datumsgrenze)', function () {
  var gross = N.staaten.filter(function (s) { return d3.geoArea({ type: 'Feature', geometry: s.geometry }) > Math.PI / 2; }).map(function (s) { return s.name; });
  assert.deepStrictEqual(gross, []);
});

// Staaten und Großreiche für die App (data/neuzeit_reiche.json, build_neuzeit_staaten.py): Ohne sie endeten im freien
// Modus 1453 fast alle Reiche Europas und Asiens („Reiche verschwinden“, Issue #10).
var A = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'neuzeit_reiche.json'), 'utf8'));
var andere = {};
['reiche', 'mittelalter_reiche', 'kolonialreiche'].forEach(function (n) {
  Object.assign(andere, JSON.parse(fs.readFileSync(path.join(ROOT, 'data', n + '.json'), 'utf8')).meta);
});
test('8. Neuzeit-Reiche (App): ids eindeutig (8001–8999), Reiche bekannt, Flächen nicht umgedreht, deutsche Namen', function () {
  var ids = {};
  A.regionen.forEach(function (f) {
    var p = f.properties;
    assert.ok(p.id >= 8001 && p.id <= 8999 && !ids[p.id], 'id: ' + p.id); ids[p.id] = 1;
    assert.ok(A.meta[p.reich], 'unbekanntes Reich: ' + p.reich);
    assert.ok(p.von < p.bis, p.name + ': von/bis');
    assert.ok(d3.geoArea(f) < Math.PI / 2, p.name + ': umgedreht');
    assert.ok(!/Rep\.|Is\.|Herz\.| of |United |Republic|Kingdom|North |South |Côte|eSwatini|Czechia|Timor-Leste/.test(p.name), p.name + ': englischer Name (Natural Earth)?');
  });
  Object.keys(A.meta).forEach(function (r) {
    var m = A.meta[r];
    assert.ok(m.name || andere[r], r + ': ohne Namen und in keiner anderen Datei');
  });
});
test('9. Neuzeit-Reiche: Reiche, die 1453 im Mittelalter enden, gehen weiter (Osmanen, HRR, Mamluken)', function () {
  [['osman', 1600], ['hrr', 1700], ['aeg_ma', 1500], ['russland', 1600], ['china', 1700]].forEach(function (x) {
    assert.ok(A.regionen.some(function (f) { return f.properties.reich === x[0] && f.properties.von <= x[1] && x[1] < f.properties.bis; }), x[0] + ' fehlt ' + x[1]);
  });
});
test('10. Freier Modus: alle neuen Reiche sind aktiv (js/tafelbild.js)', function () {
  var tb = fs.readFileSync(path.join(ROOT, 'js', 'tafelbild.js'), 'utf8');
  A.reihen.filter(function (r) { return A.meta[r].name; }).forEach(function (r) {
    assert.ok(tb.indexOf("'" + r + "'") >= 0, r + ' fehlt in der aktiv-Liste des freien Modus');
  });
});

console.log('\n' + ok + ' ok, ' + fehler + ' fehlgeschlagen');
process.exit(fehler ? 1 : 0);
