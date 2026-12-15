/* ChronoGlobe · Sprache der Oberfläche, der Inhalte und der Schriftrollen (Deutsch, Englisch, Französisch, Farsi,
   Spanisch, Ukrainisch).

   Zwei Wege, die sich ergänzen:
   1. Schlüssel: data/sprache.json { "texte": { "schlüssel": { "en": …, "fr": …, "fa": …, "es": …, "uk": …, "ar": … } } }.
      Deutsch steht im Code (T(schlüssel, deutscher Text)) bzw. im HTML (data-i18n, data-i18n-title, data-i18n-ph).
   2. Wörterbuch für alle übrigen Texte, auch Inhalte aus data/*.json und dem Tafelbild:
      data/sprache/<sprache>.json und tafelbilder/<id>/sprache.<sprache>.json (tafelbild.json → "uebersetzung").
        { "texte":  { "Deutscher Text": "Übersetzung", … },
          "bleibt": [ "Carrhae", "Shiji 123", … ],   // Namen und Belege, die unverändert bleiben
          "muster": { "Stand: {0}": "As of {0}", "{#0} v. Chr.": "{#0} BC", … } }
      Schlüssel ist der deutsche Text selbst (Leerraum zusammengefasst, weiche Trennstriche entfernt).
      {0}, {1} … stehen für beliebigen Text, der seinerseits übersetzt wird; {#0} … nur für Zahlen.
      Ist eine andere Sprache als Deutsch gewählt, übersetzt ein MutationObserver jeden Textknoten und die Attribute
      title, placeholder, aria-label, sobald app.js sie schreibt. So muss der Code der Engine nicht angepasst werden.
      Was fehlt, bleibt deutsch und wird gesammelt: CGSprache.fehlend() (Werkzeug: tools/sprache_fehlend.py).
      Nicht übersetzt werden Bereiche mit translate="no" oder data-i18n-aus (Schriftrollen haben eigene Dateien,
      Lehrerhinweise bleiben deutsch).
   - Schriftrollen-Inhalte eines Tafelbilds: vignetten.<sprache>.json im Tafelbild-Ordner (siehe docs/VIGNETTEN.md).
   - Die gewählte Sprache gehört zum Zustand (getState/applyState, Schlüssel „sprache“). In Live-Sessions gibt die
     Lehrkraft sie vor; mit dem Schülerrecht „sprache: selbst“ dürfen Schüler:innen auf dem eigenen Gerät wählen.
   - Gespeichert wird nur auf dem eigenen Gerät (localStorage), nichts Personenbezogenes. */
