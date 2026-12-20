/* ChronoGlobe: Wissensgraph-Pipeline – Einträge aus Wikidata und FactGrid zeitlich und räumlich einordnen.
   Reine Logik ohne Oberfläche. Genutzt von ort-und-zeit.html (js/wissensgraph-seite.js, live im Browser),
   tools/wissensgraph.js (Kommandozeile, lokale Kopie) und tests/wissensgraph.test.js. Anleitung: docs/WISSENSGRAPH.md.

   Ablauf
     1. Konfiguration (Zeit, Raum, Kategorien, Quellen)  → konfigNormal / konfigPruefen
     2. je Quelle, Kategorie und Zweig eine SPARQL-Abfrage → auftraege
     3. Antworten (SPARQL-JSON) in einheitliche Datensätze → auswerten
     4. genau filtern, doppelte zusammenführen, einordnen  → zusammenfuehren (Epoche, Datierungsgenauigkeit, Lage)
     5. Themenebene chronoglobe-ebene/1 und Bericht       → ebeneBauen
     ausfuehren() verbindet alles; das Holen der Antworten wird hereingereicht (fetch im Browser bzw. in Node).

   Konfiguration (Format chronoglobe-wissensgraph/1):
     { format, id?, name?, farbe?,
       zeit:  { von, bis },                                    // Jahre, v. Chr. negativ (wie überall in ChronoGlobe)
       raum:  { art: 'rechteck', box: [west, sued, ost, nord] }
            | { art: 'kreis', zentrum: [lng, lat], radius_km }
            | { art: 'flaeche', name, geometrie: GeoJSON-Polygon/MultiPolygon, box?, wikidata?, osm? }   // Umriss, z. B. aus der Ortssuche
            | { art: 'welt' },
       kategorien: ['schlachten', 'kriege', …], quellen: ['wikidata', 'factgrid'],
       sprache: 'de', hoechstens: 300,                         // je Quelle und Kategorie
       ueber_ort: true,                                        // Ereignisse ohne eigene Koordinate über ihren Ort (P276)
       nur_mit_artikel: false,                                 // nur Objekte mit Wikipedia-Artikel
       strategie: 'auto' | 'raum' | 'klasse' }

   Jahreszahlen: Die Abfragedienste liefern Daten nach XSD 1.1 (astronomische Zählung: 1 v. Chr. = 0, 44 v. Chr. = -43).
   ChronoGlobe zählt historisch (44 v. Chr. = -44, kein Jahr 0). Umrechnung in astro() und histJahr(). */
