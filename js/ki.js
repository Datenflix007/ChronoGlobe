/* ChronoGlobe: KI-Assistent und Import für den Editor – reine Logik ohne Oberfläche (auch in Node nutzbar).

   Ablauf (docs/EDITOR.md, Abschnitt „KI-Assistent“):
     1. KI.prompt({ modus, datensatz, dateiname, thema, hinweise }) → Text, den man in eine KI der Wahl kopiert.
        Der Prompt enthält das Zielformat, die Grundregeln und verlangt einen Block "_editor" mit Anweisungen
        für den Editor (Kartenausschnitt, Startjahr, Prüfhinweise, ausgelassene Einträge).
     2. KI.antwortLesen(text) → { beitrag, editor, hinweise, fehler }: liest die Antwort der KI robust ein
        (Codeblöcke, Kommentare, Kommas am Ende, Zahlen als Text, fehlende ids, GeoJSON statt Ebene …).
     3. Ohne KI: KI.importieren(text, dateiname) → { objekte, hinweise, fehler } aus GeoJSON, CSV oder JSON-Liste.

   Datenschutz: Hier wird nichts gesendet. Den Prompt kopiert die Person selbst in eine KI ihrer Wahl. */
(function (wurzel) {
  'use strict';
  var Themen = wurzel.Themen || (typeof require === 'function' ? require('./themen.js') : null);

  /* ---------- Prompt ---------- */
  var BEISPIEL = {
    format: 'chronoglobe-beitrag/1', art: 'neue-ebene',
    titel: 'Neue Ebene: Pyramiden im Alten Ägypten',
    begruendung: 'Die Pyramiden zeigen, wie der Staat des Alten Reiches Arbeit und Vorräte bündeln konnte.',
    belege: [{ zitat: 'Lehner, Mark: The Complete Pyramids. London 1997.' }],
    ebene: {
      format: 'chronoglobe-ebene/1', id: 'pyramiden-im-alten-aegypten', name: 'Pyramiden im Alten Ägypten', farbe: '#e0b040',
      beschreibung: 'Große Königspyramiden des Alten Reiches.',
      hinweis: 'Baujahre nach der konventionellen Chronologie, Abweichungen von mehreren Jahrzehnten (umstritten).',
      quellen: [{ zitat: 'Lehner, Mark: The Complete Pyramids. London 1997.' }],
      objekte: [
        { id: 'cheops', typ: 'punkt', name: 'Cheops-Pyramide', von: -2560, unsicher: true, beschreibung: 'Größte Pyramide, ursprünglich rund 146 m hoch.', koordinaten: [31.134, 29.979] },
        { id: 'nil-memphis', typ: 'linie', name: 'Nil bei Memphis', von: -3000, koordinaten: [[31.25, 30.1], [31.26, 29.9], [31.24, 29.6]] }
      ]
    },
    _editor: { karte: { zentrum: [31.2, 29.9], zoom: 12 }, jahr: -2560,
      pruefen: ['Baujahr der Cheops-Pyramide: Forschung schwankt um mehrere Jahrzehnte.'], ausgelassen: [] }
  };
  var BEISPIEL_AENDERUNG = {
    format: 'chronoglobe-beitrag/1', art: 'aenderung', titel: 'Dakien: Jahr der Provinzgründung',
    begruendung: 'Die Provinz Dacia wurde nach dem zweiten Dakerkrieg 106 n. Chr. eingerichtet.',
    belege: [{ zitat: 'Der Neue Pauly, Art. Dacia.' }],
    ziel: { bereich: 'reich-gebiet', name: 'Dacia' },
    vorschlag: { text: 'Beginn der Provinz auf 106 n. Chr. setzen.', felder: { von: 106 } },
    _editor: { pruefen: ['Ist im Globus die Provinz oder das ganze Gebiet gemeint?'] }
  };

  var BEISPIEL_REICHE = {
    format: 'chronoglobe-beitrag/1', art: 'aenderung', titel: 'Römisches Reich: Dakien 106 bis 271', begruendung: 'Die Karte zeigt die Provinz Dacia mit anderer Nordgrenze und mit anderen Jahren.',
    belege: [{ zitat: 'Autor oder Herausgeber: Titel des Atlas. Ort Jahr, S. 00.' }], ziel: { bereich: 'reich-gebiet', id: 'rom', name: 'Römisches Reich' },
    vorschlag: { text: 'Grenze und Jahre der Provinz Dacia nach der Karte anpassen.', gebiete: [
      { aktion: 'neu', name: 'Dacia', von: 106, bis: 271, ring: [[22.5, 44.6], [25.1, 44.2], [26.2, 45.9], [25.3, 47.1], [23.4, 47.4], [21.8, 46.2]], beleg: 'Karte S. 00' }] },
    _editor: { jahr: 110, pruefen: ['Passpunkte: … ; geschätzte Abweichung etwa 30 km.'], ausgelassen: [] }
  };
  var BEISPIEL_TAFELBILD = {
    format: 'chronoglobe-beitrag/1', art: 'tafelbild', titel: 'Neues Tafelbild: Alexander und die Perser', begruendung: 'Einstieg in den Hellenismus für Klasse 5 oder 6.', belege: [{ zitat: 'Autor: Titel. Ort Jahr.' }],
    tafelbild: { id: 'alexander-und-die-perser', neu: true, daten: {
      titel: 'Alexander und die Perser', untertitel: 'Warum zog Alexander bis nach Indien?', beschreibung: 'Der Zug Alexanders von Makedonien bis an den Indus.', art: 'erkunden',
      unterricht: { bezuege: [], themen: ['Reiche und Herrschaft'], schlagwoerter: ['Alexander', 'Hellenismus'] }, zeitraum: { von: -360, bis: -300 }, start: { jahr: -334, ansicht: 'sat', kamera: 'ueberblick', drehen: false },
      reiche: { verfuegbar: 'alle', aktiv: ['makedonien', 'perser'] }, ebenen: { verfuegbar: 'alle', aktiv: { schlachten: true } },
      fokuspunkte: [{ id: 'ueberblick', name: 'Überblick', lat: 33, lng: 45, alt: 1.8 }, { id: 'issos', name: 'Issos', lat: 36.8, lng: 36.2, alt: 0.6, jahr: -333 }], schuelertexte: ['issos-text'] } },
    texte: [{ id: 'issos-text', neu: true, daten: { titel: 'Die Schlacht bei Issos', kurz: 'Ein Sieg mit Folgen', niveaus: { A: 'Text mit 80 bis 100 Wörtern und Belegzeichen.[1]' }, glossar: [{ wort: 'Großkönig', erklaerung: 'Titel des persischen Herrschers' }],
      auftraege: ['Beschreibe, wer bei Issos kämpfte.'], fussnoten: [{ n: 1, frei: 'Autor, Titel, Ort Jahr, S. 00' }] } }],
    _editor: { pruefen: ['Seitenzahl des Belegs nachschlagen.'], ausgelassen: [] }
  };

  function regeln(modus) {
    var r = [
      'Übernimm nur, was im Datensatz steht oder in der Fachliteratur gesichert ist. Erfinde keine Orte, Jahre, Koordinaten, Zitate oder Seitenzahlen. Fehlt eine Pflichtangabe, lass den Eintrag weg und nenne ihn in "_editor.ausgelassen" mit Grund.',
      'Jahre als ganze Zahlen, v. Chr. negativ: 2560 v. Chr. = -2560, 117 n. Chr. = 117. Bei „um“, „ca.“ oder Spannen das übliche Jahr nehmen und "unsicher": true setzen.',
      'Schreibe Umstrittenes als umstritten („Manche Forschende datieren …, andere …“) – in "hinweis" der Ebene oder in der "beschreibung" des Objekts.',
      'Sprache: Deutsch, verständlich für Schülerinnen und Schüler der Sekundarstufe I. "beschreibung" je Objekt höchstens zwei kurze Sätze.',
      '"belege" und "quellen" nennen echte bibliografische Angaben: den Datensatz selbst (Titel, Herausgeber, Jahr, Lizenz, Link) und Literatur, die im Datensatz genannt ist. Keine erfundenen Titel, keine Seitenzahlen aus dem Gedächtnis.',
      'Keine personenbezogenen Daten lebender Personen.'
    ];
    if (modus !== 'aenderung') r.splice(1, 0,
      'Koordinaten als [Länge, Breite] in Dezimalgrad mit höchstens 3 Nachkommastellen – zuerst Ost/West, dann Nord/Süd (Kairo: [31.236, 30.044]). Westliche Länge und südliche Breite negativ. Prüfe, dass jeder Ort in der richtigen Gegend liegt.',
      '"typ": "punkt" für Orte ("koordinaten": [lng, lat]), "linie" für Wege, Grenzen, Mauern, Flüsse ("koordinaten": [[lng, lat], …], mindestens 2 Punkte), "flaeche" für Gebiete ("koordinaten": [[lng, lat], …], mindestens 3 Eckpunkte, Ring nicht schließen).',
      '"id" (Ebene und Objekte): nur Kleinbuchstaben, Ziffern und Bindestriche, ä → ae, ö → oe, ü → ue, ß → ss; jede Objekt-id nur einmal.',
      '"von" ist das Jahr, ab dem das Objekt auf dem Globus erscheint (z. B. Bau, Gründung). "bis" weglassen, wenn es bis heute besteht oder sichtbar bleiben soll.',
      '"farbe": eine gut sichtbare Hex-Farbe wie #e0b040, passend zum Thema.');
    if (modus === 'reiche' || modus === 'tafelbild') r.splice(2, 4);   // Regeln nur für Themenebenen
    return r;
  }

  function prompt(o) {
    o = o || {};
    var modus = ['aenderung', 'reiche', 'tafelbild'].indexOf(o.modus) >= 0 ? o.modus : 'neue-ebene', quelle = ['karte', 'text'].indexOf(o.quelle) >= 0 ? o.quelle : 'daten';
    var WAS = { daten: 'Datensatz', karte: 'Karte', text: 'Text' }[quelle], DEN = { daten: 'den Datensatz', karte: 'die Karte', text: 'den Text' }[quelle];
    var daten = String(o.datensatz || '').trim();
    var L = [];
    L.push('Du hilfst mir, Daten für **ChronoGlobe** aufzubereiten – einen interaktiven Geschichtsglobus mit Zeitleiste für den Schulunterricht.');
    L.push('');
    if (modus === 'neue-ebene') {
      L.push('## Aufgabe');
      L.push('Wandle ' + DEN + (daten ? ' unten' : ' im Anhang') + ' in **eine neue Themenebene** um: genau ein JSON-Objekt im Format "chronoglobe-beitrag/1" mit "art": "neue-ebene".' +
        (o.thema ? ' Thema der Ebene: ' + o.thema + '.' : ''));
    } else if (modus === 'reiche') {
      L.push('## Aufgabe');
      L.push('Leite aus ' + { daten: 'dem Datensatz', karte: 'der Karte', text: 'dem Text' }[quelle] + (daten ? ' unten' : ' im Anhang') + ' **Änderungen an den gezeichneten Gebieten eines Reiches** ab, auch für mehrere Zeitstände: genau ein JSON-Objekt im Format "chronoglobe-beitrag/1" mit "art": "aenderung".' +
        (o.reich ? ' Es geht um: ' + o.reich.name + ' ("ziel.id": "' + o.reich.id + '").' : '') + (o.thema ? ' Thema: ' + o.thema + '.' : ''));
      L.push('Jeder Eintrag in "vorschlag.gebiete" hat eine "aktion":');
      L.push('- "grenze": das Gebiet gibt es schon, die Grenze ist falsch. "id" und "datei" aus der Liste unten, "ring" ist die neue Außengrenze.');
      L.push('- "jahre": nur Name oder Jahre ändern. "id" und "datei" aus der Liste, ohne "ring".');
      L.push('- "entfernen": das Gebiet gehörte nicht dazu. "id" und "datei" aus der Liste.');
      L.push('- "neu": das Gebiet fehlt. Ohne "id", mit "ring".');
      L.push('"ring" ist eine Liste von 15 bis 80 Punkten [Länge, Breite] entlang der Außengrenze, ohne den ersten Punkt am Ende zu wiederholen. "bis": null bedeutet „bis heute“.');
      if (o.reich && o.reich.gebiete) { L.push(''); L.push('## Bisher gezeichnete Gebiete (id;datei;name;von;bis)'); L.push('```'); o.reich.gebiete.slice(0, 500).forEach(function (g) { L.push([g.id, g.datei, g.name, g.von, g.bis].join(';')); }); L.push('```'); }
    } else if (modus === 'tafelbild') {
      L.push('## Aufgabe');
      L.push('Entwirf aus ' + { daten: 'dem Datensatz', karte: 'der Karte', text: 'dem Text' }[quelle] + (daten ? ' unten' : ' im Anhang') + ' **ein Tafelbild** für den Geschichtsunterricht: genau ein JSON-Objekt im Format "chronoglobe-beitrag/1" mit "art": "tafelbild".' + (o.thema ? ' Thema: ' + o.thema + '.' : ''));
      L.push('- "fokuspunkte" sind 3 bis 8 Stationen auf dem Globus, zwischen denen die Lehrkraft springt. "alt" ist der Abstand der Kamera: 0.5 = eine Region, 1 = ein großes Land, 2.5 = halbe Erde.');
      L.push('- "zeitraum" begrenzt die Zeitleiste, "start.jahr" liegt darin. Ein Jahr 0 gibt es nicht.');
      L.push('- "texte" sind Schülertexte in drei Niveaus: A einfach (80 bis 100 Wörter), B mittel (130 bis 160), C anspruchsvoll (180 bis 220). Jede Sachaussage trägt ein Belegzeichen [n], das auf "fussnoten" verweist.');
      if (o.reiche && o.reiche.length) L.push('- "reiche.aktiv": ids der Reiche, die am Anfang zu sehen sind. Möglich sind: ' + o.reiche.map(function (r) { return r.id + ' (' + r.name + ')'; }).join(', ') + '.');
    } else {
      L.push('## Aufgabe');
      L.push('Formuliere aus dem Material **einen Änderungsvorschlag** an bestehenden Daten des Globus: genau ein JSON-Objekt im Format "chronoglobe-beitrag/1" mit "art": "aenderung".' +
        (o.thema ? ' Es geht um: ' + o.thema + '.' : ''));
      L.push('Erlaubte Werte für "ziel.bereich": ' + Object.keys(Themen.BEREICHE).map(function (k) { return '"' + k + '" (' + Themen.BEREICHE[k] + ')'; }).join(', ') + '.');
      L.push('"ziel.name" ist der Name des Objekts, wie er auf dem Globus heißt (z. B. ein Provinz-, Orts- oder Routenname). "vorschlag.felder" nur für neue Werte von name, von oder bis.');
    }
    L.push('');
    L.push('## Regeln');
    regeln(modus).forEach(function (r, i) { L.push((i + 1) + '. ' + r); });
    L.push('');
    if (quelle === 'karte') {
      L.push('## Die Karte einpassen');
      L.push('1. Lies zuerst Titel, Legende, Stand (Jahr), Gradnetz und Maßstab. Nenne den Atlas mit Titel, Ort, Jahr und Seite als Beleg, soweit er zu erkennen ist.');
      L.push('2. Suche mindestens sechs Passpunkte, deren heutige Lage du sicher kennst (Städte, Flussmündungen, Kaps, Inseln), verteilt über die ganze Karte. Rechne mit ihnen Bildpositionen in Länge und Breite um.');
      L.push('3. Prüfe danach drei weitere bekannte Orte. Schreibe Passpunkte und geschätzte Abweichung in Kilometern in "_editor.pruefen".');
      L.push('4. Übernimm nur, was die Karte wirklich zeigt. Unleserliches kommt in "_editor.ausgelassen". Grenzen, die auf der Karte gestrichelt oder schraffiert sind, sind unsicher.');
      L.push('5. Gib Grenzen als eigene, vereinfachte Punktfolge wieder. Wenn du die Karte nicht sehen oder nicht einpassen kannst, sag das, statt Koordinaten zu raten.');
      L.push('');
    }
    L.push('## Anweisungen für den Editor');
    L.push('Füge dem JSON ein Feld "_editor" hinzu. Der Editor von ChronoGlobe liest es beim Einfügen:');
    if (modus === 'neue-ebene') {
      L.push('- "karte": { "zentrum": [lng, lat], "zoom": 1–40 } – Kartenausschnitt, in dem alle Objekte gut zu sehen sind (1 = ganze Welt, 10 ≈ ein Land, 30 ≈ eine Region).');
      L.push('- "jahr": ein Jahr, in dem möglichst viele Objekte sichtbar sind.');
    }
    L.push('- "pruefen": Liste kurzer Hinweise, was ein Mensch vor dem Einreichen nachprüfen soll (unsichere Lagen, umstrittene Jahre, Umrechnungen).');
    L.push('- "ausgelassen": Liste der Einträge aus dem Datensatz, die du weglassen musstest, jeweils mit Grund.');
    L.push('');
    L.push('## Beispiel für das Format (Inhalte sind nur Muster, nicht übernehmen)');
    L.push('```json');
    L.push(JSON.stringify({ 'neue-ebene': BEISPIEL, aenderung: BEISPIEL_AENDERUNG, reiche: BEISPIEL_REICHE, tafelbild: BEISPIEL_TAFELBILD }[modus], null, 2).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2]'));
    L.push('```');
    L.push('');
    if (o.hinweise && String(o.hinweise).trim()) { L.push('## Zusätzliche Wünsche'); L.push(String(o.hinweise).trim()); L.push(''); }
    L.push('## ' + WAS + (o.dateiname ? ' (' + o.dateiname + ')' : ''));
    L.push(daten ? '```\n' + daten + '\n```' : WAS + ' siehe Anhang dieser Nachricht. Ist nichts angehängt, bitte mich darum und rate nicht.');
    L.push('');
    L.push('## Antwort');
    L.push('Antworte ausschließlich mit dem fertigen JSON in einem einzigen ```json-Codeblock, ohne weiteren Text davor oder danach.');
    return L.join('\n');
  }

  /* ---------- Antwort der KI einlesen ---------- */
  // Zeilen- und Blockkommentare entfernen, aber nicht innerhalb von Zeichenketten (URLs!)
  function ohneKommentare(t) {
    var out = '', inStr = false;
    for (var i = 0; i < t.length; i++) {
      var c = t[i];
      if (inStr) { out += c; if (c === '\\') { out += t[++i] || ''; } else if (c === '"') inStr = false; continue; }
      if (c === '"') { inStr = true; out += c; continue; }
      if (c === '/' && t[i + 1] === '/') { while (i < t.length && t[i] !== '\n') i++; out += '\n'; continue; }
      if (c === '/' && t[i + 1] === '*') { var e = t.indexOf('*/', i + 2); i = e < 0 ? t.length : e + 1; continue; }
      out += c;
    }
    return out;
  }
  function jsonAusText(text) {
    var t = String(text || '').trim(), m = /```(?:json|JSON)?\s*\n([\s\S]*?)```/.exec(t);
    if (m) t = m[1].trim();
    else { var a = t.search(/[{[]/), b = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']')); if (a >= 0 && b > a) t = t.slice(a, b + 1); }
    var hinweise = [];
    try { return { wert: JSON.parse(t), hinweise: hinweise }; } catch (e1) {
      // häufige Fehler von Sprachmodellen reparieren: Kommentare, Kommas vor } ], typografische Anführungszeichen
      var r = ohneKommentare(t.replace(/[“”„]/g, '"')).replace(/,\s*([}\]])/g, '$1');
      try { hinweise.push('JSON repariert (Kommentare, Kommas oder Anführungszeichen)'); return { wert: JSON.parse(r), hinweise: hinweise }; }
      catch (e2) { return { fehler: 'Kein gültiges JSON: ' + e1.message }; }
    }
  }
  function zahl(x) {
    if (typeof x === 'number') return isFinite(x) ? x : null;
    if (typeof x !== 'string') return null;
    var s = x.trim().replace(/\s/g, '').replace(/^(um|ca\.?|etwa|circa)/i, ''), m = /^(\d+)(v\.?Chr\.?|BC|BCE|v\.u\.Z\.?)$/i.exec(s);
    if (m) return -Number(m[1]);
    s = s.replace(/(n\.?Chr\.?|AD|CE|u\.Z\.?)$/i, '').replace(',', '.').replace('−', '-');
    var n = Number(s); return s !== '' && isFinite(n) ? n : null;
  }
  function eindeutigeIds(objekte, hinweise) {
    var vergeben = {}, n = 0;
    objekte.forEach(function (o) {
      var id = /^[a-z0-9][a-z0-9-]{1,59}$/.test(o.id || '') ? o.id : Themen.slug(o.name || o.id || 'objekt');
      if (id.length < 2) id = id + '-1';
      var x = id, k = 1; while (vergeben[x]) x = id.slice(0, 55) + '-' + (++k);
      if (x !== o.id) n++;
      o.id = x; vergeben[x] = 1;
    });
    if (n) hinweise.push(n + ' Objekt-ids ergänzt oder vereinheitlicht');
  }
  /* Objekt säubern: Zahlen aus Text, Geometrie prüfen; gibt null zurück, wenn nichts zu retten ist */
  function objektSaeubern(o, hinweise) {
    if (!o || typeof o !== 'object') return null;
    var x = Object.assign({}, o);
    ['von', 'bis'].forEach(function (k) { if (x[k] != null) { var z = zahl(x[k]); x[k] = z == null ? null : Math.round(z); } });
    if (x.bis == null) delete x.bis;
    if (!x.typ) x.typ = Array.isArray(x.koordinaten) && typeof x.koordinaten[0] === 'number' ? 'punkt' : 'linie';
    var p = function (q) { return Array.isArray(q) && q.length >= 2 ? [Math.round(zahl(q[0]) * 1000) / 1000, Math.round(zahl(q[1]) * 1000) / 1000] : null; };
    if (x.typ === 'punkt') x.koordinaten = p(x.koordinaten);
    else if (Array.isArray(x.koordinaten)) {
      var k = x.koordinaten.map(p).filter(Boolean);
      if (x.typ === 'flaeche' && k.length > 3 && k[0][0] === k[k.length - 1][0] && k[0][1] === k[k.length - 1][1]) k.pop();
      x.koordinaten = k;
    }
    return x;
  }
  /* Liegen (fast) alle Punkte so, als wären Länge und Breite vertauscht? (|Breite| > 90 nur bei vertauschten Werten möglich) */
  function vertauschtVerdacht(objekte) {
    var n = 0, alle = 0;
    objekte.forEach(function (o) { (o.typ === 'punkt' ? [o.koordinaten] : o.koordinaten || []).forEach(function (q) { if (!q) return; alle++; if (Math.abs(q[1]) > 90 && Math.abs(q[0]) <= 90) n++; }); });
    return alle && n / alle > 0.5;
  }
  function tauschen(objekte) {
    objekte.forEach(function (o) {
      if (o.typ === 'punkt') { if (o.koordinaten) o.koordinaten = [o.koordinaten[1], o.koordinaten[0]]; }
      else o.koordinaten = (o.koordinaten || []).map(function (q) { return [q[1], q[0]]; });
    });
  }
  function ebeneSaeubern(e, hinweise) {
    e = Object.assign({ format: 'chronoglobe-ebene/1' }, e);
    if (!e.format) e.format = 'chronoglobe-ebene/1';
    if (!e.id && e.name) e.id = Themen.slug(e.name);
    if (!Array.isArray(e.quellen)) e.quellen = e.quellen ? [e.quellen] : [];
    e.quellen = e.quellen.map(function (q) { return typeof q === 'string' ? { zitat: q } : q; });
    var vorher = (e.objekte || []).length;
    e.objekte = (e.objekte || []).map(function (o) { return objektSaeubern(o, hinweise); }).filter(Boolean);
    if (e.objekte.length < vorher) hinweise.push((vorher - e.objekte.length) + ' unbrauchbare Objekte entfernt');
    if (vertauschtVerdacht(e.objekte)) { tauschen(e.objekte); hinweise.push('Länge und Breite waren vertauscht und wurden getauscht – bitte auf der Karte prüfen'); }
    eindeutigeIds(e.objekte, hinweise);
    return e;
  }
  /* Tafelbild der KI auf die erlaubten Felder bringen; Lücken füllt der Editor */
  function tafelbildSaeubern(b) {
    var t = b.tafelbild = b.tafelbild || {}, d = t.daten || t; t = b.tafelbild = { id: Themen.slug(t.id || d.titel), name: d.titel || '', neu: true, daten: {} };
    Object.keys(Themen.TB_FELDER).forEach(function (k) { if (d[k] !== undefined) t.daten[k] = d[k]; }); d = t.daten;
    ['von', 'bis'].forEach(function (k) { if (d.zeitraum && d.zeitraum[k] != null) d.zeitraum[k] = Math.round(zahl(d.zeitraum[k])); }); if (d.start && d.start.jahr != null) d.start.jahr = Math.round(zahl(d.start.jahr));
    if (Array.isArray(d.fokuspunkte)) d.fokuspunkte = d.fokuspunkte.filter(Boolean).map(function (f) { var x = { id: Themen.slug(f.id || f.name), name: f.name, knopf: f.knopf || f.name, lat: zahl(f.lat), lng: zahl(f.lng), alt: f.alt === 'standard' ? f.alt : Math.max(0.05, Math.min(6, zahl(f.alt) || 1)) }; if (f.jahr != null && zahl(f.jahr)) x.jahr = Math.round(zahl(f.jahr)); return x; });
    b.texte = (Array.isArray(b.texte) ? b.texte : []).filter(Boolean).map(function (x, i) {
      var q = x.daten || x, y = { titel: q.titel || '', kurz: q.kurz || '', farbe: /^#[0-9a-fA-F]{6}$/.test(q.farbe) ? q.farbe : '#ffcf6b', niveaus: q.niveaus || {}, glossar: q.glossar || [], auftraege: q.auftraege || [], fussnoten: (q.fussnoten || []).map(function (f, j) { return typeof f === 'string' ? { n: j + 1, frei: f } : { n: +f.n || j + 1, frei: String(f.frei || f.zitat || f.beleg || '') }; }) };
      return { id: Themen.slug(x.id || y.titel || 'text-' + (i + 1)), name: y.titel, neu: true, daten: y };
    });
    d.schuelertexte = b.texte.map(function (x) { return x.id; });
  }
  function antwortLesen(text) {
    var j = jsonAusText(text);
    if (j.fehler) {   // fertige Tabelle statt einer KI-Antwort
      var tab = importieren(text); if (tab.fehler) return { fehler: [j.fehler] };
      j = { wert: { format: 'chronoglobe-ebene/1', objekte: tab.objekte }, hinweise: tab.hinweise };
    }
    var w = j.wert, hinweise = j.hinweise, b;
    if (Array.isArray(w)) { w = { format: 'chronoglobe-ebene/1', objekte: w }; hinweise.push('Liste von Objekten als Ebene übernommen'); }
    if (w && w.type === 'FeatureCollection') { var g = geojsonZuObjekte(w, hinweise); w = { format: 'chronoglobe-ebene/1', objekte: g }; hinweise.push('GeoJSON in eine Ebene umgewandelt'); }
    if (w && (w.format === 'chronoglobe-ebene/1' || (w.objekte && !w.art))) {
      b = { format: 'chronoglobe-beitrag/1', art: 'neue-ebene', titel: w.name ? 'Neue Ebene: ' + w.name : '', begruendung: '', belege: (w.quellen || []).slice(), ebene: w, _editor: w._editor };
      delete w._editor; hinweise.push('Nur eine Ebene erhalten – Beitrag drumherum ergänzt (Titel, Begründung, Belege bitte prüfen)');
    } else b = w;
    if (!b || typeof b !== 'object') return { fehler: ['Die Antwort enthält kein JSON-Objekt'] };
    var editor = b._editor && typeof b._editor === 'object' ? b._editor : {}; delete b._editor;
    b.format = 'chronoglobe-beitrag/1';
    if (!b.art) b.art = b.ebene ? 'neue-ebene' : 'aenderung';
    if (!Array.isArray(b.belege)) b.belege = b.belege ? [b.belege] : [];
    b.belege = b.belege.map(function (q) { return typeof q === 'string' ? { zitat: q } : q; });
    if (b.art === 'neue-ebene') b.ebene = ebeneSaeubern(b.ebene || {}, hinweise);
    if (b.art === 'aenderung') {
      b.ziel = b.ziel || {}; b.vorschlag = b.vorschlag || { text: '' };
      var f = b.vorschlag.felder || {}; ['von', 'bis'].forEach(function (k) { if (f[k] != null) f[k] = zahl(f[k]) == null ? null : Math.round(zahl(f[k])); });
      if (Array.isArray(b.vorschlag.gebiete)) b.vorschlag.gebiete = b.vorschlag.gebiete.filter(Boolean).map(function (g) {
        var x = {}; ['aktion', 'id', 'datei', 'name', 'teil', 'beleg', 'bisher'].forEach(function (k) { if (g[k] != null) x[k] = g[k]; });
        ['von', 'bis'].forEach(function (k) { var z = zahl(g[k]); x[k] = z == null || z >= 9999 ? null : Math.round(z); });
        if (Array.isArray(g.ring)) { var o = { typ: 'flaeche', koordinaten: g.ring }; o = objektSaeubern(o, hinweise); if (vertauschtVerdacht([o])) { tauschen([o]); hinweise.push('Länge und Breite waren vertauscht und wurden getauscht'); } x.ring = o.koordinaten; }
        return x;
      });
      if (b.vorschlag.geometrie) { var go = objektSaeubern(b.vorschlag.geometrie, hinweise); b.vorschlag.geometrie = { typ: go.typ, koordinaten: go.koordinaten }; }
    }
    if (b.art === 'tafelbild') tafelbildSaeubern(b);
    ['pruefen', 'ausgelassen'].forEach(function (k) { if (!Array.isArray(editor[k])) editor[k] = editor[k] ? [String(editor[k])] : []; });
    return { beitrag: b, editor: editor, hinweise: hinweise, fehler: Themen.beitragPruefen(b) };
  }

  /* ---------- Direkter Import: GeoJSON, CSV, JSON-Liste ---------- */
  var FELD = {
    name: /^(name|titel|title|label|bezeichnung|ort|site|place)$/i,
    lat: /^(lat|latitude|breite|breitengrad|y)$/i, lng: /^(lng|lon|long|longitude|laenge|länge|längengrad|x)$/i,
    von: /^(von|start|beginn|begin|from|jahr|year|date|datum|anfang)$/i, bis: /^(bis|ende|end|to|until)$/i,
    beschreibung: /^(beschreibung|description|desc|text|info|notiz|note)$/i, beleg: /^(beleg|quelle|source|reference|ref|literatur)$/i,
    typ: /^(typ|type|art|kategorie|category)$/i, unsicher: /^(unsicher|uncertain)$/i
  };
  function feldWert(obj, art) { for (var k in obj) if (FELD[art].test(k) && obj[k] != null && obj[k] !== '') return obj[k]; return null; }
  function ausEintrag(p, geo) {
    var o = { name: String(feldWert(p, 'name') || '').trim(), von: zahl(feldWert(p, 'von')), bis: zahl(feldWert(p, 'bis')) };
    var be = feldWert(p, 'beschreibung'), bl = feldWert(p, 'beleg'); if (be) o.beschreibung = String(be); if (bl) o.beleg = String(bl);
    var u = feldWert(p, 'unsicher'); if (u === true || /^(ja|yes|true|1|x)$/i.test(String(u || ''))) o.unsicher = true;
    if (geo) { o.typ = geo.typ; o.koordinaten = geo.koordinaten; }
    else { var la = zahl(feldWert(p, 'lat')), ln = zahl(feldWert(p, 'lng')); if (la != null && ln != null) { o.typ = 'punkt'; o.koordinaten = [ln, la]; } }
    if (o.von != null) o.von = Math.round(o.von); if (o.bis != null) o.bis = Math.round(o.bis); else delete o.bis;
    return o;
  }
  function geojsonZuObjekte(fc, hinweise) {
    var out = [], ohne = 0;
    (fc.features || []).forEach(function (f) {
      var g = f && f.geometry; if (!g) { ohne++; return; }
      var teile = [];
      if (g.type === 'Point') teile.push({ typ: 'punkt', koordinaten: g.coordinates });
      else if (g.type === 'MultiPoint') g.coordinates.forEach(function (c) { teile.push({ typ: 'punkt', koordinaten: c }); });
      else if (g.type === 'LineString') teile.push({ typ: 'linie', koordinaten: g.coordinates });
      else if (g.type === 'MultiLineString') g.coordinates.forEach(function (c) { teile.push({ typ: 'linie', koordinaten: c }); });
      else if (g.type === 'Polygon') teile.push({ typ: 'flaeche', koordinaten: g.coordinates[0].slice(0, -1) });
      else if (g.type === 'MultiPolygon') g.coordinates.forEach(function (c) { teile.push({ typ: 'flaeche', koordinaten: c[0].slice(0, -1) }); });
      else { ohne++; return; }
      teile.forEach(function (t, i) { var o = ausEintrag(f.properties || {}, t); if (teile.length > 1) o.name = (o.name || 'Teil') + ' (' + (i + 1) + ')'; out.push(o); });
    });
    if (ohne) hinweise.push(ohne + ' Features ohne verwendbare Geometrie ausgelassen');
    return out;
  }
  function csvZeilen(text) {
    var kopf = text.split(/\r?\n/)[0], trenner = [';', '\t', ','].sort(function (a, b) { return kopf.split(b).length - kopf.split(a).length; })[0];
    var zeilen = [], feld = '', zeile = [], q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) { if (c === '"' && text[i + 1] === '"') { feld += '"'; i++; } else if (c === '"') q = false; else feld += c; }
      else if (c === '"') q = true;
      else if (c === trenner) { zeile.push(feld); feld = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; zeile.push(feld); zeilen.push(zeile); zeile = []; feld = ''; }
      else feld += c;
    }
    if (feld || zeile.length) { zeile.push(feld); zeilen.push(zeile); }
    zeilen = zeilen.filter(function (z) { return z.some(function (x) { return x.trim(); }); });
    var h = (zeilen.shift() || []).map(function (x) { return x.trim(); });
    return zeilen.map(function (z) { var o = {}; h.forEach(function (k, j) { o[k] = (z[j] || '').trim(); }); return o; });
  }
  function importieren(text, dateiname) {
    var hinweise = [], objekte = [], t = String(text || '').trim();
    if (!t) return { fehler: ['Die Datei ist leer'] };
    if (/^[{[]/.test(t)) {
      var j = jsonAusText(t); if (j.fehler) return { fehler: [j.fehler] };
      var w = j.wert;
      if (w && w.type === 'FeatureCollection') objekte = geojsonZuObjekte(w, hinweise);
      else if (w && w.type === 'Feature') objekte = geojsonZuObjekte({ features: [w] }, hinweise);
      else if (w && w.format === 'chronoglobe-beitrag/1' && w.ebene) objekte = w.ebene.objekte || [];
      else if (w && (w.format === 'chronoglobe-ebene/1' || Array.isArray(w.objekte))) objekte = w.objekte || [];
      else if (Array.isArray(w)) objekte = w.map(function (x) { return x && (x.koordinaten || x.typ) ? x : ausEintrag(x || {}); });
      else return { fehler: ['Unbekanntes JSON: erwartet GeoJSON, eine Ebene oder eine Liste von Einträgen'] };
    } else objekte = csvZeilen(t).map(function (z) { return ausEintrag(z); });
    var vorher = objekte.length;
    objekte = objekte.map(function (o) { return objektSaeubern(o, hinweise); }).filter(function (o) {
      return o && (o.typ === 'punkt' ? !!o.koordinaten : o.koordinaten && o.koordinaten.length >= (o.typ === 'flaeche' ? 3 : 2));
    });
    if (objekte.length < vorher) hinweise.push((vorher - objekte.length) + ' Einträge ohne Koordinaten ausgelassen');
    objekte.forEach(function (o, i) { if (!o.name) o.name = 'Eintrag ' + (i + 1); });
    if (vertauschtVerdacht(objekte)) { tauschen(objekte); hinweise.push('Länge und Breite waren vertauscht und wurden getauscht'); }
    var ohneJahr = objekte.filter(function (o) { return o.von == null; }).length;
    if (ohneJahr) hinweise.push(ohneJahr + ' Objekte ohne Jahr – bitte „von“ ergänzen');
    eindeutigeIds(objekte, hinweise);
    if (!objekte.length) return { fehler: ['Keine Einträge mit Koordinaten gefunden' + (dateiname ? ' in ' + dateiname : '') + '. CSV braucht Spalten wie name, lat, lng (oder breite, laenge).'] };
    return { objekte: objekte, hinweise: hinweise };
  }

  var KI = { prompt: prompt, antwortLesen: antwortLesen, importieren: importieren, tauschen: tauschen, zahl: zahl, BEISPIEL: BEISPIEL, BEISPIEL_REICHE: BEISPIEL_REICHE, BEISPIEL_TAFELBILD: BEISPIEL_TAFELBILD };
  if (typeof module !== 'undefined' && module.exports) module.exports = KI; else wurzel.KI = KI;
})(typeof self !== 'undefined' ? self : this);
