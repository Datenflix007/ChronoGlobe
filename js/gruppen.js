/* ChronoGlobe · Gruppenphase in Live-Sessions: Gruppenwahl, Zuweisung der Reiche (Karussell), verankerter Globus.
   Ablauf, Datenmodell und Sicherheit: docs/ARCHITEKTUR.md, Abschnitt „Gruppenphase“.

   - Verbindlich ist der Stand in der Datenbank (cg_sessions.gruppen, cg_teilnehmer; sql/schema.sql). Gewürfelt wird hier
     (wuerfeln), gespeichert per RPC; das Karussell zeigt nur den bestätigten Stand an.
   - Schüler-Geräte schreiben nur student_beitreten und student_gruppe_waehlen. Beides löst keine Realtime-Nachricht aus;
     die Lehreransicht fragt die Teilnehmerliste ab.
   - js/session.js bindet die Gruppenphase ein (CGGruppen.schueler, CGGruppen.lehrer). Ohne Session passiert hier nichts.
   - Mit ?sync=lokal ersetzt lokalRpc die Datenbank (Tests). */
(function (global) {
  'use strict';
  var NIVEAUS = [['', 'ohne Niveau'], ['A', 'Basis'], ['B', 'Standard'], ['C', 'Experte']];
  var STUFE = { A: 0, B: 1, C: 2 };

  /* ---------- Zuweisung würfeln (rein, ohne DOM: tests/gruppen.test.js) ----------
     Es wird immer das Paar (Gruppe, Reich) mit dem kleinsten Niveauabstand unter den bisher am seltensten vergebenen
     Reichen genommen, bei Gleichstand zufällig. So gilt: kein Reich doppelt, solange der Pool reicht; gleiches Niveau
     zuerst, sonst das nächstliegende. Ohne Niveau (Gruppe oder Reich) zählt als halber Schritt. */
  function abstand(a, b) { return a && b ? Math.abs(STUFE[a] - STUFE[b]) : 0.5; }
  function wuerfeln(gruppen, pool, zufall) {
    zufall = zufall || Math.random;
    var offen = gruppen.slice(), benutzt = {}, out = {};
    if (!pool.length) return out;
    pool.forEach(function (p) { benutzt[p.reich] = 0; });
    while (offen.length) {
      var min = Math.min.apply(null, pool.map(function (p) { return benutzt[p.reich]; }));
      var best = [], wert = Infinity;
      offen.forEach(function (g) {
        pool.forEach(function (p) {
          if (benutzt[p.reich] !== min) return;
          var d = abstand(g.niveau, p.niveau);
          if (d < wert) { wert = d; best = []; }
          if (d === wert) best.push([g, p]);
        });
      });
      var x = best[Math.min(best.length - 1, Math.floor(zufall() * best.length))];
      out[x[0].id] = x[1].reich; benutzt[x[1].reich]++;
      offen.splice(offen.indexOf(x[0]), 1);
    }
    return out;
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { wuerfeln: wuerfeln }; return; }

  var G = global.CGGruppen = { wuerfeln: wuerfeln };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function knopf(text, cls, fn) { var b = el('button', 'cg-gr-knopf' + (cls ? ' ' + cls : ''), text); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; }
  function zufallHex(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  function gleich(a, b) { return JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b); }
  function fehlertext(e) { return String((e && e.message) || e); }
  function toast(text) {
    var t = document.getElementById('toast'); if (!t) return;
    t.textContent = text; t.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('show'); }, 5000);
  }
  function css() {
    if (document.getElementById('cgGruppenCss')) return;
    var l = document.createElement('link'); l.id = 'cgGruppenCss'; l.rel = 'stylesheet';
    l.href = global.cgUrl ? global.cgUrl('css/gruppen.css') : 'css/gruppen.css';
    document.head.appendChild(l);
  }
  function reichInfo(id) {
    var l = global.ChronoGlobe && global.ChronoGlobe.reicheListe ? global.ChronoGlobe.reicheListe() : [];
    return l.filter(function (r) { return r.id === id; })[0] || { id: id, name: id, farbe: '#5cc2ff' };
  }
  function eintragVon(g, gruppeId) {
    var r = g && g.phase === 'zugewiesen' && gruppeId && g.zuweisung[gruppeId];
    return r ? g.pool.filter(function (p) { return p.reich === r; })[0] || null : null;
  }

  /* ---------- Geräteschlüssel der Schüler:innen ----------
     Zufällig, je Session-Code; überlebt einen Reload. Im Testweg je Tab, damit zwei Fenster zwei Geräte sind. */
  function speicher(lokal) { return lokal ? global.sessionStorage : global.localStorage; }
  G.geheim = function (code, lokal) { try { return speicher(lokal).getItem('cg.tn.' + code); } catch (e) { return null; } };
  var fluechtig = {};
  function geheimHolen(code, lokal) {
    var g = G.geheim(code, lokal) || fluechtig[code];
    if (!g) { g = fluechtig[code] = zufallHex(24); try { speicher(lokal).setItem('cg.tn.' + code, g); } catch (e) {} }
    return g;
  }

  /* ---------- Namen Ende-zu-Ende verschlüsseln ----------
     Die Lehrkraft erzeugt je Session ein Schlüsselpaar (ECDH P-256). Öffentlich ist gruppen.schluessel, der private
     Schlüssel bleibt im localStorage ihres Browsers. Ein Schülergerät verschlüsselt den Namen mit einem Einmalschlüssel
     (ECDH → HKDF → AES-GCM, gebunden an den Session-Code), bevor er das Gerät verlässt. Format: e1.<Einmalschlüssel>.<iv>.<Chiffrat>.
     Der Klartext wird auf 128 Byte aufgefüllt, damit die Länge nichts verrät. Es gibt keinen Rückfall auf Klartext. */
  var K = (function () {
    var KURVE = { name: 'ECDH', namedCurve: 'P-256' };
    function sub() {
      var s = global.crypto && global.crypto.subtle;
      if (!s) throw new Error('Dieser Browser kann hier nicht verschlüsseln. Bitte die Seite über https öffnen.');
      return s;
    }
    function zu64(a) { return btoa(String.fromCharCode.apply(null, new Uint8Array(a))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
    function von64(t) { return Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), function (c) { return c.charCodeAt(0); }); }
    function txt(t) { return new TextEncoder().encode(t); }
    function aes(privat, oeffentlich, code) {
      var s = sub();
      return s.deriveBits({ name: 'ECDH', public: oeffentlich }, privat, 256).then(function (bits) {
        return s.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
      }).then(function (k) {
        return s.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: txt('chronoglobe-name-v1|' + code) }, k,
          { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      });
    }
    function punkt(t) { return sub().importKey('raw', von64(t), KURVE, false, []); }
    function ablage(code) { return 'cg.schluessel.' + code; }
    function lesen(code) { try { return JSON.parse(global.localStorage.getItem(ablage(code))) || {}; } catch (e) { return {}; } }
    return {
      hat: function (code, pub) { return !!pub && !!lesen(code)[pub]; },
      vergessen: function (code) { try { global.localStorage.removeItem(ablage(code)); } catch (e) {} },
      // Neues Paar; der private Teil wird gespeichert, bevor der öffentliche herausgegeben wird
      erzeugen: function (code) {
        return new Promise(function (ok) { ok(sub().generateKey(KURVE, true, ['deriveBits'])); }).then(function (p) {
          return Promise.all([sub().exportKey('raw', p.publicKey), sub().exportKey('jwk', p.privateKey)]);
        }).then(function (x) {
          var pub = zu64(x[0]), alle = lesen(code); alle[pub] = x[1];
          try { global.localStorage.setItem(ablage(code), JSON.stringify(alle)); }
          catch (e) { throw new Error('Dieser Browser kann den Schlüssel für die Namen nicht speichern (privates Fenster?).'); }
          return pub;
        });
      },
      verschluesseln: function (code, pub, name) {
        return new Promise(function (ok) {
          var b = txt(name);
          if (!b.length || name.length > 30 || b.length > 128) throw new Error('Bitte einen Vornamen oder ein Kürzel eingeben (höchstens 30 Zeichen).');
          var klar = new Uint8Array(128), iv = new Uint8Array(12); klar.set(b); global.crypto.getRandomValues(iv);
          ok(Promise.all([sub().generateKey(KURVE, false, ['deriveBits']), punkt(pub)]).then(function (x) {
            return Promise.all([sub().exportKey('raw', x[0].publicKey), aes(x[0].privateKey, x[1], code).then(function (k) {
              return sub().encrypt({ name: 'AES-GCM', iv: iv }, k, klar);
            })]);
          }).then(function (y) { return 'e1.' + zu64(y[0]) + '.' + zu64(iv) + '.' + zu64(y[1]); }));
        });
      },
      // null = auf diesem Gerät nicht lesbar. Namen aus der Zeit vor der Verschlüsselung kommen unverändert zurück.
      entschluesseln: function (code, wert) {
        if (String(wert).indexOf('e1.') !== 0 || String(wert).length < 100) return Promise.resolve(wert);
        var t = String(wert).split('.'), alle = lesen(code);
        return Object.keys(alle).reduce(function (kette, pub) {
          return kette.then(function (klar) {
            if (klar != null) return klar;
            return Promise.all([sub().importKey('jwk', alle[pub], KURVE, false, ['deriveBits']), punkt(t[1])]).then(function (x) {
              return aes(x[0], x[1], code);
            }).then(function (k) {
              return sub().decrypt({ name: 'AES-GCM', iv: von64(t[2]) }, k, von64(t[3]));
            }).then(function (p) {
              return new TextDecoder().decode(p).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 30) || null;
            }, function () { return null; });
          });
        }, Promise.resolve(null));
      }
    };
  })();
  G.schluesselVergessen = K.vergessen;

  /* ---------- Testweg: dieselben RPCs über localStorage (?sync=lokal) ----------
     Jede:r Teilnehmer:in hat einen eigenen Schlüssel, damit sich Tabs nicht gegenseitig überschreiben. */
  function leer() { return { phase: 'aus', rev: 0, lauf: 0, gruppen: [], pool: [], zuweisung: {}, verankert: true, wechselFrei: false }; }
  G.lokalRpc = function (name, a) {
    return new Promise(function (ok) {
      if (/[?&]db=alt\b/.test(location.search)) throw new Error('Could not find the function public.' + name + ' in the schema cache');
      var basis = 'cg.lokal.' + a.p_code, LS = global.localStorage;
      function lies(k) { try { return JSON.parse(LS.getItem(k)); } catch (e) { return null; } }
      var s = lies(basis); if (!s) { if (name === 'student_stand') return ok(null); throw new Error('Session nicht gefunden'); }
      var d = lies(basis + '.gruppen') || { gruppen: null, entwurf: null };
      function speichern() { LS.setItem(basis + '.gruppen', JSON.stringify(d)); }
      function senden(p) { var b = new BroadcastChannel(basis); b.postMessage({ ev: 'gruppen', p: p }); b.close(); }
      function alle() {
        var out = [];
        for (var i = 0; i < LS.length; i++) { var k = LS.key(i); if (k.indexOf(basis + '.tn.') === 0) out.push(lies(k)); }
        return out.sort(function (x, y) { return x.t - y.t || (x.id < y.id ? -1 : 1); });
      }
      function ich() { return alle().filter(function (x) { return x.geheim === a.p_geheim; })[0] || null; }
      function antwort(t) {
        if (!t && s.is_open === false) return { session: { code: s.code, tafelbild_id: s.tafelbild_id, is_open: false }, ich: null };
        var b = {}; alle().forEach(function (x) { if (x.gruppe) b[x.gruppe] = (b[x.gruppe] || 0) + 1; });
        return { session: { code: s.code, tafelbild_id: s.tafelbild_id, kanal: s.code, state: s.state, rechte: s.rechte, fenster_mitsenden: s.fenster_mitsenden,
          schueler_ui: s.schueler_ui || null, is_open: s.is_open, seq: s.seq, gruppen: d.gruppen },
        ich: t ? { id: t.id, name: t.name, gruppe: t.gruppe } : null, belegung: b };
      }
      if (name.indexOf('teacher_') === 0 && s.token !== a.p_token) throw new Error('Lehrer-Zugriff verweigert');
      var t, g = d.gruppen || leer();
      if (name === 'student_stand') return ok(antwort(ich()));
      if (name === 'student_beitreten') {
        t = ich();
        if (!t) {
          if (s.is_open === false) throw new Error('Die Session ist gesperrt.');
          if (g.phase === 'aus') throw new Error('Gerade läuft keine Gruppenphase.');
          var n = String(a.p_name || '');
          if (!g.schluessel || !/^e1\.[\w-]{87}\.[\w-]{16}\.[\w-]{192}$/.test(n)) throw new Error('Der Name kam nicht verschlüsselt an. Bitte die Seite neu laden.');
          t = { id: zufallHex(8), geheim: a.p_geheim, name: n, gruppe: null, t: Date.now() };
          LS.setItem(basis + '.tn.' + t.id, JSON.stringify(t));
        }
        return ok(antwort(t));
      }
      if (name === 'student_gruppe_waehlen') {
        t = ich(); if (!t) throw new Error('Bitte zuerst anmelden.');
        if (!(g.phase === 'wahl' || (g.wechselFrei && (g.phase === 'geschlossen' || g.phase === 'zugewiesen')))) throw new Error('Die Gruppenwahl ist gerade geschlossen.');
        var gr = g.gruppen.filter(function (x) { return x.id === a.p_gruppe; })[0];
        if (!gr) throw new Error('Diese Gruppe gibt es nicht mehr.');
        if (t.gruppe !== gr.id && gr.max && alle().filter(function (x) { return x.gruppe === gr.id; }).length >= gr.max) throw new Error('Diese Gruppe ist schon voll.');
        t.gruppe = gr.id; LS.setItem(basis + '.tn.' + t.id, JSON.stringify(t));
        return ok(antwort(t));
      }
      if (name === 'teacher_teilnehmer') return ok(alle().map(function (x) { return { id: x.id, name: x.name, gruppe: x.gruppe }; }));
      if (name === 'teacher_umsetzen') {
        t = lies(basis + '.tn.' + a.p_id); if (!t) throw new Error('Dieses Gerät ist nicht angemeldet.');
        t.gruppe = a.p_gruppe; LS.setItem(basis + '.tn.' + t.id, JSON.stringify(t));
        senden({ gruppen: d.gruppen, umgesetzt: t.id }); return ok(null);
      }
      if (name === 'teacher_gruppen_setzen') {
        var p = a.p_patch, neu = Object.assign({}, g, p);
        if (p.phase === 'zugewiesen' && g.phase !== 'zugewiesen') throw new Error('Zuweisen geht nur über teacher_zuweisen');
        var ids = neu.gruppen.map(function (x) { return x.id; }), reiche = neu.pool.map(function (x) { return x.reich; }), z = {};
        if (p.phase !== 'aus' && p.phase !== 'wahl') Object.keys(neu.zuweisung).forEach(function (k) { if (ids.indexOf(k) >= 0 && reiche.indexOf(neu.zuweisung[k]) >= 0) z[k] = neu.zuweisung[k]; });
        neu.zuweisung = z; neu.rev = (g.rev || 0) + 1;
        if (p.phase === 'aus') { delete neu.schluessel; alle().forEach(function (x) { LS.removeItem(basis + '.tn.' + x.id); }); }
        alle().forEach(function (x) { if (x.gruppe && ids.indexOf(x.gruppe) < 0) { x.gruppe = null; LS.setItem(basis + '.tn.' + x.id, JSON.stringify(x)); } });
        d.gruppen = neu; if (p.gruppen || p.pool || p.phase === 'aus' || p.phase === 'wahl') d.entwurf = null;
        speichern(); senden({ gruppen: neu }); return ok(neu);
      }
      if (name === 'teacher_zuweisen') {
        if (!a.p_bestaetigen) { d.entwurf = a.p_zuweisung; speichern(); return ok(g); }
        var zz = a.p_zuweisung || {};
        if (!g.gruppen.length || !g.gruppen.every(function (x) { return g.pool.some(function (q) { return q.reich === zz[x.id]; }); })) throw new Error('Ungültige Zuweisung: Jede Gruppe braucht ein Reich aus dem Pool.');
        d.gruppen = Object.assign({}, g, { phase: 'zugewiesen', zuweisung: zz, verankert: true, lauf: (g.lauf || 0) + 1, rev: (g.rev || 0) + 1 });
        d.entwurf = null; speichern(); senden({ gruppen: d.gruppen }); return ok(d.gruppen);
      }
      throw new Error('Unbekannte Funktion: ' + name);
    });
  };
  G.lokalFelder = function (code) {
    try { return JSON.parse(global.localStorage.getItem('cg.lokal.' + code + '.gruppen')) || { gruppen: null, entwurf: null }; } catch (e) { return { gruppen: null, entwurf: null }; }
  };

  /* ---------- Karussell ----------
     Zeigt den bestätigten Stand g. Je Gruppe eine Karte; die Reichsnamen laufen durch und bleiben nacheinander stehen. */
  G.karussell = function (g, meine, fertig) {
    css();
    var alt = document.querySelector('.cg-gr-karussell'); if (alt) alt.cgSchliessen();
    var o = el('div', 'cg-gr-karussell'), box = el('div', 'cg-gr-kbox'), gitter = el('div', 'cg-gr-kgitter');
    o.setAttribute('role', 'dialog'); o.setAttribute('aria-label', 'Zuweisung der Reiche');
    box.appendChild(el('h2', null, 'Wer bekommt welches Reich?'));
    var ruhig = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var timer = [], zu = false, n = g.gruppen.length;
    function spaeter(fn, ms) { timer.push(setTimeout(fn, ms)); }
    g.gruppen.forEach(function (gr, i) {
      var k = el('div', 'cg-gr-kkarte' + (gr.id === meine ? ' meine' : ''));
      k.appendChild(el('div', 'cg-gr-kgruppe', gr.name));
      var w = el('div', 'cg-gr-kreich'); k.appendChild(w); gitter.appendChild(k);
      var ziel = g.zuweisung[gr.id], namen = g.pool.map(function (p) { return p.reich; }), j = i;
      function zeige(id, da) {
        var r = reichInfo(id); w.textContent = r.name; k.style.setProperty('--reich', r.farbe);
        w.classList.remove('dreht'); void w.offsetWidth; w.classList.add(da ? 'da' : 'dreht');
        k.classList.toggle('gelandet', !!da);
      }
      if (!ziel) { w.textContent = '–'; return; }
      if (ruhig) { zeige(ziel, true); return; }
      var t0 = performance.now(), dauer = 2600 + i * Math.min(500, 2400 / Math.max(1, n));
      (function lauf() {
        if (zu) return;
        var t = performance.now() - t0;
        if (t >= dauer) { zeige(ziel, true); return; }
        zeige(namen[j++ % namen.length], false);
        spaeter(lauf, 70 + 330 * Math.pow(t / dauer, 2));
      })();
    });
    box.appendChild(gitter);
    var weiter = knopf('Weiter', 'prim', schliessen); box.appendChild(weiter);
    o.appendChild(box); document.body.appendChild(o);
    function schliessen() {
      if (zu) return;
      zu = true; timer.forEach(clearTimeout); o.remove();
      if (fertig) fertig();
    }
    o.cgSchliessen = schliessen;
    spaeter(schliessen, ruhig ? 6000 : 9500);
  };

  /* ---------- Schüler:innen ----------
     opt: code, lokal, rpc(name, args), start (öffentlicher Stand), geaendert(grund) – grund: 'reich' (hinfliegen),
     'anker' (Verankerung ein/aus), 'stand' (sonst). */
  G.schueler = function (opt) {
    var g = opt.start.gruppen || null, ich = null, belegung = {}, geladen = false;
    var wechselOffen = false, laeuft = false, timer = null, gezeigterLauf = g ? g.lauf : 0, imKarussell = false, meldung = '', letzterSchluessel = '';
    var API = {
      eintrag: function () { return ich && !imKarussell ? eintragVon(g, ich.gruppe) : null; },
      anker: function () { return g && g.verankert ? API.eintrag() : null; },
      niveau: function () {
        if (!ich || !g || g.phase === 'aus') return null;
        var x = g.gruppen.filter(function (q) { return q.id === ich.gruppe; })[0]; return x && x.niveau || null;
      },
      ereignis: ereignis, uebernehmen: uebernehmen
    };
    function aktiv() { return !!g && g.phase !== 'aus'; }
    function waehlbar() { return aktiv() && (g.phase === 'wahl' || g.wechselFrei); }
    function schluessel() {
      var e = API.eintrag();
      return JSON.stringify([e, e && ich.gruppe, !!(g && g.verankert), API.niveau()]);
    }
    function melden() {
      var k = schluessel(); if (k === letzterSchluessel) return;
      var alt = letzterSchluessel ? JSON.parse(letzterSchluessel) : [null, null, true];
      letzterSchluessel = k;
      var neu = JSON.parse(k);
      opt.geaendert(!gleich(alt[0], neu[0]) || alt[1] !== neu[1] || (neu[2] && !alt[2]) ? 'reich' : 'anker');
    }
    function uebernehmen(neu) {
      if (neu === undefined) return;
      if (g && neu && (neu.rev || 0) < (g.rev || 0)) return;   // verspätete Antwort
      g = neu;
      if (!aktiv()) { wechselOffen = false; ich = null; }
      if (g && g.lauf > gezeigterLauf && g.phase === 'zugewiesen') {
        gezeigterLauf = g.lauf; imKarussell = true; wechselOffen = false;
        G.karussell(g, ich && ich.gruppe, function () { imKarussell = false; zeichnen(); melden(); });
      }
      zeichnen(); melden();
    }
    function holen() {
      return opt.rpc('student_stand', { p_code: opt.code, p_geheim: geheimHolen(opt.code, opt.lokal) }).then(function (r) {
        if (!r) return;
        ich = r.ich; belegung = r.belegung || {}; geladen = true;
        if (r.session && 'gruppen' in r.session) uebernehmen(r.session.gruppen); else { zeichnen(); melden(); }
      }, function () {});
    }
    function takt() {
      clearTimeout(timer);
      if (!aktiv()) return;
      timer = setTimeout(function () { holen().then(takt); }, modalNoetig() ? 3000 : 6000);
    }
    function ereignis(p) {
      var warAktiv = aktiv();
      if (ich && p.umgesetzt && p.umgesetzt === ich.id) { holen().then(takt); return; }
      if ('gruppen' in p) uebernehmen(p.gruppen);
      // Phasenwechsel: eigenen Stand nachladen, leicht versetzt, damit nicht alle Geräte gleichzeitig fragen
      if (aktiv() && !p.umgesetzt) { clearTimeout(timer); timer = setTimeout(function () { holen().then(takt); }, warAktiv ? 300 + Math.random() * 900 : 0); }
    }

    /* Pop-up: Name, dann Gruppe. Ohne Schließen-Knopf, solange die Wahl offen ist und noch nichts gewählt wurde. */
    var modal = null, modalKey = '';
    function modalNoetig() {
      if (!aktiv() || !geladen || imKarussell) return false;
      if (!ich) return true;
      if (g.phase === 'wahl' && !ich.gruppe) return true;
      return wechselOffen && waehlbar();
    }
    function zeichnen() {
      kopfZeichnen();
      if (!modalNoetig()) { if (modal) { modal.remove(); modal = null; modalKey = ''; } return; }
      var k = JSON.stringify([ich ? ich.gruppe : '-', !!ich, g.gruppen, belegung, meldung, laeuft, wechselOffen]);
      if (modal && (k === modalKey || (!ich && modal.querySelector('input') && !meldung && !laeuft))) return;   // Eingabe nicht unterbrechen
      modalKey = k;
      css();
      var alterName = modal && modal.querySelector('input') ? modal.querySelector('input').value : '';
      if (!modal) {
        modal = el('div', 'cg-gr-modal'); modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true');
        ['keydown', 'keyup'].forEach(function (ev) { modal.addEventListener(ev, function (e) { e.stopPropagation(); }); });   // Tastenkürzel der App
        document.body.appendChild(modal);
      }
      modal.textContent = '';
      var box = el('div', 'cg-gr-box');
      if (!ich) {
        box.appendChild(el('h2', null, 'Gruppenarbeit'));
        box.appendChild(el('p', null, 'Wie heißt du? Dein Vorname oder ein Kürzel reicht. Nur deine Lehrkraft sieht den Namen; er wird mit der Session gelöscht.'));
        var f = el('form'), inp = el('input', 'cg-gr-feld');
        inp.type = 'text'; inp.maxLength = 30; inp.placeholder = 'Vorname oder Kürzel'; inp.autocomplete = 'off'; inp.value = alterName;
        inp.setAttribute('aria-label', 'Vorname oder Kürzel');
        var ok = el('button', 'cg-gr-knopf prim', 'Weiter'); ok.type = 'submit'; ok.disabled = laeuft;
        f.appendChild(inp); f.appendChild(ok);
        f.addEventListener('submit', function (e) {
          e.preventDefault();
          if (!inp.value.trim() || laeuft) { inp.focus(); return; }
          anmelden(inp.value.trim());
        });
        box.appendChild(f);
        setTimeout(function () { inp.focus(); }, 0);
      } else {
        box.appendChild(el('h2', null, ich.gruppe ? 'Gruppe wechseln' : 'Wähle deine Gruppe'));
        var liste = el('div', 'cg-gr-wahl');
        g.gruppen.forEach(function (gr) {
          var n = belegung[gr.id] || 0, voll = gr.max && n >= gr.max && ich.gruppe !== gr.id;
          var b = knopf('', ich.gruppe === gr.id ? 'aktiv' : '', function () { senden('student_gruppe_waehlen', { p_gruppe: gr.id }); });
          b.dataset.gruppe = gr.id; b.disabled = !!voll || laeuft;
          b.appendChild(el('span', 'cg-gr-wname', gr.name));
          b.appendChild(el('span', 'cg-gr-wzahl', voll ? 'voll' : gr.max ? n + ' von ' + gr.max : n === 1 ? '1 Person' : n + ' Personen'));
          liste.appendChild(b);
        });
        if (!g.gruppen.length) liste.appendChild(el('p', null, 'Deine Lehrkraft legt gerade die Gruppen an.'));
        box.appendChild(liste);
        if (wechselOffen && (ich.gruppe || g.phase !== 'wahl')) box.appendChild(knopf('Abbrechen', 'leise', function () { wechselOffen = false; meldung = ''; zeichnen(); }));
      }
      if (meldung) { var m = el('p', 'cg-gr-fehler', meldung); m.setAttribute('role', 'alert'); box.appendChild(m); }
      modal.appendChild(box);
    }
    function anmelden(name) {
      laeuft = true; meldung = ''; zeichnen();
      new Promise(function (ok) {
        if (!g.schluessel) throw new Error('Die Gruppenarbeit ist noch nicht bereit. Sag bitte deiner Lehrkraft Bescheid.');
        ok(K.verschluesseln(opt.code, g.schluessel, name));
      }).then(function (geheimtext) {
        senden('student_beitreten', { p_name: geheimtext });
      }, function (e) { laeuft = false; meldung = fehlertext(e); zeichnen(); });
    }
    function senden(name, args) {
      laeuft = true; meldung = ''; zeichnen();
      opt.rpc(name, Object.assign({ p_code: opt.code, p_geheim: geheimHolen(opt.code, opt.lokal) }, args)).then(function (r) {
        laeuft = false; ich = r.ich; belegung = r.belegung || {};
        if (name === 'student_gruppe_waehlen') wechselOffen = false;
        uebernehmen(r.session.gruppen); takt();
      }, function (e) {
        laeuft = false; meldung = /fetch|network|Failed/i.test(fehlertext(e)) ? 'Keine Verbindung. Bitte noch einmal versuchen.' : fehlertext(e);
        holen();
      });
    }

    /* Kopfzeile: eigene Gruppe und eigenes Reich, dazu „Zurück zu meinem Reich“ und „Gruppe wechseln“ */
    var kopf = null, kopfKey = '';
    function kopfZeichnen() {
      var zeigen = aktiv() && ich;
      if (!zeigen) { if (kopf) { kopf.remove(); kopf = null; kopfKey = ''; } return; }
      var e = API.eintrag(), k = JSON.stringify([ich, g.phase, g.wechselFrei, g.gruppen, e, g.verankert]);
      if (kopf && k === kopfKey) return;
      kopfKey = k; css();
      if (!kopf) { kopf = el('div', 'cg-gr-kopf'); kopf.setAttribute('role', 'status'); document.body.appendChild(kopf); }
      kopf.textContent = '';
      var gr = g.gruppen.filter(function (x) { return x.id === ich.gruppe; })[0];
      kopf.appendChild(el('span', 'cg-gr-kname', gr ? gr.name : 'Noch keine Gruppe'));
      if (e) {
        var r = reichInfo(e.reich), s = el('span', 'cg-gr-kr', r.name);
        s.style.setProperty('--reich', r.farbe); kopf.appendChild(s);
        kopf.appendChild(knopf('Zurück zu meinem Reich', 'prim cg-gr-heim', function () { opt.geaendert('reich'); }));
      } else if (!gr) kopf.appendChild(el('span', 'cg-gr-khinweis', waehlbar() ? '' : 'Deine Lehrkraft teilt dich ein.'));
      else if (g.phase !== 'zugewiesen') kopf.appendChild(el('span', 'cg-gr-khinweis', 'Gleich bekommt ihr euer Reich.'));
      if (waehlbar() && !(g.phase === 'wahl' && !ich.gruppe))
        kopf.appendChild(knopf(gr ? 'Gruppe wechseln' : 'Gruppe wählen', 'cg-gr-wechsel', function () { wechselOffen = true; meldung = ''; zeichnen(); holen(); }));
    }

    letzterSchluessel = schluessel();
    if (aktiv() || G.geheim(opt.code, opt.lokal)) holen().then(takt); else geladen = true;
    return API;
  };

  /* ---------- Lehrkraft ----------
     opt: code, token, rpc(name, args), start (Stand aus teacher_snapshot), ort (Element im Lehrermenü), warnung(text) */
  G.lehrer = function (opt) {
    css();
    var g = opt.start.gruppen || leer(), entwurf = opt.start.gruppen_entwurf || null, leute = [], verlauf = [], bekannt = null;
    var dash = null, geraete = 0, reiter = 'gruppen', tot = false, timer = null, kette = Promise.resolve();
    var klarnamen = {}, unlesbar = 0, zuweisungOffen = false;
    var API = { verankert: function () { return !tot && g.phase === 'zugewiesen' && g.verankert; }, rechteEntzogen: function () { if (!tot && g.wechselFrei) setzen({ wechselFrei: false }); } };
    var LS_VORLAGEN = 'chronoglobe.gruppenvorlagen';
    function rpc(name, args) { return opt.rpc(name, Object.assign({ p_code: opt.code, p_token: opt.token }, args || {})); }
    function fehler(e) {
      if (/PGRST202|Could not find the function|schema cache/i.test(String((e && e.code) || '') + ' ' + fehlertext(e))) {
        tot = true; if (dash) dash.remove(); dash = null;
        opt.warnung('Die Gruppenphase ist noch nicht verfügbar: Die Datenbank dieser Installation ist älter als die App. Einmalig sql/schema.sql im SQL-Editor von Supabase ausführen (Anleitung: docs/SETUP.md, Abschnitt 2).');
        menue();
      } else toast('Nicht gespeichert: ' + fehlertext(e));
    }
    function setzen(patch) {
      g = Object.assign({}, g, patch);   // sofort anzeigen; die Antwort der Datenbank ersetzt den Stand
      if (patch.gruppen || patch.pool || patch.phase === 'aus' || patch.phase === 'wahl') entwurf = null;
      kette = kette.then(function () { return rpc('teacher_gruppen_setzen', { p_patch: patch }); }).then(function (r) {
        g = r;
        if (patch.phase === 'aus') { K.vergessen(opt.code); klarnamen = {}; leute = []; verlauf = []; bekannt = null; unlesbar = 0; }
        zeigen(); holen();
      }, function (e) { fehler(e); return neuLaden(); });
      zeigen();
      return kette;
    }
    function neuLaden() {
      return rpc('teacher_snapshot').then(function (s) { g = s.gruppen || leer(); entwurf = s.gruppen_entwurf || null; zeigen(); }, function () {});
    }
    function zuweisen(z, bestaetigen) {
      entwurf = bestaetigen ? null : z;
      kette = kette.then(function () { return rpc('teacher_zuweisen', { p_zuweisung: z, p_bestaetigen: !!bestaetigen }); }).then(function (r) {
        if (bestaetigen) {
          g = r;
          if (dash) { dash.remove(); dash = null; }
          G.karussell(g, null);
          amBeamer(g);
        }
        zeigen();
      }, function (e) { fehler(e); return neuLaden(); });
      zeigen();
    }
    function amBeamer(stand) {
      var P = global.CGPraesentation; if (!P || !P.steuerung || typeof BroadcastChannel === 'undefined') return;
      var b = new BroadcastChannel('cg.praes.' + P.steuerung.kanal);
      b.postMessage({ ev: 'gruppen', gruppen: stand, reiche: global.ChronoGlobe.reicheListe() }); b.close();
    }
    function holen() {
      if (tot) return Promise.resolve();
      return rpc('teacher_teilnehmer').then(function (roh) {
        return Promise.all(roh.map(function (x) {
          if (klarnamen[x.name] != null) return klarnamen[x.name];
          return K.entschluesseln(opt.code, x.name).then(function (n) { if (n != null) klarnamen[x.name] = n; return n; });
        })).then(function (namen) {
          unlesbar = namen.filter(function (n) { return n == null; }).length;
          return roh.map(function (x, i) { return { id: x.id, gruppe: x.gruppe, name: namen[i] == null ? 'Gerät ' + (i + 1) : namen[i] }; });
        });
      }).then(function (l) {
        var jetzt = {}; l.forEach(function (x) { jetzt[x.id] = x.gruppe; });
        if (bekannt) l.forEach(function (x) {
          if (x.id in bekannt && bekannt[x.id] === x.gruppe) return;
          verlauf.unshift(x.name + ' → ' + gruppenName(x.gruppe)); verlauf.length = Math.min(verlauf.length, 12);
          if (!dash && x.id in bekannt && g.phase === 'zugewiesen') toast(x.name + ' ist jetzt in: ' + gruppenName(x.gruppe));
        });
        bekannt = jetzt;
        var n = opt.geraete();
        if (!gleich(l, leute) || n !== geraete) { leute = l; geraete = n; zeigen(); }
      }, fehler);
    }
    function takt() {
      clearTimeout(timer);
      if (tot) return;
      if (g.phase === 'aus' && !dash) { timer = setTimeout(takt, 2000); return; }
      holen().then(function () { clearTimeout(timer); timer = setTimeout(takt, dash || g.phase === 'wahl' ? 2000 : 4000); });
    }
    function gruppenName(id) {
      var x = g.gruppen.filter(function (q) { return q.id === id; })[0]; return x ? x.name : 'ohne Gruppe';
    }
    var PHASE_TXT = { aus: 'Keine Gruppenphase', wahl: 'Gruppenwahl läuft', geschlossen: 'Gruppenwahl beendet', zugewiesen: 'Reiche sind zugewiesen' };

    function starten() {
      if (!g.gruppen.length) { reiter = 'gruppen'; oeffnen(); toast('Lege zuerst die Gruppen an.'); return; }
      if (g.phase === 'zugewiesen' && !global.confirm('Gruppenwahl neu öffnen? Die bisherige Zuweisung der Reiche wird aufgehoben. Die Gruppen bleiben besetzt.')) return;
      reiter = 'wahl';
      // Der öffentliche Schlüssel muss mit dem Öffnen der Wahl bei den Geräten sein
      if (g.schluessel) setzen({ phase: 'wahl' }); else mitNeuemSchluessel({ phase: 'wahl' });
      oeffnen();
    }
    function mitNeuemSchluessel(patch) {
      return K.erzeugen(opt.code).then(function (pub) {
        setzen(Object.assign({}, patch, { schluessel: pub }));
        return kette.then(function () {
          if (!tot && g.schluessel !== pub) opt.warnung('Die verschlüsselten Namen sind noch nicht verfügbar: Die Datenbank dieser Installation ist älter als die App. sql/schema.sql im SQL-Editor von Supabase erneut ausführen (Anleitung: docs/SETUP.md, Abschnitt 2).');
        });
      }, function (e) { toast(fehlertext(e)); });
    }

    /* Abschnitt im Lehrermenü */
    function menue() {
      var s = opt.ort; s.textContent = '';
      s.appendChild(el('h3', 'cg-h3', 'Gruppenphase'));
      if (tot) { s.appendChild(el('p', 'hint', 'Nicht verfügbar, bis die Datenbank aktualisiert ist (siehe Hinweis bei den Schülerrechten).')); return; }
      s.appendChild(el('p', 'cg-gr-status', PHASE_TXT[g.phase] + (g.phase === 'zugewiesen' ? (g.verankert ? ' · Globus verankert' : ' · Globus frei') : '')));
      if (g.phase === 'wahl') s.appendChild(knopf('Wahl beenden', 'prim voll', function () { setzen({ phase: 'geschlossen' }); }));
      else if (g.phase !== 'zugewiesen') s.appendChild(knopf('Gruppenwahl starten', 'prim voll', starten));
      if (g.phase === 'geschlossen') s.appendChild(knopf('Reiche zuweisen', 'prim voll', function () { reiter = 'zuweisung'; oeffnen(); }));
      if (g.phase === 'zugewiesen') s.appendChild(knopf(g.verankert ? 'Verankerung aufheben' : 'Globus wieder verankern', 'voll', function () { setzen({ verankert: !g.verankert }); }));
      if (g.phase !== 'aus') s.appendChild(fortschritt(true));
      s.appendChild(knopf(g.phase === 'aus' ? 'Gruppen-Dashboard' : 'Laufende Gruppenphase', 'voll cg-gr-oeffnen', oeffnen));
    }
    function fortschritt(klein) {
      var alle = Math.max(leute.length, geraete), fertig = leute.filter(function (x) { return x.gruppe; }).length;
      var f = el('div', 'cg-gr-fortschritt' + (klein ? ' klein' : ''));
      f.appendChild(el('span', 'cg-gr-ftext', alle ? fertig + ' von ' + alle + ' haben eine Gruppe' : 'Noch ist niemand da'));
      var b = el('div', 'cg-gr-balken'), i = el('i');
      b.setAttribute('role', 'progressbar'); b.setAttribute('aria-label', 'Schüler:innen mit Gruppe');
      b.setAttribute('aria-valuemin', 0); b.setAttribute('aria-valuemax', alle); b.setAttribute('aria-valuenow', fertig);
      i.style.width = (alle ? Math.round(100 * fertig / alle) : 0) + '%';
      b.appendChild(i); f.appendChild(b);
      return f;
    }

    /* Dashboard */
    function oeffnen() {
      if (!dash) {
        if (g.phase !== 'aus') { reiter = 'lauf'; zuweisungOffen = false; }
        dash = el('div', 'cg-gr-dash'); dash.setAttribute('role', 'dialog'); dash.setAttribute('aria-modal', 'true'); dash.setAttribute('aria-label', 'Gruppen-Dashboard');
        ['keydown', 'keyup'].forEach(function (ev) { dash.addEventListener(ev, function (e) { e.stopPropagation(); if (ev === 'keydown' && e.key === 'Escape') schliessen(); }); });
        document.body.appendChild(dash);
      }
      zeigen(); takt();
    }
    function schliessen() { if (dash) { dash.remove(); dash = null; } }
    var wartet = null;
    function zeigen() {
      menue();
      if (!dash) return;
      // Während in einem Feld getippt oder eine Auswahl offen ist, nicht neu aufbauen
      var a = document.activeElement;
      if (a && dash.contains(a) && /^(INPUT|SELECT)$/.test(a.tagName) && a.type !== 'checkbox') {
        clearTimeout(wartet); wartet = setTimeout(zeigen, 600); return;
      }
      var alt = dash.querySelector('.cg-gr-inhalt'), oben = alt ? alt.scrollTop : 0;
      dash.textContent = '';
      var box = el('div', 'cg-gr-dbox'), kopf = el('div', 'cg-gr-dkopf');
      var imGang = g.phase !== 'aus';
      if (imGang && (reiter === 'wahl' || reiter === 'zuweisung')) reiter = 'lauf';
      if (!imGang && reiter === 'lauf') reiter = 'wahl';
      kopf.appendChild(el('h2', null, imGang && reiter === 'lauf' ? 'Gruppenphase läuft' : 'Gruppen-Dashboard'));
      kopf.appendChild(el('span', 'cg-gr-phase', PHASE_TXT[g.phase]));
      kopf.appendChild(knopf('Schließen', 'cg-gr-zu', schliessen));
      box.appendChild(kopf);
      var tabs = el('div', 'cg-gr-tabs');
      var eintraege = !imGang ? [['gruppen', '1 · Gruppen'], ['reiche', '2 · Reiche'], ['wahl', '3 · Wahl'], ['zuweisung', '4 · Zuweisung']]
        : reiter === 'lauf' ? [] : [['lauf', '← Zurück zur Gruppenphase'], ['gruppen', 'Gruppen bearbeiten'], ['reiche', 'Reiche bearbeiten']];
      eintraege.forEach(function (t) {
        var b = knopf(t[1], reiter === t[0] ? 'aktiv' : '', function () { reiter = t[0]; zeigen(); }); b.dataset.reiter = t[0]; tabs.appendChild(b);
      });
      if (eintraege.length) box.appendChild(tabs);
      var inhalt = el('div', 'cg-gr-inhalt');
      ({ gruppen: tabGruppen, reiche: tabReiche, wahl: tabWahl, zuweisung: tabZuweisung, lauf: tabLauf })[reiter](inhalt);
      box.appendChild(inhalt); dash.appendChild(box); inhalt.scrollTop = oben;
    }
    function niveauWahl(wert, fn) {
      var s = el('select', 'cg-gr-feld'); s.setAttribute('aria-label', 'Niveau');
      NIVEAUS.forEach(function (n) { var o = el('option', null, n[1]); o.value = n[0]; if ((wert || '') === n[0]) o.selected = true; s.appendChild(o); });
      s.addEventListener('change', function () { s.blur(); fn(s.value || null); });
      return s;
    }
    function neueId(n) { var id; do { id = 'g' + zufallHex(4); } while (n.some(function (x) { return x.id === id; })); return id; }
    function gruppeAendern(id, feld, wert) {
      setzen({ gruppen: g.gruppen.map(function (x) { if (x.id !== id) return x; var k = Object.assign({}, x); k[feld] = wert; return k; }) });
    }
    function tabGruppen(box) {
      var r = el('div', 'cg-gr-zeile'), n = el('input', 'cg-gr-feld cg-gr-anzahl');
      n.type = 'number'; n.min = 1; n.max = 40; n.value = g.gruppen.length || 6; n.setAttribute('aria-label', 'Anzahl der Gruppen');
      r.appendChild(el('label', null, 'Anzahl')); r.appendChild(n);
      r.appendChild(knopf('Nummeriert anlegen', 'cg-gr-nummeriert', function () {
        var k = Math.max(1, Math.min(40, parseInt(n.value, 10) || 0));
        if (g.gruppen.length && !global.confirm('Die vorhandenen Gruppen durch „Gruppe 1–' + k + '“ ersetzen?')) return;
        var l = []; for (var i = 1; i <= k; i++) l.push({ id: neueId(l), name: 'Gruppe ' + i, niveau: null, max: null });
        n.blur(); setzen({ gruppen: l });
      }));
      box.appendChild(r);
      var liste = el('div', 'cg-gr-liste');
      g.gruppen.forEach(function (gr) {
        var z = el('div', 'cg-gr-eintrag'), name = el('input', 'cg-gr-feld cg-gr-name');
        name.type = 'text'; name.maxLength = 40; name.value = gr.name; name.setAttribute('aria-label', 'Name der Gruppe');
        name.addEventListener('change', function () { var v = name.value.trim(); if (v) gruppeAendern(gr.id, 'name', v); else name.value = gr.name; });
        name.addEventListener('keydown', function (e) { if (e.key === 'Enter') name.blur(); });
        z.appendChild(name);
        z.appendChild(niveauWahl(gr.niveau, function (v) { gruppeAendern(gr.id, 'niveau', v); }));
        var m = el('input', 'cg-gr-feld cg-gr-max'); m.type = 'number'; m.min = 1; m.max = 99; m.placeholder = 'max.'; m.value = gr.max || '';
        m.setAttribute('aria-label', 'Maximalgröße (leer = unbegrenzt)'); m.title = 'Maximalgröße (leer = unbegrenzt)';
        m.addEventListener('change', function () { var v = parseInt(m.value, 10); m.blur(); gruppeAendern(gr.id, 'max', v >= 1 && v <= 99 ? v : null); });
        z.appendChild(m);
        var x = knopf('Löschen', 'leise', function () {
          var drin = leute.filter(function (p) { return p.gruppe === gr.id; }).length;
          if (drin && !global.confirm('„' + gr.name + '“ löschen? ' + drin + (drin === 1 ? ' Person ist' : ' Personen sind') + ' danach ohne Gruppe.')) return;
          setzen({ gruppen: g.gruppen.filter(function (q) { return q.id !== gr.id; }) });
        });
        z.appendChild(x); liste.appendChild(z);
      });
      box.appendChild(liste);
      box.appendChild(knopf('+ Gruppe hinzufügen', 'cg-gr-neu', function () {
        setzen({ gruppen: g.gruppen.concat([{ id: neueId(g.gruppen), name: 'Gruppe ' + (g.gruppen.length + 1), niveau: null, max: null }]) });
      }));
      box.appendChild(el('p', 'cg-gr-hinweis', 'Niveau und Maximalgröße sind freiwillig. Änderungen werden sofort in dieser Session gespeichert.'));
      vorlagenBox(box);
    }
    function vorlagen() { try { return JSON.parse(global.localStorage.getItem(LS_VORLAGEN) || '[]'); } catch (e) { return []; } }
    function vorlagenSpeichern(l) {
      try { global.localStorage.setItem(LS_VORLAGEN, JSON.stringify(l)); return true; } catch (e) { toast('Die Vorlage konnte in diesem Browser nicht gespeichert werden.'); return false; }
    }
    function vorlagenBox(box) {
      box.appendChild(el('h3', null, 'Vorlagen'));
      box.appendChild(el('p', 'cg-gr-hinweis', 'Eine Vorlage enthält Gruppen und Reich-Pool, keine Namen. Sie bleibt in diesem Browser und lässt sich in späteren Sessions laden.'));
      var r = el('div', 'cg-gr-zeile'), l = vorlagen();
      r.appendChild(knopf('Als Vorlage speichern', 'cg-gr-vorlage-neu', function () {
        var name = (global.prompt('Name der Vorlage', 'Handelsrouten') || '').trim(); if (!name) return;
        var rest = vorlagen().filter(function (v) { return v.name !== name; });
        if (vorlagenSpeichern([{ name: name, gruppen: g.gruppen, pool: g.pool }].concat(rest))) { toast('Vorlage „' + name + '“ gespeichert.'); zeigen(); }
      }));
      box.appendChild(r);
      l.forEach(function (v) {
        var z = el('div', 'cg-gr-eintrag cg-gr-vorlage');
        z.appendChild(el('span', 'cg-gr-vname', v.name));
        z.appendChild(knopf('Laden', 'cg-gr-vorlage-laden', function () {
          if ((g.gruppen.length || g.pool.length) && !global.confirm('Gruppen und Reich-Pool dieser Session durch die Vorlage „' + v.name + '“ ersetzen?')) return;
          setzen({ gruppen: v.gruppen, pool: v.pool });
        }));
        z.appendChild(knopf('Löschen', 'leise', function () {
          if (!global.confirm('Vorlage „' + v.name + '“ löschen?')) return;
          vorlagenSpeichern(vorlagen().filter(function (q) { return q.name !== v.name; })); zeigen();
        }));
        box.appendChild(z);
      });
    }
    function poolAendern(reich, patch) {
      setzen({ pool: g.pool.map(function (x) { return x.reich === reich ? Object.assign({}, x, patch) : x; }) });
    }
    function tabReiche(box) {
      var liste = el('div', 'cg-gr-liste'), CGL = global.ChronoGlobe;
      g.pool.forEach(function (p) {
        var info = reichInfo(p.reich), z = el('div', 'cg-gr-poolkarte'); z.dataset.reich = p.reich; z.style.setProperty('--reich', info.farbe);
        var k = el('div', 'cg-gr-eintrag');
        k.appendChild(el('span', 'cg-gr-rname', info.name));
        var j = el('input', 'cg-gr-feld cg-gr-jahr'); j.type = 'number'; j.value = p.jahr; j.setAttribute('aria-label', 'Jahr (vor Christus negativ)'); j.title = 'Jahr (vor Christus negativ)';
        j.addEventListener('change', function () { var v = parseInt(j.value, 10); j.blur(); if (v) poolAendern(p.reich, { jahr: v }); });
        k.appendChild(j);
        k.appendChild(niveauWahl(p.niveau, function (v) { poolAendern(p.reich, { niveau: v }); }));
        k.appendChild(knopf('Entfernen', 'leise', function () { setzen({ pool: g.pool.filter(function (q) { return q.reich !== p.reich; }) }); }));
        z.appendChild(k);
        var d = el('details'), n = (p.routen || []).length;
        d.appendChild(el('summary', null, 'Kameraziel und Handelsrouten (' + (n === 1 ? '1 Routenabschnitt' : n + ' Routenabschnitte') + ')'));
        var kz = el('div', 'cg-gr-zeile');
        kz.appendChild(knopf('Ansehen', '', function () { schliessen(); CGL.setState({ jahr: p.jahr, kamera: p.kamera || undefined }, { dauer: 1200 }); }));
        kz.appendChild(knopf('Meine aktuelle Ansicht als Ziel nehmen', '', function () {
          var st = CGL.getState(); poolAendern(p.reich, { kamera: { lat: st.kamera.lat, lng: st.kamera.lng, alt: st.kamera.alt, ref: CGL.homeAlt() } });
          toast('Kameraziel für ' + info.name + ' gespeichert.');
        }));
        d.appendChild(kz);
        (CGL.routenListe ? CGL.routenListe() : []).forEach(function (rt) {
          var eigene = (p.routen || []).filter(function (x) { return x.id === rt.id; });
          function reihe(titel, von, bis) {
            var t = el('div', 'cg-gr-route'); t.appendChild(el('span', null, rt.name + ' · ' + titel));
            var a = el('input', 'cg-gr-feld'), b = el('input', 'cg-gr-feld');
            [a, b].forEach(function (f, i) { f.type = 'number'; f.min = 0; f.max = rt.punkte - 1; f.value = i ? bis : von; f.setAttribute('aria-label', rt.name + (i ? ': bis Punkt' : ': von Punkt')); });
            t.appendChild(el('small', null, 'von Punkt')); t.appendChild(a); t.appendChild(el('small', null, 'bis')); t.appendChild(b);
            return { el: t, a: a, b: b };
          }
          if (!eigene.length) {
            var t = el('div', 'cg-gr-route'); t.appendChild(el('span', null, rt.name));
            t.appendChild(knopf('hervorheben', '', function () { poolAendern(p.reich, { routen: (p.routen || []).concat([{ id: rt.id, von: 0, bis: rt.punkte - 1 }]) }); }));
            d.appendChild(t);
          }
          eigene.forEach(function (ab) {
            var x = reihe('Abschnitt', ab.von, ab.bis);
            function neu() {
              var von = Math.max(0, Math.min(rt.punkte - 2, parseInt(x.a.value, 10) || 0)), bis = Math.max(von + 1, Math.min(rt.punkte - 1, parseInt(x.b.value, 10) || 0));
              x.a.blur(); x.b.blur();
              poolAendern(p.reich, { routen: p.routen.map(function (q) { return q === ab ? { id: rt.id, von: von, bis: bis } : q; }) });
            }
            x.a.addEventListener('change', neu); x.b.addEventListener('change', neu);
            x.el.appendChild(knopf('entfernen', 'leise', function () { poolAendern(p.reich, { routen: p.routen.filter(function (q) { return q !== ab; }) }); }));
            d.appendChild(x.el);
          });
        });
        z.appendChild(d); liste.appendChild(z);
      });
      if (!g.pool.length) liste.appendChild(el('p', 'cg-gr-hinweis', 'Noch keine Reiche im Pool.'));
      box.appendChild(liste);
      var r = el('div', 'cg-gr-zeile'), sel = el('select', 'cg-gr-feld cg-gr-reichwahl');
      sel.setAttribute('aria-label', 'Reich zum Pool hinzufügen');
      var o0 = el('option', null, '+ Reich hinzufügen …'); o0.value = ''; sel.appendChild(o0);
      CGL.reicheListe().forEach(function (info) {
        if (g.pool.some(function (q) { return q.reich === info.id; })) return;
        var o = el('option', null, info.name); o.value = info.id; sel.appendChild(o);
      });
      sel.addEventListener('change', function () {
        var info = reichInfo(sel.value); if (!sel.value) return;
        var jetzt = CGL.getState().jahr, jahr = jetzt >= info.von && jetzt < info.bis ? jetzt : Math.round((info.von + Math.min(info.bis, info.von + 400)) / 2) || 1;
        var e = { reich: info.id, jahr: jahr, niveau: null, routen: [] };
        if (info.zentrum) e.kamera = { lat: info.zentrum[1], lng: info.zentrum[0], alt: 1.2 };
        sel.blur(); setzen({ pool: g.pool.concat([e]) });
      });
      r.appendChild(sel);
      r.appendChild(knopf('Vorschlag: Han, Parther, Kuschana (100 n. Chr.)', 'cg-gr-vorschlag', function () {
        var url = 'data/gruppen_vorschlag.json';
        fetch(global.cgUrl ? global.cgUrl(url) : url).then(function (x) { if (!x.ok) throw new Error(url + ' ' + x.status); return x.json(); }).then(function (v) {
          var da = CGL.reicheListe().map(function (q) { return q.id; });
          var dazu = v.pool.filter(function (q) { return da.indexOf(q.reich) >= 0 && !g.pool.some(function (x) { return x.reich === q.reich; }); });
          if (!dazu.length) { toast('Diese Reiche sind schon im Pool oder kommen in diesem Tafelbild nicht vor.'); return; }
          setzen({ pool: g.pool.concat(dazu) });
        }).catch(function (e) { toast(fehlertext(e)); });
      }));
      box.appendChild(r);
    }
    function umsetzen(id, ziel) {
      var p = leute.filter(function (x) { return x.id === id; })[0]; if (!p || p.gruppe === ziel) return;
      leute = leute.map(function (x) { return x.id === id ? Object.assign({}, x, { gruppe: ziel }) : x; });
      kette = kette.then(function () { return rpc('teacher_umsetzen', { p_id: id, p_gruppe: ziel }); }).then(holen, function (e) { fehler(e); return holen(); });
      zeigen();
    }
    function schalter(text, wert, cls, fn) {
      var l = el('label', 'cg-gr-schalter ' + cls), c = el('input'); c.type = 'checkbox'; c.checked = !!wert;
      c.addEventListener('change', function () { fn(c.checked); });
      l.appendChild(c); l.appendChild(el('span', null, text)); return l;
    }
    function tabWahl(box) {
      box.appendChild(el('p', 'cg-gr-hinweis', 'Sobald du startest, werden deine Schüler:innen nach Namen und Gruppe gefragt. Das Dashboard wechselt dann in die Ansicht für die laufende Gruppenphase.'));
      var r = el('div', 'cg-gr-zeile');
      r.appendChild(knopf('Gruppenwahl starten', 'prim cg-gr-starten', starten));
      box.appendChild(r);
    }
    function tabLauf(box) {
      var jetzt = { wahl: 1, geschlossen: 2, zugewiesen: 3 }[g.phase];
      var weg = el('ol', 'cg-gr-schritte');
      ['Eingerichtet', 'Gruppenwahl', 'Reiche zuweisen', 'Arbeitsphase'].forEach(function (t, i) {
        var li = el('li', i < jetzt ? 'fertig' : i === jetzt ? 'jetzt' : '', t);
        if (i === jetzt) li.setAttribute('aria-current', 'step');
        weg.appendChild(li);
      });
      box.appendChild(weg);
      box.appendChild(fortschritt(false));
      if (g.phase === 'wahl') {
        box.appendChild(el('p', 'cg-gr-hinweis', 'Deine Schüler:innen wählen gerade. Wenn alle da sind, beende die Wahl.'));
        var r = el('div', 'cg-gr-zeile');
        r.appendChild(knopf('Wahl beenden', 'prim cg-gr-beenden', function () { setzen({ phase: 'geschlossen' }); }));
        box.appendChild(r);
      } else if (g.phase === 'geschlossen') {
        tabZuweisung(box);
      } else {
        box.appendChild(el('p', 'cg-gr-hinweis', 'Alle Gruppen haben ihr Reich und arbeiten.'));
        box.appendChild(schalter('Globus der Schüler:innen ist verankert', g.verankert, 'cg-gr-verankert', function (v) { setzen({ verankert: v }); }));
      }
      if (g.phase !== 'wahl') box.appendChild(schalter('Schüler:innen dürfen die Gruppe wechseln', g.wechselFrei, 'cg-gr-wechselfrei', function (v) { setzen({ wechselFrei: v }); }));
      box.appendChild(el('h3', null, 'Gruppen'));
      personen(box);
      if (g.phase === 'zugewiesen') {
        var d = el('details', 'cg-gr-neuzuweisen'); d.open = zuweisungOffen || !!entwurf;
        d.appendChild(el('summary', null, 'Reiche ändern oder neu würfeln'));
        d.addEventListener('toggle', function () { zuweisungOffen = d.open; });
        tabZuweisung(d); box.appendChild(d);
      }
      var u = el('div', 'cg-gr-zeile cg-gr-fuss');
      if (g.phase !== 'wahl') u.appendChild(knopf('Gruppenwahl erneut öffnen', 'leise cg-gr-starten', starten));
      u.appendChild(knopf('Einstellungen', 'leise cg-gr-einstellungen', function () { reiter = 'gruppen'; zeigen(); }));
      u.appendChild(knopf('Gruppenphase beenden', 'leise cg-gr-aus', function () {
        if (global.confirm('Gruppenphase beenden? Die Zuweisung wird aufgehoben, die Namen der Schüler:innen werden gelöscht und alle sehen wieder deine Ansicht.')) { schliessen(); setzen({ phase: 'aus' }); }
      }));
      box.appendChild(u);
    }
    function personen(box) {
      var offen = leute.filter(function (x) { return !x.gruppe; }).length;
      box.appendChild(el('p', 'cg-gr-stand', (geraete === 1 ? '1 Gerät verbunden' : geraete + ' Geräte verbunden') + ' · ' + (leute.length === 1 ? '1 Person angemeldet' : leute.length + ' Personen angemeldet') + ' · ' + (offen ? offen + ' ohne Gruppe' : 'alle haben eine Gruppe')));
      if (g.phase !== 'aus' && !K.hat(opt.code, g.schluessel)) {
        var ks = el('div', 'cg-gr-warn cg-gr-ohneschluessel'); ks.setAttribute('role', 'alert');
        ks.appendChild(el('p', null, g.schluessel
          ? 'Die Namen sind Ende-zu-Ende verschlüsselt, und der Schlüssel liegt in dem Browser, in dem die Gruppenwahl gestartet wurde. Öffne die Session dort, um die Namen zu sehen. Mit einem neuen Schlüssel siehst du nur die Namen von Geräten, die sich danach anmelden.'
          : 'Diese Gruppenphase hat noch keinen Schlüssel für die Namen. Solange kann sich niemand neu anmelden.'));
        ks.appendChild(knopf('Neuen Schlüssel in diesem Browser erzeugen', 'cg-gr-neuerschluessel', function () { mitNeuemSchluessel({}); }));
        box.appendChild(ks);
      } else if (unlesbar) box.appendChild(el('p', 'cg-gr-hinweis', 'Namen, die mit einem anderen Schlüssel verschlüsselt wurden, erscheinen als „Gerät …“.'));
      var spalten = el('div', 'cg-gr-spalten');
      [{ id: null, name: 'Noch nicht gewählt' }].concat(g.gruppen).forEach(function (gr) {
        var s = el('div', 'cg-gr-spalte' + (gr.id ? '' : ' offen')); s.dataset.gruppe = gr.id || '';
        var drin = leute.filter(function (x) { return (x.gruppe || null) === gr.id; });
        s.appendChild(el('h4', null, gr.name + ' (' + drin.length + (gr.max ? ' von ' + gr.max : '') + ')'));
        var e = gr.id && eintragVon(g, gr.id);
        if (e) { var info = reichInfo(e.reich), rz = el('div', 'cg-gr-sreich', info.name); rz.style.setProperty('--reich', info.farbe); s.appendChild(rz); }
        drin.forEach(function (p) {
          var c = el('div', 'cg-gr-person'); c.draggable = true; c.dataset.id = p.id;
          c.appendChild(el('span', null, p.name));
          var sel = el('select', 'cg-gr-feld'); sel.setAttribute('aria-label', p.name + ' umsetzen nach');
          [{ id: '', name: 'ohne Gruppe' }].concat(g.gruppen).forEach(function (q) {
            var o = el('option', null, q.name); o.value = q.id; if ((p.gruppe || '') === q.id) o.selected = true; sel.appendChild(o);
          });
          sel.addEventListener('change', function () { sel.blur(); umsetzen(p.id, sel.value || null); });
          c.appendChild(sel);
          c.addEventListener('dragstart', function (e) { e.dataTransfer.setData('text/plain', p.id); e.dataTransfer.effectAllowed = 'move'; });
          s.appendChild(c);
        });
        s.addEventListener('dragover', function (e) { e.preventDefault(); s.classList.add('ziel'); });
        s.addEventListener('dragleave', function () { s.classList.remove('ziel'); });
        s.addEventListener('drop', function (e) { e.preventDefault(); umsetzen(e.dataTransfer.getData('text/plain'), gr.id); });
        spalten.appendChild(s);
      });
      box.appendChild(spalten);
      if (verlauf.length) {
        box.appendChild(el('h3', null, 'Zuletzt'));
        var ul = el('ul', 'cg-gr-verlauf');
        verlauf.forEach(function (t) { ul.appendChild(el('li', null, t)); });
        box.appendChild(ul);
      }
    }
    function tabZuweisung(box) {
      if (!g.gruppen.length || !g.pool.length) {
        box.appendChild(el('p', 'cg-gr-hinweis', !g.gruppen.length ? 'Lege zuerst unter „1 · Gruppen“ die Gruppen an.' : 'Lege zuerst unter „2 · Reiche“ fest, welche Reiche verteilt werden.'));
        return;
      }
      if (g.phase === 'aus') { box.appendChild(el('p', 'cg-gr-hinweis', 'Starte zuerst unter „3 · Wahl“ die Gruppenwahl.')); return; }
      var fest = g.phase === 'zugewiesen', z = entwurf || (fest ? g.zuweisung : null);
      if (!z) {
        box.appendChild(el('p', 'cg-gr-hinweis', 'Du siehst das Ergebnis zuerst allein und kannst neu würfeln oder ändern. Erst beim Bestätigen läuft das Karussell bei allen.'));
        box.appendChild(knopf('Reiche zuweisen', 'prim cg-gr-wuerfeln', function () { zuweisen(wuerfeln(g.gruppen, g.pool), false); }));
        return;
      }
      box.appendChild(el('p', 'cg-gr-hinweis', entwurf ? 'Entwurf: Die Schüler:innen sehen ihn noch nicht.' : 'Diese Zuweisung gilt.'));
      if (g.gruppen.length > g.pool.length) {
        var w = el('p', 'cg-gr-warn', 'Es gibt mehr Gruppen (' + g.gruppen.length + ') als Reiche im Pool (' + g.pool.length + '). Einige Reiche werden doppelt vergeben.');
        w.setAttribute('role', 'alert'); box.appendChild(w);
      }
      var liste = el('div', 'cg-gr-liste');
      g.gruppen.forEach(function (gr) {
        var zl = el('label', 'cg-gr-eintrag'); zl.appendChild(el('span', 'cg-gr-rname', gr.name));
        var sel = el('select', 'cg-gr-feld cg-gr-zuw'); sel.dataset.gruppe = gr.id;
        if (!z[gr.id]) { var o0 = el('option', null, '– bitte wählen –'); o0.value = ''; sel.appendChild(o0); }
        g.pool.forEach(function (p) {
          var o = el('option', null, reichInfo(p.reich).name); o.value = p.reich; if (z[gr.id] === p.reich) o.selected = true; sel.appendChild(o);
        });
        sel.addEventListener('change', function () {
          var n = Object.assign({}, z); n[gr.id] = sel.value; sel.blur(); zuweisen(n, false);
        });
        zl.appendChild(sel); liste.appendChild(zl);
      });
      box.appendChild(liste);
      var r = el('div', 'cg-gr-zeile');
      r.appendChild(knopf('Neu würfeln', 'cg-gr-wuerfeln', function () { zuweisen(wuerfeln(g.gruppen, g.pool), false); }));
      if (entwurf) {
        var ok = knopf('Bestätigen und allen zeigen', 'prim cg-gr-bestaetigen', function () { zuweisen(z, true); });
        ok.disabled = !g.gruppen.every(function (gr) { return z[gr.id]; });
        r.appendChild(ok);
        if (fest) r.appendChild(knopf('Entwurf verwerfen', 'leise', function () { zuweisen(null, false); }));
      }
      box.appendChild(r);
    }

    menue(); takt();
    // Probe: kennt die Datenbank die Gruppenphase schon?
    if (!('gruppen' in opt.start)) holen();
    return API;
  };

  /* ---------- Präsentationsfenster: Karussell am Beamer ---------- */
  document.addEventListener('chronoglobe:bereit', function () {
    var P = global.CGPraesentation;
    if (!P || !P.aktiv || typeof BroadcastChannel === 'undefined') return;
    var b = new BroadcastChannel('cg.praes.' + P.kanal);
    b.addEventListener('message', function (e) {
      if (e.data && e.data.ev === 'gruppen' && e.data.gruppen) G.karussell(e.data.gruppen, null);
    });
  });
})(typeof window !== 'undefined' ? window : this);
