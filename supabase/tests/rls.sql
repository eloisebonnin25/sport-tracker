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
end $$;

-- ---- La ligne de A est intacte ----
reset role;
do $$
declare n int;
begin
  select count(*) into n from public.entries
   where user_id = '00000000-0000-0000-0000-0000000000a1' and weight = 60;
  if n <> 1 then raise exception 'FAIL : la ligne de A a été altérée'; end if;
  raise notice 'OK : isolation vérifiée';
end $$;

rollback;
