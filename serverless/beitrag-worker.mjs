/* ChronoGlobe · Annahme von Vorschlägen (Cloudflare Worker, Einrichtung: docs/EDITOR.md).
   Gleiches Muster wie das AlltagsLabor: Die Seite schickt den Vorschlag hierher, der Worker prüft ihn und startet den
   Workflow beitrag.yml. Der legt Branch, Commit und Pull Request an. Wer vorschlägt, braucht kein GitHub-Konto.
   Das Token darf nur Workflows starten (Actions: write) und keinen Code ändern. Gespeichert wird hier nichts.

   POST /            { beitrag, falle } → { nummer }
   GET  /?nummer=…   → { stand: 'wartet' | 'da', url? } */
import Themen from '../js/themen.js';

const GRENZE = 60000;   // Zeichen; GitHub erlaubt rund 65 000 für alle Eingaben eines Workflows

function antwort(env, status, daten) {
  return new Response(JSON.stringify(daten), { status, headers: {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Vary': 'Origin',
    'Access-Control-Allow-Origin': env.ERLAUBT, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' } });
}
function github(env, pfad, opt = {}) {
  return fetch('https://api.github.com/repos/' + env.REPO + pfad, { ...opt, headers: {
    'Accept': 'application/vnd.github+json', 'Authorization': 'Bearer ' + env.GITHUB_TOKEN, 'User-Agent': 'ChronoGlobe-Beitrag', 'X-GitHub-Api-Version': '2022-11-28' } });
}
function neueNummer() { return Array.from(crypto.getRandomValues(new Uint8Array(10)), b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join(''); }

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return antwort(env, 200, {});
    if (!env.GITHUB_TOKEN) return antwort(env, 503, { fehler: 'Das Einreichen ist noch nicht eingerichtet.' });
    try {
      if (req.method === 'GET') {
        const nr = new URL(req.url).searchParams.get('nummer') || '';
        if (!/^[a-z0-9]{6,20}$/.test(nr)) return antwort(env, 400, { fehler: 'Nummer ungültig.' });
        const r = await github(env, '/pulls?state=all&head=' + encodeURIComponent(env.REPO.split('/')[0] + ':beitrag/' + nr));
        const l = r.ok ? await r.json() : [];
        return antwort(env, 200, l.length ? { stand: 'da', url: l[0].html_url } : { stand: 'wartet' });
      }
      if (req.method !== 'POST') return antwort(env, 405, { fehler: 'Nicht erlaubt.' });
      if (req.headers.get('Origin') !== env.ERLAUBT) return antwort(env, 403, { fehler: 'Nur von der ChronoGlobe-Seite aus möglich.' });
      if (env.LIMIT) {
        const { success } = await env.LIMIT.limit({ key: req.headers.get('CF-Connecting-IP') || 'unbekannt' });
        if (!success) return antwort(env, 429, { fehler: 'Das waren viele Vorschläge kurz nacheinander. Bitte warte eine Minute.' });
      }
      const roh = await req.text();
      if (roh.length > GRENZE + 2000) return antwort(env, 413, { fehler: 'Der Vorschlag ist zu groß.' });
      let d; try { d = JSON.parse(roh); } catch { return antwort(env, 400, { fehler: 'Der Vorschlag ist unlesbar.' }); }
      if (d.falle) return antwort(env, 200, { nummer: neueNummer() });   // unsichtbares Feld, das nur Spam-Programme ausfüllen
      const fehler = Themen.beitragPruefen(d.beitrag);
      if (fehler.length) return antwort(env, 400, { fehler: 'Es fehlt noch etwas.', liste: fehler.slice(0, 10) });
      const beitrag = JSON.stringify(d.beitrag);
      if (beitrag.length > GRENZE) return antwort(env, 413, { fehler: 'Der Vorschlag ist zu groß.' });
      const nummer = neueNummer();
      const r = await github(env, '/actions/workflows/beitrag.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { nummer, beitrag } }) });
      if (!r.ok) { console.log('GitHub', r.status, (await r.text()).slice(0, 300)); return antwort(env, 502, { fehler: 'Gerade nicht erreichbar. Dein Entwurf bleibt gespeichert, versuche es bitte später noch einmal.' }); }
      return antwort(env, 202, { nummer });
    } catch (e) {
      console.log(String(e)); return antwort(env, 500, { fehler: 'Unerwarteter Fehler. Dein Entwurf bleibt gespeichert.' });
    }
  }
};