(function () {
  'use strict';
  var LISTE = [
    { code: 'de', name: 'Deutsch', kurz: 'DE' },
    { code: 'en', name: 'English', kurz: 'EN' },
    { code: 'fr', name: 'Français', kurz: 'FR' },
    { code: 'fa', name: 'فارسی', kurz: 'FA', rtl: true },
    { code: 'es', name: 'Español', kurz: 'ES' },
    { code: 'uk', name: 'Українська', kurz: 'UA' },
    { code: 'ar', name: 'العربية', kurz: 'AR', rtl: true }
  ];
  var CODES = LISTE.map(function (x) { return x.code; });
  var LS = 'chronoglobe.sprache';
  var TEXTE = {}, geladen = null, hoerer = [];
  function gueltig(c) { return CODES.indexOf(c) >= 0; }
  var start = (function () {
    var m = /[?&]sprache=([a-z]{2})\b/.exec(location.search);
    if (m && gueltig(m[1])) return m[1];
    try { var s = localStorage.getItem(LS); if (gueltig(s)) return s; } catch (e) {}
    return 'de';
  })();
  var aktuell = start;

  function t(k, de) {
    if (aktuell === 'de') return de;
    var e = TEXTE[k];
    return (e && e[aktuell]) || de;
  }
  function rtl(c) { c = c || aktuell; return LISTE.some(function (x) { return x.code === c && x.rtl; }); }

  /* ---------- Wörterbuch ---------- */
  var WB = {};          // sprache → { texte: Map, muster: [{ re, ziel, zahlen }], ziffern }
  var WB_LADEN = {};    // sprache → Promise
  var FEHLT = new Map();   // deutscher Text → Anzahl (nur für die gerade gewählte Sprache)
  var CACHE = new Map();
  var PERS = '۰۱۲۳۴۵۶۷۸۹', ARAB = '٠١٢٣٤٥٦٧٨٩';

  function norm(s) { return s.replace(/\u00ad/g, '').replace(/[\s\u00a0]+/g, ' ').trim(); }
  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  /* Muster: {0} beliebiger Text (kürzester Treffer, wird mitübersetzt), {0+} längster Treffer, {0=} bleibt unverändert
     (z. B. Seitenangaben), {#0} Zahl. In der Übersetzung steht jeweils nur {0} bzw. {#0}. */
  function musterBauen(quelle, ziel) {
    var namen = [], re = '';
    norm(quelle).split(/(\{#?\d+[+=]?\})/).forEach(function (teil) {
      var m = /^\{(#?)(\d+)([+=]?)\}$/.exec(teil);
      if (m) { namen.push({ n: m[2], zahl: !!m[1], fest: m[3] === '=' }); re += m[1] ? '(-?\\d[\\d.,/]*)' : m[3] === '+' ? '(.+)' : '(.+?)'; }
      else re += escRe(teil);
    });
    return { re: new RegExp('^' + re + '$'), namen: namen, ziel: ziel };
  }
  function aufnehmen(sp, d) {
    var w = WB[sp] || (WB[sp] = { texte: new Map(), muster: [], ziffern: null });
    if (!d) return w;
    if (d.ziffern) w.ziffern = d.ziffern;
    Object.keys(d.texte || {}).forEach(function (k) { if (d.texte[k]) w.texte.set(norm(k), d.texte[k]); });
    // „bleibt“: Namen und Belege, die absichtlich unverändert bleiben (zählen nicht als fehlend)
    (d.bleibt || []).forEach(function (k) { var n = norm(k); if (!w.texte.has(n)) w.texte.set(n, k); });
    // spätere Dateien (Tafelbild) gehen vor: ihre Muster kommen nach vorn
    var neu = Object.keys(d.muster || {}).filter(function (k) { return d.muster[k]; }).map(function (k) { return musterBauen(k, d.muster[k]); });
    w.muster = neu.concat(w.muster);
    CACHE.clear(); delete ZIELE[sp]; STAND++;
    if (sp === aktuell) FEHLT.clear();
    return w;
  }
  function ziffern(s, w) {
    var z = w && (w.ziffern === 'persisch' ? PERS : w.ziffern === 'arabisch' ? ARAB : null);
    return z ? String(s).replace(/\d/g, function (d) { return z[+d]; }) : String(s);
  }

  /* Einen Text in die gewählte Sprache bringen; ohne Treffer bleibt er, wie er ist (null = kein Treffer) */
  function suchen(k, w, tiefe) {
    if (!k) return null;
    var v = w.texte.get(k);
    if (v != null) return v;
    if (tiefe > 3 || !/[A-Za-zÄÖÜäöüß]/.test(k)) return null;
    for (var i = 0; i < w.muster.length; i++) {
      var m = w.muster[i], r = m.re.exec(k);
      if (!r) continue;
      var aus = m.ziel;
      m.namen.forEach(function (nm, j) {
        var wert = r[j + 1], ue = nm.zahl ? ziffern(wert, w) : nm.fest ? wert : suchen(norm(wert), w, tiefe + 1);
        if (ue == null) { ue = wert; if (/[A-Za-zÄÖÜäöüß]{2}/.test(wert)) FEHLT.set(norm(wert), (FEHLT.get(norm(wert)) || 0) + 1); }
        aus = aus.split('{' + (nm.zahl ? '#' : '') + nm.n + '}').join(ue);
      });
      return aus;
    }
    return null;
  }
  var ZIELE = {};   // sprache → Set aller Übersetzungen (Schlüssel-Weg und Wörterbuch): so etwas fehlt nicht
  function schonUebersetzt(k, sp) {
    var z = ZIELE[sp];
    if (!z) {
      z = ZIELE[sp] = new Set();
      Object.keys(TEXTE).forEach(function (x) { if (TEXTE[x][sp]) z.add(norm(TEXTE[x][sp])); });
      if (WB[sp]) WB[sp].texte.forEach(function (v) { z.add(norm(v)); });
    }
    return z.has(k);
  }
  function ue(text, sp) {
    sp = sp || aktuell;
    if (sp === 'de' || text == null) return text;
    var w = WB[sp]; if (!w) return text;
    var s = String(text), k = norm(s);
    if (!k) return s;
    var ck = sp + '\u0001' + k;
    if (CACHE.has(ck)) { var c = CACHE.get(ck); return c == null ? s : vorNach(s, c); }
    var r = suchen(k, w, 0);
    if (CACHE.size > 5000) CACHE.clear();
    CACHE.set(ck, r);
    if (r == null) { if (/[A-Za-zÄÖÜäöüß]{2}/.test(k) && !schonUebersetzt(k, sp)) FEHLT.set(k, (FEHLT.get(k) || 0) + 1); return s; }
    return vorNach(s, r);
  }
  // Leerraum am Anfang und Ende (zwischen Textknoten wichtig) bleibt erhalten
  function vorNach(s, r) { var a = /^[\s\u00a0]*/.exec(s)[0], b = /[\s\u00a0]*$/.exec(s)[0]; return a + r + (b.length < s.length ? b : ''); }

  /* ---------- Übersetzen im DOM ---------- */
  var STAND = 0;                 // zählt geladene Wörterbücher: Übersetzungen von vorher werden dann erneuert
  function kennung() { return aktuell + '#' + STAND; }
  var ORIG = new WeakMap();      // Textknoten → { de, tr, sp }
  var ATTR = new WeakMap();      // Element → { attr: { de, tr } }
  var ATTRS = ['title', 'placeholder', 'aria-label'];
  var beob = null;

  function ausgenommen(el) {
    for (var n = el; n && n.nodeType === 1; n = n.parentNode) {
      var tn = n.nodeName;
      if (tn === 'SCRIPT' || tn === 'STYLE' || tn === 'TEXTAREA' || tn === 'CODE' || tn === 'PRE') return true;
      if (n.hasAttribute('data-i18n-aus') || n.getAttribute('translate') === 'no') return true;
      if (n.hasAttribute('data-i18n')) return true;   // eigener Schlüssel (Weg 1)
    }
    return false;
  }
  function textKnoten(n) {
    var e = ORIG.get(n), d = n.data;
    if (e && d === e.tr) { if (e.sp === kennung()) return; d = e.de; }
    if (aktuell === 'de') { if (e) { if (n.data !== d) n.data = d; ORIG.delete(n); } return; }
    if (!d || !/[A-Za-zÄÖÜäöüß]/.test(d)) return;
    if (n.parentNode && ausgenommen(n.parentNode)) return;
    var tr = ue(d);
    ORIG.set(n, { de: d, tr: tr, sp: kennung() });
    if (tr !== n.data) n.data = tr;
  }
  function attribute(el) {
    var map = ATTR.get(el);
    ATTRS.forEach(function (a) {
      if (!el.hasAttribute(a) || a === 'title' && el.hasAttribute('data-i18n-title') || a === 'placeholder' && el.hasAttribute('data-i18n-ph')) return;
      var v = el.getAttribute(a), e = map && map[a], de = v;
      if (e && v === e.tr) { if (e.sp === kennung()) return; de = e.de; }
      if (aktuell === 'de') { if (e) { if (v !== de) el.setAttribute(a, de); delete map[a]; } return; }
      if (!/[A-Za-zÄÖÜäöüß]/.test(de)) return;
      if (ausgenommen(el)) return;
      var tr = ue(de);
      if (!map) { map = {}; ATTR.set(el, map); }
      map[a] = { de: de, tr: tr, sp: kennung() };
      if (tr !== v) el.setAttribute(a, tr);
    });
  }
  function baum(wurzel) {
    if (!wurzel) return;
    if (wurzel.nodeType === 3) { textKnoten(wurzel); return; }
    if (wurzel.nodeType !== 1 && wurzel.nodeType !== 9) return;
    if (wurzel.nodeType === 1) { if (ausgenommen(wurzel)) return; attribute(wurzel); }
    var tw = document.createTreeWalker(wurzel, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        if (n.nodeType === 1) {
          var tn = n.nodeName;
          if (tn === 'SCRIPT' || tn === 'STYLE' || tn === 'TEXTAREA' || n.hasAttribute('data-i18n-aus') || n.getAttribute('translate') === 'no') return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var n, texte = [], elemente = [];
    while ((n = tw.nextNode())) (n.nodeType === 3 ? texte : elemente).push(n);
    elemente.forEach(attribute); texte.forEach(textKnoten);
    if (document.title && wurzel === document) {
      if (document.title !== TITEL.tr) TITEL.de = document.title;
      TITEL.tr = aktuell === 'de' ? TITEL.de : ue(TITEL.de);
      document.title = TITEL.tr;
    }
  }
  var TITEL = { de: '', tr: null };
  function beobachten() {
    if (beob || typeof MutationObserver === 'undefined' || !document.body) return;
    beob = new MutationObserver(function (liste) {
      if (aktuell === 'de') return;
      for (var i = 0; i < liste.length; i++) {
        var m = liste[i];
        if (m.type === 'characterData') textKnoten(m.target);
        else if (m.type === 'attributes') attribute(m.target);
        else for (var j = 0; j < m.addedNodes.length; j++) baum(m.addedNodes[j]);
      }
    });
    beob.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  /* Feste Beschriftungen mit Schlüssel übersetzen. Der deutsche Text wird beim ersten Mal gemerkt. */
  function anwenden(wurzel) {
    (wurzel || document).querySelectorAll('[data-i18n]').forEach(function (n) {
      if (n.dataset.i18nDe == null) n.dataset.i18nDe = n.textContent;
      var x = t(n.dataset.i18n, null); n.textContent = x != null ? x : ue(n.dataset.i18nDe);
    });
    (wurzel || document).querySelectorAll('[data-i18n-title]').forEach(function (n) {
      if (n.dataset.i18nTitleDe == null) n.dataset.i18nTitleDe = n.title || '';
      var x = t(n.dataset.i18nTitle, null); n.title = x != null ? x : ue(n.dataset.i18nTitleDe);
    });
    (wurzel || document).querySelectorAll('[data-i18n-ph]').forEach(function (n) {
      if (n.dataset.i18nPhDe == null) n.dataset.i18nPhDe = n.placeholder || '';
      var x = t(n.dataset.i18nPh, null); n.placeholder = x != null ? x : ue(n.dataset.i18nPhDe);
    });
    document.documentElement.lang = aktuell;
    document.documentElement.classList.toggle('cg-rtl', rtl());
    document.querySelectorAll('select.cg-sprachwahl').forEach(function (s) {
      s.value = aktuell;
      var g = s.querySelector('option.ki-hinweis'); if (g) g.textContent = kiHinweis();   // in der gewählten Sprache
      if (window.CGMeldung) wunschZeigen(s);
    });
    if (!wurzel && (aktuell !== 'de' || beob)) { baum(document); beobachten(); }
  }

  function json(url) {
    return fetch(window.cgUrl ? cgUrl(url) : url).then(function (r) { if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); });
  }
  /* Wörterbuch einer Sprache: Kern, dann das Tafelbild (geht vor) */
  function woerterbuch(sp) {
    if (sp === 'de') return Promise.resolve(null);
    if (WB_LADEN[sp]) return WB_LADEN[sp];
    var tb = window.CG && CG.tafelbild, datei = tb && tb.uebersetzung && tb.uebersetzung[sp];
    WB_LADEN[sp] = json('data/sprache/' + sp + '.json').catch(function (e) { console.warn(e); return null; })
      .then(function (kern) {
        aufnehmen(sp, kern);
        if (!datei) return WB[sp];
        return json((tb.ordner || '') + datei).then(function (d) { return aufnehmen(sp, d); }, function (e) { console.warn(e); return WB[sp]; });
      });
    return WB_LADEN[sp];
  }

  function laden() {
    if (geladen) return geladen;
    var url = 'data/sprache.json';
    geladen = Promise.all([
      json(url).then(function (d) { TEXTE = (d && d.texte) || {}; ZIELE = {}; }).catch(function (e) { console.warn(e); }),
      woerterbuch(aktuell)
    ]).then(function () { anwenden(); return TEXTE; });
    return geladen;
  }

  /* quelle: „nutzer“ (eigene Wahl), „lehrer“/„tafelbild“ (aus dem Zustand), „start“ */
  function setzen(c, quelle) {
    if (!gueltig(c) || c === aktuell) return false;
    aktuell = c;
    FEHLT.clear();
    if (quelle === 'nutzer') { try { localStorage.setItem(LS, c); } catch (e) {} }
    // Schlüssel und Zustand sofort (Live-Sessions verlassen sich darauf), Wörterbuch sobald geladen (meist aus dem Cache)
    anwenden();
    hoerer.forEach(function (f) { try { f(c, quelle || 'nutzer'); } catch (e) { console.error(e); } });
    var w = woerterbuch(c);
    if (w) w.then(function () { if (aktuell === c) anwenden(); });
    return true;
  }

  /* Hinweis im Auswahlfeld über den übersetzten Sprachen: Sie sind mit KI übersetzt (Original: Deutsch).
     Steht jeweils in der gewählten Sprache. Bewusst eine gesperrte Zeile statt <optgroup>: Eine Gruppe rückt die
     Einträge ein und übernimmt in manchen Browsern den dunklen Hintergrund des Feldes; die Zeile lässt sich gestalten. */
  var KI_HINWEIS = { de: 'KI-übersetzt', en: 'AI-translated', fr: 'Traduit par IA', fa: 'ترجمه‌شده با هوش مصنوعی', es: 'Traducido con IA', uk: 'Перекладено ШІ', ar: 'مترجم بالذكاء الاصطناعي' };
  function kiHinweis() { return '— ' + (KI_HINWEIS[aktuell] || KI_HINWEIS.de) + ' —'; }
  function wunschText() { return '➕ ' + t('meld.option', 'Sprache wünschen …'); }
  function wunschZeigen(s) {
    var o = s.querySelector('option.cg-wunsch'); if (!o) return;
    o.textContent = wunschText(); o.hidden = o.disabled = CGMeldung.gesperrt();
  }
  /* Auswahlfeld (select) für eine Sprache; ändert die Sprache als eigene Wahl.
     Deutsch steht oben, darunter die gesperrte Hinweiszeile und die übrigen Sprachen. */
  function waehler(cls) {
    var s = document.createElement('select');
    s.className = 'cg-sprachwahl' + (cls ? ' ' + cls : '');
    s.setAttribute('translate', 'no');
    s.setAttribute('aria-label', 'Sprache / Language');
    s.title = 'Sprache / Language / Langue / زبان / Idioma / Мова / اللغة';
    LISTE.forEach(function (x) {
      if (x.code !== 'de' && !s.querySelector('option.ki-hinweis')) {
        var h = document.createElement('option'); h.className = 'ki-hinweis'; h.disabled = true; h.value = ''; h.textContent = kiHinweis();
        s.appendChild(h);
      }
      var o = document.createElement('option'); o.value = x.code; o.textContent = x.kurz + ' · ' + x.name; s.appendChild(o);
    });
    if (window.CGMeldung) {   // unter den Sprachen: Wunsch nach einer weiteren (GitHub-Issue, js/meldung.js)
      var w = document.createElement('option'); w.className = 'cg-wunsch'; w.value = '+wunsch'; w.textContent = wunschText();
      s.appendChild(w);
      ['pointerdown', 'focus'].forEach(function (e) { s.addEventListener(e, function () { wunschZeigen(s); }); });
    }
    s.value = aktuell;
    s.addEventListener('change', function () {
      if (s.value === '+wunsch') { s.value = aktuell; CGMeldung.oeffnen('sprache'); return; }
      setzen(s.value, 'nutzer');
    });
    return s;
  }

  window.CGSprache = {
    liste: LISTE,
    aktuell: function () { return aktuell; },
    t: t, ue: ue, rtl: rtl, setzen: setzen, laden: laden, anwenden: anwenden, waehler: waehler,
    abonnieren: function (f) { hoerer.push(f); },
    gueltig: gueltig,
    /* Noch nicht übersetzte Texte der gewählten Sprache, häufigste zuerst (für tools/sprache_fehlend.py) */
    fehlend: function () { return Array.from(FEHLT.entries()).sort(function (a, b) { return b[1] - a[1]; }).map(function (x) { return x[0]; }); }
  };
})();
