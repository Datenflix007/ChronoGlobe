/* Zuweisung der Reiche (js/gruppen.js → wuerfeln): node tests/gruppen.test.js */
'use strict';
const { wuerfeln } = require('../js/gruppen.js');
let ok = 0, fehl = 0;
function check(name, bed, info) {
  if (bed) { ok++; console.log('  ok   ' + name); } else { fehl++; console.log('  FEHL ' + name + (info ? ' – ' + JSON.stringify(info) : '')); }
}
function zufall(seed) {   // mulberry32
  return function () {
    seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const g = (id, niveau) => ({ id, niveau: niveau || null });
const p = (reich, niveau) => ({ reich, niveau: niveau || null });
function alle(fn) { for (let s = 1; s <= 500; s++) { const r = fn(zufall(s)); if (r !== true) return r; } return true; }
function immer(name, fn) { const r = alle(fn); check(name, r === true, r); }

immer('jedes Reich höchstens einmal, solange der Pool reicht', z => {
  const r = wuerfeln([g('a'), g('b'), g('c')], [p('han'), p('parth'), p('kusch'), p('rom')], z);
  return new Set(Object.values(r)).size === 3 || r;
});
immer('mehr Gruppen als Reiche: gleichmäßig doppelt', z => {
  const r = wuerfeln(['a', 'b', 'c', 'd', 'e', 'f', 'h'].map(x => g(x)), [p('han'), p('parth'), p('kusch')], z);
  const n = {}; Object.values(r).forEach(x => { n[x] = (n[x] || 0) + 1; });
  return JSON.stringify(Object.values(n).sort()) === '[2,2,3]' || r;
});
immer('gleiches Niveau zuerst', z => {
  const r = wuerfeln([g('a', 'A'), g('b', 'B'), g('c', 'C')], [p('x', 'C'), p('y', 'A'), p('z', 'B')], z);
  return (r.a === 'y' && r.b === 'z' && r.c === 'x') || r;
});
immer('Reihenfolge der Gruppen stiehlt kein passendes Reich', z => {
  const r = wuerfeln([g('b', 'B'), g('a', 'A')], [p('leicht', 'A'), p('schwer', 'C')], z);
  return (r.a === 'leicht' && r.b === 'schwer') || r;
});
immer('kein gleiches Niveau: nächstliegendes, wenn frei', z => {
  const r = wuerfeln([g('a', 'C')], [p('x', 'A'), p('y', 'B')], z);
  return r.a === 'y' || r;
});
immer('ein freies Reich geht vor Niveau-Treffer mit Doppelvergabe', z => {
  const r = wuerfeln([g('a', 'A'), g('b', 'A')], [p('x', 'A'), p('y', 'C')], z);
  return new Set(Object.values(r)).size === 2 || r;
});
const gesehen = new Set();
for (let s = 1; s <= 200; s++) { const r = wuerfeln([g('a'), g('b'), g('c')], [p('han'), p('parth'), p('kusch')], zufall(s)); gesehen.add(r.a + r.b + r.c); }
check('ohne Niveaus zufällig (alle 6 Verteilungen kommen vor)', gesehen.size === 6, [...gesehen]);
check('leerer Pool', JSON.stringify(wuerfeln([g('a')], [])) === '{}');
check('keine Gruppen', JSON.stringify(wuerfeln([], [p('han')])) === '{}');

console.log(`\n${ok} ok, ${fehl} Fehler`);
process.exit(fehl ? 1 : 0);
