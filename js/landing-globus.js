/* ChronoGlobe · Landingpage: lebender Globus im Kopfbereich (rein dekorativ).
   Zwei Darstellungen, umschaltbar über DARSTELLUNG (unten) oder zum Ausprobieren über die Adresse:
     index.html?globus=zeitreise   – Zeitreise: Rom und Han 117 n. Chr. → Teilung und Zerfall Roms (395, 476) →
                                      Mittelalter angedeutet (800, um 1200) → heutige Staaten mit den Seekabeln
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
  var c = g.controls();
  c.enableZoom = false; c.enablePan = false; c.autoRotate = !ruhig; c.autoRotateSpeed = 0.55;
  g.pointOfView({ lat: 30, lng: 60, altitude: 2.25 }, 0);
  box.dataset.darstellung = DARSTELLUNG;

  /* Linien: Grundstrich und darüber fließende Lichtpunkte */
  function pfade(daten) {
    g.pathsData(daten).pathPoints('pts').pathPointLat(function (p) { return p[1]; }).pathPointLng(function (p) { return p[0]; })
      .pathPointAlt(0.008).pathColor('c').pathStroke('w')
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

  /* ---------- Zeitreise ---------- */
  var BILDER = [
    { jahr: 117, titel: '117 n. Chr.', text: 'Rom und Han auf dem Höhepunkt, verbunden über Seidenstraße und Indischen Ozean', blick: { lat: 30, lng: 60, altitude: 2.25 }, dauer: 7000, wege: true },
    { jahr: 395, titel: '395', text: 'Das Römische Reich wird in West und Ost geteilt', blick: { lat: 42, lng: 14, altitude: 1.95 }, dauer: 5200, rom: true },
    { jahr: 476, titel: '476', text: 'Das Weströmische Reich zerfällt, germanische Königreiche entstehen', blick: { lat: 44, lng: 8, altitude: 1.9 }, dauer: 5800, rom: true },
    { jahr: 800, titel: '800', text: 'Mittelalter: Frankenreich, Byzanz und das Kalifat', blick: { lat: 42, lng: 18, altitude: 2.0 }, dauer: 5400, ma: true },
    { jahr: 1200, titel: 'um 1200', text: 'Heiliges Römisches Reich, Frankreich, England, Byzanz – Europa formt sich neu', blick: { lat: 45, lng: 20, altitude: 2.05 }, dauer: 5400, ma: true },
    { jahr: 'heute', titel: 'Heute', text: 'Rund 200 Staaten – verbunden durch Seekabel für Telefon und Internet', blick: { lat: 38, lng: -25, altitude: 2.3 }, dauer: 10000, heute: true,
      quelle: 'Staaten: Natural Earth · Seekabel: © OpenStreetMap-Mitwirkende (ODbL) und eigene Zusammenstellung' }
  ];
  /* Zeitschritt nach Drehung: Jedes Bild gehört zu einem Abschnitt der Umdrehung (Längengrad der Blickmitte).
     Der Globus dreht nach Westen (Längengrad nimmt ab); beim Überschreiten einer Grenze wechselt das Bild – auch,
     wenn man den Globus selbst dreht. Gewichtet: Die fünf historischen Bilder liegen auf der Eurasien-Seite (je 34°),
     „Heute“ bekommt den Rest der Umdrehung (Atlantik, Amerika, Pazifik). Grenzen = östlicher Rand jedes Abschnitts. */
  var OSTRAND = 110, BREITE = [34, 34, 34, 34, 34];   // Abschnitte 117, 395, 476, 800, um 1200; der Rest ist „Heute“
  var DREHUNG = 0.85;                                  // OrbitControls.autoRotateSpeed; eine Umdrehung ≈ 70 s
  function zeitreise() {
    var band = document.createElement('div'); band.className = 'zeitreise-band'; band.setAttribute('aria-hidden', 'true');
    var bJahr = document.createElement('b'), bText = document.createElement('span'), punkte = document.createElement('i'), bQuelle = document.createElement('small');
    BILDER.forEach(function () { punkte.appendChild(document.createElement('u')); });
    band.appendChild(bJahr); band.appendChild(bText); band.appendChild(bQuelle); band.appendChild(punkte);
    (box.parentNode || document.body).appendChild(band);

    var D = null, H = null, MA = null, STAATEN = null, KABEL = null;
    var basis = Promise.all([json('data/reiche.json'), json('data/handel.json')]).then(function (x) { D = x[0]; H = x[1]; });
    var spaeter = null;   // Mittelalter, Staaten und Kabel erst nach dem ersten Bild laden
    function nachladen() {
      if (!spaeter) spaeter = Promise.all([json('data/mittelalter_reiche.json'), json('data/staaten_heute.json'), json('data/netze/kabel.json')])
        .then(function (x) { MA = x[0]; STAATEN = x[1]; KABEL = x[2]; });
      return spaeter;
    }
    function rgba(hex, a) {
      var n = parseInt((hex || '#888888').slice(1), 16);
      return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
    }
    function reicheIm(J) {
      var quellen = J >= 481 && MA ? [MA] : [D];
      if (J >= 481 && MA) quellen.push({ regionen: D.regionen.filter(function (f) { return !MA.meta[f.properties.reich]; }), meta: D.meta });
      var out = [];
      quellen.forEach(function (q) {
        q.regionen.forEach(function (f) {
          var p = f.properties; if (!f.geometry || !(p.von <= J && J < p.bis)) return;
          var m = q.meta[p.reich] || D.meta[p.reich] || {};
          out.push({ geometry: f.geometry, properties: p, __farbe: m.farbe, __rom: p.reich === 'rom' });
        });
      });
      return out;
    }
    var nr = -1, uhr = 0;
    function zeige(i) {
      var b = BILDER[i]; nr = i;
      bJahr.textContent = b.titel; bText.textContent = b.text; bQuelle.textContent = b.quelle || ''; bQuelle.hidden = !b.quelle;
      [].forEach.call(punkte.children, function (u, k) { u.className = k === i ? 'an' : ''; });
      band.classList.remove('neu'); void band.offsetWidth; band.classList.add('neu');
      if (ruhig) g.pointOfView(b.blick, 0);   // ohne Drehung: Blick springt auf das Bild
      if (b.heute) {
        var hue = 0;
        var staaten = STAATEN.features.map(function (f, k) { hue = (k * 137.508) % 360; return { geometry: f.geometry, properties: f.properties, __farbe: 'hsla(' + hue.toFixed(0) + ',55%,62%,0.34)' }; });
        flaechenStil(function (f) { return f.__farbe; });
        g.polygonStrokeColor(function () { return 'rgba(235,242,255,0.55)'; });
        g.polygonsData(staaten);
        var farben = {}; (KABEL.legende || []).forEach(function (t) { farben[t.id] = t.farbe; });
        var linien = [];
        KABEL.linien.forEach(function (l) {
          if (l.bis < KABEL.datierung.bis) return;   // nur heute bestehende Kabel
          var f = farben[l.typ] || '#c48cff', lang = l.km >= 400;
          l.teile.forEach(function (t) {
            linien.push({ pts: t, c: l.jahr_unbekannt ? 'rgba(170,185,205,0.55)' : rgba(f, l.ende_offen && l.typ !== 'fiber' ? 0.45 : 0.95), w: lang ? 1.6 : 0.9, dash: [1, 0], t: 0 });
            if (lang && !l.jahr_unbekannt) linien.push({ pts: t, c: 'rgba(255,255,255,0.9)', w: 1.1, dash: [0.03, 0.12], t: 5200 + (t.length % 7) * 500 });
          });
        });
        pfade(linien);
        return;
      }
      var flaechen = reicheIm(b.jahr);
      flaechen.forEach(function (f) {
        var hervor = (b.rom && f.__rom) || (b.jahr === 117 && (f.properties.reich === 'rom' || f.properties.reich === 'han'));
        f.__cap = rgba(f.__farbe, hervor ? 0.7 : (b.rom ? 0.42 : 0.5));
        f.__hoch = hervor ? 0.012 : 0.006;
      });
      flaechenStil(function (f) { return f.__cap; });
      g.polygonsData(flaechen);
      pfade(b.wege ? handelswege(H) : []);
    }
    /* Bild und Fortschritt (0–1) im Abschnitt zum Längengrad der Blickmitte */
    function abschnitt(lng) {
      var ab = (OSTRAND - lng + 720) % 360;   // Grad westlich des Ostrands
      for (var i = 0; i < BREITE.length; i++) { if (ab < BREITE[i]) return { i: i, f: ab / BREITE[i] }; ab -= BREITE[i]; }
      return { i: BILDER.length - 1, f: ab / (360 - BREITE.reduce(function (s, x) { return s + x; }, 0)) };
    }
    var ziel = -1;
    function wechsel(i) {
      ziel = i;
      (i === 0 ? basis : nachladen()).then(function () { if (ziel === i && nr !== i) zeige(i); }).catch(function (e) { console.warn(e); });
    }
    /* Drehrichtung: Das Bild soll vorwärts laufen, also nach Westen drehen. Die Richtung von autoRotate hängt von
       der Kamera ab; nach dem ersten Stück Drehung wird sie geprüft und bei Bedarf umgekehrt. */
    var letzte = null, start = null, gedreht = false, fort = document.createElement('em');
    band.appendChild(fort);
    function takt() {
      requestAnimationFrame(takt);
      var lng = g.pointOfView().lng;
      if (!gedreht && !ruhig) {
        if (start === null) start = lng;
        var d = ((lng - start + 540) % 360) - 180;
        if (Math.abs(d) > 1.5) { gedreht = true; if (d > 0) c.autoRotateSpeed = -c.autoRotateSpeed; }
      }
      if (letzte !== null && Math.abs(lng - letzte) < 0.05) return;   // kaum bewegt: nichts zu tun
      letzte = lng;
      var a = abschnitt(lng);
      fort.style.width = (a.f * 100).toFixed(1) + '%';
      if (a.i !== ziel) wechsel(a.i);
    }
    if (ruhig) {   // „Bewegung reduzieren“: keine Drehung, Bilder wechseln langsam nach Zeit
      var weiter = function () { var i = (nr + 1) % BILDER.length; wechsel(i); uhr = setTimeout(weiter, BILDER[i].dauer + 3000); };
      basis.then(function () { weiter(); nachladen(); }).catch(function (e) { console.warn(e); });
      return;
    }
    c.autoRotateSpeed = DREHUNG;
    g.pointOfView({ lat: 30, lng: OSTRAND - 3, altitude: 2.25 }, 0);   // Start im ersten Abschnitt (117 n. Chr.)
    basis.then(function () { nachladen(); takt(); }).catch(function (e) { console.warn(e); });
  }

  if (DARSTELLUNG === 'klassisch') klassisch(); else zeitreise();
  setTimeout(function () { box.classList.add('da'); }, 150);
})();
