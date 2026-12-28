/* Stundenablauf (js/ablauf.js): Zeitrechnung ohne Browser.   node tests/ablauf.test.js */
const A = require('../js/ablauf.js'), assert = require('assert');
const P = [{ id: 'v', minuten: 0 }, { id: 'a', minuten: 2 }, { id: 'b', minuten: 7 }, { id: 'c', minuten: 3 }];
const T0 = 1e12, min = m => T0 + m * 60000;
const st = o => Object.assign({ start: T0, halt: null, pausen: 0, phase: 1, seit: 0, schritt: null }, o);
assert.deepStrictEqual(A.anfaenge(P), [0, 0, 2, 9]);
assert.strictEqual(A.gesamt(P), 12);
assert.strictEqual(A.laufzeit({ start: null }, T0), 0);
assert.strictEqual(A.laufzeit(st(), min(1.5)), 90);
// Angehalten: Die Laufzeit steht; frühere Unterbrechungen zählen nicht mit
assert.strictEqual(A.laufzeit(st({ halt: min(1) }), min(5)), 60);
assert.strictEqual(A.laufzeit(st({ pausen: 4 * 60000 }), min(5)), 60);
assert.strictEqual(A.phasenRest(P, st(), min(0.5)), 90);
assert.strictEqual(A.phasenRest(P, st(), min(3)), -60);
// Verzug: pünktlich, überzogen, früher weiter, später weiter
assert.strictEqual(A.verzug(P, st(), min(1)), 0);
assert.strictEqual(A.verzug(P, st(), min(3)), 60);
assert.strictEqual(A.verzug(P, st({ phase: 2, seit: 60 }), min(2)), -60);
assert.strictEqual(A.verzug(P, st({ phase: 2, seit: 240 }), min(5)), 120);
assert.strictEqual(A.schrittRest(st({ schritt: { i: 0, seit: 60, min: 2.5 } }), min(2)), 90);
assert.strictEqual(A.zeitText(125), '2:05');
assert.strictEqual(A.zeitText(-65), '+1:05');
assert.strictEqual(A.verzugText(20), 'im Plan');
assert.strictEqual(A.verzugText(130), '2 min hinter dem Plan');
assert.strictEqual(A.verzugText(-60), '1 min vor dem Plan');
console.log('Stundenablauf: alle Prüfungen bestanden');
