/* ChronoGlobe · Sprache der Oberfläche und der Schriftrollen (Deutsch, Englisch, Französisch, Farsi).

   - Die Übersetzungen stehen in data/sprache.json: { "texte": { "schlüssel": { "en": …, "fr": …, "fa": … } } }.
     Deutsch steht im Code (T(schlüssel, deutscher Text)) bzw. im HTML; fehlt eine Übersetzung, bleibt es deutsch.
   - Feste Beschriftungen in HTML: data-i18n="schlüssel" (Text), data-i18n-title="schlüssel" (Tooltip).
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
    { code: 'fa', name: 'فارسی', kurz: 'FA', rtl: true }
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
  function rtl(c) { return (c || aktuell) === 'fa'; }

  /* Feste Beschriftungen im HTML übersetzen. Der deutsche Text wird beim ersten Mal gemerkt. */
  function anwenden(wurzel) {
    (wurzel || document).querySelectorAll('[data-i18n]').forEach(function (n) {
      if (n.dataset.i18nDe == null) n.dataset.i18nDe = n.textContent;
      n.textContent = t(n.dataset.i18n, n.dataset.i18nDe);
    });
    (wurzel || document).querySelectorAll('[data-i18n-title]').forEach(function (n) {
      if (n.dataset.i18nTitleDe == null) n.dataset.i18nTitleDe = n.title || '';
      n.title = t(n.dataset.i18nTitle, n.dataset.i18nTitleDe);
    });
    (wurzel || document).querySelectorAll('[data-i18n-ph]').forEach(function (n) {
      if (n.dataset.i18nPhDe == null) n.dataset.i18nPhDe = n.placeholder || '';
      n.placeholder = t(n.dataset.i18nPh, n.dataset.i18nPhDe);
    });
    document.documentElement.lang = aktuell;
    document.documentElement.classList.toggle('cg-rtl', rtl());
    document.querySelectorAll('select.cg-sprachwahl').forEach(function (s) { s.value = aktuell; });
  }

  function laden() {
    if (geladen) return geladen;
    var url = 'data/sprache.json';
    geladen = fetch(window.cgUrl ? cgUrl(url) : url).then(function (r) { if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); })
      .then(function (d) { TEXTE = (d && d.texte) || {}; anwenden(); return TEXTE; })
      .catch(function (e) { console.warn(e); return TEXTE; });
    return geladen;
  }

  /* quelle: „nutzer“ (eigene Wahl), „lehrer“/„tafelbild“ (aus dem Zustand), „start“ */
  function setzen(c, quelle) {
    if (!gueltig(c) || c === aktuell) return false;
    aktuell = c;
    if (quelle === 'nutzer') { try { localStorage.setItem(LS, c); } catch (e) {} }
    anwenden();
    hoerer.forEach(function (f) { try { f(c, quelle || 'nutzer'); } catch (e) { console.error(e); } });
    return true;
  }

  /* Auswahlfeld (select) für eine Sprache; ändert die Sprache als eigene Wahl */
  function waehler(cls) {
    var s = document.createElement('select');
    s.className = 'cg-sprachwahl' + (cls ? ' ' + cls : '');
    s.setAttribute('aria-label', 'Sprache / Language');
    s.title = 'Sprache / Language / Langue / زبان';
    LISTE.forEach(function (x) { var o = document.createElement('option'); o.value = x.code; o.textContent = x.name; s.appendChild(o); });
    s.value = aktuell;
    s.addEventListener('change', function () { setzen(s.value, 'nutzer'); });
    return s;
  }

  window.CGSprache = {
    liste: LISTE,
    aktuell: function () { return aktuell; },
    t: t, rtl: rtl, setzen: setzen, laden: laden, anwenden: anwenden, waehler: waehler,
    abonnieren: function (f) { hoerer.push(f); },
    gueltig: gueltig
  };
})();
