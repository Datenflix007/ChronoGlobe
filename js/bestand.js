/* ChronoGlobe · Bestand: alles, wozu man im Editor eine Änderung vorschlagen kann.
   Jeder Bereich (Namen: Themen.BEREICHE) nennt seine Dateien und macht daraus eine einheitliche Liste
     { wert, text, gruppe?, roh, datei, geo?: { punkt | linie | linien | flaeche (GeoJSON) } }.
   Bestand.laden(bereich) → Promise; Dateien werden erst geholt, wenn jemand den Bereich öffnet. Neuer Datensatz im
   Projekt? Hier einen Eintrag ergänzen und in js/themen.js einen Namen vergeben. */
(function () {
  'use strict';
  var REICHE = ['data/fruehe_reiche.json', 'data/reiche.json', 'data/mittelalter_reiche.json', 'data/kolonialreiche.json', 'data/neuzeit_reiche.json'];
  var ABSCHNITT = { 'data/fruehe_reiche.json': 'Frühe Hochkulturen', 'data/reiche.json': 'Antike', 'data/mittelalter_reiche.json': 'Mittelalter', 'data/kolonialreiche.json': 'Kolonialreiche', 'data/neuzeit_reiche.json': 'Neuzeit' };
  var KURZ = { 'data/fruehe_reiche.json': 'frueh-', 'data/reiche.json': '', 'data/mittelalter_reiche.json': 'ma-', 'data/kolonialreiche.json': 'kol-', 'data/neuzeit_reiche.json': 'nz-' };
  var CACHE = {}, META = {};
  function json(u) { return CACHE[u] = CACHE[u] || fetch(window.cgUrl ? cgUrl(u) : u).then(function (r) { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); }, function (e) { delete CACHE[u]; throw e; }); }
  function alle(l) { return Promise.all(l.map(json)); }
  function jahr(y) { return y == null || y >= 9999 ? 'heute' : Themen.jahrText(y); }
  function zeit(o) { return o.von == null && o.jahr == null ? '' : ' (' + (o.jahr != null ? jahr(o.jahr) : jahr(o.von) + ' bis ' + jahr(o.bis)) + ')'; }
  function pkt(o) { return o.lng == null ? null : { punkt: [o.lng, o.lat] }; }
  function reichName(r) { return (META[r] || {}).name || r; }

  /* Ein Feld (orte, ereignisse, schlachten, wanderungen) aus allen fünf Reichsdateien */
  function ausReichen(feld, kuerzel, f) {
    return alle(REICHE).then(function (D) {
      var L = []; D.forEach(function (d) { Object.keys(d.meta).forEach(function (k) { META[k] = META[k] || d.meta[k]; }); });
      D.forEach(function (d, i) { (d[feld] || []).forEach(function (o, j) { var x = f(o); x.wert = KURZ[REICHE[i]] + kuerzel + '-' + j; x.roh = o; x.datei = REICHE[i]; L.push(x); }); });
      return L;
    });
  }
  function liste(datei, f) { return function () { return json(datei).then(function (d) { var L = f(d); L.forEach(function (x) { x.datei = x.datei || datei; }); return L; }); }; }
  function teil(gruppe, L, f) { return (L || []).map(function (o, i) { var x = f(o, i); x.gruppe = gruppe; x.roh = o; return x; }); }

  var LADEN = {
    'reich-ort': function () { return ausReichen('orte', 'ort', function (o) { return { text: o.name, gruppe: reichName(o.reich), geo: pkt(o) }; }); },
    'reich-ereignis': function () { return ausReichen('ereignisse', 'ereignis', function (o) { return { text: (o.label ? o.label + ': ' : '') + o.titel, gruppe: reichName(o.reich), geo: pkt(o) }; }); },
    'schlacht': function () { return ausReichen('schlachten', 'schlacht', function (o) { return { text: o.name + zeit(o), gruppe: (o.reiche || []).map(reichName).join(' und ') || 'Schlachten', geo: pkt(o) }; }); },
    'wanderung': function () { return ausReichen('wanderungen', 'wanderung', function (o) { return { text: o.volk + zeit(o), gruppe: 'Wanderungen und Feldzüge', geo: { linie: o.pfad } }; }); },
    'bund': liste('data/buende.json', function (d) { return d.glieder.map(function (f) { var p = f.properties; return { wert: String(p.id), text: p.name, gruppe: p.bund || 'Bündnisse', roh: p, geo: { flaeche: f.geometry } }; }); }),
    'limes': liste('data/limes.json', function (d) {
      return teil('Abschnitte', d.abschnitte, function (o) { return { wert: o.id, text: o.name + zeit(o), geo: o.pfad ? { linie: o.pfad } : null }; })
        .concat(teil('Kastelle', d.kastelle, function (o, i) { return { wert: 'kastell-' + i, text: o.name, geo: pkt(o) }; })); }),
    'handelsroute': liste('data/handel.json', function (d) { return d.verbindungen.map(function (v) { return { wert: v.id, text: v.name, roh: v, geo: { linie: v.pfad } }; }); }),
    'handelsort': liste('data/handel.json', function (d) { return d.orte.map(function (o) { return { wert: o.id, text: o.name, roh: o, geo: pkt(o) }; }); }),
    'ware': liste('data/handel.json', function (d) { return d.waren.map(function (o, i) { return { wert: 'ware-' + i, text: o.name, roh: o }; }); }),
    'kontakt': liste('data/handel.json', function (d) { return d.kontakte.map(function (k) { return { wert: k.id, text: k.name + zeit(k), roh: k, geo: k.pfad ? { linie: k.pfad } : pkt(k) }; }); }),
    'strasse': function () { return alle(['data/han_seidenstrasse.json', 'data/orbis_schiff.json']).then(function (r) {
      function mit(L, datei) { L.forEach(function (x) { x.datei = datei; }); return L; }
      return [{ wert: 'roemerstrassen', text: 'Römerstraßen (neue oder korrigierte Strecke einzeichnen)', gruppe: 'Römisches Reich', roh: { name: 'Römerstraßen' }, datei: 'data/roemerstrassen.json' }]
        .concat(mit(teil('Seidenstraße der Han: Strecken', r[0].linien, function (o) { return { wert: o.id, text: o.de, geo: { linien: o.teile } }; }), 'data/han_seidenstrasse.json'))
        .concat(mit(teil('Seidenstraße der Han: Stationen', r[0].stationen, function (o) { return { wert: o.id, text: [o.py, o.zh].filter(Boolean).join(' · '), geo: pkt(o) }; }), 'data/han_seidenstrasse.json'))
        .concat(mit(teil('Römischer Schiffsverkehr', r[1].routen, function (o) { return { wert: o.id, text: (o.von_ort === 'x' ? 'Wegpunkt' : o.von_ort) + ' – ' + (o.nach_ort === 'x' ? 'Wegpunkt' : o.nach_ort), geo: { linie: o.p } }; }), 'data/orbis_schiff.json'));
    }); },
    'netz': function () { return json('data/netze/index.json').then(function (ix) {
      var N = ix.netze.filter(function (n) { return n.status === 'verfuegbar'; });
      return alle(N.map(function (n) { return n.datei; })).then(function (r) { var L = [];
        r.forEach(function (d, i) { var n = N[i];
          L.push({ wert: n.id, text: n.name + ' (das ganze Netz)', gruppe: n.name, roh: n, datei: n.datei });
          (d.linien || []).forEach(function (o) { L.push({ wert: n.id + ':' + o.id, text: (o.name || o.zh || 'Strecke ' + o.id) + zeit(o), gruppe: n.name, roh: o, datei: n.datei, geo: o.teile ? { linien: o.teile } : null }); });
          (d.orte || []).concat(d.satelliten || []).forEach(function (o) { L.push({ wert: n.id + ':' + o.id, text: (o.name || o.zh || o.id) + zeit(o), gruppe: n.name, roh: o, datei: n.datei, geo: pkt(o) }); });
        }); return L; });
    }); },
    'zhenghe': liste('data/zhenghe.json', function (d) {
      return teil('Fahrten', d.verbindungen, function (o) { return { wert: o.id, text: o.name, geo: { linie: o.pfad } }; }).concat(teil('Häfen', d.orte, function (o) { return { wert: o.id, text: o.name, geo: pkt(o) }; }))
        .concat(teil('Ereignisse', d.ereignisse, function (o, i) { return { wert: 'ereignis-' + i, text: o.titel + zeit(o) }; })).concat(teil('Europäische Fahrten', d.europa, function (o, i) { return { wert: 'europa-' + i, text: o.titel + zeit(o), geo: o.route ? { linie: o.route } : pkt(o) }; })); }),
    'geographie': liste('data/geographie.json', function (d) {
      function n(o) { return o.name + (o.heute && o.heute !== o.name ? ' (heute ' + o.heute + ')' : ''); }
      return teil('Flüsse', d.fluesse, function (o) { return { wert: 'fluss-' + o.id, text: n(o), geo: { linien: o.pfade } }; }).concat(teil('Gebirge', d.gebirge, function (o) { return { wert: 'gebirge-' + o.id, text: n(o), geo: o.kaemme ? { linien: o.kaemme } : null }; }))
        .concat(teil('Gipfel', d.gipfel, function (o) { return { wert: 'gipfel-' + o.id, text: n(o), geo: pkt(o) }; })).concat(teil('Meere', d.meere, function (o) { return { wert: 'meer-' + o.id, text: n(o), geo: pkt(o) }; }))
        .concat(teil('Landschaften', d.landschaften, function (o, i) { return { wert: 'landschaft-' + i, text: n(o), geo: pkt(o) }; })); }),
    'kolonie': liste('data/kolonisation.json', function (d) { var G = {}; d.gruppen.forEach(function (g) { G[g.id] = g.name; });
      return d.zuege.map(function (o) { return { wert: o.id, text: o.kolonie + ' von ' + o.mutter + zeit(o), gruppe: 'Mutterstadt ' + (G[o.gruppe] || o.mutter), roh: o, geo: o.pfad ? { linie: o.pfad } : pkt(o) }; }); }),
    'weltbild': function () { return json('data/weltbilder/index.json').then(function (ix) { var F = ix.weltbilder.map(function (w) { return 'data/weltbilder/' + w.id + '.json'; });
      return alle(F).then(function (r) { var L = []; r.forEach(function (d, i) { L.push({ wert: d.id, text: d.titel + ' (insgesamt)', gruppe: d.titel, roh: { titel: d.titel, kurz: d.kurz }, datei: F[i] });
        d.eintraege.forEach(function (o) { L.push({ wert: d.id + ':' + o.id, text: o.name + (o.heute ? ' (heute ' + o.heute + ')' : ''), gruppe: d.titel, roh: o, datei: F[i], geo: pkt(o) }); }); }); return L; }); }); },
    'ebene': function () { return json('data/ebenen/index.json').then(function (ix) { return alle(ix.ebenen.map(function (e) { return e.datei; })).then(function (r) { var L = [];
      r.forEach(function (e, i) { (e.objekte || []).forEach(function (o) { var g = {}; if (o.typ === 'flaeche') g.flaeche = { type: 'Polygon', coordinates: [o.koordinaten.concat([o.koordinaten[0]])] }; else g[o.typ] = o.koordinaten;
        L.push({ wert: e.id + ':' + o.id, gruppe: e.name, text: o.name + ' (' + Themen.zeitText(o) + ')', roh: o, geo: g, datei: ix.ebenen[i].datei }); }); }); return L; }); }); },
    'vignette': function () { return tafelbilder().then(function (T) {
      var Q = [['data/vignetten.json', 'Allgemein']].concat(T.filter(function (t) { return t.daten && t.daten.vignetten; }).map(function (t) { return ['tafelbilder/' + t.id + '/' + t.daten.vignetten.datei, 'Tafelbild „' + t.titel + '“']; }));
      return Promise.all([alle(Q.map(function (q) { return q[0]; })), json('data/kern/reiche.json')]).then(function (r) { var L = []; Object.assign(META, r[1].meta);
        r[0].forEach(function (d, i) { Object.keys(d.reiche || {}).forEach(function (k) { var v = d.reiche[k], n = v.name || reichName(k); (v.vignetten && v.vignetten.length ? v.vignetten : [null]).forEach(function (x, j) {
          L.push({ wert: (i ? T[0] && Q[i][0].split('/')[1] + ':' : '') + k + (x && j ? ':' + (x.id || j) : ''), text: n + (x && x.titel ? ': ' + x.titel : ''), gruppe: Q[i][1], roh: { reich: k, titel: x && x.titel || v.titel }, datei: Q[i][0] }); }); }); }); return L; }); }); },
    'lehrerhinweis': function () { return tafelbilder().then(function (T) { var L = [];
      T.forEach(function (t) { var h = t.lehrerhinweise; ((h && h.reiter) || []).forEach(function (r) { L.push({ wert: t.id + ':' + r.id, text: r.titel, gruppe: t.titel, roh: { titel: r.titel }, datei: 'tafelbilder/' + t.id + '/' + (h.ordner || '') + r.datei }); });
        ['ablauf', 'gruppenarbeit'].forEach(function (k) { if (t[k]) L.push({ wert: t.id + ':' + k, text: k === 'ablauf' ? 'Stundenablauf' : 'Gruppenarbeit', gruppe: t.titel, roh: { titel: k }, datei: 'tafelbilder/' + t.id + '/' + t[k] }); }); }); return L; }); },
    'quelle': liste('data/sources.json', function (d) { var K = {}; d.categories.forEach(function (c) { K[c.id] = c.label; }); return d.sources.map(function (s) { return { wert: s.id, text: s.title, gruppe: K[s.category] || 'Quellen', roh: { titel: s.title, institution: s.institution } }; }); }),
    'lehrplan': liste('data/lehrplan/thueringen_gymnasium.json', function (d) { return d.lernbereiche.map(function (b) { return { wert: b.id, text: b.titel, gruppe: b.fach + ', Klasse ' + b.klassen.join('/') + ' (' + d.plaene[b.plan].kurz + ')', roh: { titel: b.titel, kurz: b.inhalt } }; }); }),
    'text': liste('data/texte.json', function (d) { return d.texte.map(function (t) { return { wert: t.id, text: t.titel, roh: { titel: t.titel, kurz: t.kurz } }; }); })
  };
  function tafelbilder() { return json('tafelbilder/index.json').then(function (ix) { return alle(ix.tafelbilder.map(function (t) { return 'tafelbilder/' + t.id + '/tafelbild.json'; })); }); }

  /* Alle gezeichneten Reiche mit ihren Gebieten: [{ id, name, farbe, abschnitte, von, bis, gebiete: [Feature mit .datei] }] */
  var reiche = null;
  function reicheLaden() {
    return reiche = reiche || alle(REICHE).then(function (D) {
      var R = {}, out = [];
      D.forEach(function (d, i) {
        d.regionen.forEach(function (f) {
          var p = f.properties, m = d.meta[p.reich] || (D[1].meta[p.reich]) || {}, r = R[p.reich];
          if (!r) { r = R[p.reich] = { id: p.reich, name: m.name || p.reich, farbe: m.farbe || '#888', abschnitt: ABSCHNITT[REICHE[i]], von: p.von, bis: p.bis, gebiete: [] }; out.push(r); }
          r.von = Math.min(r.von, p.von); r.bis = Math.max(r.bis, p.bis); r.gebiete.push({ type: 'Feature', properties: p, geometry: f.geometry, datei: REICHE[i], reich: p.reich });
        });
      });
      return out;
    }, function (e) { reiche = null; throw e; });
  }
  window.Bestand = { laden: function (b) { return LADEN[b] ? LADEN[b]() : Promise.resolve([]); }, reiche: reicheLaden, jahr: jahr, json: json, bereiche: Object.keys(LADEN) };
})();
