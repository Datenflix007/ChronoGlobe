/* ChronoGlobe · Landingpage: lebender Globus im Kopfbereich (rein dekorativ).
   Zwei Darstellungen, umschaltbar über DARSTELLUNG (unten) oder zum Ausprobieren über die Adresse:
     index.html?globus=zeitreise   – Zeitreise beim Drehen: 117 bis 1914 n. Chr. stetig von Eurasien bis zum Atlantik (Zerfall
                                      Roms, islamische Expansion, Mittelalter, Kolonialisierung), dann „Heute“ mit Staaten, Seekabeln und Verkehr
     index.html?globus=klassisch   – bisherige Darstellung: Römisches Reich und Han-Reich um 117 n. Chr. mit Handelswegen
   Lädt nur Dateien dieses Servers. Bei „Bewegung reduzieren“ dreht der Globus nicht und die Bilder wechseln ohne Übergang. */
(function () {
  'use strict';

  /* ===== Debug-Schalter: 'zeitreise' (neu) oder 'klassisch' (bisherige Darstellung) ===== */
  var DARSTELLUNG = 'zeitreise';

  var box = document.getElementById('heldGlobus');
  if (!box || !window.Globe) return;
  var wahl = /[?&]globus=(zeitreise|klassisch)\b/.exec(location.search);
  if (wahl) DARSTELLUNG = wahl[1];
  var ruhig = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function json(u) { return fetch(window.cgUrl ? cgUrl(u) : u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); }); }
  function groesse() { var w = box.clientWidth || 600; g.width(w).height(w); }

  var g = Globe({ animateIn: true })(box)
    .backgroundColor('rgba(0,0,0,0)')
    .showAtmosphere(true).atmosphereColor('#6fb1ff').atmosphereAltitude(0.2);
  /* Für den kleinen Kopf-Globus reicht die 2048er-Vorschau als WebP (~150 KB statt 1,4 MB).
     Browser ohne WebP (Safari < 14) bekommen die ursprünglichen Dateien aus img/fallback/. */
  (function () {
    var t = new Image();
    function setzen(webp) {
      g.globeImageUrl(webp ? 'img/earth-blue-marble-2k.webp' : 'img/fallback/earth-blue-marble.jpg')
        .bumpImageUrl(webp ? 'img/earth-topology.webp' : 'img/fallback/earth-topology.jpg');
    }
    t.onload = function () { setzen(t.width > 0); };
    t.onerror = function () { setzen(false); };
    t.src = 'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';
  })();
  groesse();
  window.addEventListener('resize', groesse);
  g.polygonCapCurvatureResolution(1);   // fein unterteilt, damit große flache Flächen (z. B. Arabien) nicht in die Kugel einsinken
  var c = g.controls();
  c.enableZoom = false; c.enablePan = false; c.autoRotate = !ruhig; c.autoRotateSpeed = 0.55;
  g.pointOfView({ lat: 30, lng: 60, altitude: 2.25 }, 0);
  box.dataset.darstellung = DARSTELLUNG;

  /* Linien: Grundstrich und darüber fließende Lichtpunkte */
  function pfade(daten) {
    g.pathsData(daten).pathPoints('pts').pathPointLat(function (p) { return p[1]; }).pathPointLng(function (p) { return p[0]; })
      .pathPointAlt(0.022).pathColor('c').pathStroke('w')   // Höhe: über den gestaffelten Flächen (bis 0,017)
      .pathDashLength(function (d) { return d.dash[0]; }).pathDashGap(function (d) { return d.dash[1]; })
      .pathDashAnimateTime(function (d) { return ruhig ? 0 : d.t; }).pathTransitionDuration(0);
  }
  function handelswege(H) {
    var wege = [];
    H.verbindungen.forEach(function (v) {
      var farbe = v.art === 'see' ? '#5fd8ff' : '#ffcf6b';
      wege.push({ pts: v.pfad, c: farbe, w: 2.4, dash: [1, 0], t: 0 });
      wege.push({ pts: v.pfad, c: 'rgba(255,255,255,0.95)', w: 1.4, dash: [0.02, 0.07], t: v.art === 'see' ? 9000 : 7000 });
    });
    return wege;
  }
  function flaechenStil(cap) {
    g.polygonGeoJsonGeometry(function (f) { return f.geometry; })
      .polygonCapColor(cap)
      .polygonSideColor(function () { return 'rgba(0,0,0,0.12)'; })
      .polygonStrokeColor(function (f) { return f.__rand || 'rgba(30,10,5,0.4)'; })
      .polygonAltitude(function (f) { return f.__hoch || 0.006; }).polygonsTransitionDuration(ruhig ? 0 : 1800);
  }

  /* ---------- bisherige Darstellung ---------- */
  function klassisch() {
    Promise.all([json('data/reiche.json'), json('data/handel.json')]).then(function (x) {
      var D = x[0], H = x[1], J = 117;
      var flaechen = D.regionen.filter(function (f) {
        var p = f.properties; return (p.reich === 'rom' || p.reich === 'han') && p.von <= J && J < p.bis;
      });
      flaechenStil(function (f) { return f.properties.reich === 'rom' ? 'rgba(196,52,44,0.62)' : 'rgba(224,158,12,0.62)'; });
      g.polygonsData(flaechen);
      pfade(handelswege(H));
      var orte = [{ n: 'Rom', lat: 41.9, lng: 12.5 }, { n: 'Chang’an', lat: 34.27, lng: 108.9 }, { n: 'Ktesiphon', lat: 33.09, lng: 44.58 },
        { n: 'Alexandria', lat: 31.2, lng: 29.9 }, { n: 'Samarkand', lat: 39.65, lng: 66.96 }];
      g.ringsData(ruhig ? [] : orte).ringLat('lat').ringLng('lng').ringColor(function () { return function (t) { return 'rgba(255,220,140,' + (1 - t) + ')'; }; })
        .ringMaxRadius(3.2).ringPropagationSpeed(1.6).ringRepeatPeriod(1600);
      g.labelsData(orte).labelLat('lat').labelLng('lng').labelText('n').labelSize(1.1).labelDotRadius(0.45)
        .labelColor(function () { return 'rgba(255,240,210,0.95)'; }).labelResolution(2).labelAltitude(0.01);
    }).catch(function (e) { console.warn(e); });
  }

  /* ---------- Zeitreise ----------
     Das Jahr läuft stetig mit der Drehung: Der Längengrad der Blickmitte bestimmt es über die Stützpunkte in ZEIT
     (dazwischen linear). Der Globus dreht nach Westen; dreht man ihn von Hand, läuft die Zeit mit – auch rückwärts.
     Von Eurasien bis zum Atlantik vergehen 117 bis 1914 n. Chr. (zuletzt die Kolonialisierung, data/kolonialreiche.json),
     der Rest der Umdrehung (Amerika, Pazifik) ist „Heute“.
     Reichsgebiete blenden weich ein und aus: Rom schrumpft Provinz für Provinz, die Flächen des Kalifats gehen
     ineinander über. „Heute“: Staaten mit Neonrand, Seekabel, Flugzeuge, Schiffe, Raketenstarts und Satelliten. */
  var ZEIT = [   // lng = Längengrad der Blickmitte, ab dem das Jahr gilt; begriff gilt bis zum nächsten Stützpunkt
    { lng: 116, jahr: 117, begriff: 'Rom und Han' },
    { lng: 88, jahr: 300, begriff: 'Spätantike' },
    { lng: 72, jahr: 375, begriff: 'Völkerwanderung' },   // Wanderungswege als fließende Linien (bis um 570); Europa links im Blick
    { lng: 62, jahr: 395, begriff: 'Reichsteilung' },
    { lng: 52, jahr: 476, begriff: 'Ende Westroms' },
    { lng: 42, jahr: 632, begriff: 'Islamische Expansion', tempo: 0.8 },   // Blick auf Mekka
    { lng: 30, jahr: 768, begriff: 'Karl der Große' },
    { lng: 18, jahr: 1000, begriff: 'Hochmittelalter' },
    { lng: 6, jahr: 1250, begriff: 'Spätmittelalter' },
    { lng: -6, jahr: 1492, begriff: 'Kolonialisierung' },   // Blick auf den Atlantik: Amerika links, Afrika und Europa rechts
    { lng: -22, jahr: 1800, begriff: 'Kolonialisierung', weiter: true },
    { lng: -32, jahr: 1914, begriff: 'Weltkriege und Dekolonisation', tempo: 0.5 },   // Staaten erscheinen in ihrem Gründungsjahr
    { lng: -58, jahr: 1991, begriff: null }   // Ende der Geschichte; danach „Heute“ (Amerika, Pazifik, Asien)
  ];
  var DREHUNG = 1.15;  // OrbitControls.autoRotateSpeed; eine Umdrehung ≈ 52 s (bei 60 Bildern/s); „tempo“ je Abschnitt verlangsamt
  var QUELLE_HEUTE = 'Staaten: Natural Earth · Seekabel: © OpenStreetMap-Mitwirkende (ODbL) und eigene Zusammenstellung';

  function zeitreise() {
    var band = document.createElement('div'); band.className = 'zeitreise-band'; band.setAttribute('aria-hidden', 'true');
    var zeile = document.createElement('b'), punkte = document.createElement('i'), bQuelle = document.createElement('small'), fort = document.createElement('em');
    var STUFEN = ZEIT.filter(function (z) { return z.begriff && !z.weiter; }).concat([{ begriff: 'Heute' }]);
    function stufeNr(i) { for (var k = i; k > 0 && ZEIT[k].weiter; k--); return STUFEN.indexOf(ZEIT[k]); }   // Punkt im Band
    STUFEN.forEach(function () { punkte.appendChild(document.createElement('u')); });
    band.appendChild(zeile); band.appendChild(punkte); band.appendChild(bQuelle); band.appendChild(fort);
    (box.parentNode || document.body).appendChild(band);

    /* Daten nach Bedarf: Antike sofort, Mittelalter gleich danach, Neuzeit (Kolonien, Staaten) ab dem Hochmittelalter,
       heutige Staaten und Seekabel ab 1800 – so lädt die Startseite nur, was als Nächstes zu sehen ist. */
    var D = null, H = null, MA = null, KOL = null, NZ = null, STAATEN = null, KABEL = null, LADEN = {};
    var basis = Promise.all([json('data/reiche.json'), json('data/handel.json')]).then(function (x) { D = x[0]; H = x[1]; });
    function lade(teil) {
      if (!LADEN[teil]) LADEN[teil] = ({
        ma: function () { return json('data/mittelalter_reiche.json').then(function (x) { MA = x; }); },
        nz: function () { return Promise.all([json('data/kolonialreiche.json'), json('data/neuzeit_staaten.json')]).then(function (x) { KOL = x[0]; NZ = x[1]; }); },
        heute: function () { return Promise.all([json('data/staaten_heute.json'), json('data/netze/kabel.json')]).then(function (x) { STAATEN = x[0]; KABEL = x[1]; }); }
      })[teil]().catch(function (e) { console.warn(e); delete LADEN[teil]; });
      return LADEN[teil];
    }
    function bereit(z) {   // Daten für diesen Zeitpunkt da? Sonst laden (und das Nächste vorladen)
      var j = z.heute ? 9999 : z.jahr;
      lade('ma'); if (j >= 1000) lade('nz'); if (j >= 1800) lade('heute');
      return !!MA && (j < 1453 || (KOL && NZ)) && (!z.heute || (STAATEN && KABEL));
    }
    function hslHex(h, s, l) {   // Farbe eines Staates wie „heute“ (Neon), als Hex für rgba()
      s /= 100; l /= 100;
      var f = function (n) { var k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
      return '#' + [f(0), f(8), f(4)].map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join('');
    }
    function farbeStaat(nr) { return hslHex((nr * 137.508) % 360, 62, 60); }
    function rgba(hex, a) {
      var n = parseInt((hex || '#888888').slice(1), 16);
      return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a.toFixed(3) + ')';
    }

    /* --- Zeit aus dem Längengrad --- */
    function zeitBei(lng) {   // { jahr, stufe, f (Fortschritt im Begriff), heute }
      var ab = function (l) { return (ZEIT[0].lng - l + 720) % 360; };   // Grad westlich des ersten Stützpunkts
      var x = ab(lng), letzte = ab(ZEIT[ZEIT.length - 1].lng);
      if (x >= letzte) return { heute: true, stufe: -1, f: (x - letzte) / (360 - letzte) };
      for (var i = 0; i < ZEIT.length - 1; i++) {
        var a = ab(ZEIT[i].lng), b = ab(ZEIT[i + 1].lng);
        if (x < b) { var t = (x - a) / (b - a); return { jahr: Math.round(ZEIT[i].jahr + t * (ZEIT[i + 1].jahr - ZEIT[i].jahr)), stufe: i, f: t }; }
      }
    }
    function jahrText(j) { return j < 1000 ? j + ' n. Chr.' : String(j); }

    /* --- Flächen mit weicher Überblendung (Schlüssel → Fläche mit Deckkraft a und Ziel z) --- */
    var FL = {}, liste = [], stilNeu = true, stufeHoehe = 0;
    /* Islamische Expansion: Radius (km) des Kreises um Mekka, in dem die Fläche des Kalifats sichtbar ist. Gerundet an
       den Eroberungen: Arabien bis 634, Syrien/Irak 636–638, Ägypten und Persien 642–651, Maghreb, Spanien und Indus bis 711–720.
       Ab 760 ganze Flächen. Die Phasen selbst (Grenzen) kommen unverändert aus data/mittelalter_reiche.json. */
    var MEKKA = [39.83, 21.42], RADIUS = [[632, 250], [634, 1400], [638, 1900], [642, 2500], [651, 3300], [661, 3500], [698, 4200], [711, 5200], [720, 5800], [760, 7000]];
    function mekkaRadius(J) {
      if (J < RADIUS[0][0] || J >= RADIUS[RADIUS.length - 1][0]) return null;
      for (var i = 0; i < RADIUS.length - 1; i++) if (J < RADIUS[i + 1][0]) return RADIUS[i][1] + (J - RADIUS[i][0]) / (RADIUS[i + 1][0] - RADIUS[i][0]) * (RADIUS[i + 1][1] - RADIUS[i][1]);
    }
    /* Fläche mit einem Kreis (Radius in km) um Mekka schneiden: mittabstandstreue Projektion um Mekka (dort ist der Kreis
       ein echter Kreis), Sutherland-Hodgman gegen ein 72-Eck, zurückrechnen. */
    var RK = Math.PI / 180;
    function hin(p) {
      var f1 = MEKKA[1] * RK, l1 = MEKKA[0] * RK, f2 = p[1] * RK, dl = p[0] * RK - l1;
      var d = Math.acos(Math.max(-1, Math.min(1, Math.sin(f1) * Math.sin(f2) + Math.cos(f1) * Math.cos(f2) * Math.cos(dl))));
      var b = Math.atan2(Math.sin(dl) * Math.cos(f2), Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl));
      return [d * Math.sin(b), d * Math.cos(b)];
    }
    function zurueck(q) {
      var d = Math.sqrt(q[0] * q[0] + q[1] * q[1]), b = Math.atan2(q[0], q[1]), f1 = MEKKA[1] * RK, l1 = MEKKA[0] * RK;
      var f2 = Math.asin(Math.sin(f1) * Math.cos(d) + Math.cos(f1) * Math.sin(d) * Math.cos(b));
      var l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(f1), Math.cos(d) - Math.sin(f1) * Math.sin(f2));
      return [Math.round(l2 / RK * 100) / 100, Math.round(f2 / RK * 100) / 100];
    }
    function kreisSchnitt(geo, km) {
      var r = km / 6371, K = [];
      for (var i = 0; i < 72; i++) { var a = i / 72 * 2 * Math.PI; K.push([r * Math.sin(a), r * Math.cos(a)]); }   // im Uhrzeigersinn
      function ring(rg) {
        var out = rg.map(hin);
        for (var k = 0; k < K.length && out.length; k++) {
          var A = K[k], B = K[(k + 1) % K.length], ein = out; out = [];
          var innen = function (P) { return (B[0] - A[0]) * (P[1] - A[1]) - (B[1] - A[1]) * (P[0] - A[0]) <= 0; };
          var schnitt = function (P, Q) {
            var x1 = P[0], y1 = P[1], x2 = Q[0], y2 = Q[1], x3 = A[0], y3 = A[1], x4 = B[0], y4 = B[1];
            var n = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4); if (!n) return P;
            var t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / n; return [x1 + t * (x2 - x1), y1 + t * (y2 - y1)];
          };
          for (var j = 0; j < ein.length; j++) {
            var P = ein[j], Q = ein[(j + 1) % ein.length];
            if (innen(Q)) { if (!innen(P)) out.push(schnitt(P, Q)); out.push(Q); }
            else if (innen(P)) out.push(schnitt(P, Q));
          }
        }
        if (out.length < 3) return null;
        out = out.map(zurueck); out.push(out[0]); return out;
      }
      var polys = geo.type === 'MultiPolygon' ? geo.coordinates : [geo.coordinates], neu = [];
      polys.forEach(function (pl) { var a = ring(pl[0]); if (a) neu.push([a]); });   // Löcher spielen hier keine Rolle
      return neu.length ? { type: 'MultiPolygon', coordinates: neu } : null;
    }
    function flaechenIm(J) {
      var out = [];
      if (J >= 1453 && KOL && NZ) {   // Kolonialreiche mit Mutterland und Staaten/Großreiche der Neuzeit
        KOL.regionen.forEach(function (f) { var p = f.properties; if (f.geometry && p.von <= J && J < p.bis) out.push(['k' + p.id, f, KOL.meta[p.reich]]); });
        NZ.staaten.forEach(function (st) {
          st.phasen.forEach(function (ph, i) {
            if (!(ph.von <= J && J < (ph.bis || 9999))) return;
            var farbe = ph.reich === 'eigen' ? farbeStaat(st.nr) : (NZ.meta[ph.reich] || KOL.meta[ph.reich] || {}).farbe;
            out.push(['n' + st.nr + '-' + i, st, farbe]);
          });
        });
        return out;
      }
      // Antike und Mittelalter zusammen: je Reich die passende Datei (vor 481 reiche.json, danach mittelalter_reiche.json),
      // Reiche, die nur in der anderen Datei stehen, kommen dazu (z. B. China nach den Han ab 220)
      var dV = D.regionen.filter(function (f) { var p = f.properties; return f.geometry && p.von <= J && J < p.bis; });
      var mV = MA ? MA.regionen.filter(function (f) { var p = f.properties; return f.geometry && p.von <= J && J < p.bis; }) : [];
      var vorn = J < 481 ? dV : mV, rest = J < 481 ? mV : dV, hat = {};
      vorn.forEach(function (f) { hat[f.properties.reich] = 1; });
      var alle = vorn.concat(rest.filter(function (f) { return !hat[f.properties.reich]; })), ausAntike = new Set(dV);
      alle.forEach(function (f) {
          var p = f.properties, ausD = ausAntike.has(f), meta = (ausD ? D.meta[p.reich] : MA.meta[p.reich]) || D.meta[p.reich] || (MA && MA.meta[p.reich]);
          if (ausD) { out.push(['d' + p.id, f, meta]); return; }
          var p = f.properties; if (!f.geometry || !(p.von <= J && J < p.bis)) return;
          var r = p.reich === 'kalifat' ? mekkaRadius(J) : null;
          if (r === null) { out.push(['m' + p.id, f, meta]); return; }
          // Islamische Expansion: Phase des Kalifats, beschnitten mit einem von Mekka aus wachsenden Kreis (alle 4 Jahre neu)
          var schritt = Math.floor(J / 4), g = kreisSchnitt(f.geometry, mekkaRadius(schritt * 4 + 2));
          if (g) out.push(['mk' + p.id + '-' + schritt, { geometry: g, properties: p }, meta, false, true]);   // sofort wechseln
      });
      return out;
    }
    function ziele(eintraege, deck) {   // eintraege: [schluessel, feature, meta|farbe]; alle übrigen ausblenden
      var neu = false, da = {};
      eintraege.forEach(function (e) {
        da[e[0]] = 1;
        var x = FL[e[0]];
        if (!x) {
          // eigene Höhe je Fläche, neuere über älteren: Beim Überblenden liegen alte und neue Fläche sonst exakt
          // übereinander, und die Grafikkarte wechselt beim Drehen ständig, welche vorne ist (Flackern, Streifen)
          stufeHoehe = (stufeHoehe + 1) % 24;
          x = FL[e[0]] = { geometry: e[1].geometry, properties: e[1].properties, a: e[4] ? 1 : 0, sofort: !!e[4], neon: !!e[3], hoch: (e[3] ? 0.003 : 0.006) + stufeHoehe * 0.00045 };
          neu = true;
        }
        x.farbe = typeof e[2] === 'string' ? e[2] : (e[2] && e[2].farbe) || '#8899aa';
        x.z = typeof deck === 'function' ? deck(e) : deck;
      });
      Object.keys(FL).forEach(function (k) { if (!da[k]) FL[k].z = 0; });
      if (neu) { liste = Object.keys(FL).map(function (k) { return FL[k]; }); g.polygonsData(liste); stilNeu = true; }
    }
    var letzteBlende = 0, letzteFarbe = 0, puls = 0;
    function blenden(jetzt) {
      var dt = Math.min(200, jetzt - (letzteBlende || jetzt)); letzteBlende = jetzt; puls = jetzt / 1000;
      var bewegt = false, weg = false;
      liste.forEach(function (x) {
        if (x.a === x.z) return;
        if (x.sofort) { x.a = x.z; bewegt = true; if (x.a === 0) weg = true; return; }   // Expansionsstufen: ohne Überblendung
        // schnell ein (0,3 s), langsamer aus (0,8 s): kurzlebige Flächen (z. B. Phasen des Kalifats) gehen ineinander über
        x.a = x.a < x.z ? Math.min(x.z, x.a + dt / 300) : Math.max(x.z, x.a - dt / 800); bewegt = true;
        if (x.a === 0 && x.z === 0) weg = true;
      });
      if (weg) {
        Object.keys(FL).forEach(function (k) { if (FL[k].a === 0 && FL[k].z === 0) delete FL[k]; });
        liste = Object.keys(FL).map(function (k) { return FL[k]; }); g.polygonsData(liste);
      }
      var neon = liste.some(function (x) { return x.neon && x.a > 0; });
      if (bewegt || stilNeu || neon) {   // Neon pulsiert ständig; Farben höchstens etwa 15-mal je Sekunde neu
        if (!stilNeu && jetzt - letzteFarbe < 66) return;
        stilNeu = false; letzteFarbe = jetzt;
        g.polygonCapColor(function (x) {
          if (x.neon) { var h = (x.hue + puls * 25) % 360; return 'hsla(' + h.toFixed(0) + ',95%,58%,' + (0.16 * x.a).toFixed(3) + ')'; }
          return rgba(x.farbe, 0.74 * x.a);
        }).polygonStrokeColor(function (x) {
          if (x.neon) { var h = (x.hue + puls * 25) % 360, l = 62 + 10 * Math.sin(puls * 2.4 + x.hue); return 'hsla(' + h.toFixed(0) + ',100%,' + l.toFixed(0) + '%,' + (0.95 * x.a).toFixed(3) + ')'; }
          return 'rgba(30,10,5,' + (0.4 * x.a).toFixed(3) + ')';
        }).polygonSideColor(function () { return 'rgba(0,0,0,0)'; });   // keine Seitenwände: die gestaffelten Höhen bleiben unsichtbar
      }
    }
    g.polygonGeoJsonGeometry(function (f) { return f.geometry; }).polygonAltitude(function (x) { return x.hoch; })
      .polygonsTransitionDuration(0);   // nicht aus der Kugel wachsen lassen (schneidet durch andere Flächen); überblendet wird über die Deckkraft

    /* --- Linien: Handelswege der Antike, Seekabel heute --- */
    var linienArt = '';
    function wanderungenIm(J) {   // Wege der Völkerwanderung (data/reiche.json), sichtbar von Beginn bis 30 Jahre nach dem Ende
      return (D.wanderungen || []).filter(function (w) { return J >= 300 && w.von <= J && J <= w.bis + 30; });
    }
    function linien(art, liste) {
      if (art === linienArt) return; linienArt = art;
      if (art === 'handel') { pfade(handelswege(H)); return; }
      if (art.indexOf('wanderung') === 0) {
        var out = [];
        liste.forEach(function (w, i) {
          out.push({ pts: w.pfad, c: rgba(w.farbe || '#e8c27a', 0.95), w: 3.2, dash: [1, 0], t: 0 });
          out.push({ pts: w.pfad, c: 'rgba(255,250,235,1)', w: 2.0, dash: [0.07, 0.05], t: 2200 + (i % 3) * 300 });   // fließt in Zugrichtung
        });
        pfade(out); return;
      }
      if (art !== 'kabel') { pfade([]); return; }
      var farben = {}; (KABEL.legende || []).forEach(function (t) { farben[t.id] = t.farbe; });
      var out = [];
      KABEL.linien.forEach(function (l) {
        if (l.bis < KABEL.datierung.bis) return;   // nur heute bestehende Kabel
        var f = farben[l.typ] || '#c48cff', lang = l.km >= 400;
        l.teile.forEach(function (t) {
          out.push({ pts: t, c: l.jahr_unbekannt ? 'rgba(170,185,205,0.5)' : rgba(f, l.ende_offen && l.typ !== 'fiber' ? 0.45 : 0.9), w: lang ? 1.4 : 0.8, dash: [1, 0], t: 0 });
          if (lang && !l.jahr_unbekannt) out.push({ pts: t, c: 'rgba(255,255,255,0.9)', w: 1.0, dash: [0.03, 0.12], t: 5200 + (t.length % 7) * 500 });
        });
      });
      pfade(out);
    }

    /* --- Verkehr heute: Flugzeuge, Schiffe, Raketen, Satelliten (Symbole, schematisch) --- */
    var R = Math.PI / 180;
    function gk(a, b, t) {   // Punkt auf dem Großkreis von a nach b ([lng, lat]) bei t
      var l1 = a[0] * R, p1 = a[1] * R, l2 = b[0] * R, p2 = b[1] * R;
      var d = 2 * Math.asin(Math.sqrt(Math.pow(Math.sin((p2 - p1) / 2), 2) + Math.cos(p1) * Math.cos(p2) * Math.pow(Math.sin((l2 - l1) / 2), 2)));
      if (d < 1e-9) return a;
      var A = Math.sin((1 - t) * d) / Math.sin(d), B = Math.sin(t * d) / Math.sin(d);
      var x = A * Math.cos(p1) * Math.cos(l1) + B * Math.cos(p2) * Math.cos(l2), y = A * Math.cos(p1) * Math.sin(l1) + B * Math.cos(p2) * Math.sin(l2), z = A * Math.sin(p1) + B * Math.sin(p2);
      return [Math.atan2(y, x) / R, Math.atan2(z, Math.sqrt(x * x + y * y)) / R];
    }
    function zugPunkt(weg, t) {   // Punkt auf einem Weg aus mehreren Stationen (gleichmäßig nach Abschnitten)
      var n = weg.length - 1, s = Math.max(0, Math.min(n - 1e-6, t * n)), i = Math.floor(s);
      return gk(weg[i], weg[i + 1], s - i);
    }
    var FLUG = [[[8.57, 50.03], [-73.78, 40.64]], [[-0.45, 51.47], [103.99, 1.36]], [[55.36, 25.25], [151.18, -33.94]], [[-118.41, 33.94], [139.78, 35.55]],
      [[-46.47, -23.43], [-9.13, 38.77]], [[28.24, -26.14], [51.61, 25.27]], [[116.6, 40.08], [-122.38, 37.62]], [[2.55, 49.01], [-43.25, -22.81]],
      [[-79.63, 43.68], [-0.45, 51.47]], [[77.1, 28.56], [8.57, 50.03]]];
    var SEE = [   // Schifffahrtswege (Stationen im Meer), schematisch
      { typ: 'fracht', weg: [[121.9, 30.6], [117, 18], [104.3, 1.2], [95.5, 6.2], [80.5, 5.5], [60, 12.5], [43.4, 12.6], [38.5, 20], [32.6, 29.6], [28, 34], [15, 37], [-5.6, 35.95], [-10, 40], [-6, 47.5], [4, 51.9]] },
      { typ: 'fracht', weg: [[121.9, 30.6], [150, 38], [-160, 45], [-118.3, 33.7]] },
      { typ: 'fracht', weg: [[-74, 40.5], [-75, 33], [-79.9, 9.4], [-82, 5], [-110, 15], [-118.3, 33.7]] },
      { typ: 'fracht', weg: [[4, 51.9], [-5.5, 49], [-30, 40], [-74, 40.5]] },
      { typ: 'faehre', weg: [[1.33, 51.1], [1.85, 50.97]] }, { typ: 'faehre', weg: [[10.2, 54.4], [10.7, 59.85]] },
      { typ: 'faehre', weg: [[24.96, 60.16], [24.75, 59.45]] }, { typ: 'faehre', weg: [[139.7, 35.4], [129.4, 34.0]] }, { typ: 'faehre', weg: [[-123.1, 49.2], [-123.4, 48.4]] }];
    var STARTPLATZ = [[-80.6, 28.5], [63.3, 45.9], [-52.8, 5.2], [100.3, 40.96], [130.97, 30.4]];
    var SAT = [0, 1, 2, 3, 4, 5].map(function (i) { return { inkl: [51.6, 97, 55, 63, 28, 86][i], knoten: i * 61, phase: i * 0.37, dauer: [24, 31, 27, 35, 22, 29][i], hoehe: 0.16 + 0.03 * (i % 3) }; });
    var VERKEHR = [];
    var FLUGZEUG = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M22 12c0-.8-.7-1.4-1.5-1.4H15L9.6 2H7.4l2.7 8.6H5.2L3.4 8H1.8l1.3 4-1.3 4h1.6l1.8-2.6h4.9L7.4 22h2.2l5.4-8.6h5.5c.8 0 1.5-.6 1.5-1.4z"/></svg>';
    function symbol(art) {
      // äußeres Element: Position setzt globe.gl (über transform); inneres: Drehung und Größe
      var e = document.createElement('div'), i = document.createElement('div'); e.className = 'zr-pos'; i.className = 'zr-obj zr-' + art;
      if (art === 'flug') i.innerHTML = FLUGZEUG; else i.textContent = { fracht: '🚢', faehre: '⛴️', rakete: '🚀', sat: '🛰️' }[art];
      e.appendChild(i); e.__innen = i;
      return e;
    }
    FLUG.forEach(function (f, i) { VERKEHR.push({ art: 'flug', a: f[0], b: f[1], dauer: 9 + (i % 4) * 1.5, phase: i * 0.13, el: symbol('flug') }); });
    SEE.forEach(function (s, i) { VERKEHR.push({ art: s.typ, weg: s.weg, dauer: s.typ === 'faehre' ? 6 : 38 + i * 4, phase: i * 0.21, el: symbol(s.typ), hin: true }); });
    SAT.forEach(function (s) { VERKEHR.push(Object.assign({ art: 'sat', el: symbol('sat') }, s)); });
    var RAKETE = { art: 'rakete', el: symbol('rakete'), t0: -1, ort: null };
    function verkehrStellen(sek, pov) {
      var out = [];
      VERKEHR.forEach(function (v) {
        var p, alt = 0.005, groesse = 1, nach;
        if (v.art === 'flug') {
          var t = ((sek / v.dauer + v.phase) % 1); p = gk(v.a, v.b, t); nach = gk(v.a, v.b, Math.min(1, t + 0.01));
          var h = Math.sin(Math.PI * t); alt = 0.01 + 0.09 * h; groesse = 0.55 + 0.75 * h;   // steigen und sinken: größer und kleiner
        } else if (v.art === 'sat') {
          var w = (sek / v.dauer + v.phase) * 2 * Math.PI, i = v.inkl * R;
          var lat = Math.asin(Math.sin(i) * Math.sin(w)) / R, lng = (v.knoten + Math.atan2(Math.cos(i) * Math.sin(w), Math.cos(w)) / R + 540) % 360 - 180;
          p = [lng, lat]; alt = v.hoehe; groesse = 0.9;
        } else {
          var u = (sek / v.dauer + v.phase) % 2, hin = u < 1, s = hin ? u : 2 - u;   // hin und zurück
          var weg = v.weg; p = zugPunkt(weg, s); nach = zugPunkt(weg, Math.min(1, s + (hin ? 0.005 : -0.005)));
          alt = 0.004; groesse = v.art === 'faehre' ? 0.7 : 0.85;
        }
        v.lng = p[0]; v.lat = p[1]; v.alt = alt; v.groesse = groesse; v.nach = nach;
        out.push(v);
      });
      // Raketenstart: alle paar Sekunden an einem Startplatz, der gerade zu sehen ist
      if (RAKETE.t0 < 0 || sek - RAKETE.t0 > 7) {
        var sicht = STARTPLATZ.filter(function (s) { return Math.abs(((s[0] - pov.lng + 540) % 360) - 180) < 55; });
        if (sicht.length) { RAKETE.ort = sicht[Math.floor(sek) % sicht.length]; RAKETE.t0 = sek; }
      }
      if (RAKETE.ort && sek - RAKETE.t0 < 4.5) {
        var r = (sek - RAKETE.t0) / 4.5;
        RAKETE.lng = RAKETE.ort[0] + 6 * r * r; RAKETE.lat = RAKETE.ort[1] + 2 * r * r; RAKETE.alt = 0.01 + 0.5 * r * r;
        RAKETE.groesse = 1.1 - 0.6 * r; RAKETE.nach = null; RAKETE.el.__innen.style.opacity = r > 0.8 ? (1 - r) * 5 : 1;
        out.push(RAKETE);
      }
      return out;
    }
    function verkehrDrehen(list) {   // Flugzeuge und Raketen zeigen in Flugrichtung (Bildschirmwinkel)
      list.forEach(function (v) {
        var dreh = 0;
        if (v.nach && v.art === 'flug') {
          var a = g.getScreenCoords(v.lat, v.lng, v.alt), b = g.getScreenCoords(v.nach[1], v.nach[0], v.alt);
          dreh = Math.atan2(b.y - a.y, b.x - a.x) / R;   // Flugzeug-Symbol zeigt nach rechts
        }
        v.el.__innen.style.transform = 'translate(-50%,-50%) rotate(' + dreh.toFixed(0) + 'deg) scale(' + v.groesse.toFixed(2) + ')';
      });
    }
    g.htmlLat('lat').htmlLng('lng').htmlAltitude('alt').htmlElement(function (v) { return v.el; }).htmlTransitionDuration(0);
    if (g.htmlElementVisibilityModifier) g.htmlElementVisibilityModifier(function (el, sichtbar) { el.style.visibility = sichtbar ? '' : 'hidden'; });

    /* --- Takt: Zeit aus der Drehung, Flächen, Linien, Verkehr --- */
    var stufe = -1, jahr = null, heute = null, start = null, gedreht = false, richtung = 1, letzteHtml = 0;
    function anzeigen(z) {
      var text = z.heute ? 'Heute – Staaten, Seekabel und Verkehr' : jahrText(z.jahr) + ' – ' + ZEIT[z.stufe].begriff;
      if (zeile.textContent !== text) zeile.textContent = text;
      var nr = z.heute ? STUFEN.length - 1 : stufeNr(z.stufe);
      if (nr !== stufe) {
        stufe = nr;
        [].forEach.call(punkte.children, function (u, k) { u.className = k === nr ? 'an' : ''; });
        band.classList.remove('neu'); void band.offsetWidth; band.classList.add('neu');
        bQuelle.textContent = z.heute ? QUELLE_HEUTE : ''; bQuelle.hidden = !z.heute;
      }
      fort.style.width = (z.f * 100).toFixed(1) + '%';
    }
    function zustand(z) {
      if (z.heute) {
        if (heute !== true && STAATEN && KABEL) {
          heute = true; jahr = null;
          ziele(STAATEN.features.map(function (f, k) { return ['s' + k, f, '#ffffff', true]; }), 1);
          STAATEN.features.forEach(function (f, k) { if (FL['s' + k]) FL['s' + k].hue = (k * 137.508) % 360; });   // gleiche Farbe wie die Staaten der Neuzeit
          linien('kabel'); g.atmosphereColor('#b46bff');
        }
        return;
      }
      if (z.jahr !== jahr) {
        heute = false; jahr = z.jahr;
        ziele(flaechenIm(z.jahr), 1);
        var wl = wanderungenIm(z.jahr);
        if (z.jahr < 300) linien('handel');
        else if (wl.length) linien('wanderung:' + wl.map(function (w) { return D.wanderungen.indexOf(w); }).join(','), wl);
        else linien('');
        g.atmosphereColor('#6fb1ff'); g.htmlElementsData([]);
      }
    }
    function takt(jetzt) {
      requestAnimationFrame(takt);
      var lng = g.pointOfView().lng;
      if (!gedreht && !ruhig) {   // Drehrichtung prüfen: Die Zeit soll vorwärts laufen (nach Westen drehen)
        if (start === null) start = lng;
        var d = ((lng - start + 540) % 360) - 180;
        if (Math.abs(d) > 1.5) { gedreht = true; richtung = d > 0 ? -1 : 1; }
      }
      var z = zeitBei(lng);
      if (gedreht && !ruhig) c.autoRotateSpeed = richtung * DREHUNG * (z.heute ? 1 : (ZEIT[z.stufe].tempo || 1));   // dichte Zeiten langsamer
      if (!bereit(z) && (z.heute || z.jahr >= 481)) return;
      anzeigen(z); zustand(z); blenden(jetzt);
      if (heute && !ruhig && jetzt - letzteHtml > 33) {   // Verkehr mit etwa 30 Bildern/s
        letzteHtml = jetzt;
        var l = verkehrStellen(jetzt / 1000, g.pointOfView()); verkehrDrehen(l); g.htmlElementsData(l);
      }
    }
    if (ruhig) {   // „Bewegung reduzieren“: keine Drehung; der Blick springt alle 6 s zum nächsten Stützpunkt
      var k = 0;
      var weiter = function () {
        var ziel = k < ZEIT.length - 1 ? ZEIT[k].lng : -120; k = (k + 1) % ZEIT.length;
        g.pointOfView({ lat: 30, lng: ziel, altitude: 2.25 }, 0); setTimeout(weiter, 6000);
      };
      Promise.all([basis, lade('ma'), lade('nz'), lade('heute')]).then(function () { weiter(); requestAnimationFrame(takt); }).catch(function (e) { console.warn(e); });
      return;
    }
    c.autoRotateSpeed = DREHUNG;
    g.pointOfView({ lat: 30, lng: ZEIT[0].lng - 1, altitude: 2.25 }, 0);
    basis.then(function () { requestAnimationFrame(takt); }).catch(function (e) { console.warn(e); });
  }

  window.__landingGlobus = { globus: g, steuerung: c };   // für Tests (tests/, Bildschirmfotos)
  if (DARSTELLUNG === 'klassisch') klassisch(); else zeitreise();
  setTimeout(function () { box.classList.add('da'); }, 150);
})();
