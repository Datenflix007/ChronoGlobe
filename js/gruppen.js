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
  // Regel einer Gruppe: { nicht: false, reiche } = nur eines davon (leer = alle), { nicht: true, reiche } = keines davon
  function erlaubt(gruppe, reich) {
    var r = gruppe.regel;
    if (!r || !r.reiche || !r.reiche.length) return true;
    return (r.reiche.indexOf(reich) >= 0) !== !!r.nicht;
  }
  /* Mit Regeln reicht das Paarweise-Vorgehen nicht (eine freie Gruppe kann einer gebundenen ihr einziges Reich nehmen).
     Deshalb je Runde eine größtmögliche Zuordnung ohne Doppelvergabe (augmentierende Wege), Niveau entscheidet die Reihenfolge.
     Gruppen, für die kein Reich erlaubt ist, bleiben ohne Eintrag. */
  function mitRegeln(gruppen, pool, zufall) {
    function mischen(l) {
      l = l.slice();
      for (var i = l.length - 1; i > 0; i--) { var j = Math.floor(zufall() * (i + 1)), t = l[i]; l[i] = l[j]; l[j] = t; }
      return l;
    }
    function kann(g) { return pool.filter(function (p) { return erlaubt(g, p.reich); }); }
    var out = {}, benutzt = {};
    pool.forEach(function (p) { benutzt[p.reich] = 0; });
    var offen = mischen(gruppen).filter(function (g) { return kann(g).length; });
    while (offen.length) {
      var belegt = {}, wahl = {};
      offen.sort(function (a, b) { return kann(a).length - kann(b).length; });
      offen.forEach(function (g) {
        (function suche(x, besucht) {
          var k = mischen(kann(x)).sort(function (a, b) { return benutzt[a.reich] - benutzt[b.reich] || abstand(x.niveau, a.niveau) - abstand(x.niveau, b.niveau); });
          return k.some(function (p) {
            if (besucht[p.reich]) return false;
            besucht[p.reich] = true;
            if (belegt[p.reich] && !suche(belegt[p.reich], besucht)) return false;
            belegt[p.reich] = x; wahl[x.id] = p.reich; return true;
          });
        })(g, {});
      });
      Object.keys(wahl).forEach(function (id) { out[id] = wahl[id]; benutzt[wahl[id]]++; });
      offen = offen.filter(function (g) { return !(g.id in wahl); });
    }
    return out;
  }
  function wuerfeln(gruppen, pool, zufall) {
    zufall = zufall || Math.random;
    var offen = gruppen.slice(), benutzt = {}, out = {};
    if (!pool.length) return out;
    if (gruppen.some(function (g) { return g.regel && g.regel.reiche && g.regel.reiche.length; })) return mitRegeln(gruppen, pool, zufall);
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
  // Wie cg_gruppen_ok und die Schlüsselliste in teacher_gruppen_setzen (sql/schema.sql). ?db=vorSchluessel stellt eine
  // Datenbank vor der Verschlüsselung nach (kennt weder „schluessel“ noch „plan“; Tests der Fehlermeldung).
  function gruppenOk(p) {
    if (!p || typeof p !== 'object' || JSON.stringify(p).length > 65536) return false;
    if (['aus', 'wahl', 'geschlossen', 'zugewiesen'].indexOf(p.phase) < 0) return false;
    if (!Array.isArray(p.gruppen) || p.gruppen.length > 40 || !Array.isArray(p.pool) || p.pool.length > 60) return false;
    if (!p.zuweisung || typeof p.zuweisung !== 'object' || Array.isArray(p.zuweisung)) return false;
    if ('schluessel' in p && !/^[A-Za-z0-9_-]{87}$/.test(String(p.schluessel))) return false;
    if (typeof p.verankert !== 'boolean' || typeof p.wechselFrei !== 'boolean') return false;
    if ('plan' in p && (!p.plan || typeof p.plan !== 'object' || Array.isArray(p.plan) || JSON.stringify(p.plan).length > 8192)) return false;
    var ids = [];
    var gOk = p.gruppen.every(function (x) {
      if (!x || typeof x !== 'object' || !/^[a-z0-9]{1,16}$/.test(String(x.id)) || ids.indexOf(x.id) >= 0) return false;
      ids.push(x.id);
      var n = String(x.name == null ? '' : x.name).trim();
      return n.length >= 1 && n.length <= 40 && (x.niveau == null || STUFE[x.niveau] != null) && (x.max == null || /^[1-9][0-9]?$/.test(String(x.max)));
    });
    return gOk && p.pool.every(function (x) { return x && /^[a-z0-9_]{1,40}$/.test(String(x.reich)) && typeof x.jahr === 'number' && (x.niveau == null || STUFE[x.niveau] != null); });
  }
  G.gruppenOk = gruppenOk;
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
          schueler_ui: s.schueler_ui || null, is_open: s.is_open, seq: s.seq, gruppen: d.gruppen, steuerung: d.steuerung || null, jetzt: Date.now() },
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
          t = { id: zufallHex(8), geheim: a.p_geheim, name: n, gruppe: null, t: Date.now(), fortschritt: null, am: null };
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
      if (name === 'teacher_teilnehmer') return ok(alle().map(function (x) {
        return { id: x.id, name: x.name, gruppe: x.gruppe, fortschritt: x.fortschritt || null, still: x.am ? Math.floor((Date.now() - x.am) / 1000) : null };
      }));
      if (name === 'student_fortschritt') {
        if (g.phase === 'aus') return ok(null);
        if (!a.p_stand || typeof a.p_stand !== 'object' || JSON.stringify(a.p_stand).length > 4096) throw new Error('Ungültiger Fortschritt');
        t = ich(); if (!t || (t.am && Date.now() - t.am < 4000)) return ok(null);
        t.fortschritt = a.p_stand; t.am = Date.now(); LS.setItem(basis + '.tn.' + t.id, JSON.stringify(t));
        return ok(null);
      }
      if (name === 'teacher_steuerung') {
        var j = Date.now();
        d.steuerung = global.CGUnterricht.steuern(d.steuerung, a.p_aktion, j, zufallHex(6));
        speichern(); var bs = new BroadcastChannel(basis); bs.postMessage({ ev: 'steuerung', p: { steuerung: d.steuerung, jetzt: j } }); bs.close();
        return ok({ steuerung: d.steuerung, jetzt: j });
      }
      if (name === 'teacher_umsetzen') {
        t = lies(basis + '.tn.' + a.p_id); if (!t) throw new Error('Dieses Gerät ist nicht angemeldet.');
        t.gruppe = a.p_gruppe; LS.setItem(basis + '.tn.' + t.id, JSON.stringify(t));
        senden({ gruppen: d.gruppen, umgesetzt: t.id }); return ok(null);
      }
      if (name === 'teacher_gruppen_setzen') {
        var p = a.p_patch, neu = Object.assign({}, g, p);
        var schluessel = /[?&]db=vorSchluessel\b/.test(location.search) ? ['phase', 'gruppen', 'pool', 'verankert', 'wechselFrei'] : ['phase', 'gruppen', 'pool', 'verankert', 'wechselFrei', 'schluessel', 'plan'];
        if (!p || typeof p !== 'object' || Object.keys(p).some(function (k) { return schluessel.indexOf(k) < 0; }) || !gruppenOk(neu)) throw new Error('Ungültige Gruppeneinstellung');
        if (p.phase === 'zugewiesen' && g.phase !== 'zugewiesen') throw new Error('Zuweisen geht nur über teacher_zuweisen');
        var ids = neu.gruppen.map(function (x) { return x.id; }), reiche = neu.pool.map(function (x) { return x.reich; }), z = {};
        if (p.phase !== 'aus' && p.phase !== 'wahl') Object.keys(neu.zuweisung).forEach(function (k) { if (ids.indexOf(k) >= 0 && reiche.indexOf(neu.zuweisung[k]) >= 0) z[k] = neu.zuweisung[k]; });
        neu.zuweisung = z; neu.rev = (g.rev || 0) + 1;
        if (p.phase === 'aus') {
          delete neu.schluessel; alle().forEach(function (x) { LS.removeItem(basis + '.tn.' + x.id); });
          if (d.steuerung && d.steuerung.nachrichten) {
            d.steuerung.nachrichten = d.steuerung.nachrichten.filter(function (x) { return x.an === '*'; });
            var bs2 = new BroadcastChannel(basis); bs2.postMessage({ ev: 'steuerung', p: { steuerung: d.steuerung, jetzt: Date.now() } }); bs2.close();
          }
        }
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
    try { return JSON.parse(global.localStorage.getItem('cg.lokal.' + code + '.gruppen')) || { gruppen: null, entwurf: null, steuerung: null }; } catch (e) { return { gruppen: null, entwurf: null, steuerung: null }; }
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
      // Zusätzliche Freigaben der eigenen Gruppe, nur solange sie an ihrem Reich arbeitet
      frei: function () {
        if (!API.eintrag()) return [];
        var x = g.gruppen.filter(function (q) { return q.id === ich.gruppe; })[0]; return x && x.frei || [];
      },
      // Eigene Gruppe und (ab der Arbeitsphase) ihr Reich: für Nachrichten und Lernstand (js/unterricht.js)
      gruppe: function () {
        if (!ich || !ich.gruppe || !aktiv()) return null;
        var e = API.eintrag(); return { id: ich.gruppe, reich: e ? e.reich : null };
      },
      // Ebenen, die die Lehrkraft für die Arbeitsphase festgelegt hat (je Reich oder für alle); null = wie die Lehrkraft
      ebenen: function () {
        var e = API.eintrag(); if (!e) return null;
        return e.ebenen || (g.plan && g.plan.ebenen) || null;
      },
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
      return JSON.stringify([e, e && ich.gruppe, !!(g && g.verankert), API.niveau(), API.frei()]);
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
        // Pause, Uhr und Nachrichten kommen mit (falls eine Realtime-Nachricht verloren ging)
        if (r.session && 'steuerung' in r.session && opt.steuerung) opt.steuerung(r.session.steuerung, r.session.jetzt);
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
     opt: code, token, rpc(name, args), start (Stand aus teacher_snapshot), ort (Element im Lehrermenü), warnung(text),
     geraete(), sitzung { lesen() → { rechte, ui, mitsenden }, laden(rechte, ui, mitsenden) } (Export und Import) */
  G.lehrer = function (opt) {
    css();
    var U = global.CGUnterricht, CGL = global.ChronoGlobe;
    var g = opt.start.gruppen || leer(), entwurf = opt.start.gruppen_entwurf || null, leute = [], verlauf = [], bekannt = null;
    var dash = null, geraete = 0, reiter = 'gruppen', tot = false, timer = null, kette = Promise.resolve();
    var klarnamen = {}, unlesbar = 0, zuweisungOffen = false, suchtext = { reiche: '', regeln: '' };
    var meldung = null, startet = false, anzahlWunsch = 6, einteilungOffen = null, importDaten = null, vorschlag;   // vorschlag: undefined = noch nicht geladen, null = keiner
    // Unterrichtssteuerung (Pause, Uhr, Nachrichten): nur, wenn die Datenbank sie kennt (teacher_snapshot liefert „steuerung“)
    var stg = opt.start.steuerung || null, stgDa = U && 'steuerung' in opt.start, versatz = 0, zeitUmGemeldet = false;
    if (typeof opt.start.jetzt === 'number') versatz = opt.start.jetzt - Date.now();
    var post = { an: '*', vignette: '', text: '' };
    var API = { verankert: function () { return !tot && g.phase === 'zugewiesen' && g.verankert; }, rechteEntzogen: function () {
      if (tot) return;
      var p = {};
      if (g.wechselFrei) p.wechselFrei = false;
      if (g.gruppen.some(function (x) { return x.frei && x.frei.length; })) p.gruppen = g.gruppen.map(function (x) { var k = Object.assign({}, x); delete k.frei; return k; });
      if (Object.keys(p).length) setzen(p);
    } };
    // Handgriffe für den Stundenablauf (js/ablauf.js). Ergebnis: true oder Promise(true) = erledigt, false = noch nicht.
    function bereit() { if (tot) throw new Error('Die Gruppenphase ist nicht verfügbar (Datenbank aktualisieren).'); }
    API.steuern = {
      dashboard: function () { bereit(); oeffnen(); return true; },
      wahl: function () {
        bereit();
        if (g.phase === 'wahl') { oeffnen('lauf'); return true; }
        if (g.phase === 'zugewiesen') { oeffnen('lauf'); toast('Die Reiche sind schon zugewiesen. Neu wählen: unten „Gruppenwahl erneut öffnen“.'); return true; }
        var tb = global.CG && CG.tafelbild;
        if (!g.gruppen.length && tb && tb.gruppenarbeit) { oeffnen('start'); toast('Lade zuerst den Vorschlag für dieses Tafelbild, dann starte die Gruppenwahl.'); return false; }
        oeffnen('wahl'); starten(); return true;
      },
      auslosen: function () {
        bereit();
        if (g.phase === 'aus') { toast('Starte zuerst die Gruppenwahl.'); return false; }
        if (g.phase !== 'wahl') { oeffnen('lauf'); return true; }
        return setzen({ phase: 'geschlossen' }, { warten: true }).then(function (ok) { if (ok) oeffnen('lauf'); return ok; });
      },
      verankern: function (v) { bereit(); return setzen({ verankert: !!v }, { warten: true }); },
      uhr: function (min) { bereit(); return uhrStellen(min); },
      uhrAus: function () { bereit(); return uhr() ? steuern({ art: 'uhr', befehl: 'aus' }) : true; },
      pause: function (an) { bereit(); return steuern({ art: 'pause', an: !!an }); }
    };
    var SCHRITTE = [
      ['gruppen', 'Gruppen', 'Wie viele Gruppen gibt es?', 'Lege die Gruppen an. Niveau und Maximalgröße sind freiwillig. Du kannst auch gleich weitergehen: Dann werden nummerierte Gruppen angelegt.'],
      ['reiche', 'Reiche', 'Welche Reiche werden verteilt?', 'Hake die Reiche an, die in den Topf kommen. Das geht auch später, bis du die Reiche zuweist.'],
      ['regeln', 'Zuteilung', 'Wer darf welches Reich bekommen?', 'Freiwillig. Ohne Regel kann jede Gruppe jedes Reich bekommen.'],
      ['arbeit', 'Arbeitsphase', 'Wie läuft die Arbeitsphase ab?', 'Arbeitszeit, Erwartungshorizont, Ansicht und Freigaben. Alles freiwillig; ohne Angaben gelten die Standardwerte.'],
      ['wahl', 'Start', 'Alles bereit?', 'Sobald du startest, werden deine Schüler:innen nach Namen und Gruppe gefragt.']
    ];
    var FREI = [
      ['Berechtigungen', [
        ['reiche', 'Schriftrolle öffnen', 'Die Gruppe öffnet die Schriftrolle ihres Reichs selbst und bearbeitet die Vignetten.'],
        ['zeit', 'Zeitriegel bedienen', 'Die Gruppe kann selbst durch die Jahre gehen.'],
        ['routen', 'Routen, Orte und Texte öffnen', 'Handelsrouten, Orte, Gesandtschaften und Schülertexte, dazu das Menü ☰.'],
        ['sprache', 'Sprache wählen', 'Auf dem eigenen Gerät eine andere Sprache einstellen.']]],
      ['Einblendungen', [
        ['ui:reiche', 'Reiche-Liste', 'Die Liste aller Reiche im Menü ☰.'],
        ['ui:ebenen', 'Ebenen-Schalter', 'Handel, Gesandtschaften, Straßen und weitere Ebenen ein- und ausblenden.']]]
    ];
    var FREI_STANDARD = ['reiche'];
    // Ebenen, die zur „Ansicht“ einer Gruppe gehören (Ausschnitt aus getState)
    var EBENEN = ['ansicht', 'globus', 'handel', 'strassen', 'netze', 'themen', 'kolonien', 'weltbild'];
    var DB_ALT = 'Deine Datenbank ist älter als die App. Bitte sql/schema.sql einmal vollständig im SQL-Editor von Supabase ausführen (Anleitung: docs/SETUP.md, Abschnitt 2) und dann noch einmal versuchen.';
    var LS_VORLAGEN = 'chronoglobe.gruppenvorlagen';
    function rpc(name, args) { return opt.rpc(name, Object.assign({ p_code: opt.code, p_token: opt.token }, args || {})); }
    function fehlt(e) { return /PGRST202|Could not find the function|schema cache/i.test(String((e && e.code) || '') + ' ' + fehlertext(e)); }
    // Fehler der Datenbank in einen Satz übersetzen, der sagt, was zu tun ist
    function erklaeren(e) {
      var t = fehlertext(e);
      if (fehlt(e) || /Ungültige Gruppeneinstellung/.test(t)) return 'Die Datenbank hat die Änderung abgelehnt. ' + DB_ALT;
      if (/fetch|network|Failed|Load failed/i.test(t)) return 'Keine Verbindung zur Datenbank. Prüfe das Netz und versuche es noch einmal.';
      if (/Lehrer-Zugriff verweigert/.test(t)) return 'Der Lehrer-Schlüssel dieser Session gilt nicht mehr. Bitte die Seite neu laden.';
      return 'Nicht gespeichert: ' + t;
    }
    function melden(art, text) { meldung = text ? { art: art, text: text } : null; if (art === 'fehler' && text && !dash) toast(text); zeigen(); }
    function fehler(e) {
      if (fehlt(e) && !/teacher_steuerung|student_fortschritt/.test(fehlertext(e))) {
        tot = true; if (dash) dash.remove(); dash = null;
        opt.warnung('Die Gruppenphase ist noch nicht verfügbar: Die Datenbank dieser Installation ist älter als die App. Einmalig sql/schema.sql im SQL-Editor von Supabase ausführen (Anleitung: docs/SETUP.md, Abschnitt 2).');
        menue();
      } else melden('fehler', erklaeren(e));
    }
    /* Speichern. Normal sofort anzeigen, die Antwort der Datenbank ersetzt den Stand. o.warten: erst nach der Antwort
       anzeigen (Phasenwechsel: sonst springt die Ansicht vor und wieder zurück). Ergebnis: true = gespeichert. */
    function setzen(patch, o) {
      o = o || {};
      if (!o.warten) {
        g = Object.assign({}, g, patch);
        if (patch.gruppen || patch.pool || patch.phase === 'aus' || patch.phase === 'wahl') entwurf = null;
      }
      var ok = false;
      kette = kette.then(function () { return rpc('teacher_gruppen_setzen', { p_patch: patch }); }).then(function (r) {
        g = r; ok = true;
        if (patch.gruppen || patch.pool || patch.phase === 'aus' || patch.phase === 'wahl') entwurf = null;
        if (meldung && meldung.art === 'fehler') meldung = null;
        if (patch.phase === 'aus') {
          K.vergessen(opt.code); klarnamen = {}; leute = []; verlauf = []; bekannt = null; unlesbar = 0;
          if (stg && stg.nachrichten) stg = Object.assign({}, stg, { nachrichten: stg.nachrichten.filter(function (n) { return n.an === '*'; }) });
        }
        zeigen(); holen();
      }, function (e) { fehler(e); return neuLaden(); });
      zeigen();
      return kette.then(function () { return ok; });
    }
    function neuLaden() {
      return rpc('teacher_snapshot').then(function (s) {
        g = s.gruppen || leer(); entwurf = s.gruppen_entwurf || null;
        if ('steuerung' in s) { stg = s.steuerung; stgDa = !!U; if (typeof s.jetzt === 'number') versatz = s.jetzt - Date.now(); }
        zeigen();
      }, function () {});
    }
    function zuweisen(z, bestaetigen) {
      entwurf = bestaetigen ? null : z;
      kette = kette.then(function () { return rpc('teacher_zuweisen', { p_zuweisung: z, p_bestaetigen: !!bestaetigen }); }).then(function (r) {
        if (bestaetigen) {
          g = r;
          if (dash) { dash.remove(); dash = null; }
          G.karussell(g, null);
          amBeamer(g);
          uhrAutomatisch();
        }
        zeigen();
      }, function (e) { fehler(e); return neuLaden(); });
      zeigen();
    }
    function amBeamer(stand) {
      var P = global.CGPraesentation; if (!P || !P.steuerung || typeof BroadcastChannel === 'undefined') return;
      var b = new BroadcastChannel('cg.praes.' + P.steuerung.kanal);
      b.postMessage({ ev: 'gruppen', gruppen: stand, reiche: CGL.reicheListe() }); b.close();
    }
    function holen() {
      if (tot) return Promise.resolve();
      return rpc('teacher_teilnehmer').then(function (roh) {
        return Promise.all(roh.map(function (x) {
          if (klarnamen[x.name] != null) return klarnamen[x.name];
          return K.entschluesseln(opt.code, x.name).then(function (n) { if (n != null) klarnamen[x.name] = n; return n; });
        })).then(function (namen) {
          unlesbar = namen.filter(function (n) { return n == null; }).length;
          return roh.map(function (x, i) {
            return { id: x.id, gruppe: x.gruppe, name: namen[i] == null ? 'Gerät ' + (i + 1) : namen[i],
              fortschritt: x.fortschritt && typeof x.fortschritt === 'object' ? x.fortschritt : null, still: typeof x.still === 'number' ? x.still : null };
          });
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
        if (gleich(l, leute) && n === geraete) return;
        // Nur der Lernstand hat sich geändert: Live-Karten und Lesebestätigungen an Ort und Stelle erneuern (kein Neuaufbau)
        var nurStand = n === geraete && l.length === leute.length && l.every(function (x, i) { return x.id === leute[i].id && x.gruppe === leute[i].gruppe && x.name === leute[i].name; });
        leute = l; geraete = n;
        // Die Einstellungsseiten zeigen keinen Lernstand: dort nichts neu aufbauen (sonst träfe ein Klick oft einen ersetzten Knopf)
        if (nurStand) { if (dash && dash.querySelector('.cg-gr-live')) liveErneuern(); else menue(); return; }
        zeigen();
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
    var PHASE_TXT = { aus: 'Vorbereitung', wahl: 'Gruppenwahl läuft', geschlossen: 'Wahl beendet', zugewiesen: 'Arbeitsphase' };

    /* ---------- Start: nur nach Bestätigung der Datenbank weiter; fehlt etwas, Standardwerte ---------- */
    function nummeriert(k) { var l = []; for (var i = 1; i <= k; i++) l.push(neueGruppe(l, i)); return l; }
    function starten() {
      if (startet) return;
      if (g.phase === 'zugewiesen' && !global.confirm('Gruppenwahl neu öffnen? Die bisherige Zuweisung der Reiche wird aufgehoben. Die Gruppen bleiben besetzt.')) return;
      startet = true; meldung = null;
      var vor = g.gruppen.length ? Promise.resolve(true) : setzen({ gruppen: nummeriert(anzahlWunsch) }, { warten: true });
      zeigen();
      vor.then(function (ok) {
        if (!ok) return false;
        // Der öffentliche Schlüssel muss mit dem Öffnen der Wahl bei den Geräten sein. Fehlt der private Teil in diesem
        // Browser, gibt es einen neuen (sonst könnte niemand die Namen lesen).
        if (g.schluessel && K.hat(opt.code, g.schluessel)) return setzen({ phase: 'wahl' }, { warten: true });
        return K.erzeugen(opt.code).then(function (pub) { return setzen({ phase: 'wahl', schluessel: pub }, { warten: true }); },
          function (e) { melden('fehler', fehlertext(e)); return false; });
      }).then(function (ok) {
        startet = false;
        if (ok) { reiter = 'lauf'; meldung = { art: 'ok', text: 'Die Gruppenwahl läuft. Deine Schüler:innen werden jetzt nach Namen und Gruppe gefragt.' }; }
        zeigen();
      });
    }
    function mitNeuemSchluessel(patch) {
      return K.erzeugen(opt.code).then(function (pub) { return setzen(Object.assign({}, patch, { schluessel: pub }), { warten: true }); },
        function (e) { melden('fehler', fehlertext(e)); });
    }

    /* ---------- Unterrichtssteuerung: Pause, Uhr, Nachrichten ---------- */
    function jetztServer() { return Date.now() + versatz; }
    function steuern(aktion) {
      if (!stgDa) { melden('fehler', 'Pause, Uhr und Nachrichten brauchen die neue Datenbankfassung. ' + DB_ALT); return Promise.resolve(false); }
      return rpc('teacher_steuerung', { p_aktion: aktion }).then(function (r) {
        stg = r.steuerung; if (typeof r.jetzt === 'number') versatz = r.jetzt - Date.now();
        if (meldung && meldung.art === 'fehler') meldung = null;
        zeigen(); return true;
      }, function (e) {
        if (fehlt(e)) { stgDa = false; melden('fehler', 'Pause, Uhr und Nachrichten brauchen die neue Datenbankfassung. ' + DB_ALT); }
        else melden('fehler', erklaeren(e));
        return false;
      });
    }
    function uhr() { return stg && stg.uhr ? stg.uhr : null; }
    function uhrLaeuft() { var u = uhr(); return !!u && typeof u.ende === 'number'; }
    function uhrStand() { var u = uhr(); return u ? { dauer: u.dauer, rest: U.uhrRest(u, jetztServer()) } : null; }
    function uhrStellen(min) { return steuern({ art: 'uhr', befehl: 'setzen', sekunden: Math.round(min * 60) }).then(function (ok) { return ok && steuern({ art: 'uhr', befehl: 'start' }); }); }
    // Beim Zuweisen der Reiche: Arbeitszeit aus dem Ablauf stellen und starten (wenn so eingestellt und keine Uhr läuft)
    function uhrAutomatisch() {
      var p = g.plan || {};
      if (!stgDa || !p.minuten || p.autostart === false || uhrLaeuft()) return;
      uhrStellen(p.minuten);
    }
    // Uhr-Anzeigen jede Sekunde an Ort und Stelle aktualisieren (kein Neuaufbau des Dashboards)
    function uhrAnzeigen(wurzel, stand) {
      var s = stand === undefined ? uhrStand() : stand, r = s ? s.rest : null;
      (wurzel || document).querySelectorAll('[data-uhr]').forEach(function (x) {
        x.textContent = r == null ? '–' : r === 0 ? 'Zeit um' : U.uhrText(r);
        var k = x.closest('.cg-un-luhr'); if (k) { k.classList.toggle('knapp', r != null && r > 0 && r <= 60); k.classList.toggle('um', r === 0); k.style.setProperty('--anteil', s && s.dauer ? Math.max(0, Math.min(1, r / s.dauer)) : 0); }
      });
      return r;
    }
    setInterval(function () {
      var r = uhrAnzeigen();
      if (uhrLaeuft() && r === 0 && !zeitUmGemeldet) { zeitUmGemeldet = true; toast('Die Arbeitszeit ist um.'); }
      if (r > 0) zeitUmGemeldet = false;
    }, 1000);
    // Steuerleiste: Pause und Uhr (im Kopf des Dashboards und im Lehrermenü)
    function steuerleiste(klein) {
      var box = el('div', 'cg-un-steuer' + (klein ? ' klein' : ''));
      if (!stgDa) { if (!klein) box.appendChild(el('span', 'cg-gr-hinweis', 'Pause und Uhr: Datenbank aktualisieren')); return box; }
      var pause = !!(stg && stg.pause);
      var p = knopf(pause ? '▶ Pause beenden' : '❚❚ Pause', 'cg-un-pausek' + (pause ? ' an' : ''), function () { steuern({ art: 'pause', an: !pause }); });
      p.title = pause ? 'Die Schüler:innen sehen wieder den Globus.' : 'Alle Schülerbildschirme grau mit großem „Pause“.';
      p.setAttribute('aria-pressed', pause); box.appendChild(p);
      var u = uhr(), k = el('div', 'cg-un-luhr' + (u ? (uhrLaeuft() ? ' laeuft' : ' steht') : ' leer'));
      if (!u) {
        k.appendChild(el('span', 'cg-un-letikett', 'Uhr'));
        (klein ? [10, 20, 30] : [5, 10, 15, 20, 30, 45]).forEach(function (m) {
          var b = knopf(m + '′', 'cg-un-min', function () { uhrStellen(m); }); b.dataset.min = m; b.title = m + ' Minuten stellen und starten'; b.setAttribute('aria-label', m + ' Minuten stellen und starten'); k.appendChild(b);
        });
      } else {
        var z = el('b', 'cg-un-zeit'); z.dataset.uhr = '1'; var s = uhrStand(); z.textContent = U.uhrText(s.rest); k.appendChild(z);
        k.appendChild(knopf(uhrLaeuft() ? 'Anhalten' : 'Weiter', 'cg-un-start', function () { steuern({ art: 'uhr', befehl: uhrLaeuft() ? 'stopp' : 'start' }); }));
        if (!klein) k.appendChild(knopf('+1′', 'cg-un-plus', function () { steuern({ art: 'uhr', befehl: 'plus', sekunden: 60 }); }));
        k.appendChild(knopf('+5′', 'cg-un-plus', function () { steuern({ art: 'uhr', befehl: 'plus', sekunden: 300 }); }));
        var x = knopf('✕', 'cg-un-aus', function () { steuern({ art: 'uhr', befehl: 'aus' }); }); x.title = 'Uhr ausblenden'; x.setAttribute('aria-label', 'Uhr ausblenden'); k.appendChild(x);
      }
      box.appendChild(k);
      return box;
    }
    // Erinnerung für die Lehrkraft, solange die Pause läuft (auch bei geschlossenem Dashboard)
    var pauseHinweis = null;
    function pauseErinnern() {
      var an = !!(stg && stg.pause);
      if (!an) { if (pauseHinweis) { pauseHinweis.remove(); pauseHinweis = null; } return; }
      if (!pauseHinweis) {
        pauseHinweis = el('div', 'cg-un-lpause'); pauseHinweis.setAttribute('role', 'status');
        pauseHinweis.appendChild(el('span', null, '❚❚ Pause: Die Schüler:innen sehen gerade „Pause“.'));
        pauseHinweis.appendChild(knopf('Pause beenden', 'prim', function () { steuern({ art: 'pause', an: false }); }));
        document.body.appendChild(pauseHinweis);
      }
    }

    /* Abschnitt im Lehrermenü */
    // Lehrermenü nur ersetzen, wenn sich sein Inhalt ändert: Die Abfrage alle 2–4 s würde es sonst ständig neu aufbauen,
    // und ein Klick (z. B. auf „Laufende Gruppenarbeit“) träfe auf langsamen Geräten nie den aktuellen Knopf
    function menue() {
      var t = document.createElement('div');
      menueBauen(t);
      var st = uhrStand(); uhrAnzeigen(t, st); uhrAnzeigen(opt.ort, st);   // beide mit demselben Uhrstand vergleichen
      if (t.innerHTML === opt.ort.innerHTML) return;
      opt.ort.textContent = '';
      while (t.firstChild) opt.ort.appendChild(t.firstChild);
    }
    function menueBauen(s) {
      pauseErinnern();
      s.appendChild(el('h3', 'cg-h3', 'Gruppenarbeit'));
      if (tot) { s.appendChild(el('p', 'hint', 'Nicht verfügbar, bis die Datenbank aktualisiert ist (siehe Hinweis bei den Schülerrechten).')); return; }
      s.appendChild(el('p', 'cg-gr-status', PHASE_TXT[g.phase] + (g.phase === 'zugewiesen' ? (g.verankert ? ' · Globus verankert' : ' · Globus frei') : '')));
      if (g.phase === 'wahl') s.appendChild(knopf('Wahl beenden', 'prim voll', function () { setzen({ phase: 'geschlossen' }); }));
      else if (g.phase === 'aus') s.appendChild(knopf(startet ? 'Startet …' : 'Gruppenwahl starten', 'prim voll cg-gr-menuestart', function () { oeffnen('wahl'); starten(); }));
      if (g.phase === 'geschlossen') s.appendChild(knopf('Reiche zuweisen', 'prim voll', function () { oeffnen('lauf'); }));
      if (g.phase === 'zugewiesen') s.appendChild(knopf(g.verankert ? 'Verankerung aufheben' : 'Globus wieder verankern', 'voll', function () { setzen({ verankert: !g.verankert }); }));
      if (g.phase !== 'aus') s.appendChild(fortschritt(true));
      s.appendChild(steuerleiste(true));
      s.appendChild(knopf(g.phase === 'aus' ? 'Gruppen-Dashboard' : 'Laufende Gruppenarbeit', 'voll cg-gr-oeffnen', oeffnen));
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

    /* ---------- Dashboard ---------- */
    // ziel: Reiter, mit dem das Dashboard aufgeht. Vor der Gruppenphase beginnt es mit der Startauswahl
    // (Vorschlag des Tafelbilds, Datei, selbst erstellen).
    function oeffnen(ziel) {
      if (typeof ziel !== 'string') ziel = null;
      if (dash) { if (ziel) reiter = ziel; }
      else {
        if (g.phase !== 'aus') { reiter = 'lauf'; zuweisungOffen = false; }
        else reiter = ziel || 'start';
        dash = el('div', 'cg-gr-dash'); dash.setAttribute('role', 'dialog'); dash.setAttribute('aria-modal', 'true'); dash.setAttribute('aria-label', 'Gruppen-Dashboard');
        ['keydown', 'keyup'].forEach(function (ev) { dash.addEventListener(ev, function (e) { e.stopPropagation(); if (ev === 'keydown' && e.key === 'Escape') { if (importDaten) { importDaten = null; zeigen(); } else schliessen(); } }); });
        dash.addEventListener('pointerdown', function () { gedrueckt = Date.now(); }, true);
        ['pointerup', 'pointercancel'].forEach(function (ev) { dash.addEventListener(ev, function () { gedrueckt = 0; }, true); });
        dash.addEventListener('click', function (e) { if (e.target === dash) schliessen(); });
        gedrueckt = 0;
        document.body.appendChild(dash);
      }
      zeigen(); takt();
    }
    function schliessen() { if (dash) { dash.remove(); dash = null; } }
    var wartet = null, gedrueckt = 0;
    function zeigen() {
      menue();
      if (!dash) return;
      // Ein „change“ beim Verlassen eines Felds darf den Knopf nicht ersetzen, auf den gerade geklickt wird
      if (Date.now() - gedrueckt < 1500) { clearTimeout(wartet); wartet = setTimeout(zeigen, 120); return; }
      // Während in einem Feld getippt oder eine Auswahl offen ist, nicht neu aufbauen
      var a = document.activeElement;
      if (a && dash.contains(a) && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) && !/^(checkbox|radio|search|file)$/.test(a.type)) {
        clearTimeout(wartet); wartet = setTimeout(zeigen, 600); return;
      }
      var alt = dash.querySelector('.cg-gr-inhalt'), oben = alt && alt.dataset.reiter === reiter ? alt.scrollTop : 0;
      var altWahl = dash.querySelector('.cg-gr-reichwahl'), wahlOben = altWahl ? altWahl.scrollTop : 0;
      var sucheAktiv = a && dash.contains(a) && a.type === 'search' ? a.selectionStart : null;
      dash.textContent = '';
      var imGang = g.phase !== 'aus';
      if (imGang && (reiter === 'wahl' || reiter === 'zuweisung' || reiter === 'start')) reiter = 'lauf';
      if (!imGang && reiter !== 'start' && !SCHRITTE.some(function (s) { return s[0] === reiter; })) reiter = 'wahl';
      var nr = SCHRITTE.map(function (s) { return s[0]; }).indexOf(reiter), lauf = reiter === 'lauf', anfang = reiter === 'start';
      var box = el('div', 'cg-gr-dbox' + (lauf ? ' lauf' : ' einrichten'));

      // Kopf: Titel, Phase, Pause und Uhr, Datei, Schließen
      var kopf = el('header', 'cg-gr-dkopf'), titel = el('div', 'cg-gr-titel');
      titel.appendChild(el('h2', null, lauf ? 'Gruppenarbeit' : imGang ? 'Gruppenarbeit · Einstellungen' : 'Gruppenarbeit vorbereiten'));
      var unter = el('div', 'cg-gr-tunter');
      unter.appendChild(el('span', 'cg-gr-phase p-' + g.phase, PHASE_TXT[g.phase]));
      unter.appendChild(el('span', 'cg-gr-code', 'Session ' + opt.code));
      titel.appendChild(unter); kopf.appendChild(titel);
      kopf.appendChild(steuerleiste(false));
      var werkzeug = el('div', 'cg-gr-werkzeug');
      var imp = knopf('Importieren', 'leise cg-gr-importieren', dateiWaehlen); imp.title = 'Vorbereitete Stunde aus einer Datei laden'; werkzeug.appendChild(imp);
      var exp = knopf('Exportieren', 'leise cg-gr-exportieren', exportieren); exp.title = 'Gruppen, Reiche, Ablauf, Startansicht und Schülerrechte als Datei sichern'; werkzeug.appendChild(exp);
      var zu = knopf('✕', 'leise cg-gr-zu', schliessen); zu.setAttribute('aria-label', 'Dashboard schließen'); zu.title = 'Schließen (Esc)'; werkzeug.appendChild(zu);
      kopf.appendChild(werkzeug);
      box.appendChild(kopf);

      var koerper = el('div', 'cg-gr-koerper' + (anfang ? ' ohneweg' : ''));
      if (!lauf && !anfang) koerper.appendChild(wegleiste(nr, imGang));
      var haupt = el('div', 'cg-gr-haupt');
      var inhalt = el('div', 'cg-gr-inhalt'); inhalt.dataset.reiter = reiter;
      var seite = el('div', 'cg-gr-seite');
      // Erfolgsmeldungen gelten nur für die Phase, in der sie entstanden sind (z. B. „Die Gruppenwahl läuft“)
      if (meldung && meldung.art === 'ok') { if (meldung.phase == null) meldung.phase = g.phase; else if (meldung.phase !== g.phase) meldung = null; }
      if (meldung) seite.appendChild(meldungsZeile());
      if (!lauf && !anfang) {
        seite.appendChild(el('div', 'cg-gr-schrittnr', 'Schritt ' + (nr + 1) + ' von ' + SCHRITTE.length));
        seite.appendChild(el('h3', 'cg-gr-frage', SCHRITTE[nr][2])); seite.appendChild(el('p', 'cg-gr-hinweis cg-gr-unter', SCHRITTE[nr][3]));
      }
      inhalt.appendChild(seite);
      ({ start: tabStart, gruppen: tabGruppen, reiche: tabReiche, regeln: tabRegeln, arbeit: tabArbeit, wahl: tabWahl, lauf: tabLauf })[reiter](seite);
      haupt.appendChild(inhalt);
      if (!lauf && !anfang) haupt.appendChild(fussleiste(nr, imGang));
      koerper.appendChild(haupt);
      box.appendChild(koerper);
      if (importDaten) box.appendChild(importFenster());
      dash.appendChild(box); inhalt.scrollTop = oben;
      var neuWahl = dash.querySelector('.cg-gr-reichwahl'); if (neuWahl) neuWahl.scrollTop = wahlOben;
      if (sucheAktiv != null) { var sf = dash.querySelector('input[type=search]'); if (sf) { sf.focus(); sf.setSelectionRange(sucheAktiv, sucheAktiv); } }
    }
    function meldungsZeile() {
      var m = el('div', 'cg-gr-meldung ' + meldung.art); m.setAttribute('role', meldung.art === 'fehler' ? 'alert' : 'status');
      m.appendChild(el('span', 'cg-gr-mzeichen', meldung.art === 'fehler' ? '!' : '✓'));
      m.appendChild(el('p', null, meldung.text));
      var x = knopf('✕', 'leise', function () { meldung = null; zeigen(); }); x.setAttribute('aria-label', 'Meldung schließen'); m.appendChild(x);
      return m;
    }
    // Schritte links (schmal: oben); je Schritt eine Zusammenfassung, jederzeit anklickbar
    function zusammenfassung(id) {
      var p = g.plan || {};
      if (id === 'gruppen') return g.gruppen.length ? g.gruppen.length + (g.gruppen.length === 1 ? ' Gruppe' : ' Gruppen') : 'Standard: ' + anzahlWunsch + ' Gruppen';
      if (id === 'reiche') return g.pool.length ? g.pool.length + (g.pool.length === 1 ? ' Reich' : ' Reiche') : 'noch offen';
      if (id === 'regeln') { var n = g.gruppen.filter(function (x) { return x.regel && (x.regel.reiche || []).length; }).length; return n ? n + (n === 1 ? ' Regel' : ' Regeln') : 'ohne Regeln'; }
      if (id === 'arbeit') return (p.minuten ? p.minuten + ' min' : 'ohne Uhr') + ' · ' + freiNamen().length + ' Freigaben';
      return g.phase === 'aus' ? 'bereit' : PHASE_TXT[g.phase];
    }
    function wegleiste(nr, imGang) {
      var weg = el('nav', 'cg-gr-weg'); weg.setAttribute('aria-label', 'Schritte');
      if (imGang) {
        var z = knopf('← Zur Live-Ansicht', 'cg-gr-zurlauf', function () { gehe('lauf'); }); weg.appendChild(z);
      } else {
        var nb = knopf('↺ Anders beginnen', 'leise cg-gr-neubeginn', function () { gehe('start'); });
        nb.title = 'Vorschlag laden, Datei importieren oder neu von Hand'; weg.appendChild(nb);
      }
      SCHRITTE.forEach(function (s, i) {
        if (imGang && s[0] === 'wahl') return;
        var b = el('button', 'cg-gr-wegpunkt' + (i < nr ? ' fertig' : i === nr ? ' jetzt' : '')); b.type = 'button'; b.dataset.reiter = s[0];
        if (i === nr) b.setAttribute('aria-current', 'step');
        b.appendChild(el('i', null, i < nr && !imGang ? '✓' : String(i + 1)));
        var t = el('span'); t.appendChild(el('b', null, s[1])); t.appendChild(el('small', null, zusammenfassung(s[0]))); b.appendChild(t);
        b.addEventListener('click', function () { gehe(s[0]); });
        weg.appendChild(b);
      });
      return weg;
    }
    function gehe(ziel) {
      var a = document.activeElement;
      if (a && dash && dash.contains(a)) a.blur();   // offene Eingabe zuerst speichern
      reiter = ziel; zeigen();
      var i = dash && dash.querySelector('.cg-gr-inhalt'); if (i) i.scrollTop = 0;
    }
    function fussleiste(nr, imGang) {
      var f = el('div', 'cg-gr-dfuss');
      if (imGang) {
        f.appendChild(el('span', 'cg-gr-fhinweis', 'Änderungen gelten sofort.'));
        f.appendChild(knopf('Zur Live-Ansicht', 'prim', function () { gehe('lauf'); }));
        return f;
      }
      f.appendChild(nr > 0 ? knopf('← Zurück', 'leise cg-gr-zurueck', function () { gehe(SCHRITTE[nr - 1][0]); }) : el('span'));
      var hinweis = reiter === 'gruppen' && !g.gruppen.length ? 'Weiter legt ' + anzahlWunsch + ' nummerierte Gruppen an.' : reiter === 'reiche' && !g.pool.length ? 'Reiche kannst du auch später wählen.' : '';
      f.appendChild(el('span', 'cg-gr-fhinweis', hinweis));
      if (reiter === 'wahl') {
        var s = knopf(startet ? 'Startet …' : g.gruppen.length ? 'Gruppenwahl starten' : 'Mit ' + anzahlWunsch + ' Gruppen starten', 'prim gross cg-gr-starten', starten);
        s.disabled = startet; f.appendChild(s);
      } else {
        f.appendChild(knopf('Weiter →', 'prim gross cg-gr-weiter', function () {
          if (reiter === 'gruppen' && !g.gruppen.length) setzen({ gruppen: nummeriert(anzahlWunsch) });
          gehe(SCHRITTE[nr + 1][0]);
        }));
      }
      return f;
    }
    // Suchfeld über Checkboxen; filtert ohne Neuaufbau, der Suchtext übersteht Neuaufbauten
    function suchfeld(box, schluessel) {
      var s = el('input', 'cg-gr-feld cg-gr-suche'); s.type = 'search'; s.placeholder = 'Reich suchen …'; s.value = suchtext[schluessel];
      s.setAttribute('aria-label', 'Reich suchen');
      var leerText = el('p', 'cg-gr-hinweis', 'Kein Reich passt zur Suche.');
      function filtern() {
        var q = s.value.trim().toLowerCase(), treffer = 0, alle = box.querySelectorAll('[data-suche]');
        alle.forEach(function (x) { x.hidden = !!q && x.dataset.suche.indexOf(q) < 0; if (!x.hidden) treffer++; });
        leerText.hidden = !alle.length || !!treffer;
      }
      s.addEventListener('input', function () { suchtext[schluessel] = s.value; filtern(); });
      box.appendChild(s); box.appendChild(leerText);
      return filtern;
    }
    function haken(info, an, fn) {
      var l = el('label', 'cg-gr-chip' + (an ? ' an' : '')), c = el('input');
      c.type = 'checkbox'; c.checked = an; c.value = info.id;
      l.dataset.suche = String(info.name).toLowerCase(); l.style.setProperty('--reich', info.farbe);
      c.addEventListener('change', function () { fn(c.checked); });
      l.appendChild(c); l.appendChild(el('i')); l.appendChild(el('span', null, info.name));
      return l;
    }
    function niveauWahl(wert, fn) {
      var s = el('select', 'cg-gr-feld cg-gr-niveau'); s.setAttribute('aria-label', 'Niveau');
      NIVEAUS.forEach(function (n) { var o = el('option', null, n[1]); o.value = n[0]; if ((wert || '') === n[0]) o.selected = true; s.appendChild(o); });
      s.addEventListener('change', function () { s.blur(); fn(s.value || null); });
      return s;
    }
    function abschnitt(box, titel, text) {
      var s = el('section', 'cg-gr-abschnitt'); s.appendChild(el('h4', null, titel));
      if (text) s.appendChild(el('p', 'cg-gr-hinweis', text));
      box.appendChild(s); return s;
    }
    function neueId(n) { var id; do { id = 'g' + zufallHex(4); } while (n.some(function (x) { return x.id === id; })); return id; }
    function gruppeAendern(id, feld, wert) {
      setzen({ gruppen: g.gruppen.map(function (x) { if (x.id !== id) return x; var k = Object.assign({}, x); k[feld] = wert; return k; }) });
    }

    /* Schritt 1: Gruppen */
    /* ---------- Startauswahl: Vorschlag des Tafelbilds, Datei, selbst erstellen ---------- */
    function vorbereitet() { return !!(g.gruppen.length || g.pool.length); }
    // Vorschlag des Tafelbilds: tafelbild.json → gruppenarbeit (Datei im Tafelbild-Ordner, Format wie „Exportieren“)
    function vorschlagLaden() {
      if (vorschlag !== undefined) return;
      var tb = global.CG && global.CG.tafelbild;
      if (!tb || !tb.gruppenarbeit || !tb.ordner) { vorschlag = null; return; }
      vorschlag = 'laedt';
      var url = tb.ordner + tb.gruppenarbeit, v = global.cgUrl ? global.cgUrl(url) : url;
      fetch(v).then(function (r) { if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); })
        .then(function (d) { vorschlag = d && d.format === 'chronoglobe-unterricht' ? d : null; }, function (e) { console.warn(e); vorschlag = null; })
        .then(function () { if (reiter === 'start') zeigen(); });
    }
    function startKarte(cls, zeichen, titel, text, fn) {
      var b = el('button', 'cg-gr-skarte ' + cls); b.type = 'button';
      b.appendChild(el('span', 'cg-gr-szeichen', zeichen));
      var t = el('span', 'cg-gr-stext'); t.appendChild(el('b', null, titel)); t.appendChild(el('small', null, text)); b.appendChild(t);
      if (fn) b.addEventListener('click', fn); else b.disabled = true;
      return b;
    }
    function reichNamen(liste) {
      var namen = {}; CGL.reicheListe().forEach(function (r) { namen[r.id] = r.name; });
      return liste.map(function (p) { return namen[p.reich] || p.reich; });
    }
    function tabStart(box) {
      vorschlagLaden();
      box.appendChild(el('h3', 'cg-gr-frage', 'Wie möchtest du die Gruppenarbeit vorbereiten?'));
      box.appendChild(el('p', 'cg-gr-hinweis cg-gr-unter', 'Alles lässt sich danach in den Schritten noch ändern.'));
      var raster = el('div', 'cg-gr-startwahl');
      if (vorbereitet()) {
        raster.appendChild(startKarte('cg-gr-sweiter', '↻', 'Weiter bearbeiten',
          'Deine Vorbereitung in dieser Session: ' + g.gruppen.length + ' Gruppen · ' + (g.pool.length ? reichNamen(g.pool).join(', ') : 'noch keine Reiche') +
          (g.plan && g.plan.minuten ? ' · ' + g.plan.minuten + ' min' : ''), function () { gehe('wahl'); }));
      }
      var tb = global.CG && global.CG.tafelbild, tbName = tb && tb.titel ? '„' + tb.titel + '“' : 'dieses Tafelbild';
      var da = vorschlag && typeof vorschlag === 'object';
      var vText = vorschlag === 'laedt' || vorschlag === undefined ? 'Wird geladen …'
        : da ? (vorschlag.gruppen || []).length + ' Gruppen · ' + reichNamen(vorschlag.pool || []).join(', ') + (vorschlag.plan && vorschlag.plan.minuten ? ' · ' + vorschlag.plan.minuten + ' min Arbeitszeit' : '')
        : 'Für ' + tbName + ' ist kein Vorschlag hinterlegt.';
      raster.appendChild(startKarte('cg-gr-svorschlag' + (da ? ' empfohlen' : ''), '★', 'Vorschlag für ' + tbName, vText,
        da ? function () { importPruefen(vorschlag, 'vorschlag'); } : null));
      var imp = startKarte('cg-gr-simport', '⇪', 'Datei importieren', 'Eine Vorbereitung aus „Exportieren“ auswählen oder hierher ziehen.', dateiWaehlen);
      ablage(imp); raster.appendChild(imp);
      raster.appendChild(startKarte('cg-gr-smanuell', '✎', vorbereitet() ? 'Neu von Hand erstellen' : 'Selbst erstellen',
        'Schritt für Schritt: Gruppen, Reiche, Zuteilung, Arbeitsphase. Ohne Angaben gelten Standardwerte.' + (vorbereitet() ? ' Die bisherige Vorbereitung wird verworfen.' : ''),
        function () {
          if (vorbereitet()) {
            if (!global.confirm('Bisherige Gruppen, Reiche und Ablauf verwerfen und neu beginnen?')) return;
            setzen({ gruppen: [], pool: [], plan: {} });
          }
          gehe('gruppen');
        }));
      box.appendChild(raster);
    }
    // Datei per Drag and Drop annehmen
    function ablage(z) {
      z.addEventListener('dragover', function (e) { e.preventDefault(); z.classList.add('ziel'); });
      z.addEventListener('dragleave', function () { z.classList.remove('ziel'); });
      z.addEventListener('drop', function (e) {
        e.preventDefault(); z.classList.remove('ziel');
        var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) dateiLesen(f);
      });
    }

    function tabGruppen(box) {
      var r = el('div', 'cg-gr-zeile cg-gr-karte cg-gr-anlegen'), n = el('input', 'cg-gr-feld cg-gr-anzahl');
      n.type = 'number'; n.min = 1; n.max = 40; n.value = g.gruppen.length || anzahlWunsch; n.setAttribute('aria-label', 'Anzahl der Gruppen');
      n.addEventListener('input', function () { var k = parseInt(n.value, 10); if (k >= 1 && k <= 40) anzahlWunsch = k; });
      r.appendChild(el('label', null, 'Anzahl')); r.appendChild(n);
      r.appendChild(knopf(g.gruppen.length ? 'Neu anlegen' : 'Nummeriert anlegen', 'cg-gr-nummeriert', function () {
        var k = Math.max(1, Math.min(40, parseInt(n.value, 10) || 0));
        if (g.gruppen.length && !global.confirm('Die vorhandenen Gruppen durch „Gruppe 1–' + k + '“ ersetzen?')) return;
        anzahlWunsch = k; n.blur(); setzen({ gruppen: nummeriert(k) });
      }));
      box.appendChild(r);
      if (g.gruppen.length) {
        var kopfz = el('div', 'cg-gr-gkopf'); ['Name', 'Niveau', 'max.', ''].forEach(function (t) { kopfz.appendChild(el('span', null, t)); }); box.appendChild(kopfz);
      }
      var liste = el('div', 'cg-gr-liste cg-gr-gruppenliste');
      g.gruppen.forEach(function (gr, i) {
        var z = el('div', 'cg-gr-eintrag cg-gr-gzeile'), name = el('input', 'cg-gr-feld cg-gr-name');
        z.appendChild(el('span', 'cg-gr-gnr', String(i + 1)));
        name.type = 'text'; name.maxLength = 40; name.value = gr.name; name.setAttribute('aria-label', 'Name der Gruppe');
        name.addEventListener('change', function () { var v = name.value.trim(); if (v) gruppeAendern(gr.id, 'name', v); else name.value = gr.name; });
        name.addEventListener('keydown', function (e) { if (e.key === 'Enter') name.blur(); });
        z.appendChild(name);
        z.appendChild(niveauWahl(gr.niveau, function (v) { gruppeAendern(gr.id, 'niveau', v); }));
        var m = el('input', 'cg-gr-feld cg-gr-max'); m.type = 'number'; m.min = 1; m.max = 99; m.placeholder = '∞'; m.value = gr.max || '';
        m.setAttribute('aria-label', 'Maximalgröße (leer = unbegrenzt)'); m.title = 'Maximalgröße (leer = unbegrenzt)';
        m.addEventListener('change', function () { var v = parseInt(m.value, 10); m.blur(); gruppeAendern(gr.id, 'max', v >= 1 && v <= 99 ? v : null); });
        z.appendChild(m);
        var x = knopf('✕', 'leise cg-gr-loeschen', function () {
          var drin = leute.filter(function (p) { return p.gruppe === gr.id; }).length;
          if (drin && !global.confirm('„' + gr.name + '“ löschen? ' + drin + (drin === 1 ? ' Person ist' : ' Personen sind') + ' danach ohne Gruppe.')) return;
          setzen({ gruppen: g.gruppen.filter(function (q) { return q.id !== gr.id; }) });
        });
        x.setAttribute('aria-label', '„' + gr.name + '“ löschen'); x.title = 'Gruppe löschen';
        z.appendChild(x); liste.appendChild(z);
      });
      box.appendChild(liste);
      box.appendChild(knopf('+ Gruppe hinzufügen', 'cg-gr-neu', function () {
        setzen({ gruppen: g.gruppen.concat([neueGruppe(g.gruppen, g.gruppen.length + 1)]) });
      }));
      var v = el('div', 'cg-gr-vorlagen'); vorlagenBox(v); box.appendChild(v);
    }
    function neueGruppe(l, i) {
      var x = { id: neueId(l), name: 'Gruppe ' + i, niveau: null, max: null }, frei = g.gruppen[0] ? g.gruppen[0].frei : FREI_STANDARD;
      if (frei && frei.length) x.frei = frei.slice();
      return x;
    }
    function vorlagen() { try { return JSON.parse(global.localStorage.getItem(LS_VORLAGEN) || '[]'); } catch (e) { return []; } }
    function vorlagenSpeichern(l) {
      try { global.localStorage.setItem(LS_VORLAGEN, JSON.stringify(l)); return true; } catch (e) { toast('Die Vorlage konnte in diesem Browser nicht gespeichert werden.'); return false; }
    }
    function vorlagenBox(box) {
      box.appendChild(el('h4', null, 'Vorbereitete Stunde laden'));
      box.appendChild(el('p', 'cg-gr-hinweis', 'Aus einer Datei (Exportieren) oder aus einer Vorlage in diesem Browser. Vorlagen und Dateien enthalten keine Namen.'));
      var r = el('div', 'cg-gr-zeile');
      r.appendChild(knopf('Datei importieren …', 'cg-gr-importieren', dateiWaehlen));
      r.appendChild(knopf('Als Vorlage speichern', 'leise cg-gr-vorlage-neu', function () {
        var name = (global.prompt('Name der Vorlage', 'Handelsrouten') || '').trim(); if (!name) return;
        var rest = vorlagen().filter(function (v) { return v.name !== name; });
        if (vorlagenSpeichern([{ name: name, gruppen: g.gruppen, pool: g.pool, plan: g.plan || null }].concat(rest))) { toast('Vorlage „' + name + '“ gespeichert.'); zeigen(); }
      }));
      box.appendChild(r);
      vorlagen().forEach(function (v) {
        var z = el('div', 'cg-gr-eintrag cg-gr-vorlage');
        z.appendChild(el('span', 'cg-gr-vname', v.name));
        z.appendChild(el('small', 'cg-gr-vinfo', (v.gruppen || []).length + ' Gruppen · ' + (v.pool || []).length + ' Reiche'));
        z.appendChild(knopf('Laden', 'cg-gr-vorlage-laden', function () {
          if ((g.gruppen.length || g.pool.length) && !global.confirm('Gruppen und Reich-Pool dieser Session durch die Vorlage „' + v.name + '“ ersetzen?')) return;
          var p = { gruppen: v.gruppen, pool: v.pool }; if (v.plan) p.plan = v.plan;
          setzen(p);
        }));
        z.appendChild(knopf('Löschen', 'leise', function () {
          if (!global.confirm('Vorlage „' + v.name + '“ löschen?')) return;
          vorlagenSpeichern(vorlagen().filter(function (q) { return q.name !== v.name; })); zeigen();
        }));
        box.appendChild(z);
      });
    }

    /* Schritt 2: Reiche */
    function poolAendern(reich, patch) {
      setzen({ pool: g.pool.map(function (x) { return x.reich === reich ? Object.assign({}, x, patch) : x; }) });
    }
    function poolEintrag(info) {
      var jetzt = CGL.getState().jahr, jahr = jetzt >= info.von && jetzt < info.bis ? jetzt : Math.round((info.von + Math.min(info.bis, info.von + 400)) / 2) || 1;
      var e = { reich: info.id, jahr: jahr, niveau: null, routen: [] };
      if (info.zentrum) e.kamera = { lat: info.zentrum[1], lng: info.zentrum[0], alt: 1.2 };
      return e;
    }
    function poolSchalten(info, an) {
      if (!an) { setzen({ pool: g.pool.filter(function (q) { return q.reich !== info.id; }) }); return; }
      if (g.pool.some(function (q) { return q.reich === info.id; })) return;
      setzen({ pool: g.pool.concat([poolEintrag(info)]) });
    }
    // Standard, wenn nichts ausgewählt ist: die Hauptreiche des Tafelbilds
    function hauptreiche() {
      var tb = (global.CG && global.CG.tafelbild) || {}, da = CGL.reicheListe();
      return (tb.hauptreiche || []).map(function (id) { return da.filter(function (r) { return r.id === id; })[0]; }).filter(Boolean);
    }
    function ebenenJetzt() {
      var st = CGL.getState(), e = {};
      EBENEN.forEach(function (k) { if (k in st && st[k] != null) e[k] = st[k]; });
      return e;
    }
    function ebenenText(e) {
      if (!e) return '';
      var n = 0; ['globus', 'handel', 'strassen', 'kolonien'].forEach(function (k) { Object.keys(e[k] || {}).forEach(function (s) { if (e[k][s] === true) n++; }); });
      return (e.ansicht ? 'Ansicht „' + e.ansicht + '“, ' : '') + n + (n === 1 ? ' Ebene an' : ' Ebenen an');
    }
    function tabReiche(box) {
      var auswahl = el('div', 'cg-gr-karte');
      var filtern = suchfeld(auswahl, 'reiche');
      var chips = el('div', 'cg-gr-chips cg-gr-reichwahl');
      CGL.reicheListe().forEach(function (info) {
        var an = g.pool.some(function (q) { return q.reich === info.id; });
        chips.appendChild(haken(info, an, function (v) { poolSchalten(info, v); }));
      });
      auswahl.appendChild(chips);
      var r = el('div', 'cg-gr-zeile');
      var hr = hauptreiche();
      if (hr.length) r.appendChild(knopf('Hauptreiche des Tafelbilds: ' + hr.map(function (x) { return x.name; }).join(', '), 'leise cg-gr-hauptreiche', function () {
        var dazu = hr.filter(function (x) { return !g.pool.some(function (q) { return q.reich === x.id; }); }).map(poolEintrag);
        if (dazu.length) setzen({ pool: g.pool.concat(dazu) }); else toast('Diese Reiche sind schon ausgewählt.');
      }));
      r.appendChild(knopf('Vorschlag: Han, Parther, Kuschana (100 n. Chr.)', 'leise cg-gr-vorschlag', function () {
        var url = 'data/gruppen_vorschlag.json';
        fetch(global.cgUrl ? global.cgUrl(url) : url).then(function (x) { if (!x.ok) throw new Error(url + ' ' + x.status); return x.json(); }).then(function (v) {
          var da = CGL.reicheListe().map(function (q) { return q.id; });
          var dazu = v.pool.filter(function (q) { return da.indexOf(q.reich) >= 0 && !g.pool.some(function (x) { return x.reich === q.reich; }); });
          if (!dazu.length) { toast('Diese Reiche sind schon im Pool oder kommen in diesem Tafelbild nicht vor.'); return; }
          setzen({ pool: g.pool.concat(dazu) });
        }).catch(function (e) { toast(fehlertext(e)); });
      }));
      auswahl.appendChild(r);
      box.appendChild(auswahl); filtern();
      box.appendChild(el('h4', 'cg-gr-zwischen', g.pool.length ? 'Ausgewählt (' + g.pool.length + ')' : 'Noch keine Reiche ausgewählt'));
      if (g.pool.length) box.appendChild(el('p', 'cg-gr-hinweis', 'Je Reich: Jahr und Ansicht, die die Gruppe sieht. „Diese Ansicht nehmen“ speichert Ort, Jahr und eingeblendete Ebenen deiner aktuellen Ansicht.'));
      var liste = el('div', 'cg-gr-poolgitter');
      g.pool.forEach(function (p) {
        var info = reichInfo(p.reich), z = el('div', 'cg-gr-poolkarte'); z.dataset.reich = p.reich; z.style.setProperty('--reich', info.farbe);
        var k = el('div', 'cg-gr-pkopf');
        k.appendChild(el('span', 'cg-gr-rname', info.name));
        var weg = knopf('✕', 'leise cg-gr-entfernen', function () { setzen({ pool: g.pool.filter(function (q) { return q.reich !== p.reich; }) }); });
        weg.setAttribute('aria-label', info.name + ' entfernen'); weg.title = 'Entfernen'; k.appendChild(weg);
        z.appendChild(k);
        var f = el('div', 'cg-gr-pfelder');
        var jl = el('label', 'cg-gr-feldlabel'); jl.appendChild(el('small', null, 'Jahr'));
        var j = el('input', 'cg-gr-feld cg-gr-jahr'); j.type = 'number'; j.value = p.jahr; j.setAttribute('aria-label', 'Jahr (vor Christus negativ)'); j.title = 'Jahr (vor Christus negativ)';
        j.addEventListener('change', function () { var v = parseInt(j.value, 10); j.blur(); if (v) poolAendern(p.reich, { jahr: v }); });
        jl.appendChild(j); f.appendChild(jl);
        var nl = el('label', 'cg-gr-feldlabel'); nl.appendChild(el('small', null, 'Niveau'));
        nl.appendChild(niveauWahl(p.niveau, function (v) { poolAendern(p.reich, { niveau: v }); })); f.appendChild(nl);
        z.appendChild(f);
        var ans = el('div', 'cg-gr-pansicht');
        ans.appendChild(el('small', null, p.ebenen ? 'Eigene Ansicht: ' + ebenenText(p.ebenen) : p.kamera && p.kamera.ref ? 'Eigener Ausschnitt' : 'Standardausschnitt'));
        var kz = el('div', 'cg-gr-zeile');
        kz.appendChild(knopf('Ansehen', 'leise', function () {
          schliessen(); var t = Object.assign({}, p.ebenen || {}, { jahr: p.jahr }); if (p.kamera) t.kamera = p.kamera; CGL.setState(t, { dauer: 1200 });
        }));
        kz.appendChild(knopf('Diese Ansicht nehmen', 'leise cg-gr-ansicht', function () {
          var st = CGL.getState();
          poolAendern(p.reich, { jahr: st.jahr, kamera: { lat: st.kamera.lat, lng: st.kamera.lng, alt: st.kamera.alt, ref: CGL.homeAlt() }, ebenen: ebenenJetzt() });
          toast('Ansicht für ' + info.name + ' gespeichert: Ort, Jahr und Ebenen.');
        }));
        if (p.ebenen) kz.appendChild(knopf('Zurücksetzen', 'leise', function () { var q = Object.assign({}, p); delete q.ebenen; setzen({ pool: g.pool.map(function (x) { return x.reich === p.reich ? q : x; }) }); }));
        ans.appendChild(kz); z.appendChild(ans);
        z.appendChild(routenBox(p));
        liste.appendChild(z);
      });
      box.appendChild(liste);
    }
    function routenBox(p) {
      var d = el('details', 'cg-gr-routen'), n = (p.routen || []).length;
      d.appendChild(el('summary', null, 'Handelsrouten hervorheben (' + (n === 1 ? '1 Abschnitt' : n + ' Abschnitte') + ')'));
      (CGL.routenListe ? CGL.routenListe() : []).forEach(function (rt) {
        var eigene = (p.routen || []).filter(function (x) { return x.id === rt.id; });
        if (!eigene.length) {
          var t = el('div', 'cg-gr-route'); t.appendChild(el('span', null, rt.name));
          t.appendChild(knopf('hervorheben', 'leise', function () { poolAendern(p.reich, { routen: (p.routen || []).concat([{ id: rt.id, von: 0, bis: rt.punkte - 1 }]) }); }));
          d.appendChild(t);
        }
        eigene.forEach(function (ab) {
          var t = el('div', 'cg-gr-route'); t.appendChild(el('span', null, rt.name + ' · Abschnitt'));
          var a = el('input', 'cg-gr-feld'), b = el('input', 'cg-gr-feld');
          [a, b].forEach(function (f, i) { f.type = 'number'; f.min = 0; f.max = rt.punkte - 1; f.value = i ? ab.bis : ab.von; f.setAttribute('aria-label', rt.name + (i ? ': bis Punkt' : ': von Punkt')); });
          t.appendChild(el('small', null, 'von Punkt')); t.appendChild(a); t.appendChild(el('small', null, 'bis')); t.appendChild(b);
          function neu() {
            var von = Math.max(0, Math.min(rt.punkte - 2, parseInt(a.value, 10) || 0)), bis = Math.max(von + 1, Math.min(rt.punkte - 1, parseInt(b.value, 10) || 0));
            a.blur(); b.blur();
            poolAendern(p.reich, { routen: p.routen.map(function (q) { return q === ab ? { id: rt.id, von: von, bis: bis } : q; }) });
          }
          a.addEventListener('change', neu); b.addEventListener('change', neu);
          t.appendChild(knopf('entfernen', 'leise', function () { poolAendern(p.reich, { routen: p.routen.filter(function (q) { return q !== ab; }) }); }));
          d.appendChild(t);
        });
      });
      return d;
    }

    /* Schritt 3: Zuteilung (Regeln je Gruppe) */
    function regelSetzen(id, fn) {
      setzen({ gruppen: g.gruppen.map(function (x) {
        if (x.id !== id) return x;
        var k = Object.assign({}, x), r = fn(Object.assign({ nicht: false, reiche: [] }, x.regel));
        if (r.nicht || r.reiche.length) k.regel = r; else delete k.regel;
        return k;
      }) });
    }
    function regelText(gr) {
      var r = gr.regel, da = r ? (r.reiche || []).filter(function (id) { return g.pool.some(function (p) { return p.reich === id; }); }) : [];
      if (!da.length) return r && r.nicht ? 'Hake die Reiche an, die diese Gruppe nicht bekommen soll.' : 'Kann jedes Reich bekommen.';
      return (r.nicht ? 'Bekommt nicht: ' : da.length === 1 ? 'Bekommt fest: ' : 'Bekommt eines von: ') + da.map(function (id) { return reichInfo(id).name; }).join(', ');
    }
    function ohneReich() {
      return g.gruppen.filter(function (gr) { return !g.pool.some(function (p) { return erlaubt(gr, p.reich); }); });
    }
    function regelWarnung(box) {
      var l = g.pool.length ? ohneReich() : []; if (!l.length) return;
      var w = el('p', 'cg-gr-warn', 'Für ' + l.map(function (x) { return '„' + x.name + '“'; }).join(', ') + ' bleibt kein Reich übrig. Lockere die Regel oder wähle mehr Reiche aus.');
      w.setAttribute('role', 'alert'); box.appendChild(w);
    }
    function tabRegeln(box) {
      if (!g.gruppen.length || !g.pool.length) {
        var leerK = el('div', 'cg-gr-leer');
        leerK.appendChild(el('p', null, !g.gruppen.length ? 'Lege zuerst die Gruppen an.' : 'Wähle zuerst die Reiche aus, die verteilt werden. Ohne Regeln kann jede Gruppe jedes Reich bekommen.'));
        leerK.appendChild(knopf(!g.gruppen.length ? 'Zu den Gruppen' : 'Zu den Reichen', 'leise', function () { gehe(!g.gruppen.length ? 'gruppen' : 'reiche'); }));
        box.appendChild(leerK);
        return;
      }
      regelWarnung(box);
      var wrap = el('div'), filtern = g.pool.length > 6 ? suchfeld(wrap, 'regeln') : function () {};
      var gitter = el('div', 'cg-gr-regelgitter');
      g.gruppen.forEach(function (gr) {
        var r = gr.regel || { nicht: false, reiche: [] }, k = el('div', 'cg-gr-regel' + ((r.reiche || []).length ? ' aktiv' : '')); k.dataset.gruppe = gr.id;
        var kopf = el('div', 'cg-gr-rkopf'); kopf.appendChild(el('strong', null, gr.name));
        var op = el('div', 'cg-gr-op'); op.setAttribute('role', 'group'); op.setAttribute('aria-label', 'Operator für ' + gr.name);
        [[false, 'bekommt'], [true, 'bekommt nicht']].forEach(function (o) {
          var b = knopf(o[1], !!r.nicht === o[0] ? 'aktiv' : '', function () { regelSetzen(gr.id, function (x) { x.nicht = o[0]; return x; }); });
          b.setAttribute('aria-pressed', !!r.nicht === o[0]); b.dataset.nicht = o[0]; op.appendChild(b);
        });
        kopf.appendChild(op); k.appendChild(kopf);
        var chips = el('div', 'cg-gr-chips' + (r.nicht ? ' nicht' : ''));
        g.pool.forEach(function (p) {
          chips.appendChild(haken(reichInfo(p.reich), (r.reiche || []).indexOf(p.reich) >= 0, function (v) {
            regelSetzen(gr.id, function (x) {
              x.reiche = x.reiche.filter(function (id) { return id !== p.reich; }).concat(v ? [p.reich] : []); return x;
            });
          }));
        });
        k.appendChild(chips); k.appendChild(el('p', 'cg-gr-rtext', regelText(gr)));
        gitter.appendChild(k);
      });
      wrap.appendChild(gitter); box.appendChild(wrap); filtern();
    }

    /* Schritt 4: Arbeitsphase (Zeit, Erwartungshorizont, Ansicht, Freigaben) */
    function planSetzen(patch) {
      var p = Object.assign({}, g.plan || {}, patch);
      Object.keys(p).forEach(function (k) { if (p[k] == null) delete p[k]; });
      setzen({ plan: p });
    }
    function freiNamen() {
      var frei = (g.gruppen[0] ? g.gruppen[0].frei : FREI_STANDARD) || [], namen = [];
      FREI.forEach(function (teil) { teil[1].forEach(function (f) { if (frei.indexOf(f[0]) >= 0) namen.push(f[1]); }); });
      return namen;
    }
    function vignettenZahl() {
      var n = 0; g.pool.forEach(function (p) { n = Math.max(n, (CGL.vignettenListe ? CGL.vignettenListe(p.reich) : []).filter(function (v) { return !v.leer; }).length); });
      return n;
    }
    // Erwartete Sekunden je Vignette: eigener Wert, sonst Arbeitszeit geteilt durch die Zahl der Vignetten, sonst 8 min
    function erwartung(reich) {
      var p = g.plan || {};
      if (p.jeVignette) return p.jeVignette * 60;
      var n = reich && CGL.vignettenListe ? CGL.vignettenListe(reich).filter(function (v) { return !v.leer; }).length : vignettenZahl();
      return p.minuten && n ? Math.round(p.minuten * 60 / n) : 480;
    }
    function zahlFeld(wert, platzhalter, label, fn) {
      var i = el('input', 'cg-gr-feld cg-gr-minuten'); i.type = 'number'; i.min = 1; i.max = 360; i.placeholder = platzhalter; i.value = wert || '';
      i.setAttribute('aria-label', label);
      i.addEventListener('change', function () { var v = parseInt(i.value, 10); i.blur(); fn(v >= 1 && v <= 360 ? v : null); });
      return i;
    }
    function tabArbeit(box) {
      var p = g.plan || {};
      var zeit = abschnitt(box, 'Arbeitszeit', 'Die Uhr sehen alle Schüler:innen oben auf dem Bildschirm. Du kannst sie jederzeit anhalten oder verlängern.');
      var z = el('div', 'cg-gr-zeile');
      z.appendChild(zahlFeld(p.minuten, 'keine', 'Arbeitszeit in Minuten', function (v) { planSetzen({ minuten: v }); }));
      z.appendChild(el('span', null, 'Minuten'));
      [15, 20, 30, 45].forEach(function (m) { z.appendChild(knopf(m + ' min', p.minuten === m ? 'aktiv cg-gr-minwahl' : 'leise cg-gr-minwahl', function () { planSetzen({ minuten: m }); })); });
      zeit.appendChild(z);
      if (p.minuten) zeit.appendChild(schalter('Uhr startet automatisch, sobald die Reiche zugewiesen sind', p.autostart !== false, 'cg-gr-autostart', function (v) { planSetzen({ autostart: v }); }));

      var n = vignettenZahl(), auto = p.minuten && n ? Math.round(p.minuten / n) : 8;
      var erw = abschnitt(box, 'Erwartungshorizont', 'Geplante Zeit je Vignette. Im Live-Dashboard siehst du, welche Gruppe deutlich länger braucht (mehr als das 1,5-Fache), bei Quizfragen oft danebenliegt oder hinter dem Zeitplan ist.');
      var e = el('div', 'cg-gr-zeile');
      e.appendChild(zahlFeld(p.jeVignette, String(auto), 'Minuten je Vignette', function (v) { planSetzen({ jeVignette: v }); }));
      e.appendChild(el('span', null, 'Minuten je Vignette'));
      e.appendChild(el('small', 'cg-gr-hinweis', p.jeVignette ? '' : 'Leer = automatisch: ' + (p.minuten && n ? p.minuten + ' min ÷ ' + n + ' Vignetten ≈ ' + auto + ' min' : '8 min')));
      erw.appendChild(e);

      var ans = abschnitt(box, 'Ansicht bei den Gruppen', 'Jede Gruppe fliegt zu ihrem Reich. Welche Ebenen sie dabei sieht (Handel, Straßen, Orte …), legst du hier für alle fest. Eine eigene Ansicht je Reich geht im Schritt „Reiche“.');
      var a = el('div', 'cg-gr-zeile');
      a.appendChild(el('span', 'cg-gr-ansichtinfo', p.ebenen ? 'Festgelegt: ' + ebenenText(p.ebenen) : 'Wie bei dir (Lehrkraft)'));
      a.appendChild(knopf('Meine aktuellen Ebenen nehmen', 'leise cg-gr-ebenen', function () { planSetzen({ ebenen: ebenenJetzt() }); toast('Ebenen für die Gruppenarbeit gespeichert.'); }));
      if (p.ebenen) a.appendChild(knopf('Wie bei mir', 'leise', function () { planSetzen({ ebenen: null }); }));
      ans.appendChild(a);

      if (!g.gruppen.length) { box.appendChild(el('p', 'cg-gr-warn', 'Für die Freigaben lege zuerst die Gruppen an.')); return; }
      var an = g.gruppen[0].frei || [];
      FREI.forEach(function (teil) {
        var s = abschnitt(box, teil[0], teil[0] === 'Berechtigungen' ? 'Gelten zusätzlich zu deinen Schülerrechten, sobald eine Gruppe ihr Reich hat, und enden mit der Gruppenphase.' : null);
        var liste = el('div', 'cg-gr-frei');
        teil[1].forEach(function (f) {
          var l = el('label', 'cg-gr-option' + (an.indexOf(f[0]) >= 0 ? ' an' : '')), c = el('input'), t = el('span');
          c.type = 'checkbox'; c.checked = an.indexOf(f[0]) >= 0; c.dataset.frei = f[0];
          c.addEventListener('change', function () {
            var neu = (g.gruppen[0].frei || []).filter(function (x) { return x !== f[0]; }).concat(c.checked ? [f[0]] : []);
            setzen({ gruppen: g.gruppen.map(function (x) { var k = Object.assign({}, x); k.frei = neu; return k; }) });
          });
          t.appendChild(el('b', null, f[1])); t.appendChild(el('small', null, f[2]));
          l.appendChild(c); l.appendChild(t); liste.appendChild(l);
        });
        s.appendChild(liste);
      });
      box.appendChild(el('p', 'cg-gr-hinweis', 'Drehen und zoomen ist am verankerten Globus immer möglich.'));
    }

    /* Schritt 5: Start (Prüfliste) */
    function tabWahl(box) {
      var p = g.plan || {}, regeln = g.gruppen.filter(function (x) { return x.regel && (x.regel.reiche || []).length; });
      var hr = hauptreiche();
      var liste = el('div', 'cg-gr-pruefliste');
      function punkt(status, titel, text, ziel, extra) {
        var k = el('div', 'cg-gr-ppunkt ' + status), t = el('div');
        k.appendChild(el('span', 'cg-gr-pzeichen', status === 'ok' ? '✓' : status === 'frei' ? '○' : '!'));
        t.appendChild(el('b', null, titel)); t.appendChild(el('span', null, text)); if (extra) t.appendChild(extra);
        k.appendChild(t); if (ziel) k.appendChild(knopf('Ändern', 'leise', function () { gehe(ziel); }));
        liste.appendChild(k);
      }
      punkt(g.gruppen.length ? 'ok' : 'frei', 'Gruppen', g.gruppen.length ? g.gruppen.map(function (x) { return x.name; }).join(', ') : 'Noch keine. Beim Start werden ' + anzahlWunsch + ' nummerierte Gruppen angelegt.', 'gruppen');
      var reichExtra = null;
      if (!g.pool.length && hr.length) reichExtra = knopf('Hauptreiche nehmen: ' + hr.map(function (x) { return x.name; }).join(', '), 'leise cg-gr-hauptreiche', function () { setzen({ pool: hr.map(poolEintrag) }); });
      punkt(g.pool.length ? 'ok' : 'frei', 'Reiche', g.pool.length ? g.pool.map(function (x) { return reichInfo(x.reich).name; }).join(', ') : 'Noch keine. Brauchst du erst, wenn du nach der Wahl die Reiche zuweist.', 'reiche', reichExtra);
      punkt(regeln.length ? 'ok' : 'frei', 'Zuteilung', regeln.length ? regeln.map(function (x) { return x.name + ': ' + regelText(x); }).join(' · ') : 'Keine Regeln: Jede Gruppe kann jedes Reich bekommen.', 'regeln');
      var frei = freiNamen();
      punkt('ok', 'Arbeitsphase', (p.minuten ? p.minuten + ' min' + (p.autostart !== false ? ', Uhr startet beim Zuweisen' : '') : 'Ohne Uhr') + ' · ' + Math.round(erwartung(null) / 60) + ' min je Vignette · ' + (frei.length ? 'Freigaben: ' + frei.join(', ') : 'keine Freigaben'), 'arbeit');
      box.appendChild(liste);
      regelWarnung(box);
      if (!stgDa) box.appendChild(el('p', 'cg-gr-warn', 'Pause, Uhr, Nachrichten und Live-Fortschritt brauchen die neue Datenbankfassung. ' + DB_ALT));
      var sich = abschnitt(box, 'Vorbereitung sichern', 'Als Datei für eine andere Klasse oder einen anderen Rechner. Enthält Gruppen, Reiche, Regeln, Ablauf, deine aktuelle Ansicht (Ort, Jahr, Ebenen) und die Schülerrechte, keine Namen.');
      var r = el('div', 'cg-gr-zeile'); r.appendChild(knopf('Exportieren', 'cg-gr-exportieren', exportieren)); sich.appendChild(r);
    }

    /* ---------- Laufende Gruppenarbeit ---------- */
    function umsetzen(id, ziel) {
      var p = leute.filter(function (x) { return x.id === id; })[0]; if (!p || p.gruppe === ziel) return;
      leute = leute.map(function (x) { return x.id === id ? Object.assign({}, x, { gruppe: ziel }) : x; });
      kette = kette.then(function () { return rpc('teacher_umsetzen', { p_id: id, p_gruppe: ziel }); }).then(holen, function (e) { fehler(e); return holen(); });
      zeigen();
    }
    function schalter(text, wert, cls, fn) {
      var l = el('label', 'cg-gr-schalter ' + cls), c = el('input'); c.type = 'checkbox'; c.checked = !!wert; c.setAttribute('role', 'switch');
      c.addEventListener('change', function () { fn(c.checked); });
      l.appendChild(c); l.appendChild(el('span', null, text)); return l;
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
      var spalten = el('div', 'cg-gr-laufgitter'), links = el('div', 'cg-gr-laufhaupt'), rechts = el('aside', 'cg-gr-laufseite');
      var phase = el('section', 'cg-gr-phasekarte');
      if (g.phase === 'wahl') {
        phase.appendChild(el('h3', null, 'Die Schüler:innen wählen ihre Gruppe'));
        phase.appendChild(fortschritt(false));
        phase.appendChild(el('p', 'cg-gr-hinweis', 'Den Link oder QR-Code findest du im Lehrermenü. Wenn alle da sind, beende die Wahl.'));
        var r = el('div', 'cg-gr-zeile');
        r.appendChild(knopf('Wahl beenden', 'prim gross cg-gr-beenden', function () { setzen({ phase: 'geschlossen' }, { warten: true }); }));
        phase.appendChild(r);
      } else if (g.phase === 'geschlossen') {
        phase.appendChild(el('h3', null, 'Reiche zuweisen'));
        tabZuweisung(phase);
      } else {
        phase.appendChild(el('h3', null, 'Arbeitsphase'));
        var sz = el('div', 'cg-gr-schalterreihe');
        sz.appendChild(schalter('Globus der Schüler:innen ist verankert', g.verankert, 'cg-gr-verankert', function (v) { setzen({ verankert: v }); }));
        sz.appendChild(schalter('Schüler:innen dürfen die Gruppe wechseln', g.wechselFrei, 'cg-gr-wechselfrei', function (v) { setzen({ wechselFrei: v }); }));
        phase.appendChild(sz);
      }
      if (g.phase === 'geschlossen') phase.appendChild(schalter('Schüler:innen dürfen die Gruppe wechseln', g.wechselFrei, 'cg-gr-wechselfrei', function (v) { setzen({ wechselFrei: v }); }));
      links.appendChild(phase);
      if (g.phase === 'zugewiesen') {
        var lk = el('section', 'cg-gr-livebox');
        var lh = el('div', 'cg-gr-lkopf'); lh.appendChild(el('h3', null, 'Live: Wie weit sind die Gruppen?'));
        lh.appendChild(el('small', 'cg-gr-hinweis', 'Erwartung: ' + Math.round(erwartung(null) / 60) + ' min je Vignette'));
        lk.appendChild(lh);
        var live = el('div', 'cg-gr-live'); lk.appendChild(live); liveFuellen(live);
        links.appendChild(lk);
      }
      // Einteilung: während der Wahl offen, in der Arbeitsphase zugeklappt
      var d = el('details', 'cg-gr-einteilung'); d.open = einteilungOffen == null ? g.phase !== 'zugewiesen' : einteilungOffen;
      d.addEventListener('toggle', function () { einteilungOffen = d.open; });
      d.appendChild(el('summary', null, 'Einteilung der Schüler:innen (' + leute.length + ')'));
      personen(d); links.appendChild(d);
      if (g.phase === 'zugewiesen') {
        var dz = el('details', 'cg-gr-neuzuweisen'); dz.open = zuweisungOffen || !!entwurf;
        dz.appendChild(el('summary', null, 'Reiche ändern oder neu würfeln'));
        dz.addEventListener('toggle', function () { zuweisungOffen = dz.open; });
        tabZuweisung(dz); links.appendChild(dz);
      }
      rechts.appendChild(postfach());
      spalten.appendChild(links); spalten.appendChild(rechts); box.appendChild(spalten);
      var u = el('div', 'cg-gr-zeile cg-gr-fuss');
      if (g.phase !== 'wahl') u.appendChild(knopf('Gruppenwahl erneut öffnen', 'leise cg-gr-starten', starten));
      u.appendChild(knopf('Einstellungen', 'leise cg-gr-einstellungen', function () { gehe('gruppen'); }));
      u.appendChild(knopf('Gruppenphase beenden', 'leise warn cg-gr-aus', function () {
        if (global.confirm('Gruppenphase beenden? Die Zuweisung wird aufgehoben, die Namen und der Lernstand der Schüler:innen werden gelöscht und alle sehen wieder deine Ansicht.')) { schliessen(); setzen({ phase: 'aus' }); }
      }));
      box.appendChild(u);
    }
    /* Live-Karten je Gruppe: Fortschritt, gerade offene Vignette, Abweichung vom Erwartungshorizont */
    var STATUS = { gut: 'im Plan', achtung: 'Achtung', still: 'still', fertig: 'fertig', leer: 'noch keine Rückmeldung' };
    // Neu aufgebaute Inhalte nur dort einsetzen, wo sich etwas geändert hat: Die Abfrage alle 2–4 s ersetzt sonst Karten und
    // Knöpfe, während die Lehrkraft gerade darauf klickt
    function abgleichen(alt, neu) {
      var a = alt.children, n = neu.children;
      if (a.length !== n.length) { alt.textContent = ''; while (neu.firstChild) alt.appendChild(neu.firstChild); return; }
      for (var i = n.length - 1; i >= 0; i--) if (a[i].outerHTML !== n[i].outerHTML) alt.replaceChild(n[i], a[i]);
    }
    // Zeit je Vignette für die Lehrkraft: Minuten genügen (und die Karte bleibt ruhig)
    function minuten(s) { return s < 60 ? 'unter 1 min' : Math.floor(s / 60) + ' min'; }
    function liveFuellen(live) { var t = document.createElement('div'); liveBauen(t); abgleichen(live, t); }
    function liveBauen(live) {
      if (!stgDa) { live.appendChild(el('p', 'cg-gr-warn', 'Der Live-Fortschritt braucht die neue Datenbankfassung. ' + DB_ALT)); return; }
      var us = uhrStand();
      g.gruppen.forEach(function (gr) {
        var e = eintragVon(g, gr.id), info = e ? reichInfo(e.reich) : null, mit = leute.filter(function (p) { return p.gruppe === gr.id; });
        var vig = e && CGL.vignettenListe ? CGL.vignettenListe(e.reich) : [];
        var a = U.auswerten(mit, vig, { reich: e && e.reich, erwartung: erwartung(e && e.reich), uhr: us });
        var k = el('article', 'cg-gr-lkarte s-' + a.status); k.dataset.gruppe = gr.id; if (info) k.style.setProperty('--reich', info.farbe);
        var kopf = el('div', 'cg-gr-lkkopf'), t = el('div');
        t.appendChild(el('b', null, gr.name));
        t.appendChild(el('small', null, (info ? info.name : 'kein Reich') + ' · ' + (mit.length === 1 ? '1 Person' : mit.length + ' Personen')));
        kopf.appendChild(t); kopf.appendChild(el('span', 'cg-gr-status s-' + a.status, STATUS[a.status]));
        k.appendChild(kopf);
        if (a.n) {
          var bal = el('div', 'cg-gr-balken'), bi = el('i'); bi.style.width = Math.round(100 * a.erledigt / a.n) + '%'; bal.appendChild(bi);
          bal.setAttribute('role', 'progressbar'); bal.setAttribute('aria-valuemin', 0); bal.setAttribute('aria-valuemax', a.n); bal.setAttribute('aria-valuenow', a.erledigt);
          bal.setAttribute('aria-label', gr.name + ': erledigte Vignetten');
          k.appendChild(bal);
          var leiste = el('div', 'cg-gr-vleiste');
          a.zeilen.forEach(function (z) {
            var s = el('span', 'cg-gr-vseg' + (z.fertig ? ' fertig' : '') + (z.dran ? ' dran' : '') + (z.lang ? ' lang' : '') + (z.fehl >= 3 && !z.fertig ? ' fehl' : ''));
            s.title = z.titel + ' · ' + minuten(z.zeit) + (z.quiz ? ' · Quiz ' + z.ok + '/' + z.quiz : '') + (z.fehl ? ' · ' + z.fehl + ' Fehlversuche' : '');
            leiste.appendChild(s);
          });
          k.appendChild(leiste);
          k.appendChild(el('p', 'cg-gr-lzahl', a.erledigt + ' von ' + a.n + ' Vignetten erledigt' + (a.plan && a.plan.soll >= 1 ? ' · nach Zeitplan ≈ ' + Math.round(a.plan.soll) : '')));
          var dran = a.zeilen.filter(function (z) { return z.dran; })[0];
          if (dran) k.appendChild(el('p', 'cg-gr-ldran' + (dran.lang ? ' lang' : ''), 'Gerade: ' + dran.titel + ' · ' + minuten(dran.zeit) + ' (geplant ' + Math.round(erwartung(e.reich) / 60) + ' min)'));
        } else if (e) k.appendChild(el('p', 'cg-gr-hinweis', 'Dieses Reich hat keine Vignetten. Der Fortschritt wird nur bei Vignetten gemessen.'));
        if (a.hinweise.length) {
          var ul = el('ul', 'cg-gr-lhinweise');
          a.hinweise.slice(0, 3).forEach(function (h) { ul.appendChild(el('li', 'h-' + h.art, h.text)); });
          k.appendChild(ul);
        }
        var r = el('div', 'cg-gr-lknoepfe');
        r.appendChild(knopf('✉ Nachricht', 'leise cg-gr-anschreiben', function () { post.an = gr.id; post.vignette = ''; postFokus(); }));
        if (a.n) r.appendChild(knopf('💬 Kommentar zur Vignette', 'leise cg-gr-kommentieren', function () { post.an = gr.id; post.vignette = String(a.aktuell != null ? a.aktuell : 0); postFokus(); }));
        k.appendChild(r);
        live.appendChild(k);
      });
    }
    function liveErneuern() {
      var live = dash && dash.querySelector('.cg-gr-live'); if (live) liveFuellen(live);
      var pl = dash && dash.querySelector('.cg-gr-postliste'); if (pl) { var t = document.createElement('div'); postListe(t); abgleichen(pl, t); }
      menue();
    }
    /* Nachrichten und Kommentare an Gruppen (Lesebestätigung über den Lernstand der Geräte) */
    function postFokus() {
      zeigen();
      var t = dash && dash.querySelector('.cg-gr-posttext'); if (t) { t.scrollIntoView({ block: 'center', behavior: 'smooth' }); t.focus(); }
    }
    function postfach() {
      var s = el('section', 'cg-gr-postfach');
      s.appendChild(el('h3', null, 'Nachrichten an Gruppen'));
      if (!stgDa) { s.appendChild(el('p', 'cg-gr-warn', 'Nachrichten brauchen die neue Datenbankfassung. ' + DB_ALT)); return s; }
      var f = el('form', 'cg-gr-postform');
      var an = el('select', 'cg-gr-feld cg-gr-postan'); an.setAttribute('aria-label', 'Empfänger');
      [{ id: '*', name: 'An alle' }].concat(g.gruppen).forEach(function (gr) { var o = el('option', null, gr.id === '*' ? gr.name : 'An ' + gr.name); o.value = gr.id; if (post.an === gr.id) o.selected = true; an.appendChild(o); });
      var e = post.an !== '*' ? eintragVon(g, post.an) : null, vig = e && CGL.vignettenListe ? CGL.vignettenListe(e.reich) : [];
      var zu = el('select', 'cg-gr-feld cg-gr-postvig'); zu.setAttribute('aria-label', 'Kommentar zu einer Vignette');
      var o0 = el('option', null, 'als Nachricht'); o0.value = ''; zu.appendChild(o0);
      vig.forEach(function (v, i) { if (v.leer) return; var o = el('option', null, 'Kommentar zu: ' + v.titel); o.value = String(i); if (post.vignette === String(i)) o.selected = true; zu.appendChild(o); });
      zu.hidden = !vig.length;
      an.addEventListener('change', function () { post.an = an.value; post.vignette = ''; an.blur(); zeigen(); });
      zu.addEventListener('change', function () { post.vignette = zu.value; zu.blur(); });
      var t = el('textarea', 'cg-gr-feld cg-gr-posttext'); t.maxLength = 500; t.rows = 3; t.placeholder = post.vignette !== '' ? 'Kommentar, z. B. „Schaut euch die Quelle noch einmal genau an.“' : 'Nachricht, z. B. „Noch 5 Minuten, dann stellt ihr vor.“';
      t.value = post.text; t.setAttribute('aria-label', 'Text der Nachricht');
      t.addEventListener('input', function () { post.text = t.value; });
      var r = el('div', 'cg-gr-zeile');
      var senden = knopf('Senden', 'prim cg-gr-postsenden'); senden.type = 'submit'; r.appendChild(senden);
      f.appendChild(an); f.appendChild(zu); f.appendChild(t); f.appendChild(r);
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var text = post.text.trim(); if (!text) { t.focus(); return; }
        var a = { art: 'nachricht', an: post.an, text: text };
        if (post.vignette !== '' && e) { a.vignette = +post.vignette; a.reich = e.reich; }
        t.blur(); senden.disabled = true;
        steuern(a).then(function (ok) { if (ok) { post.text = ''; post.vignette = ''; toast('Gesendet.'); zeigen(); } else senden.disabled = false; });
      });
      s.appendChild(f);
      s.appendChild(el('p', 'cg-gr-klein', 'Technisch erreicht jede Nachricht alle Geräte der Session; angezeigt wird sie nur der gewählten Gruppe. Bitte keine Namen oder Noten hineinschreiben.'));
      var pl = el('div', 'cg-gr-postliste'); postListe(pl); s.appendChild(pl);
      return s;
    }
    function postListe(box) {
      box.textContent = '';
      var l = ((stg && stg.nachrichten) || []).slice().reverse();
      if (!l.length) { box.appendChild(el('p', 'cg-gr-hinweis', 'Noch keine Nachrichten.')); return; }
      if (l.length > 1) box.appendChild(knopf('Alle löschen', 'leise klein cg-gr-postleeren', function () { if (global.confirm('Alle Nachrichten löschen?')) steuern({ art: 'leeren' }); }));
      l.forEach(function (n) {
        var k = el('div', 'cg-gr-brief'), kopf = el('div', 'cg-gr-bkopf');
        var empf = n.an === '*' ? leute : leute.filter(function (p) { return p.gruppe === n.an; });
        var gel = empf.filter(function (p) { return p.fortschritt && Array.isArray(p.fortschritt.g) && p.fortschritt.g.indexOf(n.id) >= 0; }).length;
        kopf.appendChild(el('b', null, n.an === '*' ? 'An alle' : 'An ' + gruppenName(n.an)));
        var zeit = new Date(n.t - versatz); kopf.appendChild(el('small', null, ('0' + zeit.getHours()).slice(-2) + ':' + ('0' + zeit.getMinutes()).slice(-2)));
        k.appendChild(kopf);
        if (n.vignette != null) {
          var v = (n.reich && CGL.vignettenListe ? CGL.vignettenListe(n.reich) : [])[n.vignette];
          k.appendChild(el('small', 'cg-gr-bort', '💬 zu: ' + (v ? v.titel : 'Vignette ' + (n.vignette + 1))));
        }
        k.appendChild(el('p', null, n.text));
        var fz = el('div', 'cg-gr-bfuss');
        fz.appendChild(el('small', 'cg-gr-gelesen' + (empf.length && gel === empf.length ? ' alle' : ''), empf.length ? 'gelesen ' + gel + '/' + empf.length : 'noch niemand in der Gruppe'));
        fz.appendChild(knopf(n.vignette != null ? 'Erledigt' : 'Löschen', 'leise klein', function () { steuern({ art: 'weg', id: n.id }); }));
        k.appendChild(fz); box.appendChild(k);
      });
    }
    function personen(box) {
      var offen = leute.filter(function (x) { return !x.gruppe; }).length;
      box.appendChild(el('p', 'cg-gr-stand', (geraete === 1 ? '1 Gerät verbunden' : geraete + ' Geräte verbunden') + ' · ' + (leute.length === 1 ? '1 Person angemeldet' : leute.length + ' Personen angemeldet') + (!leute.length ? '' : ' · ' + (offen ? offen + ' ohne Gruppe' : 'alle haben eine Gruppe'))));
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
        box.appendChild(el('h4', null, 'Zuletzt'));
        var ul = el('ul', 'cg-gr-verlauf');
        verlauf.forEach(function (t) { ul.appendChild(el('li', null, t)); });
        box.appendChild(ul);
      }
    }
    function tabZuweisung(box) {
      if (!g.gruppen.length || !g.pool.length) {
        var hr = hauptreiche();
        box.appendChild(el('p', 'cg-gr-hinweis', !g.gruppen.length ? 'Lege zuerst die Gruppen an.' : 'Noch sind keine Reiche ausgewählt.'));
        var r1 = el('div', 'cg-gr-zeile');
        if (g.gruppen.length && hr.length) r1.appendChild(knopf('Hauptreiche nehmen: ' + hr.map(function (x) { return x.name; }).join(', '), 'prim cg-gr-hauptreiche', function () { setzen({ pool: hr.map(poolEintrag) }); }));
        r1.appendChild(knopf(!g.gruppen.length ? 'Gruppen anlegen' : 'Reiche auswählen', 'leise', function () { gehe(!g.gruppen.length ? 'gruppen' : 'reiche'); }));
        box.appendChild(r1);
        return;
      }
      regelWarnung(box);
      var geht = !ohneReich().length;
      var fest = g.phase === 'zugewiesen', z = entwurf || (fest ? g.zuweisung : null);
      if (!z) {
        box.appendChild(el('p', 'cg-gr-hinweis', 'Du siehst das Ergebnis zuerst allein und kannst neu würfeln oder ändern. Erst beim Bestätigen läuft das Karussell bei allen.'));
        var r0 = el('div', 'cg-gr-zeile'), los = knopf('🎲 Reiche auslosen', 'prim gross cg-gr-wuerfeln', function () { zuweisen(wuerfeln(g.gruppen, g.pool), false); });
        los.disabled = !geht; r0.appendChild(los);
        r0.appendChild(knopf('Regeln je Gruppe', 'leise', function () { gehe('regeln'); }));
        box.appendChild(r0);
        return;
      }
      box.appendChild(el('p', 'cg-gr-hinweis', entwurf ? 'Entwurf: Die Schüler:innen sehen ihn noch nicht.' : 'Diese Zuweisung gilt.'));
      if (g.gruppen.length > g.pool.length) {
        var w = el('p', 'cg-gr-warn', 'Es gibt mehr Gruppen (' + g.gruppen.length + ') als Reiche im Pool (' + g.pool.length + '). Einige Reiche werden doppelt vergeben.');
        w.setAttribute('role', 'alert'); box.appendChild(w);
      }
      var liste = el('div', 'cg-gr-zuwliste');
      g.gruppen.forEach(function (gr) {
        var zl = el('label', 'cg-gr-zuwzeile'), info = z[gr.id] ? reichInfo(z[gr.id]) : null;
        if (info) zl.style.setProperty('--reich', info.farbe);
        zl.appendChild(el('span', 'cg-gr-rname', gr.name));
        var sel = el('select', 'cg-gr-feld cg-gr-zuw'); sel.dataset.gruppe = gr.id;
        if (!z[gr.id]) { var o0 = el('option', null, '– bitte wählen –'); o0.value = ''; sel.appendChild(o0); }
        g.pool.forEach(function (p) {
          var o = el('option', null, reichInfo(p.reich).name + (erlaubt(gr, p.reich) ? '' : ' (laut Regel nicht)')); o.value = p.reich; if (z[gr.id] === p.reich) o.selected = true; sel.appendChild(o);
        });
        sel.addEventListener('change', function () {
          var n = Object.assign({}, z); n[gr.id] = sel.value; sel.blur(); zuweisen(n, false);
        });
        zl.appendChild(sel); liste.appendChild(zl);
      });
      box.appendChild(liste);
      var r = el('div', 'cg-gr-zeile');
      var neuW = knopf('🎲 Neu auslosen', 'cg-gr-wuerfeln', function () { zuweisen(wuerfeln(g.gruppen, g.pool), false); });
      neuW.disabled = !geht; r.appendChild(neuW);
      if (entwurf) {
        var ok = knopf('Bestätigen und allen zeigen', 'prim gross cg-gr-bestaetigen', function () { zuweisen(z, true); });
        ok.disabled = !g.gruppen.every(function (gr) { return z[gr.id]; });
        r.appendChild(ok);
        if (fest) r.appendChild(knopf('Entwurf verwerfen', 'leise', function () { zuweisen(null, false); }));
      }
      box.appendChild(r);
    }

    /* ---------- Export und Import der Vorbereitung ---------- */
    function tafelbildId() { return (global.CG && global.CG.tafelbild && global.CG.tafelbild.id) || (global.CG_TAFELBILD && global.CG_TAFELBILD.id) || ''; }
    function exportieren() {
      var s = opt.sitzung ? opt.sitzung.lesen() : {}, st = CGL.getState();
      delete st.fenster; delete st.zeichnung; delete st.tafelbild; delete st.v;
      var d = { format: 'chronoglobe-unterricht', version: 1, erstellt: new Date().toISOString(), tafelbild: tafelbildId(),
        gruppen: g.gruppen, pool: g.pool, plan: g.plan || null, ansicht: st,
        rechte: s.rechte || null, schueler_ui: s.ui || null, fenster_mitsenden: s.mitsenden !== false };
      var blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }), a = document.createElement('a');
      var tag = new Date(), datum = tag.getFullYear() + '-' + ('0' + (tag.getMonth() + 1)).slice(-2) + '-' + ('0' + tag.getDate()).slice(-2);
      a.href = URL.createObjectURL(blob); a.download = 'chronoglobe-' + (tafelbildId() || 'stunde') + '-' + datum + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      toast('Vorbereitung als Datei gespeichert.');
    }
    function dateiWaehlen() {
      var i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.className = 'cg-gr-datei';
      i.addEventListener('change', function () { var f = i.files && i.files[0]; i.remove(); if (f) dateiLesen(f); });
      document.body.appendChild(i); i.click();
    }
    function dateiLesen(f) {
      if (f.size > 500000) { melden('fehler', 'Die Datei ist zu groß für eine Vorbereitung.'); return; }
      f.text().then(function (t) { importPruefen(JSON.parse(t)); }).catch(function () { melden('fehler', 'Die Datei konnte nicht gelesen werden. Ist es eine Datei aus „Exportieren“?'); });
    }
    // Datei prüfen und bereinigen: nur bekannte Felder, Grenzen wie in der Datenbank (cg_gruppen_ok), nur Reiche dieses Tafelbilds
    function zahl(x, min, max) { return typeof x === 'number' && isFinite(x) && x >= min && x <= max ? x : null; }
    function importPruefen(d, quelle) {
      if (!d || d.format !== 'chronoglobe-unterricht' || !(d.version >= 1)) { melden('fehler', 'Das ist keine ChronoGlobe-Vorbereitung (Datei aus „Exportieren“).'); return; }
      var da = CGL.reicheListe().map(function (r) { return r.id; }), freiOk = [];
      FREI.forEach(function (t) { t[1].forEach(function (f) { freiOk.push(f[0]); }); });
      var ids = [], gruppen = (Array.isArray(d.gruppen) ? d.gruppen : []).slice(0, 40).map(function (x, i) {
        if (!x || typeof x !== 'object') return null;
        var name = String(x.name || '').trim().slice(0, 40) || 'Gruppe ' + (i + 1), id = /^[a-z0-9]{1,16}$/.test(x.id) && ids.indexOf(x.id) < 0 ? x.id : neueId(ids.map(function (q) { return { id: q }; }));
        ids.push(id);
        var k = { id: id, name: name, niveau: STUFE[x.niveau] != null ? x.niveau : null, max: zahl(x.max, 1, 99) };
        if (x.regel && Array.isArray(x.regel.reiche)) k.regel = { nicht: !!x.regel.nicht, reiche: x.regel.reiche.filter(function (r) { return da.indexOf(r) >= 0; }) };
        if (Array.isArray(x.frei)) k.frei = x.frei.filter(function (f) { return freiOk.indexOf(f) >= 0; });
        return k;
      }).filter(Boolean);
      var weg = 0, pool = (Array.isArray(d.pool) ? d.pool : []).filter(function (p) {
        var ok = p && da.indexOf(p.reich) >= 0; if (!ok) weg++; return ok;
      }).slice(0, 60).map(function (p) {
        var e = { reich: p.reich, jahr: zahl(p.jahr, -10000, 3000) || 1, niveau: STUFE[p.niveau] != null ? p.niveau : null, routen: Array.isArray(p.routen) ? p.routen.filter(function (r) { return r && typeof r.id === 'string' && zahl(r.von, 0, 1e5) != null && zahl(r.bis, 0, 1e5) != null; }).map(function (r) { return { id: r.id, von: r.von, bis: r.bis }; }) : [] };
        if (p.kamera && zahl(p.kamera.lat, -90, 90) != null && zahl(p.kamera.lng, -540, 540) != null) e.kamera = { lat: p.kamera.lat, lng: p.kamera.lng, alt: zahl(p.kamera.alt, 0.05, 10) || 1.2, ref: zahl(p.kamera.ref, 0.1, 10) || undefined };
        if (p.ebenen && typeof p.ebenen === 'object') e.ebenen = p.ebenen;
        return e;
      });
      var plan = d.plan && typeof d.plan === 'object' ? { minuten: zahl(d.plan.minuten, 1, 360), autostart: d.plan.autostart !== false, jeVignette: zahl(d.plan.jeVignette, 1, 360), ebenen: d.plan.ebenen && typeof d.plan.ebenen === 'object' ? d.plan.ebenen : null } : null;
      if (plan) Object.keys(plan).forEach(function (k) { if (plan[k] == null) delete plan[k]; });
      importDaten = { gruppen: gruppen, pool: pool, plan: plan, weggelassen: weg, ansicht: d.ansicht && typeof d.ansicht === 'object' ? d.ansicht : null,
        rechte: d.rechte && typeof d.rechte === 'object' ? d.rechte : null, ui: d.schueler_ui && typeof d.schueler_ui === 'object' ? d.schueler_ui : null,
        mitsenden: d.fenster_mitsenden !== false, fremd: d.tafelbild && tafelbildId() && d.tafelbild !== tafelbildId() ? d.tafelbild : null,
        teile: { gruppen: g.phase === 'aus', ansicht: true, rechte: !!d.rechte }, quelle: quelle || 'datei' };
      zeigen();
    }
    function importFenster() {
      var d = importDaten, o = el('div', 'cg-gr-import'), b = el('div', 'cg-gr-ibox'); b.setAttribute('role', 'dialog'); b.setAttribute('aria-label', 'Vorbereitung importieren');
      b.appendChild(el('h3', null, d.quelle === 'vorschlag' ? 'Vorschlag laden' : 'Vorbereitung importieren'));
      if (d.quelle === 'vorschlag') b.appendChild(el('p', 'cg-gr-hinweis', 'Fertig vorbereitet für dieses Tafelbild. Wähle, was geladen wird; danach kannst du alles in den Schritten anpassen.'));
      if (d.fremd) b.appendChild(el('p', 'cg-gr-warn', 'Die Datei wurde für das Tafelbild „' + d.fremd + '“ erstellt. Reiche, die es hier nicht gibt, werden weggelassen.'));
      if (d.weggelassen) b.appendChild(el('p', 'cg-gr-hinweis', d.weggelassen + (d.weggelassen === 1 ? ' Reich kommt' : ' Reiche kommen') + ' in diesem Tafelbild nicht vor und ' + (d.weggelassen === 1 ? 'wird' : 'werden') + ' weggelassen.'));
      [['gruppen', 'Gruppen, Reiche, Regeln und Ablauf', d.gruppen.length + ' Gruppen · ' + d.pool.length + ' Reiche' + (d.plan && d.plan.minuten ? ' · ' + d.plan.minuten + ' min' : '') + (g.phase !== 'aus' ? ' · Achtung: ersetzt die laufende Einteilung' : '')],
       ['ansicht', 'Startansicht', d.ansicht ? 'Ort, Jahr und Ebenen deiner Ansicht' + (d.ansicht.jahr != null ? ' (' + d.ansicht.jahr + ')' : '') : 'nicht in der Datei'],
       ['rechte', 'Schülerrechte und Schüleransicht', d.rechte ? 'was die Schüler:innen selbst bedienen und sehen' : 'nicht in der Datei']].forEach(function (t) {
        var verfuegbar = t[0] === 'gruppen' ? d.gruppen.length || d.pool.length : t[0] === 'ansicht' ? !!d.ansicht : !!d.rechte;
        var l = el('label', 'cg-gr-option' + (d.teile[t[0]] && verfuegbar ? ' an' : '')), c = el('input'), s = el('span');
        c.type = 'checkbox'; c.checked = !!(d.teile[t[0]] && verfuegbar); c.disabled = !verfuegbar; c.dataset.teil = t[0];
        c.addEventListener('change', function () { d.teile[t[0]] = c.checked; l.classList.toggle('an', c.checked); });
        s.appendChild(el('b', null, t[1])); s.appendChild(el('small', null, t[2]));
        l.appendChild(c); l.appendChild(s); b.appendChild(l);
      });
      var r = el('div', 'cg-gr-zeile cg-gr-iknoepfe');
      r.appendChild(knopf('Abbrechen', 'leise', function () { importDaten = null; zeigen(); }));
      r.appendChild(knopf('Laden', 'prim cg-gr-importladen', function () { importAnwenden(d); }));
      b.appendChild(r); o.appendChild(b);
      return o;
    }
    function importAnwenden(d) {
      if (d.teile.gruppen && g.phase !== 'aus' && !global.confirm('Gruppen und Reiche ersetzen? Wer in einer Gruppe ist, deren Kennung es danach nicht mehr gibt, ist ohne Gruppe.')) return;
      importDaten = null;
      var teile = [];
      if (d.teile.gruppen) { var p = { gruppen: d.gruppen, pool: d.pool }; if (d.plan) p.plan = d.plan; setzen(p); teile.push('Gruppen und Ablauf'); if (d.gruppen.length) anzahlWunsch = d.gruppen.length; }
      if (d.teile.ansicht && d.ansicht) { CGL.applyState(d.ansicht, { quelle: 'lokal', dauer: 1200 }); teile.push('Startansicht'); }
      if (d.teile.rechte && d.rechte && opt.sitzung) { opt.sitzung.laden(d.rechte, d.ui, d.mitsenden); teile.push('Schülerrechte'); }
      meldung = { art: 'ok', text: teile.length ? 'Geladen: ' + teile.join(', ') + '.' : 'Nichts ausgewählt.' };
      if (reiter === 'start' && d.teile.gruppen) reiter = 'wahl';   // aus der Startauswahl: Überblick mit Prüfliste zeigen
      zeigen();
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
