# Live-Sessions einrichten (Supabase)

Freies Nutzen und Tafelbilder brauchen nichts davon. Supabase ist nur für Live-Sessions nötig. Für ChronoGlobe wird ein **eigenes, neues Supabase-Projekt** verwendet, nicht das der Mindmap.

## 1. Projekt anlegen

1. Auf https://supabase.com ein neues Projekt erstellen, z. B. `chronoglobe`. Der kostenlose Plan reicht für eine Klasse (siehe Abschnitt 6).
2. Ein starkes Datenbankpasswort vergeben und sicher aufbewahren.
3. Warten, bis das Projekt bereit ist.

## 2. Datenbank einrichten

1. Im Dashboard **SQL Editor** öffnen.
2. Den gesamten Inhalt von `sql/schema.sql` einfügen und **Run** ausführen. Das Skript darf mehrfach laufen.
   - **Nach einem Update von ChronoGlobe** das Skript erneut vollständig ausführen. Es ist eine idempotente Migration: Fehlende Spalten und Funktionen werden ergänzt, bestehende Sessions bleiben erhalten.
   - Besonders wichtig für „Schüleransicht anpassen“: Die Migration ergänzt `schueler_ui` und ersetzt die frühere Vier-Parameter-RPC `teacher_update_rechte(p_code, p_token, p_rechte, p_fenster_mitsenden)` durch die aktuelle Fünf-Parameter-Variante mit optionalem `p_schueler_ui`.
   - Nicht nur einzelne `create function`-Blöcke kopieren. Die vollständige Datei räumt die alte Funktionssignatur auf, aktualisiert Snapshots und Rechte-Broadcasts, vergibt die Ausführungsrechte und fordert PostgREST mit `notify pgrst, 'reload schema'` zum Neuladen des Schemas auf.
   - Die vier Kernrechte (Zeit, Globus, Reiche, Routen) bleiben im aktuellen Browser auch mit einer alten Vier-Parameter-RPC bedienbar. Das ist nur eine Übergangskompatibilität; für die konfigurierbare Schüleransicht muss die Migration trotzdem erfolgt sein.
   - Es legt die Tabelle `cg_sessions` an.
   - Es legt die RPCs an: `create_session`, `get_session_public`, `teacher_snapshot`, `teacher_update_state`, `teacher_update_rechte`, `set_session_open`, `delete_session`, `cleanup_old_sessions`.
   - Es legt für die Gruppenphase die Tabelle `cg_teilnehmer`, die Spalten `gruppen`/`gruppen_entwurf` und die RPCs `student_*`, `teacher_gruppen_setzen`, `teacher_teilnehmer`, `teacher_umsetzen`, `teacher_zuweisen` an. Ohne diesen Schritt zeigt das Lehrermenü statt der Gruppenphase einen Hinweis; alles andere läuft weiter.
   - Es legt die Realtime-Richtlinien an.
3. Danach `sql/cron.sql` ausführen. Das richtet die tägliche Löschung von Sessions ein, die älter als 30 Tage sind.

## 3. Realtime auf private Kanäle stellen

Dashboard → **Realtime** → **Settings** → **Allow public access** ausschalten.

Erst dann gelten die Richtlinien aus `sql/schema.sql`:
- Geräte dürfen den Kanal einer Session nur lesen.
- Senden kann nur die Datenbank, auf Anweisung der Lehrkraft per RPC.

## 4. Schlüssel eintragen

1. Dashboard → **Connect** bzw. **Project Settings → API Keys**.
2. Die **Project URL** (`https://xxxx.supabase.co`) und den **Publishable Key** (`sb_publishable_…`) kopieren.
3. In `js/config.js` eintragen:

   ```js
   window.APP_CONFIG = {
     SUPABASE_URL: "https://xxxx.supabase.co",
     SUPABASE_PUBLISHABLE_KEY: "sb_publishable_…",
     SYNC_RATE: 3,
     REALTIME_GRENZE: 100
   };
   ```

**Niemals einen Secret Key (`sb_secret_…`) oder den `service_role`-Key eintragen.** Der Publishable Key darf öffentlich sein, weil die Tabelle gesperrt ist und nur die RPCs erreichbar sind.

## 5. Prüfen

