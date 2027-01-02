/* ChronoGlobe · Vorschlag einreichen (Editor und Schülertexte). Ablauf und Einrichtung: docs/EDITOR.md.
   Ist in js/csp.js eine Annahmestelle eingetragen (serverless/beitrag-worker.mjs), genügt ein Klick: Branch, Commit und
   Pull Request entstehen dort. Sonst bleibt der Weg über GitHubs Seite „Neue Datei“ mit eigenem Konto. */
(function () {
  'use strict';
  var REPO = 'Datenflix007/ChronoGlobe', ZWEIG = 'main';
  function adresse() { return window.CG_BEITRAG || ''; }
  function senden(beitrag, falle) {
    return fetch(adresse(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin',
      body: JSON.stringify({ beitrag: beitrag, falle: falle || '' }) })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok || !d.nummer) throw new Error((d.fehler || 'Das hat nicht geklappt.') + (d.liste ? ' ' + d.liste.join('; ') : '')); return d.nummer; }); },
        function () { throw new Error('Keine Verbindung. Dein Entwurf bleibt in diesem Browser gespeichert.'); });
  }
  /* Wartet, bis der Pull Request da ist (meist unter einer Minute) → Adresse oder null */
  function verfolgen(nummer) {
    var n = 0;
    return new Promise(function (f) {
      (function frage() {
        if (n++ > 15) return f(null);
        setTimeout(function () {
          fetch(adresse() + '?nummer=' + encodeURIComponent(nummer), { credentials: 'omit' }).then(function (r) { return r.json(); })
            .then(function (d) { if (d.stand === 'da' && /^https:\/\/github\.com\//.test(d.url)) f(d.url); else frage(); }, frage);
        }, 8000);
      })();
    });
  }
  /* Rückmeldung nach dem Absenden in ein Element schreiben */
  function bestaetigen(box, nummer) {
    box.textContent = ''; box.hidden = false;
    var b = document.createElement('b'), s = document.createElement('span');
    b.textContent = 'Danke, dein Vorschlag ist angekommen. '; s.textContent = 'Nummer ' + nummer + '. Er wird jetzt zur Prüfung vorbereitet.';
    box.appendChild(b); box.appendChild(s);
    return verfolgen(nummer).then(function (url) {
      if (!url) { s.textContent = 'Nummer ' + nummer + '. Das Projektteam sieht ihn sich an, du musst nichts weiter tun.'; return; }
      s.textContent = 'Er wartet jetzt auf die Prüfung durch das Projektteam. ';
      var a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Vorschlag ansehen'; box.appendChild(a);
    });
  }
  function laden(b) {
    var a = document.createElement('a'), u = URL.createObjectURL(new Blob([JSON.stringify(b, null, 2) + '\n'], { type: 'application/json' }));
    a.href = u; a.download = Themen.dateiname(b).split('/').pop(); a.click(); setTimeout(function () { URL.revokeObjectURL(u); }, 1000);
  }
  window.Einreichen = { aktiv: function () { return !!adresse(); }, senden: senden, bestaetigen: bestaetigen, laden: laden,
    github: function (b) { return Themen.githubAdresse(REPO, ZWEIG, b); }, hochladen: function () { return Themen.githubHochladen(REPO, ZWEIG); } };
})();
