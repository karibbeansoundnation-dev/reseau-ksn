-- Droits RGPD : récupérer ses données, supprimer son compte.

create function public.export_my_data() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'compte', (select jsonb_build_object('email', email, 'cree_le', created_at)
               from auth.users where id = auth.uid()),
    'fiches', (select coalesce(jsonb_agg(to_jsonb(p) || jsonb_build_object(
                 'details', (select to_jsonb(d) from profile_details d where d.profile_id = p.id))),
               '[]') from profiles p where p.owner_id = auth.uid()),
    'adhesions', (select coalesce(jsonb_agg(to_jsonb(m)), '[]')
                  from memberships m where m.user_id = auth.uid()),
    'paiements', (select coalesce(jsonb_agg(to_jsonb(y)), '[]') from payments y
                  join memberships m on m.id = y.membership_id where m.user_id = auth.uid()),
    'messages_envoyes', (select coalesce(jsonb_agg(jsonb_build_object(
                  'le', created_at, 'texte', body)), '[]')
                  from messages where author_id = auth.uid()),
    'publications_forum', (select coalesce(jsonb_agg(jsonb_build_object(
                  'le', created_at, 'texte', body)), '[]')
                  from forum_posts where author_id = auth.uid()))
  where auth.uid() is not null
$$;

-- Les fiches, réglages et accès disparaissent. Les adhésions et paiements restent,
-- sans lien avec le compte, pour la comptabilité de l'association.
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'Connexion requise'; end if;
  perform app.log('compte_supprime', 'users', v_user::text);
  delete from auth.users where id = v_user;
end $$;
