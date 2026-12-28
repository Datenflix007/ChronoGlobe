/* ChronoGlobe · Live-Sessions (Lehrkraft steuert, Schüler:innen folgen). Ablauf und Sicherheit: docs/ARCHITEKTUR.md.

   Übertragung
   - Supabase (Standard): Die Lehrkraft schreibt nur über RPCs (Token geprüft, sql/schema.sql). Die Datenbank speichert
     den Zustand und verteilt ihn per realtime.send an den privaten Kanal „cg:<kanal-uuid>“. Schüler-Geräte dürfen dort
     nur lesen (RLS auf realtime.messages) und senden nichts außer einer leeren Anwesenheitsmeldung (Teilnehmerzahl).
     Fällt Realtime aus, wird der Zustand per RPC abgefragt (alle 3 s), bis die Verbindung wieder steht.
   - Lokal (?sync=lokal): BroadcastChannel + localStorage im selben Browser. Nur für Tests ohne Supabase.

   Schülerrechte (je „lehrer“ = nur Lehreransicht oder „selbst“ = selbst bedienen):
     zeit (Zeitriegel) · globus (drehen/zoomen) · reiche (Schriftrolle) · routen (Routen, Orte, Gesandtschaften, Texte)
     sprache (Sprache selbst wählen). Die Sprache der Lehrkraft (Zustand „sprache“) gilt für alle; mit „selbst“ dürfen
     Schüler:innen auf dem eigenen Gerät eine andere wählen. Wechselt die Lehrkraft die Sprache, gilt wieder ihre.
     Mit „routen: selbst“ bekommen Schüler:innen den Menü-Knopf (☰) und darin Handel, Netze, Themenebenen und „Orte“.
     Der rote Knopf „Alle Rechte entziehen“ in der Kopfzeile der Lehrkraft setzt alle Rechte und die Freigaben der
     Schüleransicht zurück; „Alle zu mir“ holt nur die Ansicht aller Geräte zur Lehrkraft.
   Schüleransicht (schueler_ui, „Schüleransicht anpassen“): welche Bedienelemente die Schüler:innen sehen
     reiche (Reiche-Liste) · ebenen (Ebenen-Schalter) · suche · spuren (Spuren der Zeitleiste) · infokarten (Infoband).
     Freigeschaltete Filter wirken nur auf dem eigenen Gerät; stellt die Lehrkraft denselben Filter um, gilt ihr Wert.
   Unterrichtssteuerung (js/unterricht.js): Pause (alle Schülerbildschirme grau), Uhr und Nachrichten an Gruppen.
   Von Schüler-Geräten wird nichts gespeichert und nichts Personenbezogenes übertragen. Ausnahme ist die Gruppenphase
   (js/gruppen.js): Vorname oder Kürzel (Ende-zu-Ende verschlüsselt), die gewählte Gruppe und in der Arbeitsphase der
   Lernstand des Geräts (Zahlen je Vignette, keine Antworten). Alles wird mit der Gruppenphase gelöscht. */
