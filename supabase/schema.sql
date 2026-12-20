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

-- Types de séance de chaque utilisateur (Salle, Running, Vélo…)
create table if not exists public.session_types (
  user_id    uuid        not null default auth.uid()
             references auth.users (id) on delete cascade,
  id         text        not null,
  label      text        not null check (char_length(label) between 1 and 60),
  color      text        not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  kind       text        not null check (kind in ('simple', 'endurance', 'strength')),
  groups     text[]      not null default '{}' check (cardinality(groups) <= 100),
  position   int         not null default 0,
  updated_at timestamptz not null default now(),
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
  -- « pierre tombale » : permet de propager une suppression aux autres appareils
  deleted_at timestamptz,
  primary key (user_id, date)
);

create index if not exists entries_user_updated_idx
  on public.entries (user_id, updated_at);
create index if not exists session_types_user_updated_idx
  on public.session_types (user_id, updated_at);

-- ---------- updated_at maintenu par le serveur ----------

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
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

-- ---------- Sécurité par ligne (RLS) ----------

alter table public.entries       enable row level security;
alter table public.session_types enable row level security;

-- Droits de base : rien pour « anon », CRUD pour les utilisateurs connectés
revoke all on public.entries, public.session_types from anon, authenticated;
grant select, insert, update, delete
  on public.entries, public.session_types to authenticated;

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

create or replace function public.ping()
returns text
language sql
stable
set search_path = ''
as $$
  select 'ok'::text;
$$;

grant execute on function public.ping() to anon, authenticated;
