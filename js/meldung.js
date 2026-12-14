/* ChronoGlobe · Sprachwunsch und Fehler/Anmerkung als GitHub-Issue.

   Die Seite sendet selbst nichts: Aus dem Formular entsteht nur ein Link auf „Neues Issue“ bei GitHub, der in einem
   neuen Tab geöffnet wird. Abgeschickt wird erst dort, mit eigenem GitHub-Konto. In den Text kommen nur Tafelbild,
   Sprache und Seitenstand, keine Session-Codes und nichts Personenbezogenes. Auf Geräten von Schüler:innen in
   Live-Sessions wird der Zugang ausgeblendet (GitHub-Konten gibt es erst ab 13 Jahren). */
(function () {
  'use strict';
  var REPO = 'Datenflix007/ChronoGlobe';
  var fenster = null, art = 'fehler', vorher = null;

  function T(k, de) { return window.CGSprache ? CGSprache.t(k, de) : de; }
  function gesperrt() { return document.documentElement.classList.contains('cg-schueler'); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }

  function umstaende() {
    var tb = window.CG && CG.tafelbild, v = window.CG_VERSION;
    return ['Tafelbild: ' + ((tb && tb.id) || 'freies Erkunden'),
      'Sprache: ' + (window.CGSprache ? CGSprache.aktuell() : 'de'),
      'Stand: ' + ((v && v.stand) || '?')].join('\n');
  }
  /* Adresse des neuen Issues; der Titelvorsatz ordnet ein (Labels dürfen nur Mitwirkende setzen) */
  function adresse(welche, eingabe) {
    var text = eingabe.trim(), kurz = text.replace(/\s+/g, ' ').slice(0, 70);
    var titel = welche === 'sprache' ? '[Sprachwunsch] ' + kurz : '[Fehler/Anmerkung] ' + kurz;
    var body = (welche === 'sprache' ? 'Gewünschte Sprache: ' + text : text) + '\n\n---\n' + umstaende();
    return 'https://github.com/' + REPO + '/issues/new?title=' + encodeURIComponent(titel) + '&body=' + encodeURIComponent(body);
  }

  function beschriften() {
    if (!fenster) return;
    var s = art === 'sprache';
    fenster.titel.textContent = s ? T('meld.sprachTitel', 'Weitere Sprache wünschen') : T('meld.fehlerTitel', 'Fehler oder Anmerkung melden');
    fenster.frage.textContent = s ? T('meld.sprachFrage', 'Welche Sprache wünschst du dir?') : T('meld.fehlerFrage', 'Was ist dir aufgefallen?');
    fenster.hinweis.textContent = T('meld.hinweis', 'Es öffnet sich GitHub in einem neuen Tab. Dafür braucht man ein GitHub-Konto. Einträge sind öffentlich: bitte keine Namen oder persönlichen Angaben.');
    fenster.senden.textContent = T('meld.senden', 'Auf GitHub erstellen ↗');
    fenster.zu.textContent = T('meld.abbrechen', 'Schließen');
  }
  function pruefen() {
    var f = fenster.feld[art], leer = !f.value.trim();
    fenster.senden.classList.toggle('aus', leer);
    if (leer) { fenster.senden.removeAttribute('href'); fenster.senden.setAttribute('aria-disabled', 'true'); }
    else { fenster.senden.href = adresse(art, f.value); fenster.senden.removeAttribute('aria-disabled'); }
  }
  function schliessen() {
    if (!fenster || fenster.wurzel.hidden) return;
    fenster.wurzel.hidden = true;
    if (vorher && vorher.focus) vorher.focus();
  }
  function bauen() {
    var w = el('div', 'modal meld'), box = el('div', 'modal-box');
    w.hidden = true; w.setAttribute('translate', 'no');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'meldTitel');
    var titel = el('h2'); titel.id = 'meldTitel';
    var lab = el('label', 'meld-frage'), frage = el('span');
    var zeile = el('input'), absatz = el('textarea');
    zeile.type = 'text'; zeile.maxLength = 60; absatz.rows = 6; absatz.maxLength = 1500;
    lab.appendChild(frage); lab.appendChild(zeile); lab.appendChild(absatz);
    var hinweis = el('p', 'meld-hinweis'), knoepfe = el('div', 'meld-knoepfe');
    var senden = el('a', 'small meld-senden'), zu = el('button', 'small');
    senden.target = '_blank'; senden.rel = 'noopener noreferrer'; zu.type = 'button';
    knoepfe.appendChild(senden); knoepfe.appendChild(zu);
    [titel, lab, hinweis, knoepfe].forEach(function (e) { box.appendChild(e); });
    w.appendChild(box); document.body.appendChild(w);
    fenster = { wurzel: w, titel: titel, frage: frage, hinweis: hinweis, senden: senden, zu: zu, feld: { sprache: zeile, fehler: absatz } };
    [zeile, absatz].forEach(function (f) { f.addEventListener('input', pruefen); });
    zu.addEventListener('click', schliessen);
    w.addEventListener('click', function (e) { if (e.target === w) schliessen(); });
    // Tasten bleiben im Fenster: Leertaste, Pfeile und Esc sollen nicht die Zeitleiste oder andere Fenster bedienen
    w.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.key === 'Escape') schliessen();
      else if (e.key === 'Enter' && e.target === zeile && senden.href) { e.preventDefault(); senden.click(); }
    });
  }
  function oeffnen(welche) {
    if (gesperrt()) return;
    if (!fenster) bauen();
    art = welche === 'sprache' ? 'sprache' : 'fehler';
    vorher = document.activeElement;
    fenster.feld.sprache.hidden = art !== 'sprache';
    fenster.feld.fehler.hidden = art !== 'fehler';
    beschriften(); pruefen();
    fenster.wurzel.hidden = false;
    fenster.feld[art].focus();
  }

  window.CGMeldung = { oeffnen: oeffnen, schliessen: schliessen, adresse: adresse, gesperrt: gesperrt };

  document.addEventListener('DOMContentLoaded', function () {
    var b = document.getElementById('btnMelden');
    if (b) b.addEventListener('click', function () { oeffnen('fehler'); });
  });
})();
