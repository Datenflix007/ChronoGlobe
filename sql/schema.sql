-- ChronoGlobe · Live-Sessions · Supabase-Schema
-- Im Supabase SQL Editor vollständig ausführen. Mehrfaches Ausführen ist unschädlich (idempotent).
-- Anleitung: docs/SETUP.md · Ablauf und Sicherheitsmodell: docs/ARCHITEKTUR.md
--
-- Sicherheitsmodell (wie im Mindmap-Projekt):
--   * Im Browser steht nur der Publishable Key. Die Tabelle ist für anon/authenticated gesperrt.
--   * Zugriff nur über SECURITY-DEFINER-RPCs. Schreiben darf nur die Lehrkraft (Lehrer-Token, in der DB nur als Hash).
--   * Live-Updates: Die RPC der Lehrkraft speichert den Zustand und sendet ihn per realtime.send an den privaten
--     Kanal 'cg:<kanal>'. Schüler-Geräte dürfen diesen Kanal nur LESEN (Richtlinie unten). Eine Senderichtlinie für
--     Broadcast gibt es nicht: Weder Schüler noch der Browser der Lehrkraft können direkt in den Kanal schreiben.
--   * Anwesenheit (Teilnehmerzahl): Clients dürfen eine leere Presence-Meldung senden, ohne Namen.
--   * Keine Konten. Namen gibt es nur in der Gruppenphase (Vorname oder Kürzel, Tabelle cg_teilnehmer): Sie kommen
--     Ende-zu-Ende verschlüsselt an (Schlüssel nur im Browser der Lehrkraft, js/gruppen.js), die Datenbank nimmt keinen
--     Klartext an. Sie stehen nie in einer Realtime-Nachricht und werden mit der Session gelöscht.
--   * Sessions werden beim Beenden sofort und sonst nach 30 Tagen gelöscht (sql/cron.sql).

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.cg_sessions (
  id uuid primary key default extensions.gen_random_uuid(),
  code text not null unique,
  tafelbild_id text not null check (tafelbild_id ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  lehrer_token_hash text not null,
  kanal uuid not null default extensions.gen_random_uuid(),
  state jsonb not null default '{}'::jsonb,
  rechte jsonb not null default '{"zeit":"lehrer","globus":"lehrer","reiche":"lehrer","routen":"lehrer"}'::jsonb,
  fenster_mitsenden boolean not null default true,
  is_open boolean not null default true,
  seq bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Spalten nachrüsten, falls eine ältere Fassung der Tabelle existiert
alter table public.cg_sessions add column if not exists kanal uuid not null default extensions.gen_random_uuid();
alter table public.cg_sessions add column if not exists seq bigint not null default 0;
-- Schüleransicht (welche Bedienelemente die Schüler:innen sehen); null = Standard bzw. Voreinstellung des Tafelbilds
alter table public.cg_sessions add column if not exists schueler_ui jsonb;
-- Gruppenphase: öffentlicher Teil (Phase, Gruppen, Reich-Pool, bestätigte Zuweisung) und Entwurf der Zuweisung (nur Lehrkraft);
-- null = in dieser Session nie benutzt
alter table public.cg_sessions add column if not exists gruppen jsonb;
alter table public.cg_sessions add column if not exists gruppen_entwurf jsonb;
-- Unterrichtssteuerung der Lehrkraft: Pause, Uhr, Nachrichten an Gruppen (teacher_steuerung). Öffentlich wie der Zustand.
alter table public.cg_sessions add column if not exists steuerung jsonb;
create index if not exists cg_sessions_created_idx on public.cg_sessions(created_at);
create unique index if not exists cg_sessions_kanal_idx on public.cg_sessions(kanal);

alter table public.cg_sessions enable row level security;
revoke all on public.cg_sessions from anon, authenticated;

-- Teilnehmer:innen der Gruppenphase. Das Gerät kennt ein Geheimnis, in der DB steht nur dessen Hash.
-- on delete cascade: „Session beenden“ und die 30-Tage-Bereinigung löschen die Namen mit.
create table if not exists public.cg_teilnehmer (
  id uuid primary key default extensions.gen_random_uuid(),
  session_id uuid not null references public.cg_sessions(id) on delete cascade,
  geheim_hash text not null,
  name text not null,   -- Chiffrat (e1.…); das Format prüft student_beitreten
  gruppe_id text,
  created_at timestamptz not null default now(),
  unique (session_id, geheim_hash)
);
-- Die erste Fassung erlaubte nur 30 Zeichen; ein Chiffrat ist länger
alter table public.cg_teilnehmer drop constraint if exists cg_teilnehmer_name_check;
alter table public.cg_teilnehmer add constraint cg_teilnehmer_name_check check (char_length(name) between 1 and 512);
-- Namen, die vor der Ende-zu-Ende-Verschlüsselung im Klartext gespeichert wurden, werden gelöscht (Datenschutz).
-- Betroffene Geräte fragen in der nächsten Gruppenphase einfach neu nach dem Namen.
delete from public.cg_teilnehmer where name !~ '^e1\.';
-- Lernstand des Geräts in der Arbeitsphase (student_fortschritt): nur Zahlen je Vignette, keine Antworten, keine Texte.
-- Wird mit der Gruppenphase gelöscht.
alter table public.cg_teilnehmer add column if not exists fortschritt jsonb;
alter table public.cg_teilnehmer add column if not exists fortschritt_am timestamptz;
alter table public.cg_teilnehmer enable row level security;
revoke all on public.cg_teilnehmer from anon, authenticated;

-- ---------- Hilfsfunktionen (nicht aus dem Browser aufrufbar) ----------
create or replace function public.cg_make_code()
returns text language plpgsql security definer set search_path = public, extensions as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   -- ohne 0/O und 1/I
  c text; b bytea; i int;
begin
  loop
    b := extensions.gen_random_bytes(6); c := '';
    for i in 0..5 loop c := c || substr(alphabet, (get_byte(b, i) % 32) + 1, 1); end loop;
    exit when not exists (select 1 from public.cg_sessions where code = c);
  end loop;
  return c;
end $$;

create or replace function public.cg_hash(p_token text)
returns text language sql immutable set search_path = public, extensions as $$
  select encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
$$;

-- Sitzung der Lehrkraft holen (Code + Token geprüft), sonst Fehler
create or replace function public.cg_lehrer(p_code text, p_token text)
returns public.cg_sessions language plpgsql security definer set search_path = public, extensions as $$
declare s public.cg_sessions;
begin
  select * into s from public.cg_sessions where code = upper(btrim(p_code));
  if not found or s.lehrer_token_hash <> public.cg_hash(p_token) then
    raise exception 'Lehrer-Zugriff verweigert' using errcode = '42501';
  end if;
  return s;
end $$;

-- Zustand prüfen: Objekt, höchstens 64 KB
create or replace function public.cg_state_ok(p_state jsonb)
returns boolean language sql immutable as $$
  select p_state is not null and jsonb_typeof(p_state) = 'object' and pg_column_size(p_state) <= 65536;
$$;

-- Schülerrechte prüfen: die vier Schlüssel zeit, globus, reiche, routen, dazu optional sprache (Sprache selbst wählen),
-- jeweils mit 'lehrer' oder 'selbst'
create or replace function public.cg_rechte_ok(p_rechte jsonb)
returns boolean language sql immutable as $$
  select jsonb_typeof(p_rechte) = 'object'
     and p_rechte ?& array['zeit', 'globus', 'reiche', 'routen']
     and not exists (select 1 from jsonb_object_keys(p_rechte) k where k not in ('zeit', 'globus', 'reiche', 'routen', 'sprache'))
     and not exists (select 1 from jsonb_each_text(p_rechte) where value not in ('lehrer', 'selbst'));
$$;

-- Schüleransicht prüfen: Objekt, nur bekannte Schlüssel, nur true/false
create or replace function public.cg_schueler_ui_ok(p_ui jsonb)
returns boolean language sql immutable as $$
  select jsonb_typeof(p_ui) = 'object'
     and not exists (select 1 from jsonb_each(p_ui)
                     where key not in ('reiche', 'ebenen', 'suche', 'spuren', 'infokarten') or jsonb_typeof(value) <> 'boolean');
$$;

-- Serverzeit in Millisekunden. Uhr und Pause rechnen damit, weil die Uhren der Geräte voneinander abweichen.
create or replace function public.cg_jetzt()
returns bigint language sql volatile as $$
  select floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
$$;

-- Realtime-Richtlinie: Gehört ein Kanal zu einer bestehenden, offenen Session?
create or replace function public.cg_kanal_offen(p_topic text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.cg_sessions s where 'cg:' || s.kanal::text = p_topic and s.is_open);
$$;

-- Nachricht an den Session-Kanal (privat)
create or replace function public.cg_senden(s public.cg_sessions, p_event text, p_payload jsonb)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  perform realtime.send(p_payload, p_event, 'cg:' || s.kanal::text, true);
exception when others then
  -- Realtime nicht erreichbar (z. B. noch keine Tagespartition): Zustand ist gespeichert, Schüler holen ihn per Abfrage
  raise warning 'ChronoGlobe: realtime.send fehlgeschlagen: %', sqlerrm;
end $$;

-- ---------- RPCs für den Browser ----------
create or replace function public.create_session(p_tafelbild_id text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare s public.cg_sessions; tok text;
begin
  if p_tafelbild_id is null or p_tafelbild_id !~ '^[a-z0-9][a-z0-9-]{0,59}$' then raise exception 'Ungültige Tafelbild-ID'; end if;
  -- Löschfrist auch ohne Supabase Cron (sql/cron.sql): vergessene Sessions samt Namen verschwinden spätestens hier
  delete from public.cg_sessions where created_at < now() - interval '30 days';
  tok := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.cg_sessions (code, tafelbild_id, lehrer_token_hash)
  values (public.cg_make_code(), p_tafelbild_id, public.cg_hash(tok))
  returning * into s;
  return jsonb_build_object('code', s.code, 'token', tok, 'kanal', s.kanal, 'tafelbild_id', s.tafelbild_id);
end $$;

-- Öffentlicher Stand für Schüler:innen und Nachzügler (ohne Token-Hash)
create or replace function public.get_session_public(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.cg_sessions;
begin
  select * into s from public.cg_sessions where code = upper(btrim(p_code));
  if not found then return null; end if;
  if not s.is_open then
    return jsonb_build_object('code', s.code, 'tafelbild_id', s.tafelbild_id, 'is_open', false);
  end if;
  return jsonb_build_object('code', s.code, 'tafelbild_id', s.tafelbild_id, 'kanal', s.kanal, 'state', s.state,
    'rechte', s.rechte, 'fenster_mitsenden', s.fenster_mitsenden, 'schueler_ui', s.schueler_ui, 'is_open', s.is_open, 'seq', s.seq,
    'gruppen', s.gruppen, 'steuerung', s.steuerung, 'jetzt', public.cg_jetzt());
end $$;

create or replace function public.teacher_snapshot(p_code text, p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare s public.cg_sessions;
begin
  s := public.cg_lehrer(p_code, p_token);
  return jsonb_build_object('code', s.code, 'tafelbild_id', s.tafelbild_id, 'kanal', s.kanal, 'state', s.state,
    'rechte', s.rechte, 'fenster_mitsenden', s.fenster_mitsenden, 'schueler_ui', s.schueler_ui, 'is_open', s.is_open, 'seq', s.seq,
    'gruppen', s.gruppen, 'gruppen_entwurf', s.gruppen_entwurf, 'created_at', s.created_at,
    'steuerung', s.steuerung, 'jetzt', public.cg_jetzt());
end $$;

-- Zustand der Lehrkraft speichern und an alle senden.
-- p_modus: 'state' (normal), 'fokus' (Kamera für alle erzwingen), 'zurueck' („Alle zurück zu meiner Ansicht“)
create or replace function public.teacher_update_state(p_code text, p_token text, p_state jsonb, p_modus text default 'state')
returns bigint language plpgsql security definer set search_path = public, extensions as $$
declare s public.cg_sessions;
begin
  s := public.cg_lehrer(p_code, p_token);
  if not public.cg_state_ok(p_state) then raise exception 'Ungültiger Zustand'; end if;
  if p_modus not in ('state', 'fokus', 'zurueck') then raise exception 'Ungültiger Modus'; end if;
  update public.cg_sessions set state = p_state, seq = seq + 1, updated_at = now() where id = s.id returning * into s;
  perform public.cg_senden(s, p_modus, jsonb_build_object('state', p_state, 'seq', s.seq));
  return s.seq;
end $$;

-- Rechte, „Fenster mitsenden“ und Schüleransicht. p_schueler_ui null = unverändert lassen.
-- Die ältere Fassung ohne p_schueler_ui wird entfernt, damit es keine zwei gleichnamigen Funktionen gibt.
drop function if exists public.teacher_update_rechte(text, text, jsonb, boolean);
create or replace function public.teacher_update_rechte(p_code text, p_token text, p_rechte jsonb, p_fenster_mitsenden boolean,
  p_schueler_ui jsonb default null)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare s public.cg_sessions;
begin
  s := public.cg_lehrer(p_code, p_token);
  if not public.cg_rechte_ok(p_rechte) then raise exception 'Ungültige Rechte'; end if;
  if p_schueler_ui is not null and not public.cg_schueler_ui_ok(p_schueler_ui) then raise exception 'Ungültige Schüleransicht'; end if;
  update public.cg_sessions set rechte = p_rechte, fenster_mitsenden = coalesce(p_fenster_mitsenden, true),
    schueler_ui = coalesce(p_schueler_ui, schueler_ui), updated_at = now()
    where id = s.id returning * into s;
  perform public.cg_senden(s, 'rechte', jsonb_build_object('rechte', s.rechte, 'fenster_mitsenden', s.fenster_mitsenden,
    'schueler_ui', s.schueler_ui));
end $$;

-- Sperren: Niemand kann neu beitreten (Beitritt und Kanalanmeldung prüfen is_open); Verbundene bleiben verbunden.
create or replace function public.set_session_open(p_code text, p_token text, p_is_open boolean)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare s public.cg_sessions;
begin
  s := public.cg_lehrer(p_code, p_token);
  update public.cg_sessions set is_open = coalesce(p_is_open, true), updated_at = now() where id = s.id returning * into s;
  perform public.cg_senden(s, 'offen', jsonb_build_object('is_open', s.is_open));
end $$;

-- Beenden: alle Geräte benachrichtigen, dann sofort löschen
create or replace function public.delete_session(p_code text, p_token text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare s public.cg_sessions;
begin
  s := public.cg_lehrer(p_code, p_token);
  perform public.cg_senden(s, 'beendet', '{}'::jsonb);
  delete from public.cg_sessions where id = s.id;
end $$;

-- ---------- Gruppenphase ----------
-- Schüler-Geräte schreiben ausschließlich über student_beitreten und student_gruppe_waehlen. Diese Schreibzugriffe lösen
-- keine Realtime-Nachricht aus (sonst sprengt eine Klasse, die gleichzeitig wählt, die 100 Nachrichten/s); die
-- Lehreransicht fragt den Stand per teacher_teilnehmer ab. Gesendet wird nur bei Aktionen der Lehrkraft (Ereignis 'gruppen').

create or replace function public.cg_gruppen_ok(p jsonb)
returns boolean language plpgsql immutable as $$
declare g jsonb; ids text[] := '{}';
begin
  if p is null or jsonb_typeof(p) <> 'object' or pg_column_size(p) > 65536 then return false; end if;
  if coalesce(p->>'phase', '') not in ('aus', 'wahl', 'geschlossen', 'zugewiesen') then return false; end if;
  if jsonb_typeof(p->'gruppen') is distinct from 'array' or jsonb_array_length(p->'gruppen') > 40 then return false; end if;
  if jsonb_typeof(p->'pool') is distinct from 'array' or jsonb_array_length(p->'pool') > 60 then return false; end if;
  if jsonb_typeof(p->'zuweisung') is distinct from 'object' then return false; end if;
  if p ? 'schluessel' and (jsonb_typeof(p->'schluessel') <> 'string' or (p->>'schluessel') !~ '^[A-Za-z0-9_-]{87}$') then return false; end if;
  if jsonb_typeof(p->'verankert') is distinct from 'boolean' or jsonb_typeof(p->'wechselFrei') is distinct from 'boolean' then return false; end if;
  -- Ablauf der Arbeitsphase (Arbeitszeit, Erwartungshorizont, Ebenen): Objekt, klein
  if p ? 'plan' and (jsonb_typeof(p->'plan') <> 'object' or pg_column_size(p->'plan') > 8192) then return false; end if;
  for g in select value from jsonb_array_elements(p->'gruppen') loop
    if jsonb_typeof(g) <> 'object' or coalesce(g->>'id', '') !~ '^[a-z0-9]{1,16}$' or (g->>'id') = any(ids) then return false; end if;
    if char_length(btrim(coalesce(g->>'name', ''))) not between 1 and 40 then return false; end if;
    if coalesce(g->>'niveau', 'A') not in ('A', 'B', 'C') then return false; end if;
    if coalesce(g->>'max', '1') !~ '^[1-9][0-9]?$' then return false; end if;
    ids := ids || (g->>'id');
  end loop;
  for g in select value from jsonb_array_elements(p->'pool') loop
    if jsonb_typeof(g) <> 'object' or coalesce(g->>'reich', '') !~ '^[a-z0-9_]{1,40}$' then return false; end if;
    if jsonb_typeof(g->'jahr') is distinct from 'number' then return false; end if;
    if coalesce(g->>'niveau', 'A') not in ('A', 'B', 'C') then return false; end if;
  end loop;
  return true;
end $$;

create or replace function public.cg_gruppen_leer()
returns jsonb language sql immutable as $$
  select '{"phase":"aus","rev":0,"lauf":0,"gruppen":[],"pool":[],"zuweisung":{},"verankert":true,"wechselFrei":false}'::jsonb;
$$;

-- Antwort an ein Schüler-Gerät: Session, eigener Eintrag, Belegung der Gruppen (nur Zahlen, keine Namen)
create or replace function public.cg_student_antwort(s public.cg_sessions, t public.cg_teilnehmer)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if t.id is null and not s.is_open then
    return jsonb_build_object('session', jsonb_build_object('code', s.code, 'tafelbild_id', s.tafelbild_id, 'is_open', false), 'ich', null);
  end if;
  return jsonb_build_object(
    'session', jsonb_build_object('code', s.code, 'tafelbild_id', s.tafelbild_id, 'kanal', s.kanal, 'state', s.state,
      'rechte', s.rechte, 'fenster_mitsenden', s.fenster_mitsenden, 'schueler_ui', s.schueler_ui, 'is_open', s.is_open, 'seq', s.seq,
      'gruppen', s.gruppen, 'steuerung', s.steuerung, 'jetzt', public.cg_jetzt()),
    'ich', case when t.id is null then null else jsonb_build_object('id', t.id, 'name', t.name, 'gruppe', t.gruppe_id) end,
    'belegung', coalesce((select jsonb_object_agg(x.gruppe_id, x.n) from
      (select gruppe_id, count(*) as n from public.cg_teilnehmer where session_id = s.id and gruppe_id is not null group by gruppe_id) x), '{}'::jsonb));
end $$;

-- Eigener Stand. Wer schon angemeldet ist, bekommt ihn auch bei gesperrter Session (Reload, Verbindungsabbruch).
create or replace function public.student_stand(p_code text, p_geheim text)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare s public.cg_sessions; t public.cg_teilnehmer;
begin
  select * into s from public.cg_sessions where code = upper(btrim(p_code));
  if not found then return null; end if;
  select * into t from public.cg_teilnehmer where session_id = s.id and geheim_hash = public.cg_hash(p_geheim);
  return public.cg_student_antwort(s, t);
end $$;

create or replace function public.student_beitreten(p_code text, p_geheim text, p_name text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare s public.cg_sessions; t public.cg_teilnehmer;
begin
  if coalesce(p_geheim, '') !~ '^[0-9a-f]{32,64}$' then raise exception 'Ungültiger Geräteschlüssel'; end if;
  select * into s from public.cg_sessions where code = upper(btrim(p_code)) for update;
  if not found then raise exception 'Session nicht gefunden'; end if;
  select * into t from public.cg_teilnehmer where session_id = s.id and geheim_hash = public.cg_hash(p_geheim);
  if t.id is null then
    if not s.is_open then raise exception 'Die Session ist gesperrt.'; end if;
    if s.gruppen is null or s.gruppen->>'phase' = 'aus' then raise exception 'Gerade läuft keine Gruppenphase.'; end if;
    -- Nur Chiffrat: Ein Klartextname (auch von einer älteren Fassung der App) wird nie gespeichert
    if not s.gruppen ? 'schluessel'
       or coalesce(p_name, '') !~ '^e1\.[A-Za-z0-9_-]{87}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{192}$' then
      raise exception 'Der Name kam nicht verschlüsselt an. Bitte die Seite neu laden.';
    end if;
    if (select count(*) from public.cg_teilnehmer where session_id = s.id) >= 100 then raise exception 'Die Session ist voll.'; end if;
    insert into public.cg_teilnehmer (session_id, geheim_hash, name) values (s.id, public.cg_hash(p_geheim), p_name) returning * into t;
  end if;
  return public.cg_student_antwort(s, t);
end $$;

-- Gruppe wählen oder wechseln. Die Zeilensperre auf der Session macht die Prüfung der Maximalgröße atomar.
create or replace function public.student_gruppe_waehlen(p_code text, p_geheim text, p_gruppe text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare s public.cg_sessions; t public.cg_teilnehmer; g jsonb;
begin
  select * into s from public.cg_sessions where code = upper(btrim(p_code)) for update;
  if not found then raise exception 'Session nicht gefunden'; end if;
  select * into t from public.cg_teilnehmer where session_id = s.id and geheim_hash = public.cg_hash(p_geheim);
  if t.id is null then raise exception 'Bitte zuerst anmelden.'; end if;
  if not coalesce(s.gruppen->>'phase' = 'wahl'
     or ((s.gruppen->>'wechselFrei')::boolean and s.gruppen->>'phase' in ('geschlossen', 'zugewiesen')), false) then
    raise exception 'Die Gruppenwahl ist gerade geschlossen.';
  end if;
  select value into g from jsonb_array_elements(s.gruppen->'gruppen') where value->>'id' = p_gruppe;
  if g is null then raise exception 'Diese Gruppe gibt es nicht mehr.'; end if;
  if t.gruppe_id is distinct from p_gruppe and g->>'max' is not null and
     (select count(*) from public.cg_teilnehmer where session_id = s.id and gruppe_id = p_gruppe) >= (g->>'max')::int then
    raise exception 'Diese Gruppe ist schon voll.';
  end if;
  update public.cg_teilnehmer set gruppe_id = p_gruppe where id = t.id returning * into t;
  return public.cg_student_antwort(s, t);
end $$;

-- Konfiguration, Phase, Verankerung, Wechselfreigabe. p_patch enthält nur die Schlüssel, die sich ändern.
create or replace function public.teacher_gruppen_setzen(p_code text, p_token text, p_patch jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare s public.cg_sessions; alt jsonb; neu jsonb; ids text[]; reiche text[];
begin
  s := public.cg_lehrer(p_code, p_token);
  select * into s from public.cg_sessions where id = s.id for update;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_patch) k where k not in ('phase', 'gruppen', 'pool', 'verankert', 'wechselFrei', 'schluessel', 'plan')) then
    raise exception 'Ungültige Gruppeneinstellung';
  end if;
  alt := coalesce(s.gruppen, public.cg_gruppen_leer());
  neu := alt || p_patch;
  if not public.cg_gruppen_ok(neu) then raise exception 'Ungültige Gruppeneinstellung'; end if;
  if p_patch->>'phase' = 'zugewiesen' and alt->>'phase' <> 'zugewiesen' then raise exception 'Zuweisen geht nur über teacher_zuweisen'; end if;
  if p_patch->>'phase' in ('aus', 'wahl') then
    neu := jsonb_set(neu, '{zuweisung}', '{}'::jsonb);
  end if;
  -- Ende der Gruppenphase: Namen werden nicht mehr gebraucht. Die nächste Gruppenphase bekommt einen neuen Schlüssel.
  if p_patch->>'phase' = 'aus' then
    neu := neu - 'schluessel';
    delete from public.cg_teilnehmer where session_id = s.id;
  end if;
  select coalesce(array_agg(value->>'id'), '{}') into ids from jsonb_array_elements(neu->'gruppen');
  select coalesce(array_agg(value->>'reich'), '{}') into reiche from jsonb_array_elements(neu->'pool');
  neu := jsonb_set(neu, '{zuweisung}', coalesce((select jsonb_object_agg(key, value) from jsonb_each_text(neu->'zuweisung')
    where key = any(ids) and value = any(reiche)), '{}'::jsonb));
  neu := jsonb_set(neu, '{rev}', to_jsonb(coalesce((alt->>'rev')::int, 0) + 1));
  update public.cg_teilnehmer set gruppe_id = null where session_id = s.id and gruppe_id is not null and not (gruppe_id = any(ids));
  update public.cg_sessions set gruppen = neu,
    gruppen_entwurf = case when p_patch ?| array['gruppen', 'pool'] or p_patch->>'phase' in ('aus', 'wahl') then null else gruppen_entwurf end,
    -- Ende der Gruppenphase: Nachrichten an einzelne Gruppen haben keine Empfänger mehr
    steuerung = case when p_patch->>'phase' = 'aus' and jsonb_typeof(steuerung->'nachrichten') = 'array'
      then jsonb_set(steuerung, '{nachrichten}', coalesce((select jsonb_agg(value) from jsonb_array_elements(steuerung->'nachrichten')
        where value->>'an' = '*'), '[]'::jsonb)) else steuerung end,
    updated_at = now() where id = s.id returning * into s;
  if p_patch->>'phase' = 'aus' then
    perform public.cg_senden(s, 'steuerung', jsonb_build_object('steuerung', s.steuerung, 'jetzt', public.cg_jetzt()));
  end if;
  -- Einrichten vor dem Start geht niemanden etwas an und kostet so keine Realtime-Nachrichten
  if alt->>'phase' <> 'aus' or neu->>'phase' <> 'aus' then
    perform public.cg_senden(s, 'gruppen', jsonb_build_object('gruppen', s.gruppen));
  end if;
  return s.gruppen;
end $$;

create or replace function public.teacher_teilnehmer(p_code text, p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare s public.cg_sessions;
begin
  s := public.cg_lehrer(p_code, p_token);
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'gruppe', gruppe_id, 'fortschritt', fortschritt,
      'still', case when fortschritt_am is null then null else floor(extract(epoch from now() - fortschritt_am))::int end) order by created_at, id)
    from public.cg_teilnehmer where session_id = s.id), '[]'::jsonb);
end $$;

-- Lernstand eines Geräts in der Arbeitsphase (js/unterricht.js). Nur Zahlen je Vignette: Sekunden, gelöste Quizfragen,
-- Fehlversuche; dazu die gerade offene Vignette und gelesene Nachrichten. Keine Realtime-Nachricht: Die Lehreransicht
-- fragt teacher_teilnehmer ab. Höchstens alle 4 Sekunden je Gerät, sonst wird still verworfen.
create or replace function public.student_fortschritt(p_code text, p_geheim text, p_stand jsonb)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare s public.cg_sessions;
begin
  select * into s from public.cg_sessions where code = upper(btrim(p_code));
  if not found then raise exception 'Session nicht gefunden'; end if;
  if s.gruppen is null or s.gruppen->>'phase' = 'aus' then return; end if;
  if p_stand is null or jsonb_typeof(p_stand) <> 'object' or pg_column_size(p_stand) > 4096 then raise exception 'Ungültiger Fortschritt'; end if;
  update public.cg_teilnehmer set fortschritt = p_stand, fortschritt_am = now()
    where session_id = s.id and geheim_hash = public.cg_hash(p_geheim)
      and (fortschritt_am is null or fortschritt_am < now() - interval '4 seconds');
end $$;

-- Pause, Uhr und Nachrichten der Lehrkraft. p_aktion: {art: 'pause', an} · {art: 'uhr', befehl: setzen|start|stopp|plus|aus,
-- sekunden} · {art: 'nachricht', an: '*'|Gruppen-ID, text, reich, vignette} · {art: 'weg', id} · {art: 'leeren'}.
-- Die Uhr rechnet in Serverzeit (ende in ms); eine Pause hält sie an und setzt sie danach fort.
-- Gleiche Regeln im Testweg: steuern in js/unterricht.js.
create or replace function public.teacher_steuerung(p_code text, p_token text, p_aktion jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare s public.cg_sessions; st jsonb; u jsonb; n jsonb; j bigint := public.cg_jetzt(); sek int; txt text; an text; laeuft boolean;
begin
  s := public.cg_lehrer(p_code, p_token);
  select * into s from public.cg_sessions where id = s.id for update;
  if p_aktion is null or jsonb_typeof(p_aktion) <> 'object' then raise exception 'Ungültige Steuerung'; end if;
  st := coalesce(s.steuerung, '{}'::jsonb);
  if jsonb_typeof(st->'nachrichten') is distinct from 'array' then st := jsonb_set(st, '{nachrichten}', '[]'::jsonb); end if;
  if jsonb_typeof(st->'pause') is distinct from 'boolean' then st := jsonb_set(st, '{pause}', 'false'::jsonb); end if;
  u := case when jsonb_typeof(st->'uhr') = 'object' then st->'uhr' else null end;
  laeuft := u is not null and jsonb_typeof(u->'ende') = 'number';
  sek := case when jsonb_typeof(p_aktion->'sekunden') = 'number' then round((p_aktion->>'sekunden')::numeric)::int else null end;
  if p_aktion->>'art' = 'pause' then
    if jsonb_typeof(p_aktion->'an') is distinct from 'boolean' then raise exception 'Ungültige Steuerung'; end if;
    if (p_aktion->>'an')::boolean then
      if laeuft then
        u := u || jsonb_build_object('ende', null, 'rest', greatest(0, ceil(((u->>'ende')::bigint - j) / 1000.0))::int, 'angehalten', true);
      end if;
    elsif u is not null and coalesce((u->>'angehalten')::boolean, false) then
      u := (u - 'angehalten') || jsonb_build_object('ende', j + (u->>'rest')::bigint * 1000);
    end if;
    st := st || jsonb_build_object('pause', (p_aktion->>'an')::boolean);
  elsif p_aktion->>'art' = 'uhr' then
    if p_aktion->>'befehl' = 'setzen' then
      if sek is null or sek not between 10 and 21600 then raise exception 'Ungültige Zeit'; end if;
      u := jsonb_build_object('dauer', sek, 'rest', sek, 'ende', null);
    elsif p_aktion->>'befehl' = 'start' then
      if u is null then raise exception 'Keine Uhr gestellt'; end if;
      if not laeuft and coalesce((u->>'rest')::int, 0) > 0 then
        u := (u - 'angehalten') || jsonb_build_object('ende', j + (u->>'rest')::bigint * 1000);
      end if;
    elsif p_aktion->>'befehl' = 'stopp' then
      if laeuft then
        u := (u - 'angehalten') || jsonb_build_object('ende', null, 'rest', greatest(0, ceil(((u->>'ende')::bigint - j) / 1000.0))::int);
      else u := case when u is null then null else u - 'angehalten' end;
      end if;
    elsif p_aktion->>'befehl' = 'plus' then
      if u is null or sek is null or sek not between -21600 and 21600 then raise exception 'Ungültige Zeit'; end if;
      if laeuft then u := u || jsonb_build_object('ende', greatest(j, (u->>'ende')::bigint + sek::bigint * 1000));
      else u := u || jsonb_build_object('rest', least(21600, greatest(0, coalesce((u->>'rest')::int, 0) + sek)));
      end if;
      u := u || jsonb_build_object('dauer', least(21600, greatest(1, coalesce((u->>'dauer')::int, 0) + sek)));
    elsif p_aktion->>'befehl' = 'aus' then
      u := null;
    else raise exception 'Ungültige Steuerung';
    end if;
  elsif p_aktion->>'art' = 'nachricht' then
    txt := btrim(coalesce(p_aktion->>'text', ''));
    an := coalesce(p_aktion->>'an', '*');
    if char_length(txt) not between 1 and 500 or (an <> '*' and an !~ '^[a-z0-9]{1,16}$') then raise exception 'Ungültige Nachricht'; end if;
    n := jsonb_build_object('id', encode(extensions.gen_random_bytes(6), 'hex'), 'an', an, 'text', txt, 't', j);
    if jsonb_typeof(p_aktion->'vignette') = 'number' and (p_aktion->>'vignette')::numeric between 0 and 99 then
      n := n || jsonb_build_object('vignette', round((p_aktion->>'vignette')::numeric)::int);
    end if;
    if coalesce(p_aktion->>'reich', '') ~ '^[a-z0-9_]{1,40}$' then n := n || jsonb_build_object('reich', p_aktion->>'reich'); end if;
    -- höchstens 40 Nachrichten: die ältesten fallen heraus
    st := jsonb_set(st, '{nachrichten}', coalesce((select jsonb_agg(x.value order by x.o) from jsonb_array_elements(st->'nachrichten') with ordinality x(value, o)
      where x.o > jsonb_array_length(st->'nachrichten') - 39), '[]'::jsonb) || jsonb_build_array(n));
  elsif p_aktion->>'art' = 'weg' then
    st := jsonb_set(st, '{nachrichten}', coalesce((select jsonb_agg(value) from jsonb_array_elements(st->'nachrichten')
      where value->>'id' is distinct from p_aktion->>'id'), '[]'::jsonb));
  elsif p_aktion->>'art' = 'leeren' then
    st := jsonb_set(st, '{nachrichten}', '[]'::jsonb);
  else raise exception 'Ungültige Steuerung';
  end if;
  st := case when u is null then st - 'uhr' else jsonb_set(st, '{uhr}', u) end;
  update public.cg_sessions set steuerung = st, updated_at = now() where id = s.id returning * into s;
  perform public.cg_senden(s, 'steuerung', jsonb_build_object('steuerung', st, 'jetzt', j));
  return jsonb_build_object('steuerung', st, 'jetzt', j);
end $$;

-- Einzelne umsetzen (p_gruppe null = ohne Gruppe). Die Lehrkraft ist nicht an die Maximalgröße gebunden.
create or replace function public.teacher_umsetzen(p_code text, p_token text, p_id uuid, p_gruppe text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare s public.cg_sessions;
begin
  s := public.cg_lehrer(p_code, p_token);
  if p_gruppe is not null and not exists (select 1 from jsonb_array_elements(s.gruppen->'gruppen') where value->>'id' = p_gruppe) then
    raise exception 'Diese Gruppe gibt es nicht.';
  end if;
  update public.cg_teilnehmer set gruppe_id = p_gruppe where id = p_id and session_id = s.id;
  if not found then raise exception 'Dieses Gerät ist nicht angemeldet.'; end if;
  perform public.cg_senden(s, 'gruppen', jsonb_build_object('gruppen', s.gruppen, 'umgesetzt', p_id));
end $$;

-- Zuweisung der Reiche. Gewürfelt wird in der Lehreransicht (js/gruppen.js); gespeichert und verbindlich ist sie hier.
-- p_bestaetigen false: Entwurf, nur für die Lehrkraft sichtbar (null = verwerfen). true: gilt ab sofort für alle.
create or replace function public.teacher_zuweisen(p_code text, p_token text, p_zuweisung jsonb, p_bestaetigen boolean)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare s public.cg_sessions; g jsonb;
begin
  s := public.cg_lehrer(p_code, p_token);
  select * into s from public.cg_sessions where id = s.id for update;
  g := coalesce(s.gruppen, public.cg_gruppen_leer());
  if p_zuweisung is null or jsonb_typeof(p_zuweisung) = 'null' then
    if p_bestaetigen then raise exception 'Keine Zuweisung'; end if;
    update public.cg_sessions set gruppen_entwurf = null, updated_at = now() where id = s.id;
    return g;
  end if;
  if jsonb_typeof(p_zuweisung) <> 'object'
     or jsonb_array_length(g->'gruppen') = 0
     or exists (select 1 from jsonb_array_elements(g->'gruppen') x where not (p_zuweisung ? (x.value->>'id')))
     or exists (select 1 from jsonb_each_text(p_zuweisung) z
                where not exists (select 1 from jsonb_array_elements(g->'gruppen') x where x.value->>'id' = z.key)
                   or not exists (select 1 from jsonb_array_elements(g->'pool') x where x.value->>'reich' = z.value)) then
    raise exception 'Ungültige Zuweisung: Jede Gruppe braucht ein Reich aus dem Pool.';
  end if;
  if not p_bestaetigen then
    update public.cg_sessions set gruppen_entwurf = p_zuweisung, updated_at = now() where id = s.id;
    return g;
  end if;
  g := g || jsonb_build_object('phase', 'zugewiesen', 'zuweisung', p_zuweisung, 'verankert', true,
    'lauf', coalesce((g->>'lauf')::int, 0) + 1, 'rev', coalesce((g->>'rev')::int, 0) + 1);
  update public.cg_sessions set gruppen = g, gruppen_entwurf = null, updated_at = now() where id = s.id returning * into s;
  perform public.cg_senden(s, 'gruppen', jsonb_build_object('gruppen', s.gruppen));
  return s.gruppen;
end $$;

-- Nur für Supabase Cron (sql/cron.sql), nie für Browserrollen
create or replace function public.cleanup_old_sessions()
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  delete from public.cg_sessions where created_at < now() - interval '30 days';
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------- Realtime Authorization (private Kanäle) ----------
-- Voraussetzung im Dashboard: Realtime → Settings → „Allow public access“ AUS (docs/SETUP.md).
-- Lesen (Broadcast und Presence) für alle Geräte mit dem Kanalnamen einer offenen Session.
drop policy if exists "cg: Session-Kanal lesen" on realtime.messages;
create policy "cg: Session-Kanal lesen" on realtime.messages
  for select to anon, authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and (select realtime.topic()) like 'cg:%'
    and public.cg_kanal_offen((select realtime.topic()))
  );
-- Senden NUR für Presence (leere Anwesenheitsmeldung für die Teilnehmerzahl). Keine Richtlinie für Broadcast:
-- Broadcasts kommen ausschließlich aus der Datenbank (realtime.send in den RPCs oben).
drop policy if exists "cg: Anwesenheit melden" on realtime.messages;
create policy "cg: Anwesenheit melden" on realtime.messages
  for insert to anon, authenticated
  with check (
    realtime.messages.extension = 'presence'
    and (select realtime.topic()) like 'cg:%'
    and public.cg_kanal_offen((select realtime.topic()))
  );

-- ---------- Rechte ----------
revoke execute on function public.cg_make_code() from public, anon, authenticated;
revoke execute on function public.cg_hash(text) from public, anon, authenticated;
revoke execute on function public.cg_lehrer(text, text) from public, anon, authenticated;
revoke execute on function public.cg_state_ok(jsonb) from public, anon, authenticated;
revoke execute on function public.cg_rechte_ok(jsonb) from public, anon, authenticated;
revoke execute on function public.cg_schueler_ui_ok(jsonb) from public, anon, authenticated;
revoke execute on function public.cg_senden(public.cg_sessions, text, jsonb) from public, anon, authenticated;
revoke execute on function public.cleanup_old_sessions() from public, anon, authenticated;
revoke execute on function public.cg_gruppen_ok(jsonb) from public, anon, authenticated;
revoke execute on function public.cg_gruppen_leer() from public, anon, authenticated;
revoke execute on function public.cg_student_antwort(public.cg_sessions, public.cg_teilnehmer) from public, anon, authenticated;
revoke execute on function public.cg_jetzt() from public, anon, authenticated;
-- cg_kanal_offen wird in der Realtime-Richtlinie mit der Rolle des Geräts ausgewertet
revoke execute on function public.cg_kanal_offen(text) from public;
grant execute on function public.cg_kanal_offen(text) to anon, authenticated;

grant execute on function public.create_session(text) to anon, authenticated;
grant execute on function public.get_session_public(text) to anon, authenticated;
grant execute on function public.teacher_snapshot(text, text) to anon, authenticated;
grant execute on function public.teacher_update_state(text, text, jsonb, text) to anon, authenticated;
grant execute on function public.teacher_update_rechte(text, text, jsonb, boolean, jsonb) to anon, authenticated;
grant execute on function public.set_session_open(text, text, boolean) to anon, authenticated;
grant execute on function public.delete_session(text, text) to anon, authenticated;
grant execute on function public.student_stand(text, text) to anon, authenticated;
grant execute on function public.student_beitreten(text, text, text) to anon, authenticated;
grant execute on function public.student_gruppe_waehlen(text, text, text) to anon, authenticated;
grant execute on function public.teacher_gruppen_setzen(text, text, jsonb) to anon, authenticated;
grant execute on function public.teacher_teilnehmer(text, text) to anon, authenticated;
grant execute on function public.teacher_umsetzen(text, text, uuid, text) to anon, authenticated;
grant execute on function public.teacher_zuweisen(text, text, jsonb, boolean) to anon, authenticated;
grant execute on function public.teacher_steuerung(text, text, jsonb) to anon, authenticated;
grant execute on function public.student_fortschritt(text, text, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';
