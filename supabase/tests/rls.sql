-- =====================================================================
-- Test d'isolation des données (à exécuter dans Supabase > SQL Editor)
--
-- Crée deux faux utilisateurs A et B, vérifie que B ne voit ni ne modifie
-- rien chez A, et qu'un visiteur non connecté n'a accès à rien.
-- Tout est annulé à la fin (ROLLBACK) : aucune donnée n'est conservée.
--
-- Résultat attendu : un message « OK : isolation vérifiée ».
-- Toute ligne « FAIL » signifie un trou de sécurité : ne rien mettre en
-- production avant de l'avoir corrigé.
-- =====================================================================
begin;

insert into auth.users (id, instance_id, aud, role, email)
values
  ('00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@test.local'),
  ('00000000-0000-0000-0000-0000000000b2',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@test.local');

-- ---- A écrit une ligne ----
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

insert into public.entries (date, sessions, weight)
values ('2027-01-01', '{"salle":{}}', 60);

insert into public.exercises (id, name, kind)
values ('x-test', 'Tractions', 'strength');

-- ---- B essaie d'accéder aux données de A ----
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);

do $$
declare
  n int;
  blocked boolean := false;
begin
  select count(*) into n from public.entries;
  if n <> 0 then
    raise exception 'FAIL : B voit % ligne(s) de A', n;
  end if;

  -- B tente d'écrire une ligne au nom de A : doit être refusé
  begin
    insert into public.entries (user_id, date)
    values ('00000000-0000-0000-0000-0000000000a1', '2027-01-02');
  exception when insufficient_privilege then
    blocked := true;
  end;
  if not blocked then
    raise exception 'FAIL : B a pu écrire une ligne au nom de A';
  end if;

  -- B tente de modifier / supprimer la ligne de A : 0 ligne touchée
  update public.entries set weight = 1
   where user_id = '00000000-0000-0000-0000-0000000000a1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL : B a modifié la ligne de A'; end if;

  delete from public.entries
   where user_id = '00000000-0000-0000-0000-0000000000a1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL : B a supprimé la ligne de A'; end if;

  -- Mêmes règles pour la bibliothèque d'exercices
  select count(*) into n from public.exercises;
  if n <> 0 then raise exception 'FAIL : B voit % exercice(s) de A', n; end if;

  blocked := false;
  begin
    insert into public.exercises (user_id, id, name, kind)
    values ('00000000-0000-0000-0000-0000000000a1', 'x-pirate', 'Pirate', 'strength');
  exception when insufficient_privilege then
    blocked := true;
  end;
  if not blocked then
    raise exception 'FAIL : B a pu créer un exercice au nom de A';
  end if;

  update public.exercises set name = 'Pirate'
   where user_id = '00000000-0000-0000-0000-0000000000a1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL : B a modifié un exercice de A'; end if;
end $$;

-- ---- Un visiteur non connecté n'a accès à rien ----
reset role;
set local role anon;
do $$
declare blocked boolean := false;
begin
  begin
    perform 1 from public.entries limit 1;
  exception when insufficient_privilege then
    blocked := true;
  end;
  if not blocked then
    raise exception 'FAIL : un visiteur non connecté peut lire la table entries';
  end if;

  blocked := false;
  begin
    perform 1 from public.exercises limit 1;
  exception when insufficient_privilege then
    blocked := true;
  end;
  if not blocked then
    raise exception 'FAIL : un visiteur non connecté peut lire la table exercises';
  end if;
end $$;

-- ---- La dernière modification gagne (edited_at) ----
-- (dates dans le passé : le serveur plafonne edited_at à « maintenant »)
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

insert into public.entries (date, weight, edited_at)
values ('2020-02-01', 70, '2020-02-01 10:00+00')
on conflict (user_id, date) do update
  set weight = excluded.weight, edited_at = excluded.edited_at;

-- modification plus ANCIENNE (09:00) arrivant après : doit être ignorée
insert into public.entries (date, weight, edited_at)
values ('2020-02-01', 65, '2020-02-01 09:00+00')
on conflict (user_id, date) do update
  set weight = excluded.weight, edited_at = excluded.edited_at;

do $$
declare w numeric;
begin
  select weight into w from public.entries where date = '2020-02-01';
  if w is distinct from 70 then
    raise exception 'FAIL : une modification plus ancienne a écrasé la plus récente (poids = %)', w;
  end if;
end $$;

-- modification plus RÉCENTE (11:00) : doit être appliquée
insert into public.entries (date, weight, edited_at)
values ('2020-02-01', 72, '2020-02-01 11:00+00')
on conflict (user_id, date) do update
  set weight = excluded.weight, edited_at = excluded.edited_at;

do $$
declare w numeric;
begin
  select weight into w from public.entries where date = '2020-02-01';
  if w is distinct from 72 then
    raise exception 'FAIL : une modification plus récente n''a pas été appliquée (poids = %)', w;
  end if;
end $$;

-- ---- La ligne de A est intacte ----
reset role;
do $$
declare n int;
begin
  select count(*) into n from public.entries
   where user_id = '00000000-0000-0000-0000-0000000000a1' and weight = 60;
  if n <> 1 then raise exception 'FAIL : la ligne de A a été altérée'; end if;
  select count(*) into n from public.exercises
   where user_id = '00000000-0000-0000-0000-0000000000a1' and name = 'Tractions';
  if n <> 1 then raise exception 'FAIL : l''exercice de A a été altéré'; end if;
  raise notice 'OK : isolation vérifiée';
end $$;

rollback;