Die automatischen Tests (`tests/test_session.py`) laufen über den lokalen Übertragungsweg und prüfen Supabase nicht. Nach der Einrichtung deshalb einmal von Hand prüfen:

1. `index.html` öffnen. Die Bereiche „Session erstellen“ und „Session beitreten“ zeigen kein „Supabase nicht eingerichtet“ mehr.
2. Eine Session starten und „Als Lehrkraft öffnen“.
3. In einem zweiten Browser bzw. am Handy den QR-Code scannen. Die Statusanzeige oben muss **„live“** zeigen, nicht „Abfrage alle 3 s“.
4. Bei der Lehrkraft zunächst die Zeitleiste ziehen; bei Schüler:innen läuft sie mit, und die Teilnehmerzahl steigt.
5. Danach alle vier Schülerrechte gezielt prüfen. Für jedes Recht erst auf **„selbst bedienen“** schalten, die lokale Aktion am Schülergerät ausführen und danach wieder auf **„Lehreransicht“** schalten:
   - **Zeitriegel:** Schieber, ±10 oder Pfeiltasten ändern nur das Schülerjahr. Nach „Zur Lehreransicht zurück“ folgt es wieder der Lehrkraft.
   - **Globus drehen/zoomen:** Ziehen oder Zoomen verändert nur die Schülerkamera. „Aktuelle Ansicht für alle“ setzt sie trotzdem für alle Geräte.
   - **Reiche anklicken:** Ein Klick auf ein Reich öffnet die Schriftrolle nur auf dem Schülergerät.
   - **Routen, Orte, Gesandtschaften, Schülertexte:** Eine Infokarte bzw. ein Text öffnet sich nur auf dem Schülergerät.
6. Unter **„Schüleransicht anpassen“** mindestens einen Schalter ändern, zum Beispiel „Ebenen-Schalter“ aktivieren und „Infokarten“ deaktivieren. Prüfen, ob die Ansicht am Schülergerät sofort folgt, nach einem Reload erhalten bleibt und ein nachträglich beitretendes Gerät sie ebenfalls bekommt.
7. **Gegenprobe Sicherheit:** In der Browser-Konsole des Schülergeräts versuchen, selbst zu senden. Das darf nichts bewirken:

   ```js
   const ch = db.channel('cg:' + '<kanal-uuid aus get_session_public>', { config: { private: true } });
   ch.subscribe(s => s === 'SUBSCRIBED' && ch.send({ type: 'broadcast', event: 'state', payload: { state: { jahr: 1 } } }));
   ```

8. **Gruppenphase** im Gruppen-Dashboard starten (ohne Eingaben entstehen 6 Gruppen). Zeigt das Dashboard einen roten Hinweis „Die Datenbank hat die Änderung abgelehnt …“, ist `sql/schema.sql` noch nicht in der aktuellen Fassung ausgeführt. Danach Pause, Uhr und eine Nachricht an eine Gruppe prüfen.
9. Session beenden. Die Schüleransicht zeigt „Session beendet“.

### Fehlerbild bei einer unvollständigen Schema-Migration

Die lokalen Tests prüfen nur `?sync=lokal` (mit `&db=alt` auch das Verhalten
einer alten Datenbank); eine veraltete produktive Supabase-RPC entdecken sie
nicht. Das Lehrermenü zeigt in diesem Fall unter „Schülerrechte“ einen roten
Hinweis („… Datenbank dieser Installation ist älter als die App …“) und setzt
den Schalter zurück. Wenn ein Klick im
Lehrermenü keine Freigabe auf dem Schülergerät auslöst, im Netzwerk- oder
Konsolenprotokoll aber ein `PGRST202` mit
`teacher_update_rechte` und `p_schueler_ui` steht, ist die Datenbank noch
auf der alten Funktionssignatur.

Dann:

1. Nicht den Publishable Key ersetzen und keine RLS-Regeln abschwächen.
2. Den **vollständigen** aktuellen Inhalt von `sql/schema.sql` im SQL Editor
   erneut ausführen.
3. Die Live-Prüfung mit einer neuen Lehrer- und Schüleransicht wiederholen.

