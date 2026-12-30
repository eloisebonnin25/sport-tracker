-- =====================================================================
-- Suivi Sport : schéma Supabase (Postgres)
--
-- À coller dans Supabase > SQL Editor > Run.
-- Peut être relancé sans danger (idempotent).
--
-- Principe de sécurité : chaque ligne appartient à un utilisateur
-- (user_id). La « sécurité par ligne » (RLS) impose que chacun ne puisse
-- lire / écrire QUE ses propres lignes, même en appelant l'API directement.
-- Le rôle « anon » (visiteur non connecté) n'a accès à rien.
-- =====================================================================

-- ---------- Tables ----------

-- Séances de chaque utilisateur (Dos, Running, Yoga…)
-- kind : 'simple', 'metrics' (avec métriques : distance, durée, dénivelé, listées dans
-- metrics) ou 'exercises' (avec exercices, listés dans exercise_ids).
-- 'endurance', 'strength' et groups : ancien modèle, encore lu par l'app.
create table if not exists public.session_types (
  user_id    uuid        not null default auth.uid()
             references auth.users (id) on delete cascade,
  id         text        not null,
  label      text        not null check (char_length(label) between 1 and 60),
  color      text        not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  kind       text        not null,
  groups     text[]      not null default '{}' check (cardinality(groups) <= 100),
  exercise_ids text[]    not null default '{}' check (cardinality(exercise_ids) <= 200),
  metrics    text[]      not null default '{}' check (cardinality(metrics) <= 10),
  position   int         not null default 0,
  updated_at timestamptz not null default now(),
  edited_at  timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, id)
);

-- Bibliothèque d'exercices de chaque utilisateur (un exercice peut servir dans plusieurs séances)
-- kind : 'strength' (séries × reps × charge) ou 'endurance' (distance & durée).
create table if not exists public.exercises (
  user_id    uuid        not null default auth.uid()
             references auth.users (id) on delete cascade,
  id         text        not null check (char_length(id) between 1 and 100),
  name       text        not null check (char_length(name) between 1 and 60),
  kind       text        not null check (kind in ('strength', 'endurance')),
  position   int         not null default 0,
  updated_at timestamptz not null default now(),
  edited_at  timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, id)
);

-- Une ligne par jour et par utilisateur
create table if not exists public.entries (
  user_id    uuid        not null default auth.uid()
             references auth.users (id) on delete cascade,
  date       date        not null,
  sessions   jsonb       not null default '{}'::jsonb
             check (jsonb_typeof(sessions) = 'object'
                    and octet_length(sessions::text) < 50000),
  weight     numeric(5, 2) check (weight > 0 and weight < 500),
  note       text        check (char_length(note) <= 5000),
  updated_at timestamptz not null default now(),
  edited_at  timestamptz not null default now(),
  -- « pierre tombale » : permet de propager une suppression aux autres appareils
  deleted_at timestamptz,
  primary key (user_id, date)
);

create index if not exists entries_user_updated_idx
  on public.entries (user_id, updated_at);
create index if not exists session_types_user_updated_idx
  on public.session_types (user_id, updated_at);
create index if not exists exercises_user_updated_idx
  on public.exercises (user_id, updated_at);

-- Mise à jour d'une base créée avant l'ajout de « edited_at » (sans effet sinon)
alter table public.session_types add column if not exists edited_at timestamptz not null default now();
alter table public.entries       add column if not exists edited_at timestamptz not null default now();

-- Mise à jour d'une base créée avant les exercices (sans effet sinon)
alter table public.session_types add column if not exists exercise_ids text[] not null default '{}';
alter table public.session_types drop constraint if exists session_types_exercise_ids_check;
alter table public.session_types add constraint session_types_exercise_ids_check
  check (cardinality(exercise_ids) <= 200);
alter table public.session_types drop constraint if exists session_types_kind_check;
alter table public.session_types add constraint session_types_kind_check
  check (kind in ('simple', 'metrics', 'exercises', 'endurance', 'strength'));

-- Séances « avec métriques » (distance, durée, dénivelé) : mesures proposées
alter table public.session_types add column if not exists metrics text[] not null default '{}';
alter table public.session_types drop constraint if exists session_types_metrics_check;
alter table public.session_types add constraint session_types_metrics_check
  check (cardinality(metrics) <= 10);

-- ---------- Horodatages maintenus par le serveur ----------
--
-- updated_at : heure d'arrivée sur le serveur (sert aux appareils pour savoir
--              « qu'est-ce qui a changé depuis ma dernière synchro »).
-- edited_at  : heure de la modification réelle, envoyée par l'appareil.
--              RÈGLE : une modification plus ANCIENNE que celle déjà enregistrée
--              est ignorée (la dernière modification gagne, même si un appareil
--              hors ligne se synchronise tard). L'heure est plafonnée à
--              « maintenant » pour qu'une horloge déréglée ne gagne pas à vie.

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.edited_at < old.edited_at then
    return null; -- modification périmée : ligne laissée telle quelle
  end if;
  new.edited_at = least(new.edited_at, now());
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists entries_touch on public.entries;
create trigger entries_touch
  before insert or update on public.entries
  for each row execute function public.touch_updated_at();

drop trigger if exists session_types_touch on public.session_types;
create trigger session_types_touch
  before insert or update on public.session_types
  for each row execute function public.touch_updated_at();

drop trigger if exists exercises_touch on public.exercises;
create trigger exercises_touch
  before insert or update on public.exercises
  for each row execute function public.touch_updated_at();

-- ---------- Sécurité par ligne (RLS) ----------

alter table public.entries       enable row level security;
alter table public.session_types enable row level security;
alter table public.exercises     enable row level security;

-- Droits de base : rien pour « anon », CRUD pour les utilisateurs connectés
revoke all on public.entries, public.session_types, public.exercises from anon, authenticated;
grant select, insert, update, delete
  on public.entries, public.session_types, public.exercises to authenticated;

drop policy if exists "entries : mes lignes" on public.entries;
create policy "entries : mes lignes"
  on public.entries
  for all
  to authenticated
  using      (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "types : mes lignes" on public.session_types;
create policy "types : mes lignes"
  on public.session_types
  for all
  to authenticated
  using      (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "exercices : mes lignes" on public.exercises;
create policy "exercices : mes lignes"
  on public.exercises
  for all
  to authenticated
  using      (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------- Suppression de son propre compte (RGPD) ----------
-- Supprime l'utilisateur ; ses données partent avec lui (on delete cascade).

create or replace function public.delete_my_account()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from auth.users where id = (select auth.uid());
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ---------- Ping (garde le projet gratuit « éveillé ») ----------
-- Appelé régulièrement par une tâche GitHub : ne renvoie aucune donnée.

-- Une simple réponse « ok » ne suffit pas toujours à Supabase pour juger le projet actif :
-- la fonction écrit donc une ligne (toujours la même) dans une table à part.
-- Rien de sensible : une date, aucune donnée de l'app, aucune lecture possible depuis l'extérieur.
create table if not exists public.keepalive (
  id        int         primary key check (id = 1),
  pinged_at timestamptz not null default now()
);
alter table public.keepalive enable row level security;
revoke all on public.keepalive from anon, authenticated;

create or replace function public.ping()
returns text
language sql
volatile
security definer
set search_path = ''
as $$
  insert into public.keepalive (id, pinged_at) values (1, now())
  on conflict (id) do update set pinged_at = excluded.pinged_at;
  select 'ok'::text;
$$;

revoke all on function public.ping() from public;

grant execute on function public.ping() to anon, authenticated;