(function (wurzel) {
  'use strict';

  var FORMAT = 'chronoglobe-wissensgraph/1';

  /* ---------- Kategorien ----------
     wikidata: Klassen (Instanz von P31 oder einer Unterklasse P279*). factgrid: Muster für die Bezeichnung des Typs (P2),
     weil FactGrid eigene Klassen hat. ereignis: Zeitpunkt bzw. Zeitspanne, ohne Ende gilt nur das Anfangsjahr.
     dauerhaft: Bauwerke – ohne Abriss- oder Enddatum bleiben sie bis heute sichtbar. */
  var KATEGORIEN = {
    schlachten: { name: 'Schlachten und Belagerungen', einzahl: 'Schlacht', farbe: '#d0573c', ereignis: true, standard: true,
      wikidata: ['Q178561', 'Q188055'],                     // Schlacht, Belagerung
      factgrid: 'schlacht|battle|belagerung|siege|gefecht|seeschlacht' },
    kriege: { name: 'Kriege', einzahl: 'Krieg', farbe: '#a33a5b', ereignis: true, standard: true,
      wikidata: ['Q198'],                                   // Krieg
      factgrid: 'krieg|\\bwar\\b|feldzug|campaign|fehde' },
    ereignisse: { name: 'Historische Ereignisse', einzahl: 'Ereignis', farbe: '#e0913a', ereignis: true, standard: true,
      wikidata: ['Q124734', 'Q10931', 'Q3199915', 'Q13418847', 'Q131569'],   // Aufstand, Revolution, Massaker, historisches Ereignis, Vertrag
      factgrid: 'aufstand|revolte|rebellion|revolution|massaker|massacre|pogrom|vertrag|treaty|frieden|reichstag|konzil|council|synode|krönung|coronation|hinrichtung|ereignis|\\bevent\\b' },
    denkmaeler: { name: 'Denkmäler', einzahl: 'Denkmal', farbe: '#b9a2e8', ereignis: false, dauerhaft: true, standard: true,
      wikidata: ['Q4989906', 'Q5003624'],                   // Monument, Gedenkstätte (darunter Kriegerdenkmal)
      factgrid: 'denkmal|monument|memorial|gedenk|ehrenmal|standbild|statue' },
    bauwerke: { name: 'Historische Bauwerke', einzahl: 'Bauwerk', farbe: '#7fb0d8', ereignis: false, dauerhaft: true, standard: true,
      wikidata: ['Q23413', 'Q16560', 'Q16970', 'Q44613', 'Q32815', 'Q34627', 'Q44539', 'Q57821'],
      //          Burg,    Palast,   Kirchengebäude, Kloster, Moschee, Synagoge, Tempel, Befestigungsanlage
      factgrid: 'burg|castle|schloss|palast|palace|kirche|church|kathedrale|cathedral|\\bdom\\b|kloster|monastery|abtei|abbey|stift|tempel|temple|moschee|mosque|synagoge|synagogue|festung|fortress|stadtmauer|turm|tower' },
    fundstaetten: { name: 'Archäologische Fundstätten', einzahl: 'Fundstätte', farbe: '#ffd166', ereignis: false, dauerhaft: true, standard: false,
      wikidata: ['Q839954'],                                // archäologische Stätte
      factgrid: 'fundstelle|fundstätte|archäolog|archaeolog|ausgrabung|excavation|grabhügel|barrow' },
    gebaeude: { name: 'Gebäude (alle)', einzahl: 'Gebäude', farbe: '#9aa7b4', ereignis: false, dauerhaft: true, standard: false,
      wikidata: ['Q41176'],                                 // Gebäude – sehr viele Treffer, nur für kleine Räume
      factgrid: 'gebäude|building|\\bhaus\\b|house|rathaus|town hall|hof\\b' }
  };
  var REIHENFOLGE = ['schlachten', 'kriege', 'ereignisse', 'denkmaeler', 'bauwerke', 'fundstaetten', 'gebaeude'];

  /* ---------- Quellen ---------- */
  var QUELLEN = {
    wikidata: {
      name: 'Wikidata', kurz: 'wd', lizenz: 'CC0',
      endpunkt: 'https://query.wikidata.org/sparql', oberflaeche: 'https://query.wikidata.org/#',
      entity: 'http://www.wikidata.org/entity/', seite: 'https://www.wikidata.org/wiki/',
      prefixe: ['wd: <http://www.wikidata.org/entity/>', 'wdt: <http://www.wikidata.org/prop/direct/>', 'p: <http://www.wikidata.org/prop/>',
        'psv: <http://www.wikidata.org/prop/statement/value/>', 'wikibase: <http://wikiba.se/ontology#>', 'bd: <http://www.bigdata.com/rdf#>',
        'schema: <http://schema.org/>', 'rdfs: <http://www.w3.org/2000/01/rdf-schema#>', 'geo: <http://www.opengis.net/ont/geosparql#>',
        'geof: <http://www.opengis.net/def/function/geosparql/>', 'xsd: <http://www.w3.org/2001/XMLSchema#>', 'hint: <http://www.bigdata.com/queryHints#>'],
      zitat: 'Wikidata. Freie Wissensdatenbank der Wikimedia Foundation (SPARQL-Endpunkt query.wikidata.org).'
    },
    factgrid: {
      name: 'FactGrid', kurz: 'fg', lizenz: 'CC0',
      endpunkt: 'https://database.factgrid.de/sparql', oberflaeche: 'https://database.factgrid.de/query/#',
      entity: 'https://database.factgrid.de/entity/', seite: 'https://database.factgrid.de/wiki/Item:',
      prefixe: ['wd: <https://database.factgrid.de/entity/>', 'wdt: <https://database.factgrid.de/prop/direct/>', 'p: <https://database.factgrid.de/prop/>',
        'psv: <https://database.factgrid.de/prop/statement/value/>', 'wikibase: <http://wikiba.se/ontology#>', 'bd: <http://www.bigdata.com/rdf#>',
        'schema: <http://schema.org/>', 'rdfs: <http://www.w3.org/2000/01/rdf-schema#>', 'geo: <http://www.opengis.net/ont/geosparql#>',
        'geof: <http://www.opengis.net/def/function/geosparql/>', 'xsd: <http://www.w3.org/2001/XMLSchema#>', 'hint: <http://www.bigdata.com/queryHints#>'],
      zitat: 'FactGrid. A Database for Historians (Forschungszentrum Gotha der Universität Erfurt; SPARQL-Endpunkt database.factgrid.de).'
    }
  };
  /* Wikidata-Eigenschaften für die Datierung; FactGrid: P49 Anfangsdatum, P50 Enddatum, alle übrigen Zeitangaben als „Datum“. */
  var WD_DATUM = { P585: 'zeitpunkt', P580: 'beginn', P571: 'gruendung', P1619: 'eroeffnung', P582: 'ende', P576: 'aufloesung' };
  var FG_DATUM = { P49: 'beginn', P50: 'ende' };
  var GENAU = { 11: 'taggenau', 10: 'monatsgenau', 9: 'jahrgenau', 8: 'auf das Jahrzehnt genau', 7: 'auf das Jahrhundert genau', 6: 'auf das Jahrtausend genau' };

  /* Epochen wie die Abschnitte der Zeitleiste (js/app.js, SEGS) plus Frühe Hochkulturen und Mittelalter */
  var EPOCHEN = [
    { id: 'fruehe-hochkulturen', name: 'Frühe Hochkulturen', von: -10000, bis: -301 },
    { id: 'antike', name: 'Antike', von: -300, bis: 479 },
    { id: 'mittelalter', name: 'Mittelalter', von: 480, bis: 1452 },
    { id: 'neuzeit', name: 'Frühe Neuzeit', von: 1453, bis: 1849 },
    { id: 'moderne', name: 'Moderne', von: 1850, bis: 9999 }
  ];
  var ZEIT_VORLAGEN = [
    { id: 'hochkulturen', name: 'Frühe Hochkulturen (3500–301 v. Chr.)', von: -3500, bis: -301 },
    { id: 'antike', name: 'Antike (300 v. Chr.–480 n. Chr.)', von: -300, bis: 480 },
    { id: 'mittelalter', name: 'Mittelalter (480–1453)', von: 480, bis: 1453 },
    { id: 'neuzeit', name: 'Frühe Neuzeit (1453–1850)', von: 1453, bis: 1850 },
    { id: 'dreissig', name: 'Dreißigjähriger Krieg (1618–1648)', von: 1618, bis: 1648 },
    { id: 'napoleon', name: 'Napoleonische Zeit (1792–1815)', von: 1792, bis: 1815 },
    { id: 'moderne', name: 'Moderne (1850–heute)', von: 1850, bis: 2026 }
  ];
  var RAUM_VORLAGEN = [
    { id: 'jena', name: 'Jena und Umgebung (50 km)', raum: { art: 'kreis', zentrum: [11.586, 50.927], radius_km: 50 } },
    { id: 'saale-unstrut', name: 'Naumburg und Saale-Unstrut (40 km)', raum: { art: 'kreis', zentrum: [11.81, 51.153], radius_km: 40 } },
    { id: 'thueringen', name: 'Thüringen', raum: { art: 'rechteck', box: [9.87, 50.2, 12.66, 51.65] } },
    { id: 'mitteldeutschland', name: 'Mitteldeutschland', raum: { art: 'rechteck', box: [9.5, 50.1, 15.1, 53.1] } },
    { id: 'mitteleuropa', name: 'Mitteleuropa', raum: { art: 'rechteck', box: [2, 45, 25, 56] } },
    { id: 'mittelmeer', name: 'Mittelmeerraum', raum: { art: 'rechteck', box: [-10, 29, 42, 47] } },
    { id: 'europa', name: 'Europa', raum: { art: 'rechteck', box: [-25, 34, 45, 72] } },
    { id: 'orient', name: 'Vorderer Orient', raum: { art: 'rechteck', box: [25, 12, 63, 42] } },
    { id: 'china', name: 'China', raum: { art: 'rechteck', box: [73, 18, 135, 54] } },
    { id: 'welt', name: 'ganze Welt', raum: { art: 'welt' } }
  ];

  var ID = /^[a-z0-9][a-z0-9-]{1,59}$/;
  var RAUM_GRENZE_KM2 = 30000;   // bis zu dieser Fläche zuerst räumlich suchen (wikibase:box/around), darüber über die Klassen

  /* ---------- Hilfen ---------- */
  function zahl(x) { return typeof x === 'number' && isFinite(x); }
  function ganz(x) { return zahl(x) && Math.round(x) === x; }
  function kopie(x) { return JSON.parse(JSON.stringify(x)); }
  function slug(t) {
    return String(t || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  }
  function astro(y) { return y < 0 ? y + 1 : y; }               // historisch → astronomisch (44 v. Chr. → -43)
  function histJahr(a) { return a <= 0 ? a - 1 : a; }           // astronomisch → historisch
  function jahrText(y) { return y < 0 ? (-y) + ' v. Chr.' : y + ' n. Chr.'; }
  function spanneText(von, bis) { return bis == null ? 'ab ' + jahrText(von) : von === bis ? jahrText(von) : jahrText(von) + ' bis ' + jahrText(bis); }
  function vier(a) { var s = String(Math.abs(a)); while (s.length < 4) s = '0' + s; return (a < 0 ? '-' : '') + s; }
  /* xsd:dateTime-Literal für die Grenze eines historischen Jahres. Das Jahr 0000 lehnen manche Dienste ab;
     dann eine Grenze weiter außen (die genaue Prüfung folgt in zusammenfuehren). */
  function datumLit(histY, ende) {
    var a = astro(histY);
    if (a === 0) a = ende ? 1 : -1;
    return '"' + vier(a) + (ende ? '-12-31T23:59:59Z' : '-01-01T00:00:00Z') + '"^^xsd:dateTime';
  }
  function jahrAus(lex) { var m = /^([+-]?\d{1,})-/.exec(String(lex || '').trim()); return m ? histJahr(parseInt(m[1], 10)) : null; }
  function zahlText(x) { return String(Math.round(x * 1e5) / 1e5); }
  function punktAus(wkt) {   // "Point(11.5 50.9)", ggf. mit Globus-IRI davor (dann nicht die Erde → verwerfen)
    var s = String(wkt || '').trim();
    if (/^<(?!http:\/\/www\.wikidata\.org\/entity\/Q2>)/.test(s)) return null;
    var m = /Point\(\s*([-\d.eE+]+)\s+([-\d.eE+]+)\s*\)/i.exec(s);
    if (!m) return null;
    var x = parseFloat(m[1]), y = parseFloat(m[2]);
    return zahl(x) && zahl(y) && Math.abs(x) <= 180 && Math.abs(y) <= 90 ? [x, y] : null;
  }
  function entfernungKm(a, b) {
    var R = 6371.0088, r = Math.PI / 180, dLat = (b[1] - a[1]) * r, dLng = (b[0] - a[0]) * r;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function namensSchluessel(n) {
    return String(n || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss')
      .replace(/\b(die|der|das|the|of|von|bei|am|an|zu|la|le|de)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
  }

  /* ---------- Flächen (GeoJSON-Polygon oder -MultiPolygon in Längen-/Breitengrad) ----------
     Abgefragt wird über das umschließende Rechteck (schnell, wie bisher); danach prüft imRaum jeden Punkt genau gegen den
     Umriss (Strahlverfahren, Löcher berücksichtigt). Gebiete über die Datumsgrenze hinweg werden nicht unterstützt. */
  function polygone(g) {   // → [[ring, ring, …], …]
    if (!g) return [];
    if (g.type === 'Feature') return polygone(g.geometry);
    if (g.type === 'Polygon') return [g.coordinates];
    if (g.type === 'MultiPolygon') return g.coordinates;
    return [];
  }
  function ringOk(r) { return Array.isArray(r) && r.length >= 4 && r.every(function (p) { return Array.isArray(p) && p.length >= 2 && zahl(p[0]) && zahl(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90; }); }
  function geometriePruefen(g) {
    var P = polygone(g);
    return !!P.length && P.every(function (poly) { return Array.isArray(poly) && poly.length >= 1 && poly.every(ringOk); });
  }
  function geometrieBox(g) {
    var w = 180, s = 90, o = -180, n = -90;
    polygone(g).forEach(function (poly) { (poly[0] || []).forEach(function (p) { if (p[0] < w) w = p[0]; if (p[0] > o) o = p[0]; if (p[1] < s) s = p[1]; if (p[1] > n) n = p[1]; }); });
    var r = function (x, nach) { return Math.round((x + nach) * 1e4) / 1e4; };   // ein wenig Rand, damit die Abfrage nichts am Umriss verliert
    return [r(w, -0.001), r(s, -0.001), r(o, 0.001), r(n, 0.001)];
  }
  /* Geometrie verkleinern: auf 4 Nachkommastellen (gut 10 m) runden, doppelte Punkte weglassen */
  function geometrieRunden(g) {
    var r = function (x) { return Math.round(x * 1e4) / 1e4; };
    var P = polygone(g).map(function (poly) {
      return poly.map(function (ring) {
        var out = [];
        ring.forEach(function (p) { var q = [r(p[0]), r(p[1])], l = out[out.length - 1]; if (!l || l[0] !== q[0] || l[1] !== q[1]) out.push(q); });
        if (out.length && (out[0][0] !== out[out.length - 1][0] || out[0][1] !== out[out.length - 1][1])) out.push(out[0].slice());
        return out;
      }).filter(function (ring) { return ring.length >= 4; });
    }).filter(function (poly) { return poly.length; });
    return P.length === 1 ? { type: 'Polygon', coordinates: P[0] } : { type: 'MultiPolygon', coordinates: P };
  }
  function imRing(xy, ring) {
    var x = xy[0], y = xy[1], innen = false;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var a = ring[i], b = ring[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) innen = !innen;
    }
    return innen;
  }
  function inGeometrie(xy, g) {
    return polygone(g).some(function (poly) { return poly.length && imRing(xy, poly[0]) && !poly.slice(1).some(function (loch) { return imRing(xy, loch); }); });
  }
  function geometrieKm2(g) {   // Fläche auf der Kugel (Ring als Folge kleiner Trapeze, genau genug für die Wahl der Suchweise)
    var R = 6371.0088, rad = Math.PI / 180;
    function ring(L) {
      var s = 0;
      for (var i = 0; i < L.length - 1; i++) s += (L[i + 1][0] - L[i][0]) * rad * (2 + Math.sin(L[i][1] * rad) + Math.sin(L[i + 1][1] * rad));
      return Math.abs(s * R * R / 2);
    }
    return polygone(g).reduce(function (sum, poly) { return sum + ring(poly[0] || []) - poly.slice(1).reduce(function (t, l) { return t + ring(l); }, 0); }, 0);
  }
  function punktzahl(g) { return polygone(g).reduce(function (n, poly) { return n + poly.reduce(function (m, r) { return m + r.length; }, 0); }, 0); }
  var FLAECHE_PUNKTE_HOECHSTENS = 20000;

  /* ---------- Konfiguration ---------- */
  function konfigNormal(k0) {
    var k = kopie(k0 || {});
    k.format = FORMAT;
    k.zeit = k.zeit || {};
    k.raum = k.raum || { art: 'welt' };
    if (k.raum.art === 'flaeche' && geometriePruefen(k.raum.geometrie)) {
      k.raum.geometrie = geometrieRunden(k.raum.geometrie);
      k.raum.box = geometrieBox(k.raum.geometrie);
      k.raum.name = String(k.raum.name || 'eigenes Gebiet').replace(/[\r\n\t]+/g, ' ').slice(0, 120);
    }
    if (!Array.isArray(k.kategorien) || !k.kategorien.length) k.kategorien = REIHENFOLGE.filter(function (id) { return KATEGORIEN[id].standard; });
    k.kategorien = REIHENFOLGE.filter(function (id) { return k.kategorien.indexOf(id) >= 0; });
    if (!Array.isArray(k.quellen) || !k.quellen.length) k.quellen = ['wikidata'];
    k.quellen = ['wikidata', 'factgrid'].filter(function (q) { return k.quellen.indexOf(q) >= 0; });
    k.sprache = /^[a-z]{2,3}$/.test(k.sprache || '') ? k.sprache : 'de';
    k.hoechstens = ganz(k.hoechstens) && k.hoechstens > 0 ? Math.min(k.hoechstens, 2000) : 300;
    k.ueber_ort = k.ueber_ort !== false;
    k.nur_mit_artikel = !!k.nur_mit_artikel;
    k.strategie = { raum: 1, klasse: 1 }[k.strategie] ? k.strategie : 'auto';
    if (!k.name) k.name = autoName(k);
    if (!k.id || !ID.test(k.id)) k.id = slug(k.id || k.name) || 'wissensgraph';
    if (k.id.length < 2) k.id = 'wissensgraph-' + k.id;
    if (!/^#[0-9a-fA-F]{6}$/.test(k.farbe || '')) k.farbe = k.kategorien.length === 1 ? KATEGORIEN[k.kategorien[0]].farbe : '#d9a441';
    return k;
  }
  function raumText(r) {
    if (!r || r.art === 'welt') return 'weltweit';
    if (r.art === 'kreis') return 'im Umkreis von ' + r.radius_km + ' km um ' + r.zentrum[1].toFixed(2) + '° N, ' + r.zentrum[0].toFixed(2) + '° O';
    if (r.art === 'flaeche') return 'im Gebiet „' + (r.name || 'eigenes Gebiet') + '“' + (r.osm ? ' (Umriss aus OpenStreetMap)' : '');
    var b = r.box; return 'zwischen ' + b[1] + '° und ' + b[3] + '° Breite, ' + b[0] + '° und ' + b[2] + '° Länge';
  }
  function autoName(k) {
    var kats = (k.kategorien || []).map(function (id) { return KATEGORIEN[id] ? KATEGORIEN[id].name : id; });
    var t = kats.length > 2 ? kats.slice(0, 2).join(', ') + ' u. a.' : kats.join(' und ');
    return t + (k.zeit && zahl(k.zeit.von) ? ' · ' + spanneText(k.zeit.von, k.zeit.bis) : '');
  }
  function konfigPruefen(k) {
    var f = [];
    if (!k || typeof k !== 'object') return ['keine Konfiguration'];
    var z = k.zeit || {};
    if (!ganz(z.von) || z.von < -10000 || z.von > 2100) f.push('zeit.von: ganze Jahreszahl (v. Chr. negativ)');
    if (!ganz(z.bis) || z.bis < -10000 || z.bis > 2100) f.push('zeit.bis: ganze Jahreszahl (v. Chr. negativ)');
    if (ganz(z.von) && ganz(z.bis) && z.bis < z.von) f.push('zeit.bis muss ≥ zeit.von sein');
    if (z.von === 0 || z.bis === 0) f.push('Ein Jahr 0 gibt es nicht (1 v. Chr. = -1, 1 n. Chr. = 1)');
    var r = k.raum || {};
    if (r.art === 'rechteck') {
      var b = r.box;
      if (!Array.isArray(b) || b.length !== 4 || !b.every(zahl)) f.push('raum.box: [west, süd, ost, nord] in Grad');
      else {
        if (Math.abs(b[0]) > 180 || Math.abs(b[2]) > 180) f.push('raum.box: Länge zwischen -180 und 180');
        if (Math.abs(b[1]) > 90 || Math.abs(b[3]) > 90) f.push('raum.box: Breite zwischen -90 und 90');
        if (b[3] <= b[1]) f.push('raum.box: nord muss größer als süd sein');
      }
    } else if (r.art === 'kreis') {
      if (!Array.isArray(r.zentrum) || r.zentrum.length !== 2 || !r.zentrum.every(zahl) || Math.abs(r.zentrum[0]) > 180 || Math.abs(r.zentrum[1]) > 90)
        f.push('raum.zentrum: [Länge, Breite] in Grad');
      if (!zahl(r.radius_km) || r.radius_km <= 0 || r.radius_km > 5000) f.push('raum.radius_km: 1 bis 5000');
    } else if (r.art === 'flaeche') {
      if (!geometriePruefen(r.geometrie)) f.push('raum.geometrie: GeoJSON-Polygon oder -MultiPolygon in Längen-/Breitengrad');
      else if (punktzahl(r.geometrie) > FLAECHE_PUNKTE_HOECHSTENS) f.push('raum.geometrie: zu fein (höchstens ' + FLAECHE_PUNKTE_HOECHSTENS + ' Punkte) – Umriss vereinfachen');
      else { var bx = r.box || geometrieBox(r.geometrie); if (bx[2] - bx[0] > 180) f.push('raum.geometrie: Gebiete über die Datumsgrenze werden nicht unterstützt'); }
    } else if (r.art !== 'welt') f.push('raum.art: rechteck, kreis, flaeche oder welt');
    (k.kategorien || []).forEach(function (id) { if (!KATEGORIEN[id]) f.push('Kategorie unbekannt: ' + id); });
    if (!(k.kategorien || []).length) f.push('mindestens eine Kategorie');
    (k.quellen || []).forEach(function (q) { if (!QUELLEN[q]) f.push('Quelle unbekannt: ' + q); });
    if (!(k.quellen || []).length) f.push('mindestens eine Quelle');
    if (k.id != null && !ID.test(k.id)) f.push('id: nur Kleinbuchstaben, Ziffern und Bindestriche (2–60 Zeichen)');
    return f;
  }
  function flaecheKm2(r) {
    if (!r || r.art === 'welt') return 510e6;
    if (r.art === 'kreis') return Math.PI * r.radius_km * r.radius_km;
    if (r.art === 'flaeche') return geometrieKm2(r.geometrie);
    var b = r.box, breite = b[2] >= b[0] ? b[2] - b[0] : 360 - b[0] + b[2];
    var R = 6371.0088, rad = Math.PI / 180;
    return R * R * breite * rad * Math.abs(Math.sin(b[3] * rad) - Math.sin(b[1] * rad));
  }
  function strategie(k) {
    if (k.strategie !== 'auto') return k.raum.art === 'welt' ? 'klasse' : k.strategie;
    if (k.raum.art === 'rechteck' && k.raum.box[2] < k.raum.box[0]) return 'klasse';   // über die Datumsgrenze: box-Dienst kann das nicht
    var abgefragt = k.raum.art === 'flaeche' ? { art: 'rechteck', box: k.raum.box } : k.raum;   // gesucht wird im umschließenden Rechteck
    return flaecheKm2(abgefragt) <= RAUM_GRENZE_KM2 ? 'raum' : 'klasse';
  }

  /* ---------- SPARQL ---------- */
  function kopf(q) { return q.prefixe.map(function (p) { return 'PREFIX ' + p; }).join('\n') + '\n'; }
  function abfrageRaum(r) { return r && r.art === 'flaeche' ? { art: 'rechteck', box: r.box || geometrieBox(r.geometrie) } : r; }
  function raumDienst(r, prop, s, c) {   // räumlich zuerst: Geodienst der Wikibase-Abfragedienste
    r = abfrageRaum(r);
    if (r.art === 'kreis') return '  SERVICE wikibase:around { ' + s + ' wdt:' + prop + ' ' + c + ' .\n' +
      '    bd:serviceParam wikibase:center "Point(' + zahlText(r.zentrum[0]) + ' ' + zahlText(r.zentrum[1]) + ')"^^geo:wktLiteral .\n' +
      '    bd:serviceParam wikibase:radius "' + zahlText(r.radius_km) + '" . }\n';
    var b = r.box;
    return '  SERVICE wikibase:box { ' + s + ' wdt:' + prop + ' ' + c + ' .\n' +
      '    bd:serviceParam wikibase:cornerSouthWest "Point(' + zahlText(b[0]) + ' ' + zahlText(b[1]) + ')"^^geo:wktLiteral .\n' +
      '    bd:serviceParam wikibase:cornerNorthEast "Point(' + zahlText(b[2]) + ' ' + zahlText(b[3]) + ')"^^geo:wktLiteral . }\n';
  }
  function raumFilter(r, c) {            // Filter auf eine schon gebundene Koordinate
    r = abfrageRaum(r);
    if (!r || r.art === 'welt') return '';
    if (r.art === 'kreis') return '  FILTER(geof:distance(' + c + ', "Point(' + zahlText(r.zentrum[0]) + ' ' + zahlText(r.zentrum[1]) + ')"^^geo:wktLiteral) <= ' + zahlText(r.radius_km) + ')\n';
    var b = r.box;
    var lng = b[2] >= b[0] ? '?lng0 >= ' + zahlText(b[0]) + ' && ?lng0 <= ' + zahlText(b[2]) : '(?lng0 >= ' + zahlText(b[0]) + ' || ?lng0 <= ' + zahlText(b[2]) + ')';
    return '  BIND(geof:longitude(' + c + ') AS ?lng0) BIND(geof:latitude(' + c + ') AS ?lat0)\n' +
      '  FILTER(?lat0 >= ' + zahlText(b[1]) + ' && ?lat0 <= ' + zahlText(b[3]) + ' && ' + lng + ')\n';
  }
  function klassenWerte(kat) { return 'VALUES ?klasse { ' + KATEGORIEN[kat].wikidata.map(function (q) { return 'wd:' + q; }).join(' ') + ' }'; }

  /* Zweistufig, weil eine einzige große Abfrage beim Abfragedienst zu langsam wird (geprüft am 16.12.2026):
     1. Auswahl: welche Objekte liegen in Raum, Zeit und Kategorie? Nur IDs, Koordinate, Ort, Bekanntheit (Sitelinks).
        hint:optimizer "None" – Blazegraph führt die Muster in der geschriebenen Reihenfolge aus. Ohne den Hinweis beginnt
        es bei Klasse-zuerst mit allen Koordinaten der Welt und bricht mit Speicherüberlauf ab.
     2. Details: für die gefundenen IDs (VALUES) Bezeichnung, Beschreibung, alle Datumsangaben mit Genauigkeit, Typen,
        heutiges Land und Wikipedia-Artikel. */
  var DATUMSFILTER =
    '  OPTIONAL { ?item wdt:P585 ?d1 . FILTER(isLiteral(?d1)) }\n' +
    '  OPTIONAL { ?item wdt:P580 ?d2 . FILTER(isLiteral(?d2)) }\n' +
    '  OPTIONAL { ?item wdt:P571 ?d3 . FILTER(isLiteral(?d3)) }\n' +
    '  OPTIONAL { ?item wdt:P1619 ?d6 . FILTER(isLiteral(?d6)) }\n' +
    '  OPTIONAL { ?item wdt:P582 ?d4 . FILTER(isLiteral(?d4)) }\n' +
    '  OPTIONAL { ?item wdt:P576 ?d5 . FILTER(isLiteral(?d5)) }\n' +
    '  BIND(COALESCE(?d1, ?d2, ?d3, ?d6) AS ?anf)\n  BIND(COALESCE(?d4, ?d5, ?d1) AS ?end)\n';

  /* Wikidata-Auswahl für eine Kategorie, Zweig 'direkt' (eigene Koordinate P625) oder 'ort' (Koordinate des Ortes P276) */
  function wikidataSparql(k, kat, zweig) {
    var q = QUELLEN.wikidata, st = zweig === 'ort' ? 'klasse' : strategie(k);
    var w = '';
    if (zweig === 'ort') {
      w += '  ' + klassenWerte(kat) + '\n  ?inst wdt:P279* ?klasse .\n  ?item wdt:P31 ?inst .\n' +
        '  FILTER NOT EXISTS { ?item wdt:P625 ?eigene . }\n  ?item wdt:P276 ?o0 .\n  ?o0 wdt:P625 ?c0 .\n' + raumFilter(k.raum, '?c0');
    } else if (st === 'raum') {
      w += raumDienst(k.raum, 'P625', '?item', '?c0') +
        '  FILTER EXISTS { ?item wdt:P31/wdt:P279* ?klasse . ' + klassenWerte(kat) + ' }\n';   // vom gebundenen ?item aufwärts
    } else {
      w += '  ' + klassenWerte(kat) + '\n  ?inst wdt:P279* ?klasse .\n  ?item wdt:P31 ?inst .\n  ?item wdt:P625 ?c0 .\n' + raumFilter(k.raum, '?c0');
    }
    w += DATUMSFILTER +
      '  FILTER(BOUND(?anf) && ?anf <= ' + datumLit(k.zeit.bis, true) + ' && (!BOUND(?end) || ?end >= ' + datumLit(k.zeit.von, false) + '))\n' +
      '  ?item wikibase:sitelinks ?sl0 .\n' + (k.nur_mit_artikel ? '  FILTER(?sl0 > 0)\n' : '');
    return kopf(q) +
      '# ChronoGlobe-Wissensgraph, Auswahl: ' + KATEGORIEN[kat].name + ' (' + (zweig === 'ort' ? 'über die Ortsangabe' : 'eigene Koordinate, ' + st + ' zuerst') + '), ' +
      spanneText(k.zeit.von, k.zeit.bis) + ', ' + raumText(k.raum) + '\n' +
      'SELECT ?item (SAMPLE(?c0) AS ?koord) (SAMPLE(?o0) AS ?ortItem) (MAX(?sl0) AS ?bekannt) WHERE {\n' +
      '  hint:Query hint:optimizer "None" .\n' + w +
      '}\nGROUP BY ?item\nORDER BY DESC(?bekannt)\nLIMIT ' + k.hoechstens;
  }

  /* FactGrid-Auswahl: alle gewählten Kategorien in einer Abfrage. Zuordnung über die Bezeichnung des Typs (P2), weil FactGrid
     eigene Klassen hat. Zeit: irgendeine Zeitangabe im Zeitraum, oder Anfangsdatum P49 davor und Enddatum P50 nicht davor. */
  function factgridMuster(kats) { return kats.map(function (id) { return KATEGORIEN[id].factgrid; }).join('|'); }
  function factgridSparql(k, kats) {
    var q = QUELLEN.factgrid, st = strategie(k), muster = factgridMuster(kats).replace(/"/g, '');
    var VON = datumLit(k.zeit.von, false), BIS = datumLit(k.zeit.bis, true);
    var raum = st === 'raum' ? raumDienst(k.raum, 'P48', '?item', '?c0') : '  ?item wdt:P48 ?c0 .\n' + raumFilter(k.raum, '?c0');
    return kopf(q) +
      '# ChronoGlobe-Wissensgraph, Auswahl: FactGrid, ' + kats.map(function (id) { return KATEGORIEN[id].name; }).join(', ') + ', ' +
      spanneText(k.zeit.von, k.zeit.bis) + ', ' + raumText(k.raum) + '\n' +
      'SELECT ?item (SAMPLE(?c0) AS ?koord) WHERE {\n' + raum +
      '  ?item wdt:P2 ?t0 . ?t0 rdfs:label ?tl0 .\n' +
      '  FILTER((LANG(?tl0) = "de" || LANG(?tl0) = "en") && REGEX(STR(?tl0), "' + muster + '", "i"))\n' +
      '  { ?item ?pz ?dz . ?eig wikibase:directClaim ?pz ; wikibase:propertyType wikibase:Time .\n' +
      '    FILTER(isLiteral(?dz) && ?dz >= ' + VON + ' && ?dz <= ' + BIS + ') }\n' +
      '  UNION\n' +
      '  { ?item wdt:P49 ?db . FILTER(isLiteral(?db) && ?db <= ' + BIS + ')\n' +
      '    FILTER NOT EXISTS { ?item wdt:P50 ?de . FILTER(isLiteral(?de) && ?de < ' + VON + ') } }\n' +
      '}\nGROUP BY ?item\nLIMIT ' + k.hoechstens;
  }

  /* Details für gefundene IDs. eintraege: [{ qid, ort? }] (ort = QID des Ortes beim Zweig 'ort') */
  function detailsSparql(quelle, eintraege, sprache) {
    var q = QUELLEN[quelle], sp = (sprache || 'de') + (sprache !== 'en' ? ',en' : '');
    var werte = eintraege.map(function (e) { return '(wd:' + e.qid + ' ' + (e.ort ? 'wd:' + e.ort : 'UNDEF') + ')'; }).join(' ');
    var daten = quelle === 'wikidata'
      ? '  OPTIONAL { VALUES (?pk ?pst ?psv) { ' + Object.keys(WD_DATUM).map(function (p) { return '("' + p + '" p:' + p + ' psv:' + p + ')'; }).join(' ') + ' }\n' +
        '    ?item ?pst ?st . ?st wikibase:rank ?rk . FILTER(?rk != wikibase:DeprecatedRank)\n' +
        '    ?st ?psv ?wv . ?wv wikibase:timeValue ?tv ; wikibase:timePrecision ?tp .\n' +
        '    BIND(CONCAT(?pk, "|", STR(?tv), "|", STR(?tp)) AS ?datum) }\n'
      : '  OPTIONAL { ?item ?pst ?st . ?eig wikibase:claim ?pst ; wikibase:statementValue ?psv ; wikibase:propertyType wikibase:Time .\n' +
        '    ?st ?psv ?wv . ?wv wikibase:timeValue ?tv ; wikibase:timePrecision ?tp .\n' +
        '    BIND(CONCAT(STRAFTER(STR(?eig), "/entity/"), "|", STR(?tv), "|", STR(?tp)) AS ?datum) }\n';
    var extra = quelle === 'wikidata'
      ? '  OPTIONAL { ?item wdt:P31 ?typ . }\n  OPTIONAL { ?item wdt:P17 ?landItem . }\n' +
        '  OPTIONAL { ?wpde schema:about ?item ; schema:isPartOf <https://de.wikipedia.org/> . }\n' +
        '  OPTIONAL { ?wpen schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> . }\n'
      : '  OPTIONAL { ?item wdt:P2 ?typ . }\n';
    return kopf(q) + '# ChronoGlobe-Wissensgraph, Details zu ' + eintraege.length + ' Objekten (' + q.name + ')\n' +
      'SELECT ?item (SAMPLE(?lbl) AS ?name) (SAMPLE(?dsc) AS ?beschreibung) (SAMPLE(?ortLbl) AS ?ort)' +
      (quelle === 'wikidata' ? ' (SAMPLE(?wpde) AS ?wp_de) (SAMPLE(?wpen) AS ?wp_en) (SAMPLE(?landLbl) AS ?land)' : '') + '\n' +
      '       (GROUP_CONCAT(DISTINCT ?datum; separator=";") AS ?daten) (GROUP_CONCAT(DISTINCT ?typLbl; separator=";") AS ?typen)\n' +
      'WHERE {\n  VALUES (?item ?ortItem) { ' + werte + ' }\n' + daten + extra +
      '  SERVICE wikibase:label { bd:serviceParam wikibase:language "' + sp + (quelle === 'wikidata' ? ',mul' : '') + '" .\n' +
      '    ?item rdfs:label ?lbl . ?item schema:description ?dsc . ?ortItem rdfs:label ?ortLbl . ?typ rdfs:label ?typLbl .' +
      (quelle === 'wikidata' ? ' ?landItem rdfs:label ?landLbl .' : '') + ' }\n' +
      '}\nGROUP BY ?item';
  }
  var DETAILS_JE_ABFRAGE = 150;

  /* Alle Auswahl-Abfragen einer Konfiguration: [{ schluessel, quelle, kategorie, zweig, titel, sparql }] */
  function auftraege(k0) {
    var k = konfigNormal(k0), L = [];
    if (k.quellen.indexOf('wikidata') >= 0) k.kategorien.forEach(function (kat) {
      L.push({ schluessel: 'wikidata-' + kat + '-direkt', quelle: 'wikidata', kategorie: kat, zweig: 'direkt',
        titel: 'Wikidata · ' + KATEGORIEN[kat].name, sparql: wikidataSparql(k, kat, 'direkt') });
      if (k.ueber_ort && KATEGORIEN[kat].ereignis) L.push({ schluessel: 'wikidata-' + kat + '-ort', quelle: 'wikidata', kategorie: kat, zweig: 'ort',
        titel: 'Wikidata · ' + KATEGORIEN[kat].name + ' (über den Ort)', sparql: wikidataSparql(k, kat, 'ort') });
    });
    if (k.quellen.indexOf('factgrid') >= 0) L.push({ schluessel: 'factgrid-alle-direkt', quelle: 'factgrid', kategorie: null, zweig: 'direkt',
      titel: 'FactGrid · ' + k.kategorien.map(function (id) { return KATEGORIEN[id].name; }).join(', '), sparql: factgridSparql(k, k.kategorien) });
    return L;
  }
  function abfrageLink(quelle, sparql) { return QUELLEN[quelle].oberflaeche + encodeURIComponent(sparql); }

  /* ---------- Auswerten ---------- */
  function wert(b, n) { return b && b[n] && b[n].value != null ? String(b[n].value) : ''; }
  function zeilen(j) { return (j && j.results && j.results.bindings) || []; }
  function qidAus(iri, quelle) { var e = QUELLEN[quelle].entity; iri = String(iri || ''); return iri.indexOf(e) === 0 ? iri.slice(e.length) : (/(Q\d+)$/.exec(iri) || [])[1] || ''; }
  /* Auswahl-Antwort → [{ qid, ort }] für die Detailabfrage */
  function auswahlLesen(auftrag, j) {
    var gesehen = {};
    return zeilen(j).map(function (b) { return { qid: qidAus(wert(b, 'item'), auftrag.quelle), ort: qidAus(wert(b, 'ortItem'), auftrag.quelle) }; })
      .filter(function (e) { if (!/^Q\d+$/.test(e.qid) || gesehen[e.qid]) return false; gesehen[e.qid] = 1; if (!/^Q\d+$/.test(e.ort)) delete e.ort; return true; });
  }
  function stapel(L, n) { var out = []; for (var i = 0; i < L.length; i += n) out.push(L.slice(i, i + n)); return out; }
  function datenLesen(s) {   // "P585|1631-09-17T00:00:00Z|11;P580|…" → [{ p, jahr, genau }]
    return String(s || '').split(';').map(function (t) {
      var x = t.split('|'); if (x.length < 3) return null;
      var j = jahrAus(x[1]); if (j == null) return null;
      return { p: x[0], jahr: j, genau: parseInt(x[2], 10) || 9 };
    }).filter(Boolean);
  }
  /* Zeitspanne aus den Datumsangaben. dauerhaft (Bauwerke): ohne Ende offen bis heute; Ereignisse: ohne Ende = Anfangsjahr. */
  function zeitspanne(daten, quelle, dauerhaft) {
    var rolle = quelle === 'factgrid' ? FG_DATUM : WD_DATUM;
    var g = {}; daten.forEach(function (d) { var r = rolle[d.p] || 'datum'; (g[r] = g[r] || []).push(d); });
    function min(L) { return L && L.length ? L.reduce(function (a, b) { return b.jahr < a.jahr ? b : a; }) : null; }
    function max(L) { return L && L.length ? L.reduce(function (a, b) { return b.jahr > a.jahr ? b : a; }) : null; }
    var a = min(g.beginn) || min(g.zeitpunkt) || min(g.gruendung) || min(g.eroeffnung) || min(g.datum);
    if (!a) return null;
    var e = max(g.ende) || max(g.aufloesung);
    if (!e && !dauerhaft) e = max(g.zeitpunkt) || (quelle === 'factgrid' ? max(g.datum) : null) || a;
    var von = a.jahr, bis = e ? Math.max(e.jahr, von) : null;
    // Schwanken die Angaben derselben Art um Jahre (z. B. zwei Gründungsjahre), wird das genannt und als unsicher markiert
    var gruppe = g[rolle[a.p] || 'datum'] || [], jahre = gruppe.map(function (d) { return d.jahr; });
    var schwankt = jahre.length > 1 && Math.max.apply(null, jahre) !== Math.min.apply(null, jahre) ? [Math.min.apply(null, jahre), Math.max.apply(null, jahre)] : null;
    return { von: von, bis: bis, genau: Math.min(a.genau, e ? e.genau : a.genau), schwankt: schwankt,
      art: g.beginn ? 'Beginn' : g.zeitpunkt ? 'Zeitpunkt' : g.gruendung ? 'Gründung bzw. Bau' : g.eroeffnung ? 'Eröffnung' : 'Datum',
      endeArt: e && e !== a ? (g.ende ? 'Ende' : g.aufloesung ? 'Auflösung bzw. Abriss' : null) : null };
  }
  function kategorieAusTyp(typen, erlaubt) {
    var t = String(typen || '');
    for (var i = 0; i < erlaubt.length; i++) if (new RegExp(KATEGORIEN[erlaubt[i]].factgrid, 'i').test(t)) return erlaubt[i];
    return null;
  }
  /* Auswahl + Details (SPARQL-JSON) → Datensätze */
  function auswerten(auftrag, auswahl, details, k0) {
    var k = konfigNormal(k0), quelle = auftrag.quelle, info = {}, out = [];
    (details || []).forEach(function (j) { zeilen(j).forEach(function (b) { info[qidAus(wert(b, 'item'), quelle)] = b; }); });
    zeilen(auswahl).forEach(function (a) {
      var qid = qidAus(wert(a, 'item'), quelle), xy = punktAus(wert(a, 'koord')), b = info[qid];
      if (!/^Q\d+$/.test(qid) || !xy || !b) return;
      var kat = auftrag.kategorie || kategorieAusTyp(wert(b, 'typen'), k.kategorien);
      if (!kat) return;
      var zs = zeitspanne(datenLesen(wert(b, 'daten')), quelle, !!KATEGORIEN[kat].dauerhaft);
      if (!zs) return;
      var name = wert(b, 'name');
      if (!name || /^Q\d+$/.test(name)) return;   // ohne Bezeichnung in einer der Sprachen nicht brauchbar
      var wp = wert(b, 'wp_de') || wert(b, 'wp_en');
      out.push({
        quelle: quelle, qid: qid, kategorie: kat, name: name, beschreibung: wert(b, 'beschreibung'),
        koordinaten: [Math.round(xy[0] * 1e4) / 1e4, Math.round(xy[1] * 1e4) / 1e4],
        lage: auftrag.zweig === 'ort' ? 'ort' : 'direkt', ort: wert(b, 'ort'), land: wert(b, 'land'),
        von: zs.von, bis: zs.bis, genau: zs.genau, datumArt: zs.art, endeArt: zs.endeArt, schwankt: zs.schwankt,
        typen: wert(b, 'typen').split(';').filter(Boolean).slice(0, 4),
        bekannt: parseInt(wert(a, 'bekannt'), 10) || 0,
        wikipedia: /^https:\/\//.test(wp) ? wp : '', datensatz: QUELLEN[quelle].seite + qid, auch: []
      });
    });
    return out;
  }

  /* ---------- Einordnen und Zusammenführen ---------- */
  function epoche(von) { for (var i = 0; i < EPOCHEN.length; i++) if (von >= EPOCHEN[i].von && von <= EPOCHEN[i].bis) return EPOCHEN[i]; return EPOCHEN[EPOCHEN.length - 1]; }
  function epochen(von, bis) {
    var e = bis == null ? 9999 : bis;
    return EPOCHEN.filter(function (x) { return x.von <= e && x.bis >= von; }).map(function (x) { return x.name; });
  }
  function imRaum(xy, r) {
    if (!r || r.art === 'welt') return true;
    if (r.art === 'kreis') return entfernungKm(xy, r.zentrum) <= r.radius_km + 0.5;
    if (r.art === 'flaeche') return inGeometrie(xy, r.geometrie);
    var b = r.box, lngOk = b[2] >= b[0] ? xy[0] >= b[0] && xy[0] <= b[2] : xy[0] >= b[0] || xy[0] <= b[2];
    return lngOk && xy[1] >= b[1] && xy[1] <= b[3];
  }
  function inZeit(d, z) { return d.von <= z.bis && (d.bis == null || d.bis >= z.von); }
  /* Liste der Datensätze aller Abfragen → bereinigt, ohne Doppelte, eingeordnet */
  function zusammenfuehren(listen, k0) {
    var k = konfigNormal(k0), nachId = {}, alle = [], verworfen = { raum: 0, zeit: 0, doppelt: 0 };
    [].concat.apply([], listen).forEach(function (d) {
      if (!imRaum(d.koordinaten, k.raum)) { verworfen.raum++; return; }
      if (!inZeit(d, k.zeit)) { verworfen.zeit++; return; }
      var s = d.quelle + ':' + d.qid;
      if (nachId[s]) { verworfen.doppelt++; return; }   // gleiche Quelle, gleiche ID (z. B. in zwei Kategorien): erste Kategorie gilt
      nachId[s] = d; alle.push(d);
    });
    // Wikidata und FactGrid: gleicher Name, höchstens 5 km entfernt, Zeiten überschneiden sich → ein Objekt (Wikidata bevorzugt)
    var wd = alle.filter(function (d) { return d.quelle === 'wikidata'; }), raus = {};
    alle.filter(function (d) { return d.quelle === 'factgrid'; }).forEach(function (f) {
      var n = namensSchluessel(f.name);
      var t = wd.filter(function (w) {
        return namensSchluessel(w.name) === n && entfernungKm(w.koordinaten, f.koordinaten) <= 5 &&
          w.von <= (f.bis == null ? 9999 : f.bis) && (w.bis == null ? 9999 : w.bis) >= f.von;
      })[0];
      if (t) { t.auch.push({ quelle: 'factgrid', qid: f.qid, datensatz: f.datensatz }); raus['factgrid:' + f.qid] = 1; verworfen.doppelt++; }
    });
    var L = alle.filter(function (d) { return !raus[d.quelle + ':' + d.qid]; });
    L.forEach(function (d) {
      d.epoche = epoche(d.von).name; d.epochen = epochen(d.von, d.bis);
      d.unsicher = d.lage === 'ort' || d.genau < 9 || !!d.schwankt;
    });
    L.sort(function (a, b) { return a.von - b.von || b.bekannt - a.bekannt || a.name.localeCompare(b.name, 'de'); });
    return { daten: L, verworfen: verworfen };
  }

  /* ---------- Themenebene ---------- */
  function objektId(d, belegt) {
    var id = QUELLEN[d.quelle].kurz + '-' + d.qid.toLowerCase(), i = 2;
    while (belegt[id]) id = QUELLEN[d.quelle].kurz + '-' + d.qid.toLowerCase() + '-' + (i++);
    belegt[id] = 1; return id;
  }
  function objektText(d) {
    var kat = KATEGORIEN[d.kategorie], t = [];
    t.push(kat.einzahl + (d.beschreibung ? ': ' + d.beschreibung.replace(/\.\s*$/, '') : '') + '.');
    t.push('Datierung: ' + spanneText(d.von, d.bis) + ' (' + d.datumArt + (d.endeArt ? ' bis ' + d.endeArt : '') + ', ' + (GENAU[d.genau] || 'ungenau') + ').' +
      (d.schwankt ? ' Die Angaben im Datensatz schwanken zwischen ' + jahrText(d.schwankt[0]) + ' und ' + jahrText(d.schwankt[1]) + '.' : ''));
    t.push('Epoche: ' + d.epochen.join(' bis ') + '.');
    t.push(d.lage === 'ort' ? 'Lage: Koordinate des Ortes „' + (d.ort || '?') + '“ (der Datensatz hat keine eigene Koordinate).' : 'Lage: Koordinate des Datensatzes.');
    if (d.land) t.push('Heute: ' + d.land + '.');
    return t.join(' ');
  }
  function ebeneBauen(k0, erg, meta) {
    var k = konfigNormal(k0), heute = (meta && meta.datum) || new Date().toISOString().slice(0, 10), belegt = {};
    var L = erg.daten, zaehl = {};
    L.forEach(function (d) { zaehl[d.kategorie] = (zaehl[d.kategorie] || 0) + 1; });
    var genutzt = k.quellen.filter(function (q) { return L.some(function (d) { return d.quelle === q || d.auch.some(function (a) { return a.quelle === q; }); }); });
    if (!genutzt.length) genutzt = k.quellen.slice();
    var objekte = L.map(function (d) {
      var o = { id: objektId(d, belegt), typ: 'punkt', name: d.name, von: d.von };
      if (d.bis != null) o.bis = d.bis;
      o.beschreibung = objektText(d);
      o.beleg = QUELLEN[d.quelle].name + ' ' + d.qid + (d.auch.length ? ', ' + d.auch.map(function (a) { return QUELLEN[a.quelle].name + ' ' + a.qid; }).join(', ') : '') +
        ' (abgefragt am ' + heute + ')';
      o.url = d.wikipedia || d.datensatz;
      o.link = d.wikipedia ? 'Artikel in der Wikipedia' : 'Datensatz bei ' + QUELLEN[d.quelle].name;
      if (d.unsicher) o.unsicher = true;
      o.koordinaten = d.koordinaten;
      return o;
    });
    var liste = REIHENFOLGE.filter(function (id) { return zaehl[id]; }).map(function (id) { return zaehl[id] + ' ' + KATEGORIEN[id].name; }).join(', ');
    return {
      format: 'chronoglobe-ebene/1', id: k.id, name: k.name, farbe: k.farbe,
      beschreibung: 'Automatisch aus ' + genutzt.map(function (q) { return QUELLEN[q].name; }).join(' und ') + ' zusammengestellt: ' +
        (objekte.length ? objekte.length + ' Objekte (' + liste + ')' : 'keine Objekte') + ', ' + raumText(k.raum) + ', ' + spanneText(k.zeit.von, k.zeit.bis) +
        '. Jede Infokarte nennt Datierung und Genauigkeit, Epoche, Herkunft der Lage und den Datensatz.',
      hinweis: 'Automatisch erzeugt am ' + heute + ' mit „Ort & Zeit“ aus Wikidata/FactGrid (docs/WISSENSGRAPH.md), nicht redaktionell geprüft. ' +
        'Zeit und Lage stammen aus den Datensätzen. Ereignisse ohne eigene Koordinate stehen am Ort ihrer Ortsangabe (gestrichelt bzw. als unsicher markiert), ' +
        'Bauwerke ohne Abrissdatum bleiben bis heute sichtbar. Ungenaue Datierungen (Jahrzehnt, Jahrhundert) gelten als unsicher. Vor dem Einsatz im Unterricht prüfen.',
      quellen: genutzt.map(function (q) {
        return { zitat: QUELLEN[q].zitat + ' Abfrage am ' + heute + ': ' + k.kategorien.map(function (id) { return KATEGORIEN[id].name; }).join(', ') + '.',
          url: q === 'wikidata' ? 'https://www.wikidata.org/' : 'https://database.factgrid.de/', lizenz: QUELLEN[q].lizenz };
      }).concat(k.raum.art === 'flaeche' && k.raum.osm ? [{ zitat: 'Umriss des Suchgebiets „' + k.raum.name + '“: © OpenStreetMap-Mitwirkende (' + k.raum.osm + '), gesucht über Nominatim am ' + heute + '.',
        url: 'https://www.openstreetmap.org/' + k.raum.osm, lizenz: 'ODbL 1.0' }] : []),
      objekte: objekte
    };
  }
  /* Bericht: was abgefragt wurde, was ankam, was verworfen wurde – für die Seite und die Kommandozeile */
  function bericht(k0, auftr, status, erg, meta) {
    var k = konfigNormal(k0), proKat = {}, proEp = {};
    erg.daten.forEach(function (d) { proKat[d.kategorie] = (proKat[d.kategorie] || 0) + 1; proEp[d.epoche] = (proEp[d.epoche] || 0) + 1; });
    return {
      format: 'chronoglobe-wissensgraph-bericht/1', datum: (meta && meta.datum) || new Date().toISOString().slice(0, 10), konfiguration: k,
      strategie: strategie(k), flaeche_km2: Math.round(flaecheKm2(k.raum)),
      abfragen: auftr.map(function (a) { var s = status[a.schluessel] || {}; return { schluessel: a.schluessel, titel: a.titel, ok: !!s.ok, treffer: s.treffer || 0, brauchbar: s.brauchbar || 0, fehler: s.fehler || null, dauer_ms: s.dauer || null, link: abfrageLink(a.quelle, a.sparql) }; }),
      objekte: erg.daten.length, je_kategorie: proKat, je_epoche: proEp, verworfen: erg.verworfen,
      unsicher: erg.daten.filter(function (d) { return d.unsicher; }).length,
      grenze_erreicht: auftr.filter(function (a) { return (status[a.schluessel] || {}).treffer >= k.hoechstens; }).map(function (a) { return a.titel; })
    };
  }

  /* ---------- Holen ----------
     holen(auftrag) → Promise<SPARQL-JSON>. Standard: fetch (Browser, Node ≥ 18), POST als Formular – das braucht im Browser
     keine Vorabanfrage (CORS). FactGrid steht seit 2026 hinter einer Sicherheitsprüfung der ThULB; dann kommt HTML statt JSON. */
  function holenMitFetch(opt) {
    opt = opt || {};
    return function (a) {
      var f = opt.fetch || (typeof fetch === 'function' ? fetch : null);
      if (!f) return Promise.reject(new Error('fetch fehlt (Node ≥ 18 oder Browser nötig)'));
      var h = { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/sparql-results+json' };
      if (opt.userAgent) h['User-Agent'] = opt.userAgent;
      var ctl = typeof AbortController === 'function' ? new AbortController() : null, t = ctl ? setTimeout(function () { ctl.abort(); }, opt.zeitlimit || 90000) : 0;
      return f(QUELLEN[a.quelle].endpunkt, { method: 'POST', headers: h, body: 'query=' + encodeURIComponent(a.sparql), signal: ctl ? ctl.signal : undefined })
        .then(function (r) {
          var ct = (r.headers && r.headers.get && r.headers.get('content-type')) || '';
          return r.text().then(function (txt) {
            if (!r.ok) throw new Error('HTTP ' + r.status + (/timeout|TimeoutException/i.test(txt) ? ' – Zeitüberschreitung beim Abfragedienst (Raum verkleinern oder Höchstzahl senken)' : ''));
            if (/html/i.test(ct) || /^\s*</.test(txt)) throw new Error('Antwort ist kein JSON (vermutlich eine Sicherheitsprüfung des Servers). Abfrage im Query-Service ausführen und das Ergebnis als JSON importieren.');
            try { return JSON.parse(txt); } catch (e) { throw new Error('Antwort nicht lesbar: ' + e.message); }
          });
        }, function (e) {
          throw new Error(e && e.name === 'AbortError' ? 'Zeitüberschreitung' : 'keine Verbindung (' + (e && e.message || e) + ') – Netz, Werbeblocker oder Sicherheitsprüfung des Servers?');
        })
        .then(function (x) { clearTimeout(t); return x; }, function (e) { clearTimeout(t); throw e; });
    };
  }

  /* Gesamte Pipeline. opt: { holen, roh (gespeicherte Antworten statt Netz), fortschritt(ereignis), pause_ms, datum }
     roh je Auswahl-Abfrage: { auswahl: SPARQL-JSON, details: [SPARQL-JSON, …] } – so lässt sich alles offline neu bauen. */
  function ausfuehren(k0, opt) {
    opt = opt || {};
    var k = konfigNormal(k0), fehler = konfigPruefen(k);
    if (fehler.length) return Promise.reject(new Error('Konfiguration: ' + fehler.join('; ')));
    var A = auftraege(k), roh = {}, status = {}, listen = [], holen = opt.holen || holenMitFetch(), melde = opt.fortschritt || function () {};
    function pause() { return opt.pause_ms ? new Promise(function (r) { setTimeout(r, opt.pause_ms); }) : Promise.resolve(); }
    var kette = Promise.resolve();
    A.forEach(function (a, i) {
      kette = kette.then(function () {
        var t0 = Date.now(), alt = opt.roh && opt.roh[a.schluessel], offline = !!(alt && alt.auswahl);
        var r = { auswahl: null, details: [] };
        melde({ art: 'start', auftrag: a, nr: i + 1, von: A.length, offline: offline });
        return (offline ? Promise.resolve(alt.auswahl) : holen(a)).then(function (j) {
          r.auswahl = j;
          var gefunden = auswahlLesen(a, j), teile = stapel(gefunden, DETAILS_JE_ABFRAGE);
          melde({ art: 'auswahl', auftrag: a, nr: i + 1, von: A.length, treffer: gefunden.length });
          var d = Promise.resolve();
          teile.forEach(function (teil, t) {
            d = d.then(function () {
              if (offline && alt.details && alt.details[t]) { r.details.push(alt.details[t]); return; }
              return pause().then(function () { return holen({ quelle: a.quelle, sparql: detailsSparql(a.quelle, teil, k.sprache) }); })
                .then(function (dj) { r.details.push(dj); });
            });
          });
          return d.then(function () { return gefunden.length; });
        }).then(function (n) {
          roh[a.schluessel] = r;
          var L = auswerten(a, r.auswahl, r.details, k);
          listen.push(L);
          status[a.schluessel] = { ok: true, treffer: n, brauchbar: L.length, dauer: Date.now() - t0 };
          melde({ art: 'fertig', auftrag: a, nr: i + 1, von: A.length, treffer: n, brauchbar: L.length });
        }, function (e) {
          status[a.schluessel] = { ok: false, fehler: String(e && e.message || e), dauer: Date.now() - t0 };
          melde({ art: 'fehler', auftrag: a, nr: i + 1, von: A.length, fehler: status[a.schluessel].fehler, link: abfrageLink(a.quelle, a.sparql) });
        }).then(function () { if (!offline && i < A.length - 1) return pause(); });
      });
    });
    return kette.then(function () {
      var erg = zusammenfuehren(listen, k), meta = { datum: opt.datum };
      return { konfiguration: k, ebene: ebeneBauen(k, erg, meta), bericht: bericht(k, A, status, erg, meta), daten: erg.daten, roh: roh, auftraege: A };
    });
  }
  /* Eine einzelne, von Hand im Query-Service ausgeführte Auswahl einlesen (z. B. FactGrid hinter der Sicherheitsprüfung):
     Die Seite bzw. die Kommandozeile legt sie als roh[schluessel].auswahl ab; die Details holt die Pipeline dann selbst
     oder – wenn auch das scheitert – aus einer zweiten Datei. */

  /* ---------- Ortssuche (Nominatim, OpenStreetMap) ----------
     Freitext → Gebiet mit echtem Umriss. Nur auf ort-und-zeit.html und nur auf Knopfdruck (Regel 6). Nutzungsregeln von
     Nominatim (operations.osmfoundation.org/policies/nominatim): höchstens eine Anfrage pro Sekunde, keine Suche beim Tippen,
     Ergebnisse zwischenspeichern, OpenStreetMap nennen. Das erledigt die Seite; hier nur Anfrage bauen und Antwort lesen.
     Eingaben:
       „06618“            fünfstellige Zahl → deutsche Postleitzahl (strukturierte Suche, countrycodes=de)
       „50.93, 11.59“     Koordinate → Umkreis, ohne Anfrage
       alles andere        Freitext (Ort, Kreis, Region, Land …) */
  var NOMINATIM = 'https://nominatim.openstreetmap.org/search';
  var ORT_ARTEN = {
    country: 'Staat', state: 'Bundesland bzw. Region', region: 'Region', province: 'Provinz', state_district: 'Regierungsbezirk',
    county: 'Landkreis bzw. Kreis', district: 'Kreis bzw. Bezirk', municipality: 'Gemeinde', city: 'Stadt', town: 'Stadt', village: 'Dorf',
    hamlet: 'Weiler', suburb: 'Stadtteil', borough: 'Bezirk', quarter: 'Viertel', neighbourhood: 'Viertel', city_district: 'Stadtbezirk',
    postcode: 'Postleitzahl', island: 'Insel', river: 'Fluss', peak: 'Berg', mountain_range: 'Gebirge', water: 'Gewässer',
    historic: 'historischer Ort', castle: 'Burg bzw. Schloss', archaeological_site: 'Fundstätte', administrative: 'Verwaltungseinheit', boundary: 'Grenze'
  };
  var PUNKT_RADIUS = { city: 15, town: 8, village: 4, hamlet: 2, suburb: 3, quarter: 2, neighbourhood: 1, isolated_dwelling: 1 };   // km, wenn es keinen Umriss gibt
  function ortsucheAnfrage(text, sprache) {
    var t = String(text || '').trim();
    if (!t) return { fehler: 'Bitte einen Ort, Kreis, eine Region oder Postleitzahl eingeben.' };
    var m = /^(-?\d{1,2}(?:[.,]\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:[.,]\d+)?)$/.exec(t);
    if (m) {
      var lat = parseFloat(m[1].replace(',', '.')), lng = parseFloat(m[2].replace(',', '.'));
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { raum: { art: 'kreis', zentrum: [lng, lat], radius_km: 10 }, name: lat + '° N, ' + lng + '° O' };
    }
    var p = 'format=jsonv2&polygon_geojson=1&polygon_threshold=0.002&extratags=1&addressdetails=0&limit=8&accept-language=' + encodeURIComponent((sprache || 'de') + ',en');
    if (/^\d{5}$/.test(t)) return { url: NOMINATIM + '?postalcode=' + t + '&countrycodes=de&' + p, art: 'plz' };
    return { url: NOMINATIM + '?q=' + encodeURIComponent(t.slice(0, 200)) + '&' + p, art: 'text' };
  }
  /* Nominatim-Antwort (jsonv2) → [{ name, art, bezeichnung, raum, umriss }] */
  function ortsucheAuswerten(liste) {
    if (!Array.isArray(liste)) return [];
    return liste.map(function (x) {
      var g = x && x.geojson, osm = x && x.osm_type && x.osm_id ? x.osm_type + '/' + x.osm_id : null;
      var name = String(x.name || (x.display_name || '').split(',')[0] || '').trim() || 'Ort';
      var typ = x.addresstype || x.type || x.category || x['class'] || '';
      var art = ORT_ARTEN[typ] || ORT_ARTEN[x.type] || typ.replace(/_/g, ' ');
      var wd = x.extratags && /^Q\d+$/.test(x.extratags.wikidata || '') ? x.extratags.wikidata : null;
      var raum = null, umriss = false;
      if (g && (g.type === 'Polygon' || g.type === 'MultiPolygon') && geometriePruefen(g)) {
        raum = { art: 'flaeche', name: name, geometrie: geometrieRunden(g), osm: osm };
        if (wd) raum.wikidata = wd;
        raum.box = geometrieBox(raum.geometrie); umriss = true;
      } else if (g && g.type === 'Point' && Array.isArray(g.coordinates)) {
        raum = { art: 'kreis', zentrum: [Math.round(g.coordinates[0] * 1e4) / 1e4, Math.round(g.coordinates[1] * 1e4) / 1e4], radius_km: PUNKT_RADIUS[typ] || PUNKT_RADIUS[x.type] || 5 };
      } else if (Array.isArray(x.boundingbox) && x.boundingbox.length === 4) {   // [süd, nord, west, ost] als Zeichenketten
        var b = x.boundingbox.map(parseFloat);
        if (b.every(zahl) && b[1] > b[0]) raum = { art: 'rechteck', box: [b[2], b[0], b[3], b[1]].map(function (v) { return Math.round(v * 100) / 100; }) };
      }
      return raum ? { name: name, art: art, bezeichnung: String(x.display_name || name), raum: raum, umriss: umriss, osm: osm, wikidata: wd } : null;
    }).filter(Boolean);
  }

  var Wissensgraph = {
    FORMAT: FORMAT, KATEGORIEN: KATEGORIEN, REIHENFOLGE: REIHENFOLGE, QUELLEN: QUELLEN, EPOCHEN: EPOCHEN, GENAU: GENAU,
    ZEIT_VORLAGEN: ZEIT_VORLAGEN, RAUM_VORLAGEN: RAUM_VORLAGEN, RAUM_GRENZE_KM2: RAUM_GRENZE_KM2,
    konfigNormal: konfigNormal, konfigPruefen: konfigPruefen, raumText: raumText, flaecheKm2: flaecheKm2, strategie: strategie,
    auftraege: auftraege, wikidataSparql: wikidataSparql, factgridSparql: factgridSparql, detailsSparql: detailsSparql, abfrageLink: abfrageLink,
    auswahlLesen: auswahlLesen,
    auswerten: auswerten, zusammenfuehren: zusammenfuehren, ebeneBauen: ebeneBauen, bericht: bericht,
    ausfuehren: ausfuehren, holenMitFetch: holenMitFetch,
    astro: astro, histJahr: histJahr, jahrAus: jahrAus, datumLit: datumLit, punktAus: punktAus, entfernungKm: entfernungKm,
    epoche: epoche, epochen: epochen, zeitspanne: zeitspanne, datenLesen: datenLesen, imRaum: imRaum, spanneText: spanneText, slug: slug,
    NOMINATIM: NOMINATIM, ortsucheAnfrage: ortsucheAnfrage, ortsucheAuswerten: ortsucheAuswerten,
    geometriePruefen: geometriePruefen, geometrieBox: geometrieBox, geometrieRunden: geometrieRunden, inGeometrie: inGeometrie, geometrieKm2: geometrieKm2
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Wissensgraph; else wurzel.Wissensgraph = Wissensgraph;
})(typeof window !== 'undefined' ? window : this);
