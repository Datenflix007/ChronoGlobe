/* Kolonialreiche (data/kolonialreiche.json, build_kolonialreiche.py): Format, Jahre, Flächen.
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

console.log('\n' + ok + ' ok, ' + fehler + ' fehlgeschlagen');
process.exit(fehler ? 1 : 0);
