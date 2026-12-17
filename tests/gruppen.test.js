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
const r_ = (id, nicht, reiche) => ({ id, niveau: null, regel: { nicht, reiche } });
immer('„nicht“: ausgeschlossenes Reich wird nie vergeben', z => {
  const r = wuerfeln([r_('a', true, ['han']), g('b'), g('c')], [p('han'), p('parth'), p('kusch')], z);
  return (r.a !== 'han' && new Set(Object.values(r)).size === 3) || r;
});
immer('„nur“: Gruppe bekommt eines der gewählten Reiche', z => {
  const r = wuerfeln([r_('a', false, ['kusch']), g('b'), g('c')], [p('han'), p('parth'), p('kusch')], z);
  return (r.a === 'kusch' && new Set(Object.values(r)).size === 3) || r;
});
immer('gebundene Gruppe verliert ihr einziges Reich nicht an eine freiere', z => {
  const r = wuerfeln([r_('b', false, ['x', 'y']), r_('a', false, ['x'])], [p('x'), p('y')], z);
  return (r.a === 'x' && r.b === 'y') || r;
});
immer('zwei Gruppen nur auf dasselbe Reich: beide bekommen es', z => {
  const r = wuerfeln([r_('a', false, ['x']), r_('b', false, ['x'])], [p('x'), p('y')], z);
  return (r.a === 'x' && r.b === 'x') || r;
});
immer('alles ausgeschlossen: Gruppe bleibt ohne Reich', z => {
  const r = wuerfeln([r_('a', true, ['x', 'y']), g('b')], [p('x'), p('y')], z);
  return (!('a' in r) && !!r.b) || r;
});
const gesehen = new Set();
for (let s = 1; s <= 200; s++) { const r = wuerfeln([g('a'), g('b'), g('c')], [p('han'), p('parth'), p('kusch')], zufall(s)); gesehen.add(r.a + r.b + r.c); }
check('ohne Niveaus zufällig (alle 6 Verteilungen kommen vor)', gesehen.size === 6, [...gesehen]);
check('leerer Pool', JSON.stringify(wuerfeln([g('a')], [])) === '{}');
check('keine Gruppen', JSON.stringify(wuerfeln([], [p('han')])) === '{}');

/* ---------- Unterrichtssteuerung (js/unterricht.js): gleiche Regeln wie teacher_steuerung in sql/schema.sql ---------- */
const U = require('../js/unterricht.js');
function wirft(fn) { try { fn(); return false; } catch (e) { return true; } }
let st = U.steuern(null, { art: 'uhr', befehl: 'setzen', sekunden: 600 }, 1000, 'x');
check('Uhr stellen: steht, volle Zeit', st.uhr.dauer === 600 && st.uhr.rest === 600 && st.uhr.ende == null && st.pause === false && Array.isArray(st.nachrichten), st);
st = U.steuern(st, { art: 'uhr', befehl: 'start' }, 1000, 'x');
check('Uhr starten: Ende in Serverzeit', st.uhr.ende === 601000 && U.uhrRest(st.uhr, 61000) === 540, st);
st = U.steuern(st, { art: 'pause', an: true }, 121000, 'x');
check('Pause hält die Uhr an', st.pause === true && st.uhr.ende == null && st.uhr.rest === 480 && st.uhr.angehalten === true, st);
check('angehaltene Uhr läuft nicht weiter', U.uhrRest(st.uhr, 999999) === 480);
st = U.steuern(st, { art: 'pause', an: false }, 500000, 'x');
check('Pause beenden setzt die Uhr fort', st.pause === false && st.uhr.ende === 980000 && !('angehalten' in st.uhr), st);
st = U.steuern(st, { art: 'uhr', befehl: 'plus', sekunden: 300 }, 500000, 'x');
check('+5 Minuten bei laufender Uhr', st.uhr.ende === 1280000 && st.uhr.dauer === 900, st);
st = U.steuern(st, { art: 'uhr', befehl: 'stopp' }, 1200000, 'x');
check('Anhalten merkt die Restzeit', st.uhr.ende == null && st.uhr.rest === 80, st);
check('Uhr ohne Ende: Restzeit bleibt', U.uhrRest(st.uhr, 5e9) === 80 && U.uhrRest(null, 0) === null);
check('Pause ohne laufende Uhr ändert die Uhr nicht', JSON.stringify(U.steuern(st, { art: 'pause', an: true }, 0, 'x').uhr) === JSON.stringify(st.uhr));
check('Uhr aus', !('uhr' in U.steuern(st, { art: 'uhr', befehl: 'aus' }, 0, 'x')));
check('ungültige Zeit wird abgelehnt', wirft(() => U.steuern(null, { art: 'uhr', befehl: 'setzen', sekunden: 5 }, 0, 'x')) && wirft(() => U.steuern(null, { art: 'uhr', befehl: 'start' }, 0, 'x')));
check('unbekannte Aktion wird abgelehnt', wirft(() => U.steuern(null, { art: 'loeschen' }, 0, 'x')) && wirft(() => U.steuern(null, null, 0, 'x')));
let n = U.steuern(null, { art: 'nachricht', an: 'g1', text: '  Schaut euch die Quelle an.  ', reich: 'han', vignette: 2 }, 7, 'a1');
check('Nachricht mit Kommentar zu einer Vignette', n.nachrichten.length === 1 && n.nachrichten[0].text === 'Schaut euch die Quelle an.' && n.nachrichten[0].vignette === 2 && n.nachrichten[0].reich === 'han' && n.nachrichten[0].t === 7, n);
check('Nachricht: leer, zu lang oder falscher Empfänger wird abgelehnt',
  wirft(() => U.steuern(null, { art: 'nachricht', text: ' ' }, 0, 'a')) && wirft(() => U.steuern(null, { art: 'nachricht', text: 'x'.repeat(501) }, 0, 'a')) &&
  wirft(() => U.steuern(null, { art: 'nachricht', an: 'G<1>', text: 'hi' }, 0, 'a')));