(function () {
  'use strict';
  var LS_KEY = 'chronoglobe.sessions';
  var LOKAL = /[?&]sync=lokal\b/.test(location.search);
  var S = window.CGSession = { lokal: LOKAL, status: 'aus', anzahl: 0 };
  var RECHTE_STANDARD = { zeit: 'lehrer', globus: 'lehrer', reiche: 'lehrer', routen: 'lehrer', sprache: 'lehrer' };
  // Standard = heutiges Verhalten: kein Menü, keine Suche; Spuren der Zeitleiste und Infokarten sichtbar
  var UI_STANDARD = { reiche: false, ebenen: false, suche: false, spuren: true, infokarten: true };
  var UI_TXT = { reiche: 'Reiche-Liste', ebenen: 'Ebenen-Schalter (Handel, Gesandtschaften, Straßen …)', suche: 'Suche',
    spuren: 'Spuren der Zeitleiste', infokarten: 'Infokarten (Infoband)' };
  function uiNorm(u) { var o = {}; Object.keys(UI_STANDARD).forEach(function (k) { o[k] = u && typeof u[k] === 'boolean' ? u[k] : UI_STANDARD[k]; }); return o; }
  S.UI_STANDARD = UI_STANDARD;
  var RECHTE_TXT = { zeit: 'Zeitriegel', globus: 'Globus drehen/zoomen', reiche: 'Reiche anklicken (Schriftrolle)', routen: 'Routen, Orte, Gesandtschaften, Schülertexte', sprache: 'Sprache' };
  var RECHTE_WERTE = { sprache: [['lehrer', 'wie Lehrkraft'], ['selbst', 'selbst wählen']] };

  /* ---------- Hilfen ---------- */
  var skripte = {};
  function skript(src) {
    if (skripte[src]) return skripte[src];
    return (skripte[src] = new Promise(function (ok, fehler) {
      var s = document.createElement('script'); s.src = window.cgUrl ? cgUrl(src) : src; s.onload = ok;
      s.onerror = function () { fehler(new Error(src + ' konnte nicht geladen werden')); };
      document.head.appendChild(s);
    }));
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function zufall(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  function gleich(a, b) { return JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b); }
  function codeNorm(c) { return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12); }
  function basisUrl() { return location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, ''); }
  S.schuelerLink = function (code) { return basisUrl() + 'index.html?code=' + encodeURIComponent(code) + (LOKAL ? '&sync=lokal' : ''); };
  S.lehrerLink = function (code) { return basisUrl() + 'app.html?session=' + encodeURIComponent(code) + '&rolle=lehrer' + (LOKAL ? '&sync=lokal' : ''); };
  function rate() { var r = +((window.APP_CONFIG || {}).SYNC_RATE); return r > 0 && r <= 20 ? r : 3; }   // Obergrenze
  var TAKT = window.SyncTakt;   // js/synctakt.js (nur in app.html geladen; die Startseite sendet nichts)

  /* ---------- gemerkte Sessions der Lehrkraft (nur in diesem Browser) ---------- */
  S.gespeicherte = function () { try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]'); } catch (e) { return []; } };
  function merken(e) {
    var l = S.gespeicherte().filter(function (x) { return x.code !== e.code; }); l.unshift(e);
    try { localStorage.setItem(LS_KEY, JSON.stringify(l.slice(0, 20))); } catch (x) {}
  }
  S.vergessen = function (code) { try { localStorage.setItem(LS_KEY, JSON.stringify(S.gespeicherte().filter(function (x) { return x.code !== code; }))); } catch (x) {} };
  function tokenVon(code) { var e = S.gespeicherte().filter(function (x) { return x.code === code; })[0]; return e ? e.token : null; }

  /* ---------- Konfiguration ---------- */
  S.konfiguriert = function () {
    if (LOKAL) return Promise.resolve(true);
    return skript('js/config.js').then(function () {
      var c = window.APP_CONFIG || {};
      return !!(c.SUPABASE_URL && c.SUPABASE_URL.indexOf('DEIN-PROJEKT') < 0 && c.SUPABASE_PUBLISHABLE_KEY && c.SUPABASE_PUBLISHABLE_KEY.indexOf('DEIN_KEY') < 0);
    }, function () { return false; });
  };

  /* ---------- Übertragung: Supabase ---------- */
  function supabaseWeg() {
    var dbp = null;
    function db() {
      if (!dbp) dbp = S.konfiguriert().then(function (ok) {
        if (!ok) throw new Error('nicht-eingerichtet');
        return skript('vendor/supabase.min.js').then(function () { return skript('js/supabase-client.js'); }).then(function () { return window.db; });
      });
      return dbp;
    }
    function rpc(name, args) {
      return db().then(function (d) { return d.rpc(name, args); }).then(function (r) { if (r.error) throw r.error; return r.data; });
    }
    return {
      rpc: rpc,
      erstellen: function (tb) { return rpc('create_session', { p_tafelbild_id: tb }); },
      oeffentlich: function (code) { return rpc('get_session_public', { p_code: code }); },
      lehrerStand: function (code, tok) { return rpc('teacher_snapshot', { p_code: code, p_token: tok }); },
      senden: function (code, tok, st, modus) { return rpc('teacher_update_state', { p_code: code, p_token: tok, p_state: st, p_modus: modus || 'state' }); },
      rechteSetzen: function (code, tok, r, mit, ui) {
        /* Ältere produktive Datenbanken kennen nur die vier Kernparameter. Die
           Schüleransicht wird deshalb nur bei ihrer eigenen Änderung mitgesendet;
           Zeit, Globus, Reiche und Routen bleiben so auch vor der Migration
           sofort bedienbar. Die neue SQL-Funktion akzeptiert den ausgelassenen
           optionalen Parameter ebenfalls. */
        var p = { p_code: code, p_token: tok, p_rechte: r, p_fenster_mitsenden: mit };
        if (ui !== undefined) p.p_schueler_ui = ui;
        return rpc('teacher_update_rechte', p);   // Rückfall bei älterer Datenbank: rechteSpeichern
      },
      offenSetzen: function (code, tok, offen) { return rpc('set_session_open', { p_code: code, p_token: tok, p_is_open: offen }); },
      beenden: function (code, tok) { return rpc('delete_session', { p_code: code, p_token: tok }); },
      /* privater Kanal: nur lesen + Anwesenheit. Schlägt das mit dem Publishable Key fehl, einmal anonym anmelden
         (Supabase „Anonymous Sign-ins“, ohne Namen/E-Mail) und erneut versuchen (Rückfall B, docs/SETUP.md). */
      abonnieren: function (kanal, h, anwesend) {
        var ch = null, aus = false, anonymVersucht = false;
        function verbinden(d) {
          if (aus) return;
          ch = d.channel('cg:' + kanal, { config: { private: true, presence: { key: zufall(8) } } });
          ch.on('broadcast', { event: '*' }, function (m) { h.nachricht(m.event, m.payload || {}); });
          ch.on('presence', { event: 'sync' }, function () { h.anzahl(Object.keys(ch.presenceState()).length); });
          ch.subscribe(function (status, err) {
            if (status === 'SUBSCRIBED') { if (anwesend) ch.track({}); h.status('live'); }
            else if (status === 'CHANNEL_ERROR' && !anonymVersucht && d.auth && d.auth.signInAnonymously) {
              anonymVersucht = true; h.status('verbinde');
              d.removeChannel(ch);
              d.auth.signInAnonymously().then(function (r) {
                if (r.error) throw r.error;
                return d.realtime.setAuth(r.data.session.access_token);
              }).then(function () { verbinden(d); }, function () { h.status('abfrage', err); });
            }
            else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') h.status(aus ? 'aus' : 'abfrage', err);
          });
        }
        db().then(verbinden);
        return { stop: function () { aus = true; db().then(function (d) { if (ch) d.removeChannel(ch); }); } };
      }
    };
  }

  /* ---------- Übertragung: lokal (Tests, ?sync=lokal) ---------- */
  function lokalWeg() {
    function lesen(code) { try { return JSON.parse(localStorage.getItem('cg.lokal.' + code)); } catch (e) { return null; } }
    function schreiben(code, s) { localStorage.setItem('cg.lokal.' + code, JSON.stringify(s)); }
    function bc(code) { return new BroadcastChannel('cg.lokal.' + code); }
    function senden(code, ev, p) { var b = bc(code); b.postMessage({ ev: ev, p: p }); b.close(); }
    function lehrer(code, tok) { var s = lesen(code); if (!s || s.token !== tok) throw new Error('Lehrer-Zugriff verweigert'); return s; }
    function oeff(s) {
      if (!s) return null;
      var o = { code: s.code, tafelbild_id: s.tafelbild_id, kanal: s.code, state: s.state, rechte: s.rechte, fenster_mitsenden: s.fenster_mitsenden, schueler_ui: s.schueler_ui || null, is_open: s.is_open, seq: s.seq };
      if (window.CGGruppen && !/[?&]db=alt\b/.test(location.search)) {
        var f = CGGruppen.lokalFelder(s.code); o.gruppen = f.gruppen; o.steuerung = f.steuerung || null; o.jetzt = Date.now();
      }
      return o;
    }
    var P = Promise.resolve.bind(Promise);
    return {
      rpc: function (name, args) {
        if (name !== 'teacher_snapshot') return CGGruppen.lokalRpc(name, args);
        return new Promise(function (ok) { var o = oeff(lehrer(args.p_code, args.p_token)); o.gruppen_entwurf = CGGruppen.lokalFelder(args.p_code).entwurf; ok(o); });
      },
      erstellen: function (tb) {
        var code = zufall(3).toUpperCase(), tok = zufall(24);
        schreiben(code, { code: code, tafelbild_id: tb, token: tok, state: {}, rechte: RECHTE_STANDARD, fenster_mitsenden: true, is_open: true, seq: 0 });
        return P({ code: code, token: tok, kanal: code });
      },
      oeffentlich: function (code) { return P(oeff(lesen(code))); },
      lehrerStand: function (code, tok) {
        return new Promise(function (ok) {
          var o = oeff(lehrer(code, tok));
          if ('gruppen' in o) o.gruppen_entwurf = CGGruppen.lokalFelder(code).entwurf;
          ok(o);
        });
      },
      senden: function (code, tok, st, modus) {
        return new Promise(function (ok) {
          var s = lehrer(code, tok); s.state = st; s.seq++; schreiben(code, s);
          senden(code, modus || 'state', { state: st, seq: s.seq }); ok(s.seq);
        });
      },
      rechteSetzen: function (code, tok, r, mit, ui) {
        // ?db=alt stellt eine Datenbank vor der Migration nach (ohne Recht „sprache“ und ohne p_schueler_ui; Tests)
        if (/[?&]db=alt\b/.test(location.search)) {
          if (ui !== undefined) return Promise.reject(new Error('Could not find the function public.teacher_update_rechte(p_code, p_fenster_mitsenden, p_rechte, p_schueler_ui, p_token) in the schema cache'));
          if ('sprache' in r) return Promise.reject(new Error('Ungültige Rechte'));
        }
        return new Promise(function (ok) {
          var s = lehrer(code, tok); s.rechte = r; s.fenster_mitsenden = mit; if (ui) s.schueler_ui = ui; s.seq++; schreiben(code, s);
          senden(code, 'rechte', { rechte: r, fenster_mitsenden: mit, schueler_ui: s.schueler_ui || null, seq: s.seq }); ok();
        });
      },
      offenSetzen: function (code, tok, offen) { return new Promise(function (ok) { var s = lehrer(code, tok); s.is_open = offen; schreiben(code, s); senden(code, 'offen', { is_open: offen }); ok(); }); },
      beenden: function (code, tok) {
        return new Promise(function (ok) {
          lehrer(code, tok);
          Object.keys(localStorage).forEach(function (k) { if (k === 'cg.lokal.' + code || k.indexOf('cg.lokal.' + code + '.') === 0) localStorage.removeItem(k); });
          senden(code, 'beendet', {}); ok();
        });
      },
      abonnieren: function (kanal, h, anwesend) {
        var b = bc(kanal), ich = zufall(6), gesehen = {}, t1, t2;
        b.onmessage = function (e) {
          var m = e.data || {};
          if (m.ev === '_da') { gesehen[m.p.id] = Date.now(); return; }
          h.nachricht(m.ev, m.p || {});
        };
        function da() { var x = bc(kanal); x.postMessage({ ev: '_da', p: { id: ich } }); x.close(); }
        if (anwesend) { da(); t1 = setInterval(da, 1500); }
        t2 = setInterval(function () {
          var j = Date.now(); Object.keys(gesehen).forEach(function (k) { if (j - gesehen[k] > 4000) delete gesehen[k]; });
          h.anzahl(Object.keys(gesehen).length);
        }, 1000);
        setTimeout(function () { h.status('live'); }, 50);
        return { stop: function () { clearInterval(t1); clearInterval(t2); b.close(); } };
      }
    };
  }
  var WEG = LOKAL ? lokalWeg() : supabaseWeg();
  /* Rechte speichern. Das Recht „sprache“ kennt erst die neue sql/schema.sql; ältere Datenbanken lehnen den fünften
     Schlüssel mit „Ungültige Rechte“ ab. Dann ohne ihn speichern und { ohneSprache: true } melden: Die Lehrkraft sieht
     im Lehrermenü einen Hinweis, statt dass die Freigabe still verloren geht (vorher nur in der Konsole). */
  function rechteSpeichern(code, tok, r, mit, ui) {
    return WEG.rechteSetzen(code, tok, r, mit, ui).then(function () { return {}; }, function (e) {
      if (!('sprache' in r) || !/Rechte/.test(String(e && e.message || e))) throw e;
      var kern = Object.assign({}, r); delete kern.sprache;
      return WEG.rechteSetzen(code, tok, kern, mit, ui).then(function () { return { ohneSprache: true }; });
    });
  }
  /* Ist der Fehler „Datenbank zu alt“? (PostgREST findet die Funktion mit p_schueler_ui nicht) */
  function dbZuAlt(e) { return /PGRST202|Could not find the function|schueler_ui|schema cache/i.test(String(e && (e.code || '') + ' ' + (e.message || e))); }
  var DB_HINWEIS = 'Einmalig sql/schema.sql im SQL-Editor von Supabase ausführen (Anleitung: docs/SETUP.md, Abschnitt 2).';

  /* ---------- Landingpage: Session anlegen ---------- */
  S.erstellen = function (tafelbildId, titel) {
    return WEG.erstellen(tafelbildId).then(function (r) {
      var e = { code: r.code, token: r.token, tafelbild: tafelbildId, titel: titel || tafelbildId, erstellt: new Date().toISOString(), lokal: LOKAL };
      merken(e); return e;
    });
  };
  S.beenden = function (code) {
    var tok = tokenVon(code);
    return (tok ? WEG.beenden(code, tok) : Promise.resolve()).then(function () { S.vergessen(code); });
  };
  S.qr = function (box, text) {
    return skript('vendor/qrcode.min.js').then(function () {
      box.innerHTML = '';
      new QRCode(box, { text: text, width: 220, height: 220, colorDark: '#0b1320', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M });
    });
  };

  /* ---------- App: Sperrfenster (Fehler, gesperrt, beendet, Lehrer-Schlüssel) ---------- */
  function sperre(titel, text, opts) {
    opts = opts || {};
    var alt = document.querySelector('.cg-sperre'); if (alt) alt.remove();
    var o = el('div', 'cg-sperre'), b = el('div', 'cg-sperre-box'); o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true');
    b.appendChild(el('h2', null, titel)); if (text) b.appendChild(el('p', null, text));
    var feld = null;
    if (opts.eingabe) { feld = el('input', 'cg-eingabe'); feld.type = 'text'; feld.placeholder = opts.eingabe; feld.autocomplete = 'off'; b.appendChild(feld); }
    var row = el('div', 'cg-sperre-row');
    (opts.knoepfe || []).forEach(function (k) {
      var x = el(k.href ? 'a' : 'button', 'cg-knopf' + (k.prim ? ' prim' : ''), k.text);
      if (k.href) x.href = k.href; else { x.type = 'button'; x.addEventListener('click', function () { k.fn(feld ? feld.value : null, o); }); }
      row.appendChild(x);
    });
    if (!opts.knoepfe) { var a = el('a', 'cg-knopf prim', 'Zur Startseite'); a.href = 'index.html'; row.appendChild(a); }
    b.appendChild(row); o.appendChild(b); document.body.appendChild(o);
    if (feld) feld.focus();
    return o;
  }
  S.sperre = sperre;

  /* ---------- App: vor dem Laden der Daten (js/tafelbild.js) ---------- */
  var SITZ = null;   // { code, rolle, token, oeff, kanal }
  S.vorbereiten = function (code, rolle) {
    code = codeNorm(code);
    SITZ = { code: code, rolle: rolle, token: null };
    document.documentElement.classList.add('cg-session', rolle === 'lehrer' ? 'cg-lehrkraft' : 'cg-schueler');
    return S.konfiguriert().then(function (ok) {
      if (!ok) throw Object.assign(new Error('Supabase ist nicht eingerichtet (js/config.js, docs/SETUP.md).'), { art: 'nicht-eingerichtet' });
      return WEG.oeffentlich(code);
    }).then(function (o) {
      if (!o) throw Object.assign(new Error('Zu diesem Code gibt es keine Session. Bitte den Code prüfen.'), { art: 'unbekannt' });
      SITZ.oeff = o; SITZ.kanal = o.kanal;
      if (rolle !== 'lehrer') {
        if (o.is_open) return o;
        return angemeldet(code).then(function (stand) {
          if (!stand) throw Object.assign(new Error('Die Lehrkraft hat die Session gerade gesperrt. Bitte später erneut versuchen.'), { art: 'gesperrt' });
          SITZ.oeff = stand; SITZ.kanal = stand.kanal; return stand;
        });
      }
      return lehrerZugang(code).then(function (stand) { SITZ.oeff = stand; return stand; });
    }).catch(function (e) { SITZ.fehler = e; throw e; });
  };
  /* Gesperrte Session: Wer in der Gruppenphase schon angemeldet ist, bekommt den vollen Stand weiter (Reload, Abfrage). */
  function angemeldet(code) {
    var geheim = window.CGGruppen && CGGruppen.geheim(code, LOKAL);
    if (!geheim) return Promise.resolve(null);
    return WEG.rpc('student_stand', { p_code: code, p_geheim: geheim }).then(function (r) { return r && r.ich ? r.session : null; }, function () { return null; });
  }
  function lehrerZugang(code) {
    var tok = tokenVon(code);
    function pruefen(t) { return WEG.lehrerStand(code, t).then(function (st) { if (!st) throw new Error('verweigert'); SITZ.token = t; return st; }); }
    var erst = tok ? pruefen(tok) : Promise.reject(new Error('kein Schlüssel'));
    return erst.catch(function () {
      return new Promise(function (ok) {
        sperre('Lehrer-Schlüssel', 'Für die Lehreransicht der Session ' + code + ' wird der Lehrer-Schlüssel benötigt. Er wurde beim Starten der Session angezeigt.', {
          eingabe: 'Lehrer-Schlüssel',
          knoepfe: [{ text: 'Öffnen', prim: true, fn: function (wert, o) {
            pruefen((wert || '').trim()).then(function (st) {
              merken({ code: code, token: SITZ.token, tafelbild: st.tafelbild_id, titel: st.tafelbild_id, erstellt: new Date().toISOString(), lokal: LOKAL });
              o.remove(); ok(st);
            }, function () { o.querySelector('p').textContent = 'Der Schlüssel passt nicht. Bitte erneut eingeben.'; });
          } }, { text: 'Zur Startseite', href: 'index.html' }]
        });
      });
    });
  }

  /* ---------- App: nach dem Start (Ereignis aus js/app.js) ---------- */
  document.addEventListener('chronoglobe:bereit', function () {
    if (!SITZ) return;
    if (SITZ.fehler) {
      sperre(SITZ.fehler.art === 'gesperrt' ? 'Session gesperrt' : 'Session nicht verfügbar', SITZ.fehler.message, SITZ.fehler.art === 'gesperrt'
        ? { knoepfe: [{ text: 'Erneut versuchen', prim: true, fn: function () { location.reload(); } }, { text: 'Zur Startseite', href: 'index.html' }] } : null);
      return;
    }
    if (SITZ.rolle === 'lehrer') lehrerStarten(); else schuelerStarten();
  });

  function statusBadge() {
    var b = document.querySelector('.cg-badge');
    if (b) return b;
    b = el('div', 'cg-badge'); b.setAttribute('role', 'status'); b.setAttribute('aria-live', 'polite');
    b.appendChild(el('span', 'cg-punkt')); b.appendChild(el('span', 'cg-btext'));
    document.body.appendChild(b); return b;
  }
  var STATUS_TXT = { live: 'live', verbinde: 'verbinde …', abfrage: 'Verbindung unterbrochen · Abfrage alle 3 s', aus: 'getrennt' };
  function statusSetzen(s, text) {
    S.status = s;
    var b = statusBadge(); b.dataset.s = s;
    b.querySelector('.cg-btext').textContent = text || ('Session ' + SITZ.code + ' · ' + (STATUS_TXT[s] || s));
  }

  /* Kanal + Rückfall-Abfrage. h.nachricht(ev, p) */
  function verbinden(h, anwesend) {
    var abfrage = null, seq = 0;
    function nachricht(ev, p) { if (p && p.seq) seq = Math.max(seq, p.seq); h.nachricht(ev, p); }
    function pollen() {
      WEG.oeffentlich(SITZ.code).then(function (o) {
        if (o && !o.is_open && SITZ.rolle !== 'lehrer') return angemeldet(SITZ.code).then(function (stand) { return stand || false; });
        return o;
      }).then(function (o) {
        if (o === false) return;   // gesperrt und nicht angemeldet: Stand unverändert lassen
        if (!o) { nachricht('beendet', {}); return; }
        if (h.gruppen && 'gruppen' in o) h.gruppen(o.gruppen);
        if (h.steuerung && 'steuerung' in o) h.steuerung(o.steuerung, o.jetzt);
        if (!gleich(o.rechte, h.rechte && h.rechte()) || o.fenster_mitsenden !== (h.mitsenden && h.mitsenden()) || (h.ui && !gleich(uiNorm(o.schueler_ui), h.ui())))
          nachricht('rechte', { rechte: o.rechte, fenster_mitsenden: o.fenster_mitsenden, schueler_ui: o.schueler_ui });
        if (o.seq > seq) nachricht('state', { state: o.state, seq: o.seq });
      }).catch(function () {});
    }
    var abo = WEG.abonnieren(SITZ.kanal, {
      nachricht: nachricht,
      anzahl: function (n) { S.anzahl = n; if (h.anzahl) h.anzahl(n); },
      status: function (s) {
        statusSetzen(s);
        if (s === 'live') { if (abfrage) { clearInterval(abfrage); abfrage = null; pollen(); } }
        else if (s === 'abfrage' && !abfrage) { abfrage = setInterval(pollen, 3000); pollen(); }
      }
    }, anwesend);
    statusSetzen('verbinde');
    // keine Verbindung nach 8 s: Abfrage starten (Verbindung wird weiter versucht)
    setTimeout(function () { if (S.status !== 'live' && !abfrage) { statusSetzen('abfrage'); abfrage = setInterval(pollen, 3000); pollen(); } }, 8000);
    return abo;
  }

  /* ---------- Lehrkraft ---------- */
  function lehrerStarten() {
    var CGL = window.ChronoGlobe, o = SITZ.oeff;
    var L = { rechte: Object.assign({}, RECHTE_STANDARD, o.rechte || {}), mitsenden: o.fenster_mitsenden !== false, offen: o.is_open !== false };
    // Schüleransicht: gespeicherter Stand, sonst Voreinstellung des Tafelbilds (tafelbild.json → schueler_ui), sonst Standard
    var tbUi = window.CG && CG.tafelbild && CG.tafelbild.schueler_ui;
    L.ui = uiNorm(o.schueler_ui || tbUi);
    S.lehrer = L;
    function kopie() { return { rechte: Object.assign({}, L.rechte), mitsenden: L.mitsenden, ui: Object.assign({}, L.ui) }; }
    L.bestaetigt = kopie();   // zuletzt gespeicherter Stand: dorthin zurück, wenn das Speichern scheitert
    S.rechteSenden = function (schuelerUiAendern) {
      var spracheGewollt = L.rechte.sprache;
      return rechteSpeichern(SITZ.code, SITZ.token, L.rechte, L.mitsenden, schuelerUiAendern ? L.ui : undefined).then(function (r) {
        L.rechte.sprache = r.ohneSprache ? 'lehrer' : L.rechte.sprache;   // gespeichert ist nur, was die Datenbank kennt
        if (r.ohneSprache && spracheGewollt === 'selbst') lehrerWarnung(L, 'sprache', 'Die Freigabe „Sprache“ ist nicht angekommen: Die Datenbank dieser Installation kennt sie noch nicht. ' + DB_HINWEIS + ' Bis dahin sehen alle deine Sprache.');
        else if (!r.ohneSprache) lehrerWarnung(L, 'sprache', null);
        lehrerWarnung(L, 'speichern', null);
        L.bestaetigt = kopie(); lehrerKontrollen(L);
      }, function (e) {
        console.warn('Rechte nicht gespeichert:', e);
        var b = L.bestaetigt; L.rechte = Object.assign({}, b.rechte); L.mitsenden = b.mitsenden; L.ui = Object.assign({}, b.ui);
        lehrerKontrollen(L);
        lehrerWarnung(L, 'speichern', dbZuAlt(e)
          ? 'Die Schüleransicht wurde nicht übertragen: Die Datenbank dieser Installation ist älter als die App. ' + DB_HINWEIS
          : 'Die Änderung wurde nicht übertragen (Verbindung unterbrochen?). Bitte noch einmal versuchen.');
      });
    };
    if (!o.schueler_ui && tbUi) S.rechteSenden(true);
    // Fortsetzen nach Reload: gespeicherten Lehrerzustand übernehmen
    if (o.state && o.state.v) CGL.applyState(o.state, { quelle: 'tafelbild' });
    lehrerMenu(L);
    // Export und Import der Vorbereitung (js/gruppen.js): Schülerrechte und Schüleransicht lesen und setzen
    var sitzung = {
      lesen: function () { return { rechte: Object.assign({}, L.rechte), ui: Object.assign({}, L.ui), mitsenden: L.mitsenden }; },
      laden: function (r, ui, mit) {
        Object.keys(RECHTE_STANDARD).forEach(function (k) { if (r && (r[k] === 'lehrer' || r[k] === 'selbst')) L.rechte[k] = r[k]; });
        if (ui) L.ui = uiNorm(ui);
        L.mitsenden = mit !== false; lehrerKontrollen(L);
        return S.rechteSenden(!!ui);
      }
    };
    if (window.CGGruppen) L.gruppen = CGGruppen.lehrer({ code: SITZ.code, token: SITZ.token, rpc: WEG.rpc, start: o, sitzung: sitzung,
      geraete: function () { return S.anzahl; }, ort: document.getElementById('cgGruppenOrt'), warnung: function (t) { lehrerWarnung(L, 'gruppen', t); } });
    if (CGL.stift) CGL.stift();   // Leuchtstift: nur in der Lehreransicht
    // Sendetakt nach Geräteanzahl (js/synctakt.js): Zustandswechsel voll, reine Kamerabewegungen halb,
    // bei „Globus: selbst bedienen“ gar nicht. „Fokus“ und „Alle zurück“ (senden mit modus) gehen immer sofort raus.
    if ((window.APP_CONFIG || {}).REALTIME_GRENZE) TAKT.grenzeSetzen(window.APP_CONFIG.REALTIME_GRENZE);   // js/config.js ist jetzt geladen
    var letzt = 0, timer = null, faellig = 0, gesendet = '', gesendetOhneKamera = '', laufend = Promise.resolve();
    function zustand() {
      var st = CGL.getState();
      if (st.fenster && st.fenster.modal === 'lehrer') st.fenster.modal = null;   // Lehrerhinweise nie mitsenden
      if (!L.mitsenden) delete st.fenster;
      st.kamera.ref = CGL.homeAlt();   // Bezug für Geräte mit anderem Bildformat (Handy, Tablet)
      return st;
    }
    function senden(modus, st) {
      st = st || zustand();
      var j = JSON.stringify(st);
      if (!modus && j === gesendet) return;
      gesendet = j; gesendetOhneKamera = TAKT.ohneKamera(st); letzt = Date.now();
      // Sendezeitpunkt erst nach dem Vergleich anhängen (sonst wäre jeder Zustand „neu“): Schülergeräte spielen die
      // Kamera damit gleichmäßig ab, auch wenn Nachrichten unregelmäßig ankommen (kameraStrom in js/app.js)
      if (st.kamera) st.kamera.zeit = letzt;
      laufend = laufend.then(function () { return WEG.senden(SITZ.code, SITZ.token, st, modus || 'state'); })
        .catch(function (e) { console.error(e); statusSetzen('abfrage', 'Senden fehlgeschlagen: ' + (e.message || e)); });
    }
    function planen() {
      var st = zustand(), a = TAKT.art(JSON.stringify(st), TAKT.ohneKamera(st), gesendet, gesendetOhneKamera, L.rechte.globus === 'selbst');
      if (a === 'nichts' || a === 'ruhe') return;
      var abstand = TAKT.abstand(a, rate(), S.anzahl), j = Date.now();
      if (j - letzt >= abstand) { if (timer) { clearTimeout(timer); timer = null; } senden(null, st); return; }
      // Zustandswechsel warten nicht auf einen längeren Kamera-Timer
      if (!timer || letzt + abstand < faellig) {
        if (timer) clearTimeout(timer);
        faellig = letzt + abstand;
        timer = setTimeout(function () { timer = null; planen(); }, faellig - j);
      }
    }
    S.senden = senden;
    S.takt = function () { var r = TAKT.rate(rate(), S.anzahl); return { rate: r, kamera: TAKT.kameraRate(r), last: TAKT.last(r, S.anzahl) }; };
    CGL.abonnieren(function (q) { if (q !== 'tafelbild') planen(); });
    setInterval(planen, 250);   // Kamerabewegungen (Ziehen, Zoomen, Flüge) melden sich nicht von selbst; planen() drosselt
    senden('zurueck');                   // Nachzügler und Reload: aktueller Stand sofort
    verbinden({ nachricht: function () {}, anzahl: function (n) {
      var a = document.querySelector('#cgAnzahl'); if (!a) return;
      var t = S.takt();
      a.textContent = n === 1 ? '1 Gerät verbunden' : n + ' Geräte verbunden';
      a.title = 'Sendetakt: ' + t.rate.toFixed(1).replace('.', ',') + ' Updates/s, Kamera ' + t.kamera.toFixed(1).replace('.', ',') +
        '/s (höchstens ' + Math.round(t.last) + ' von ' + TAKT.grenze() + ' Nachrichten/s)';
    } }, false);
  }

  /* Schalter im Lehrermenü auf den Stand von L bringen (nach einem gescheiterten Speichern) */
  function lehrerKontrollen(L) {
    document.querySelectorAll('.cg-lehrer .cg-seg button[data-recht]').forEach(function (b) {
      var an = L.rechte[b.dataset.recht] === b.dataset.wert; b.classList.toggle('on', an); b.setAttribute('aria-pressed', an);
    });
    var f = document.getElementById('cgFenster'); if (f) f.checked = L.mitsenden;
    document.querySelectorAll('.cg-lehrer input[data-ui]').forEach(function (c) { c.checked = !!L.ui[c.dataset.ui]; });
  }
  /* Sichtbare Hinweise im Lehrermenü, je Art einer (text null = diese Art ausblenden). Vor dem Aufbau des Menüs
     gemerkt und danach gezeigt. */
  function lehrerWarnung(L, art, text) {
    L.warnungen = L.warnungen || {};
    if (text) L.warnungen[art] = text; else delete L.warnungen[art];
    L.warnung = Object.keys(L.warnungen).map(function (k) { return L.warnungen[k]; }).join('\n\n');
    var w = document.querySelector('.cg-lehrer .cg-warnung'); if (!w) return;
    w.hidden = !L.warnung; w.textContent = L.warnung;
  }
  function lehrerMenu(L) {
    var CGL = window.ChronoGlobe, tb = (window.CG && CG.tafelbild) || {};
    var sec = el('section', 'cg-lehrer'); sec.setAttribute('aria-label', 'Lehrermenü');
    sec.appendChild(el('h2', null, 'Live-Session'));
    var kopf = el('div', 'cg-kopf');
    kopf.appendChild(el('div', 'cg-code', SITZ.code));
    var anz = el('div', 'cg-anzahl', '0 Geräte verbunden'); anz.id = 'cgAnzahl'; kopf.appendChild(anz);
    sec.appendChild(kopf);
    function knopf(text, fn, cls) { var b = el('button', 'small' + (cls ? ' ' + cls : ''), text); b.type = 'button'; b.addEventListener('click', fn); return b; }
    var r1 = el('div', 'row');
    r1.appendChild(knopf('Link kopieren', function () {
      var t = S.schuelerLink(SITZ.code);
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { this.textContent = 'Kopiert ✓'; }.bind(this), function () { window.prompt('Link für Schüler:innen', t); });
    }));
    r1.appendChild(knopf('QR-Code', function () { qrFenster(); }));
    sec.appendChild(r1);
    var r2 = el('div', 'row'), bOffen = knopf(L.offen ? 'Session sperren' : 'Session öffnen', function () {
      var neu = !L.offen;
      WEG.offenSetzen(SITZ.code, SITZ.token, neu).then(function () { L.offen = neu; bOffen.textContent = neu ? 'Session sperren' : 'Session öffnen'; bOffen.classList.toggle('on', !neu); });
    });
    bOffen.title = 'Gesperrt: Niemand kann neu beitreten; wer schon dabei ist, bleibt verbunden.';
    r2.appendChild(bOffen);
    function beenden() {
      if (!window.confirm('Session ' + SITZ.code + ' beenden? Sie wird sofort gelöscht; alle Geräte werden getrennt.')) return false;
      return WEG.beenden(SITZ.code, SITZ.token).then(function () { S.vergessen(SITZ.code); if (window.CGGruppen) CGGruppen.schluesselVergessen(SITZ.code); location.href = 'index.html'; });
    }
    r2.appendChild(knopf('Session beenden', beenden, 'warn'));
    sec.appendChild(r2);
    var ablaufOrt = el('div'); ablaufOrt.id = 'cgAblaufOrt'; sec.appendChild(ablaufOrt);   // Knopf „Stundenablauf“ (js/ablauf.js)
    var gruppenOrt = el('div', 'cg-gr-menue'); gruppenOrt.id = 'cgGruppenOrt'; sec.appendChild(gruppenOrt);

    sec.appendChild(el('h3', 'cg-h3', 'Fokus für alle'));
    var fr = el('div', 'row cg-wrap');
    (tb.fokuspunkte || []).forEach(function (f) {
      fr.appendChild(knopf(f.name, function () {
        var t = Object.assign({}, f.filter || {}); t.kamera = { lat: f.lat, lng: f.lng, alt: f.alt === 'standard' || f.alt == null ? CGL.homeAlt() : f.alt };
        if (f.jahr != null) t.jahr = f.jahr;
        fokusFuerAlle(t);
      }));
    });
    function fokusFuerAlle(t) {
      CGL.setState(t, { dauer: 1400 });
      ankerHinweis(L);
      setTimeout(function () { S.senden('fokus'); }, 1450);
    }
    // Handgriffe für den Stundenablauf (js/ablauf.js): dieselben Funktionen wie die Knöpfe im Lehrermenü
    S.moderation = {
      qr: function () { qrFenster(); return true; }, beenden: beenden, fokus: fokusFuerAlle,
      rechte: function (werte) {
        Object.keys(werte).forEach(function (k) { if (k in RECHTE_STANDARD) L.rechte[k] = werte[k] === 'selbst' ? 'selbst' : 'lehrer'; });
        var soll = Object.assign({}, L.rechte); lehrerKontrollen(L);
        return S.rechteSenden().then(function () { return gleich(L.rechte, soll); });
      },
      zurueckholen: function () { return S.alleEntziehen(); },
      gruppen: function () { if (!L.gruppen) throw new Error('Die Gruppenphase ist nicht verfügbar.'); return L.gruppen.steuern; }
    };
    fr.appendChild(knopf('Aktuelle Ansicht für alle', function () { S.senden('fokus'); ankerHinweis(L); }, 'prim'));
    sec.appendChild(fr);
    sec.appendChild(knopf('Alle zurück zu meiner Ansicht', function () { S.senden('zurueck'); ankerHinweis(L); }, 'voll'));

    // Sprache für alle: gilt sofort auf allen Geräten (auch bei „selbst wählen“ setzt ein Wechsel alle zurück)
    if (window.CGSprache) {
      sec.appendChild(el('h3', 'cg-h3', 'Sprache für alle'));
      var sz = el('div', 'cg-sprache'); sz.appendChild(CGSprache.waehler('cg-sprachwahl-lehrer'));
      sz.appendChild(el('span', 'hint', 'Wechsel gilt sofort für alle Geräte.')); sec.appendChild(sz);
    }
    sec.appendChild(el('h3', 'cg-h3', 'Schülerrechte'));
    var warn = el('p', 'cg-warnung'); warn.setAttribute('role', 'alert'); warn.hidden = !L.warnung; warn.textContent = L.warnung || '';
    sec.appendChild(warn);
    var tab = el('div', 'cg-rechte');
    Object.keys(RECHTE_TXT).forEach(function (k) {
      var z = el('div', 'cg-recht'); z.appendChild(el('span', 'cg-rname', RECHTE_TXT[k]));
      var seg = el('div', 'seg cg-seg');
      (RECHTE_WERTE[k] || [['lehrer', 'Lehreransicht'], ['selbst', 'selbst bedienen']]).forEach(function (w) {
        var b = el('button', L.rechte[k] === w[0] ? 'on' : '', w[1]); b.type = 'button'; b.dataset.recht = k; b.dataset.wert = w[0];
        b.setAttribute('aria-pressed', L.rechte[k] === w[0]);
        b.addEventListener('click', function () {
          L.rechte[k] = w[0];
          seg.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
          S.rechteSenden();
        });
        seg.appendChild(b);
      });
      z.appendChild(seg); tab.appendChild(z);
    });
    sec.appendChild(tab);
    var lab = el('label', 'cg-check'), cb = el('input'); cb.type = 'checkbox'; cb.checked = L.mitsenden; cb.id = 'cgFenster';
    cb.addEventListener('change', function () { L.mitsenden = cb.checked; S.rechteSenden(); S.senden(); });
    lab.appendChild(cb); lab.appendChild(document.createTextNode(' Geöffnete Fenster mitsenden')); sec.appendChild(lab);

    // Schüleransicht anpassen: welche Bedienelemente die Schüler:innen sehen. Freigeschaltete Filter wirken nur lokal.
    var ui = el('details', 'cg-ui'); ui.id = 'cgUi';
    var us = el('summary'); us.appendChild(el('span', 'cg-h3', 'Schüleransicht anpassen')); ui.appendChild(us);
    ui.appendChild(el('p', 'hint', 'Was die Schüler:innen auf ihren Geräten sehen. Freigeschaltete Filter wirken nur auf dem eigenen Gerät; deine Filter gelten weiter für alle.'));
    Object.keys(UI_TXT).forEach(function (k) {
      if (k === 'infokarten' && document.documentElement.classList.contains('ohne-infoband')) return;   // Tafelbild ohne Infoband
      var l = el('label', 'cg-check'), c = el('input'); c.type = 'checkbox'; c.checked = !!L.ui[k]; c.dataset.ui = k;
      c.addEventListener('change', function () { L.ui[k] = c.checked; S.rechteSenden(true); });
      l.appendChild(c); l.appendChild(document.createTextNode(' ' + UI_TXT[k])); ui.appendChild(l);
    });
    var std = el('button', 'small', 'Standard (kein Menü)'); std.type = 'button';
    std.addEventListener('click', function () {
      L.ui = uiNorm(null); ui.querySelectorAll('input[data-ui]').forEach(function (c) { c.checked = !!L.ui[c.dataset.ui]; }); S.rechteSenden(true);
    });
    ui.appendChild(std);
    sec.appendChild(ui);
    var pb = document.querySelector('#panelBody'); pb.insertBefore(sec, pb.firstChild);
    notKnoepfe(L);
  }
  var ANKER_TXT = 'Der Globus der Schüler:innen ist verankert und bewegt sich nicht mit. Hebe zuerst die Verankerung auf (Lehrermenü → Gruppenphase).';
  function ankerHinweis(L) {
    if (!L.gruppen || !L.gruppen.verankert()) return false;
    var t = document.getElementById('toast');
    if (t) { t.textContent = ANKER_TXT; t.classList.add('show'); clearTimeout(ankerHinweis.t); ankerHinweis.t = setTimeout(function () { t.classList.remove('show'); }, 6000); }
    return true;
  }
  /* Kopfzeile der Lehrkraft: immer sichtbar, auch bei eingeklapptem Menü (und auf dem Handy) */
  function notKnoepfe(L) {
    var ort = document.querySelector('.top-btns'); if (!ort) return;
    function knopf(cls, lang, kurz, titel, fn) {
      var b = el('button', 'ghost ' + cls); b.type = 'button'; b.title = titel; b.setAttribute('aria-label', lang);
      b.appendChild(el('span', 'cg-lang', lang)); b.appendChild(el('span', 'cg-kurz', kurz));
      b.addEventListener('click', function () { fn(b); });
      return b;
    }
    var stopp = knopf('cg-stopp', 'Alle Rechte entziehen', 'Stopp', 'Sofort alle Schülerrechte und freigegebenen Menüs entziehen; alle sehen wieder deine Ansicht.', function (b) { alleEntziehen(b); });
    var zumir = knopf('cg-zumir', 'Alle zu mir', 'Zu mir', 'Alle Geräte sofort zu deiner Ansicht holen (Karte, Jahr, Fenster). Die Rechte bleiben.', function () { S.senden('zurueck'); if (!ankerHinweis(L)) meldung('Alle sehen jetzt deine Ansicht.'); });
    ort.insertBefore(zumir, ort.firstChild); ort.insertBefore(stopp, zumir);
    function meldung(text) {
      var t = document.getElementById('toast'); if (!t) return;
      t.textContent = text; t.classList.add('show');
      clearTimeout(meldung.t); meldung.t = setTimeout(function () { t.classList.remove('show'); }, 4000);
    }
    /* Erst die Rechte, dann die Schüleransicht getrennt: Ältere Datenbanken kennen p_schueler_ui nicht, die Rechte
       kommen so trotzdem an. Zuletzt „zurueck“, wenn die Rechte gespeichert sind. Spuren und Infokarten sind
       Anzeige-Einstellungen und bleiben. */
    // Stundenablauf: zusätzlich die Verankerung der Gruppen lösen, sonst folgt der Globus der Lehrkraft nicht
    S.alleEntziehen = function () {
      return (L.gruppen && L.gruppen.verankert() ? L.gruppen.steuern.verankern(false) : Promise.resolve(true))
        .then(function (ok) { return ok ? alleEntziehen(stopp) : false; });
    };
    function alleEntziehen(b) {
      b.disabled = true;
      if (L.gruppen) L.gruppen.rechteEntzogen();
      L.rechte = Object.assign({}, RECHTE_STANDARD); lehrerKontrollen(L);
      return S.rechteSenden().then(function () {
        if (!(L.ui.reiche || L.ui.ebenen || L.ui.suche)) return;
        L.ui.reiche = L.ui.ebenen = L.ui.suche = false; lehrerKontrollen(L);
        return S.rechteSenden(true);
      }).then(function () {
        S.senden('zurueck'); b.disabled = false;
        var ok = gleich(L.rechte, Object.assign({}, L.rechte, RECHTE_STANDARD)) && !(L.ui.reiche || L.ui.ebenen || L.ui.suche);
        meldung(ok ? 'Alle Rechte entzogen. Alle sehen deine Ansicht.' : 'Nicht alles wurde übertragen. Bitte das Lehrermenü prüfen.');
        return ok;
      });
    }
  }
  function qrFenster() {
    var o = el('div', 'cg-sperre'), b = el('div', 'cg-sperre-box cg-qr-box');
    b.appendChild(el('h2', null, 'Beitreten: ' + SITZ.code));
    var q = el('div', 'cg-qr'); b.appendChild(q);
    var l = el('p', 'cg-link', S.schuelerLink(SITZ.code)); b.appendChild(l);
    var x = el('button', 'cg-knopf prim', 'Schließen'); x.type = 'button'; x.addEventListener('click', function () { o.remove(); });
    b.appendChild(x); o.appendChild(b); document.body.appendChild(o);
    o.addEventListener('click', function (e) { if (e.target === o) o.remove(); });
    S.qr(q, S.schuelerLink(SITZ.code));
  }

  /* ---------- Schüler:innen ---------- */
  function schuelerStarten() {
    var CGL = window.ChronoGlobe, o = SITZ.oeff, g = CGL.globe;
    var R = Object.assign({}, RECHTE_STANDARD, o.rechte || {}), mitsenden = o.fenster_mitsenden !== false, UI = uiNorm(o.schueler_ui);
    var RS = R, UIS = UI;   // Stand der Session; R und UI enthalten zusätzlich die Freigaben der eigenen Gruppe
    var T = null, abw = { zeit: false, globus: false, fenster: false, filter: false }, wendet = 0, eigeneSprache = false;
    // Gruppenphase: eigenes Reich, Verankerung (js/gruppen.js)
    var UN = null;   // Pause, Uhr, Nachrichten, Lernstand (js/unterricht.js)
    var GR = window.CGGruppen ? CGGruppen.schueler({ code: SITZ.code, lokal: LOKAL, rpc: WEG.rpc, start: o, geaendert: gruppeGeaendert,
      steuerung: function (st, jetzt) { if (UN) UN.uebernehmen(st, jetzt); } }) : null;
    if (window.CGUnterricht) UN = CGUnterricht.schueler({ code: SITZ.code, lokal: LOKAL, rpc: WEG.rpc, start: o,
      gruppe: function () { return GR ? GR.gruppe() : null; }, geheim: function () { return CGGruppen.geheim(SITZ.code, LOKAL); } });
    function anker() { return GR && GR.anker(); }
    // Ebenen, die die Lehrkraft für die Arbeitsphase festgelegt hat; solange verankert, gelten sie statt ihrer eigenen
    function gruppenEbenen() { return GR && anker() ? GR.ebenen() : null; }
    function gruppeGeaendert(grund) {
      if (UN) UN.gruppeGeaendert();
      var e = GR.eintrag();
      CGL.gruppenFokus(e);
      if (grund === 'reich' && e) { abw.globus = false; abw.zeit = false; }
      rechteAnwenden();
      if (grund === 'reich' && e) zumReich(e);
      else if (!anker() && T) anwenden(T, null, true);
    }
    function zumReich(e) {
      var t = Object.assign({}, GR.ebenen() || {}, { jahr: e.jahr, reiche: {}, drehen: false }), k = e.kamera;
      t.reiche[e.reich] = true;
      if (GR.niveau()) t.niveau = GR.niveau();
      if (k) t.kamera = { lat: k.lat, lng: k.lng, alt: Math.max(0.15, Math.min(6, (k.alt || 1.2) * CGL.homeAlt() / (k.ref || 2.7))) };
      wendet++;
      try { CGL.applyState(t, { quelle: 'lehrer', dauer: 1800 }); } finally { wendet--; }
    }
    // Filter, die Schüler:innen mit freigeschalteter Schüleransicht selbst stellen dürfen (Schlüssel aus getState)
    var FILTER = { reiche: 'reiche', globus: 'ebenen', handel: 'ebenen', strassen: 'ebenen', zh: 'ebenen', weltbild: 'ebenen', netze: 'ebenen', themen: 'ebenen', kolonien: 'ebenen' };
    // Recht „Routen, Orte …: selbst“: diese Schalter (und beim Globus nur „Orte“) gehören dann auch den Schüler:innen
    var ROUTEN_FILTER = { handel: 1, strassen: 1, zh: 1, netze: 1, themen: 1 };
    function eigenerFilter(k, s) { return !!UI[FILTER[k]] || (R.routen === 'selbst' && (k === 'globus' ? s === 'orte' : !!ROUTEN_FILTER[k])); }
    function filterAbweichung() {
      if (!T) return false;
      var st = CGL.getState();
      return Object.keys(FILTER).some(function (k) { return T[k] && st[k] && typeof T[k] === 'object' && Object.keys(T[k]).some(function (s) { return eigenerFilter(k, s) && !gleich(st[k][s], T[k][s]); }); });
    }
    var takt = 1000 / rate(), zuletzt = 0;   // gemessener Abstand der Updates → Gleitdauer der Kamera
    S.schueler = { rechte: function () { return R; }, abweichung: function () { return abw; }, ui: function () { return UI; } };
    var badge = statusBadge(), zur = el('button', 'cg-zurueck', 'Zur Lehreransicht zurück'); zur.type = 'button'; zur.hidden = true;
    badge.appendChild(zur);
    zur.addEventListener('click', function () { abw = { zeit: false, globus: false, fenster: false, filter: false }; hinweis(); if (T) anwenden(T, null, true); });
    function hinweis() { zur.hidden = !(abw.zeit || abw.globus || abw.fenster || abw.filter); }

    /* Neu freigegeben? Kurzer Hinweis (in der gewählten Sprache) und das Bedienelement einige Sekunden hervorheben,
       damit Schüler:innen merken, dass sie jetzt selbst etwas einstellen dürfen. Entzug bleibt still. */
    function freigabeMelden(altR, altUI) {
      var tx = function (k, de) { return window.CGSprache ? CGSprache.t(k, de) : de; }, neu = [], ziele = [];
      function neuFrei(an, alt, k, de, sel) { if (an && !alt) { neu.push(tx(k, de)); if (sel) ziele.push(sel); } }
      neuFrei(R.sprache === 'selbst', altR.sprache === 'selbst', 'ui.freiSprache', 'Sprache selbst wählen (oben rechts)', '#sprachOrt select');
      neuFrei(UI.suche, altUI.suche, 'ui.freiSuche', 'Suche (oben)', '#suche');
      neuFrei(UI.reiche, altUI.reiche, 'ui.freiReiche', 'Reiche-Liste im Menü', '#panel');
      neuFrei(UI.ebenen, altUI.ebenen, 'ui.freiEbenen', 'Ebenen im Menü', '#panel');
      neuFrei(R.routen === 'selbst', altR.routen === 'selbst', 'ui.freiRouten', 'Routen, Orte und Texte (Menü ☰)', '#btnBurger');
      neuFrei(R.zeit === 'selbst', altR.zeit === 'selbst', 'ui.freiZeit', 'Zeitleiste selbst bedienen', '#year');
      neuFrei(R.globus === 'selbst', altR.globus === 'selbst', 'ui.freiGlobus', 'Globus selbst drehen und zoomen', null);
      if (!neu.length) return;
      var t = document.getElementById('toast');
      if (t) {
        // kommen Freigaben kurz nacheinander (je Klick ein Ereignis), alle zusammen zeigen
        var liste = freigabeMelden.liste = (freigabeMelden.liste || []).concat(neu.filter(function (x) { return (freigabeMelden.liste || []).indexOf(x) < 0; }));
        t.textContent = tx('ui.freigegeben', 'Freigegeben') + ': ' + liste.join(' · '); t.classList.add('show');
        clearTimeout(freigabeMelden.t);
        freigabeMelden.t = setTimeout(function () { t.classList.remove('show'); freigabeMelden.liste = []; }, 7000);
      }
      ziele.forEach(function (sel) {
        var e = document.querySelector(sel); if (!e) return;
        e.classList.remove('cg-neu'); void e.offsetWidth; e.classList.add('cg-neu');
        setTimeout(function () { e.classList.remove('cg-neu'); }, 3800);
      });
    }
    function rechteAnwenden() {
      R = Object.assign({}, RS); UI = Object.assign({}, UIS);
      (GR ? GR.frei() : []).forEach(function (k) {
        if (k.indexOf('ui:') === 0) { if (k.slice(3) in UI) UI[k.slice(3)] = true; } else if (k in R) R[k] = 'selbst';
      });
      // „ui:…“ fragt die Schüleransicht ab (z. B. ob die Suche Reiche einblenden darf), sonst die vier Schülerrechte
      // Verankert: drehen und zoomen ja, Sprünge (Suche, Kamera aus dem Menü) nein
      CGL.setzeRechte(function (k) { return k.indexOf('ui:') === 0 ? !!UI[k.slice(3)] : R[k] === 'selbst' && !(k === 'globus' && anker()); });
      g.controls().enabled = R.globus === 'selbst' || !!anker();
      var h = document.documentElement;
      h.classList.toggle('cg-verankert', !!anker());
      h.classList.toggle('cg-zeit-aus', R.zeit !== 'selbst');
      h.classList.toggle('cg-globus-aus', R.globus !== 'selbst' && !anker());
      h.classList.toggle('cg-ui-reiche', UI.reiche); h.classList.toggle('cg-ui-ebenen', UI.ebenen); h.classList.toggle('cg-ui-suche', UI.suche);
      h.classList.toggle('cg-frei-routen', R.routen === 'selbst');
      h.classList.toggle('cg-menue', UI.reiche || UI.ebenen || R.routen === 'selbst');   // Menü-Knopf ☰ zeigen
      h.classList.toggle('cg-ui-ohne-spuren', !UI.spuren); h.classList.toggle('cg-ui-ohne-infokarten', !UI.infokarten);
      h.classList.toggle('cg-sprache-aus', R.sprache !== 'selbst');
      if (R.sprache !== 'selbst') eigeneSprache = false;
      if (!UI.reiche && !UI.ebenen && R.routen !== 'selbst') abw.filter = false;
      ['zeit', 'globus'].forEach(function (k) { if (R[k] !== 'selbst') abw[k] = false; });
      if (R.reiche !== 'selbst' && R.routen !== 'selbst') abw.fenster = false;
      hinweis();
      if (T) anwenden(T, null, false);
    }
    function anwenden(st, alt, alles) {
      if (!st || !st.v) return;
      var t = {};
      ['ansicht', 'reiche', 'globus', 'handel', 'strassen', 'zh', 'netze', 'themen', 'kolonien', 'niveau', 'zeichnung', 'weltbild'].forEach(function (k) {
        if (!(k in st)) return;
        if (alles || !FILTER[k] || !st[k] || typeof st[k] !== 'object') { t[k] = st[k]; return; }
        // freigeschalteter Filter: eigene Einstellung behalten, solange die Lehrkraft diesen Wert nicht neu setzt
        var vorher = (alt || st)[k] || {}, jetzt = CGL.getState()[k] || {}, teil = {};
        Object.keys(st[k]).forEach(function (s) {
          var eigen = !gleich(jetzt[s], vorher[s]), lehrerNeu = !gleich(vorher[s], st[k][s]);
          if (!eigenerFilter(k, s) || !eigen || lehrerNeu) teil[s] = st[k][s];
        });
        t[k] = teil;
      });
      if (alles || R.zeit !== 'selbst' || !abw.zeit) t.jahr = st.jahr;
      // Sprache: folgt der Lehrkraft, außer eigene Wahl ist erlaubt und die Lehrkraft hat ihre Sprache nicht gewechselt
      if (st.sprache) {
        var spNeu = !alt || alt.sprache !== st.sprache;
        if (R.sprache !== 'selbst' || !eigeneSprache || spNeu) { t.sprache = st.sprache; if (spNeu && alt) eigeneSprache = false; }
      }
      if (alles || R.globus !== 'selbst' || !abw.globus) {
        // gleicher Bildausschnitt auf anderem Format: Abstand im Verhältnis der Standardabstände umrechnen
        var k = st.kamera || {}, f = k.ref ? CGL.homeAlt() / k.ref : 1;
        t.kamera = { lat: k.lat, lng: k.lng, alt: Math.max(0.15, Math.min(6, (k.alt || CGL.homeAlt()) * f)), zeit: k.zeit }; t.drehen = false;
      }
      if (st.fenster && (mitsenden || alles)) {
        var jetzt = CGL.getState().fenster, af = (alt && alt.fenster) || {}, f = {};
        [['rolle', 'reiche'], ['info', 'routen'], ['waren', 'routen'], ['modal', null], ['weltkarte', 'routen']].forEach(function (x) {
          var slot = x[0], recht = x[1], soll = st.fenster[slot] || null;
          if (slot === 'modal' && soll === 'lehrer') soll = null;
          var folgen = alles || (recht && R[recht] !== 'selbst') || !gleich(af[slot], st.fenster[slot]);
          f[slot] = folgen ? soll : jetzt[slot];
        });
        t.fenster = f;
      }
      var eigenes = GR && GR.eintrag();
      if (eigenes) { t.reiche = Object.assign({}, t.reiche || {}); t.reiche[eigenes.reich] = true; }
      if (GR && GR.niveau()) t.niveau = GR.niveau();
      if (anker()) {
        delete t.kamera; delete t.drehen;
        if (alles || R.zeit !== 'selbst' || !abw.zeit) t.jahr = anker().jahr;
        var eb = gruppenEbenen();
        if (eb) Object.keys(eb).forEach(function (k) { if (k !== 'reiche') t[k] = eb[k]; });
      }
      wendet++;
      // laufende Updates: Kamera gleitend abspielen (strom); „Alle zurück“ und Rechtewechsel: gezielter Flug
      try { CGL.applyState(t, alles ? { quelle: 'lehrer', dauer: 900 } : { quelle: 'lehrer', dauer: TAKT.gleitdauer(takt), strom: true, takt: takt }); } finally { wendet--; }
      var fa = filterAbweichung(); if (fa !== abw.filter) { abw.filter = fa; hinweis(); }
    }
    function nachricht(ev, p) {
      if (ev === 'state' || ev === 'fokus' || ev === 'zurueck') {
        if (!p.state) return;
        var alt = T, j = Date.now(); T = p.state;
        if (ev === 'state') { if (zuletzt) takt = TAKT.glaetten(takt, j - zuletzt); zuletzt = j; }
        if (ev === 'zurueck') { abw = { zeit: false, globus: false, fenster: false, filter: false }; hinweis(); anwenden(T, alt, true); }
        else if (ev === 'fokus') { abw.globus = false; hinweis(); anwenden(T, alt, false); }
        else anwenden(T, alt, false);
      } else if (ev === 'rechte') {
        var altR = R, altUI = UI;
        RS = Object.assign({}, RECHTE_STANDARD, p.rechte || {}); mitsenden = p.fenster_mitsenden !== false;
        if ('schueler_ui' in p) UIS = uiNorm(p.schueler_ui);
        rechteAnwenden();
        freigabeMelden(altR, altUI);
      } else if (ev === 'gruppen') {
        if (GR) GR.ereignis(p);
      } else if (ev === 'steuerung') {
        if (UN) UN.ereignis(p);
      } else if (ev === 'beendet') {
        sperre('Session beendet', 'Die Lehrkraft hat die Session beendet. Vielen Dank fürs Mitmachen!');
        if (S.abo) S.abo.stop();
      }
    }
    // eigene Abweichungen erkennen (nur bei „selbst bedienen“)
    CGL.abonnieren(function (q) {
      if (q !== 'lokal' || wendet || !T) return;
      var st = CGL.getState();
      if (R.zeit === 'selbst' && st.jahr !== (anker() ? anker().jahr : T.jahr)) abw.zeit = true;
      if ((R.reiche === 'selbst' || R.routen === 'selbst') && T.fenster && !gleich(st.fenster, Object.assign({}, T.fenster, { modal: T.fenster.modal === 'lehrer' ? null : T.fenster.modal }))) abw.fenster = true;
      abw.filter = filterAbweichung();
      hinweis();
    });
    // eigene Sprachwahl (nur mit Recht „sprache: selbst“, sonst ist die Auswahl ausgeblendet)
    if (window.CGSprache) CGSprache.abonnieren(function (sp, quelle) {
      if (quelle !== 'nutzer' || wendet) return;
      if (R.sprache === 'selbst') eigeneSprache = !T || sp !== T.sprache;
      else if (T && T.sprache) CGSprache.setzen(T.sprache, 'lehrer');
    });
    // Suche auf dem Schülergerät (wenn freigeschaltet) bewegt die eigene Kamera: wie selbst gedreht
    document.addEventListener('chronoglobe:eigeneKamera', function () { if (R.globus === 'selbst' && !anker()) { abw.globus = true; hinweis(); } });
    g.controls().addEventListener('start', function () { if (R.globus === 'selbst' && !anker()) { abw.globus = true; hinweis(); } });
    if (o.state && o.state.v) { T = o.state; }
    rechteAnwenden();
    if (T) anwenden(T, null, true);
    S.abo = verbinden({ nachricht: nachricht, rechte: function () { return RS; }, mitsenden: function () { return mitsenden; }, ui: function () { return UIS; },
      gruppen: function (x) { if (GR) GR.uebernehmen(x); }, steuerung: function (st, j) { if (UN) UN.uebernehmen(st, j); } }, true);
  }
})();
