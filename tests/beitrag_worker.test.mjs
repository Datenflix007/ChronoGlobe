/* Annahmestelle für Vorschläge (serverless/beitrag-worker.mjs), ohne Netz: node tests/beitrag_worker.test.mjs */
import fs from 'node:fs';
import worker from '../serverless/beitrag-worker.mjs';
let fehl = 0; const check = (n, b, i = '') => { console.log((b ? '  ok   ' : '  FEHL ') + n + (b ? '' : ' ' + i)); if (!b) fehl++; };
const SEITE = 'https://datenflix007.github.io', env = { REPO: 'a/b', ERLAUBT: SEITE, GITHUB_TOKEN: 'geheim' };
let rufe = [], status = 204, pulls = [];
globalThis.fetch = async (u, o) => { rufe.push([u, o]); return String(u).includes('/pulls') ? new Response(JSON.stringify(pulls)) : new Response(status === 204 ? null : '{}', { status }); };
const alt = JSON.parse(fs.readFileSync(new URL('../data/texte.json', import.meta.url))).texte[0].niveaus.A;
const beitrag = { format: 'chronoglobe-beitrag/1', art: 'tafelbild', titel: 'Tafelbild „Rom“: Text', begruendung: 'Der Satz ist jetzt leichter zu lesen.', belege: [], ohneInhalt: true,
  tafelbild: { id: 'rom-zentrum-der-welt', name: 'Rom' }, texte: [{ id: 'seidenstrasse', name: 'Seidenstraße', felder: { 'niveaus.A': { alt, neu: alt + ' Ende.' } } }] };
const post = (d, e = env, herkunft = SEITE) => worker.fetch(new Request('https://w.dev/', { method: 'POST', headers: { Origin: herkunft }, body: typeof d === 'string' ? d : JSON.stringify(d) }), e);

let r = await post({ beitrag }), d = await r.json();
check('Vorschlag angenommen, Nummer zurück', r.status === 202 && /^[a-z0-9]{10}$/.test(d.nummer), JSON.stringify(d));
const ein = JSON.parse(rufe[0][1].body);
check('startet den Workflow auf main mit Nummer und Inhalt', rufe[0][0].endsWith('/a/b/actions/workflows/beitrag.yml/dispatches') && ein.ref === 'main' && ein.inputs.nummer === d.nummer && JSON.parse(ein.inputs.beitrag).titel === beitrag.titel);
check('Token steht nie in der Antwort', !JSON.stringify(d).includes('geheim'));
rufe = [];
check('fremde Seite abgewiesen', (await post({ beitrag }, env, 'https://boese.example')).status === 403);
check('unvollständiger Vorschlag abgewiesen', (await post({ beitrag: { ...beitrag, begruendung: '' } })).status === 400);
check('javascript:-Adresse abgewiesen', (await post({ beitrag: { ...beitrag, belege: [{ zitat: 'Ein Beleg', url: 'javascript:alert(1)' }] } })).status === 400);
check('inhaltliche Änderung ohne Beleg abgewiesen', (await post({ beitrag: { ...beitrag, ohneInhalt: undefined } })).status === 400);
check('unbekanntes Feld abgewiesen', (await post({ beitrag: { ...beitrag, tafelbild: { id: 'rom-zentrum-der-welt', felder: { daten: { alt: null, neu: { vignetten: { datei: '../../x' } } } } } } })).status === 400);
check('HTML abgewiesen', (await post({ beitrag: { ...beitrag, texte: [{ id: 'seidenstrasse', felder: { titel: { alt: 'x', neu: '<img src=x>' } } }] } })).status === 400);
check('kaputtes JSON abgewiesen', (await post('{')).status === 400);
check('zu großer Vorschlag abgewiesen', (await post({ beitrag: { ...beitrag, begruendung: 'x'.repeat(61000) } })).status === 413);
check('Spam-Falle: sieht erfolgreich aus, startet nichts', (await post({ beitrag, falle: 'x' })).status === 200);
check('Begrenzung je Anschluss', (await post({ beitrag }, { ...env, LIMIT: { limit: async () => ({ success: false }) } })).status === 429);
check('ohne Token: verständliche Meldung', (await post({ beitrag }, { ...env, GITHUB_TOKEN: '' })).status === 503);
check('nichts davon hat GitHub erreicht', rufe.length === 0, rufe.length);
status = 403; check('GitHub-Fehler wird nicht als Erfolg gemeldet', (await post({ beitrag })).status === 502);
const stand = async q => { const x = await worker.fetch(new Request('https://w.dev/?nummer=' + q), env); return [x.status, await x.json()]; };
check('Stand: wartet', (await stand('abcdef1234'))[1].stand === 'wartet');
pulls = [{ html_url: 'https://github.com/a/b/pull/9' }]; check('Stand: da', (await stand('abcdef1234'))[1].url.endsWith('/pull/9'));
check('Stand: ungültige Nummer', (await stand('../x'))[0] === 400);
process.exit(fehl ? 1 : 0);