for (let i = 0; i < 45; i++) n = U.steuern(n, { art: 'nachricht', text: 'n' + i }, i, 'id' + i);
check('höchstens 40 Nachrichten, die ältesten fallen heraus', n.nachrichten.length === 40 && n.nachrichten[39].text === 'n44' && n.nachrichten[0].text === 'n5');
check('Nachricht löschen', U.steuern(n, { art: 'weg', id: 'id44' }, 0, 'x').nachrichten.length === 39);
check('Uhrtext', U.uhrText(0) === '0:00' && U.uhrText(605) === '10:05' && U.uhrText(3725) === '1:02:05');

/* Lernstand einer Gruppe auswerten */
const V = [{ titel: 'A', quiz: 2 }, { titel: 'B', quiz: 0 }, { titel: 'leer', quiz: 0, leer: true }, { titel: 'C', quiz: 1 }];
let a = U.auswerten([], V, { reich: 'han', erwartung: 300 });
check('ohne Rückmeldung: Status leer, leere Vignetten zählen nicht', a.status === 'leer' && a.n === 3 && a.erledigt === 0, a);
a = U.auswerten([
  { fortschritt: { r: 'han', a: 0, v: { 0: [200, 1, 1], 1: [90, 0, 0] } }, still: 5 },
  { fortschritt: { r: 'han', a: 0, v: { 0: [260, 2, 0] } }, still: 10 },
  { fortschritt: { r: 'rom', a: 3, v: { 3: [999, 1, 0] } }, still: 1 }], V, { reich: 'han', erwartung: 300 });
check('Bestes der Gruppe zählt, fremdes Reich nicht', a.zeilen[0].zeit === 260 && a.zeilen[0].ok === 2 && a.zeilen[0].fehl === 1 && a.erledigt === 2 && a.aktuell === 0 && a.aktiv === 2, a);
a = U.auswerten([{ fortschritt: { r: 'han', a: 3, v: { 3: [500, 0, 4] } }, still: 3 }], V, { reich: 'han', erwartung: 300 });
check('länger als 1,5-fache Erwartung und viele Fehlversuche', a.status === 'achtung' && a.hinweise.some(h => h.art === 'lang') && a.hinweise.some(h => h.art === 'fehler') && a.zeilen[2].dran && a.zeilen[2].lang, a);
a = U.auswerten([{ fortschritt: { r: 'han', a: null, v: { 0: [30, 0, 0] } }, still: 400 }], V, { reich: 'han', erwartung: 300 });
check('lange keine Rückmeldung: still', a.status === 'still' && a.hinweise[0].art === 'still', a);
a = U.auswerten([{ fortschritt: { r: 'han', a: 1, v: { 0: [100, 2, 0], 1: [10, 0, 0] } }, still: 2 }], V, { reich: 'han', erwartung: 300, uhr: { dauer: 1200, rest: 200 } });
check('hinter dem Zeitplan (Uhr fast abgelaufen)', a.hinweise.some(h => h.art === 'plan') && a.plan.ist === 1, a);
a = U.auswerten([{ fortschritt: { r: 'han', v: { 0: [100, 2, 0], 1: [70, 0, 0], 3: [40, 1, 0] } }, still: 2 }], V, { reich: 'han', erwartung: 300 });
check('alles erledigt: fertig', a.status === 'fertig' && a.erledigt === 3, a);
a = U.auswerten([{ fortschritt: { r: 'han', v: { 0: 'kaputt', 1: [null, 'x', -1] } }, still: 2 }], V, { reich: 'han', erwartung: 300 });
check('kaputte Daten eines Geräts werfen nicht', a.n === 3 && a.erledigt === 0, a);

console.log(`\n${ok} ok, ${fehl} Fehler`);
process.exit(fehl ? 1 : 0);