Eine Antwort `401` oder `42501` bei einem absichtlich falschen
Lehrer-Token bedeutet dagegen lediglich, dass die RPC gefunden und der Zugriff
korrekt abgewiesen wurde. Für einen Funktionsnachweis immer mit einer echten,
anschließend beendeten Test-Session prüfen.

**Rückfall B (Anonymous Sign-ins):**
- Zeigt die Statusanzeige dauerhaft „Abfrage alle 3 s“, darf die Rolle `anon` in diesem Projekt keinen privaten Kanal abonnieren. Die Sessions funktionieren dann trotzdem, nur mit Verzögerung.
- Für Live-Betrieb: Dashboard → **Authentication → Sign In / Providers → Anonymous Sign-ins** einschalten.
  - Jedes Gerät meldet sich dann ohne Name und E-Mail anonym an und abonniert erneut.
  - Die anonymen Einträge räumt der auskommentierte Block in `sql/cron.sql` nach einem Tag auf. Diesen Block dann ausführen.
- Eine Captcha-Pflicht für anonyme Anmeldungen ist sinnvoll (Supabase-Empfehlung gegen Missbrauch).

## 6. Grenzen des kostenlosen Plans

- **Realtime:** 100 Nachrichten pro Sekunde (jede Zustellung zählt einzeln) und 200 gleichzeitige Verbindungen.
  - Der Sendetakt passt sich der Zahl der Geräte an (`docs/ARCHITEKTUR.md`, Abschnitt „Mengen“). Eine Klasse mit 28 Tablets bleibt so bei etwa 60 Nachrichten/s.
  - Ab etwa 60 Geräten reicht der Free-Plan nicht mehr sicher.
  - Mit dem Pro-Plan (500 Nachrichten/s) `REALTIME_GRENZE: 500` und bei Bedarf eine höhere `SYNC_RATE` eintragen.
- **Monatskontingent:** 2 Mio. Realtime-Nachrichten. Eine Doppelstunde mit 28 Geräten braucht grob 30 000–50 000.
- **Pausieren:** Projekte ohne Nutzung werden nach einiger Zeit pausiert. Vor dem Unterricht kurz im Dashboard prüfen.

## 7. Datenschutz

- Gespeichert werden je Session nur:
  - Code und Kanal-ID,
  - Tafelbild-ID,
  - Zustand der Lehreransicht und Schülerrechte,
  - der Hash des Lehrer-Tokens,
  - Zeitstempel.
- Keine Konten, keine IP-Adressen in eigenen Tabellen.
- Ohne Gruppenphase schreiben Schüler-Geräte nichts in die Datenbank. Die Anwesenheit ist eine leere Meldung; die Lehrkraft sieht nur die Zahl.
- **Gruppenphase** (nur wenn die Lehrkraft sie startet): In `cg_teilnehmer` stehen je Gerät ein selbst eingegebener Vorname oder ein Kürzel, die gewählte Gruppe und der Hash eines zufälligen Geräteschlüssels. Die Namen sind Ende-zu-Ende verschlüsselt: In der Datenbank steht nur Chiffrat, der Schlüssel liegt im Browser, in dem die Lehrkraft die Gruppenwahl gestartet hat. Werden dort die Browserdaten gelöscht, sind die Namen nicht mehr lesbar. Zusätzlich steht dort der Lernstand des Geräts (Sekunden je Vignette, Zahl richtiger Quizfragen und Fehlversuche, gelesene Nachrichten). Namen stehen nie in Realtime-Nachrichten; Namen und Lernstand werden beim Beenden der Gruppenphase oder der Session gelöscht. Nachrichten der Lehrkraft an Gruppen stehen in der Session und sind für alle Geräte der Session abrufbar: keine Namen oder Noten hineinschreiben. Nie beendete Sessions werden nach 30 Tagen gelöscht: durch `sql/cron.sql`, und zusätzlich sobald irgendwer eine neue Session erstellt. Im Datenschutzhinweis der Schule erwähnen.
- „Session beenden“ löscht sofort, sonst löscht die Bereinigung nach 30 Tagen.
- Supabase verarbeitet technisch Verbindungsdaten. Die Region des Projekts (z. B. Frankfurt, `eu-central-1`) beim Anlegen wählen und im Datenschutzhinweis der Schule erwähnen.
