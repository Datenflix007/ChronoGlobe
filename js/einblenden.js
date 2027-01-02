/* ChronoGlobe · Startseite: Einleitung, Nutzungsmodi und Materialien fliegen nacheinander herein (Stil: css/landing.css).
   Läuft im <head>, damit nichts aufblitzt. Ohne JavaScript, bei reduzierter Bewegung und bei Sprungmarken ist alles sofort da. */
(function () {
  'use strict';
  var w = document.documentElement;
  if (location.hash || !('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  w.classList.add('einflug');
  function erreicht(el) {   // erst wenn der Bereich deutlich im Bild ist, nicht schon am unteren Rand; was darüber liegt, zählt mit
    return new Promise(function (f) {
      var o = new IntersectionObserver(function (e) { if (e.some(function (x) { return x.isIntersecting; })) { o.disconnect(); f(); } }, { rootMargin: '100000px 0px -24% 0px' });
      o.observe(el);
    });
  }
  function zeigen(l) { l.forEach(function (el, i) { el.style.setProperty('--nr', i); el.classList.add('da'); }); }
  function start() {
    var q = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
    var modi = q('.kachel.frei, .kachel.lehrer, .kachel.schueler'), rest = q('.kachel.galerie, .kachel.weltbilder');
    // Wer mit der Tastatur hineinspringt, soll nicht in einem unsichtbaren Bereich landen
    document.addEventListener('focusin', function (e) { var k = e.target.closest && e.target.closest('.kachel'); if (k) k.classList.add('da'); });
    zeigen(q('.held-text > *'));
    // Jeder Bereich wartet, bis man zu ihm hinunterscrollt
    Promise.all([erreicht(modi[0]).then(function () { zeigen(modi); }), erreicht(rest[0]).then(function () { zeigen(rest); })])
      .catch(function () { w.classList.remove('einflug'); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
