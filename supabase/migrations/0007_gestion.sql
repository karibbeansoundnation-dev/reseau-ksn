-- Écran « Gestion » : ce que l'équipe doit traiter.

create function public.admin_queue() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not app.has_role('adhesions') then raise exception 'Réservé à l''équipe adhésions'; end if;
  return jsonb_build_object(
    'adhesions', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', m.id, 'statut', m.status, 'formule', p.name, 'montant', m.amount_cents,
        'lancement', m.launch_offer_id is not null, 'ecole', m.school,
        'justificatif_requis', p.needs_proof, 'justificatif_ok', app.proof_ok(m.id),
        'email', u.email, 'nom', f.full_name) order by m.created_at), '[]')
      from memberships m
      join membership_plans p on p.id = m.plan_id
      join auth.users u on u.id = m.user_id
      left join profiles f on f.owner_id = m.user_id and f.kind = 'person'
      where m.status in ('demande', 'attente_paiement', 'payee_attente_validation')),
    'fiches', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', f.id, 'nom', f.full_name, 'role', f.headline, 'email', u.email,
        'doublon', (select x.id from profiles x
                    where x.owner_id is null and x.kind = f.kind
                      and lower(trim(x.full_name)) = lower(trim(f.full_name)) limit 1))
        order by f.created_at), '[]')
      from profiles f join auth.users u on u.id = f.owner_id
      where f.status = 'pending'));
end $$;

create function public.admin_confirm_proof(p_membership uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not app.has_role('adhesions') then raise exception 'Réservé à l''équipe adhésions'; end if;
  update student_verifications set status = 'validee', reviewed_by = auth.uid(), reviewed_at = now()
    where membership_id = p_membership;
  if not found then
    insert into student_verifications (membership_id, status, reviewed_by, reviewed_at)
    values (p_membership, 'validee', auth.uid(), now());
  end if;
  perform app.log('justificatif_verifie', 'memberships', p_membership::text);
end $$;

-- La personne figurait déjà dans l'annuaire : on garde l'ancienne fiche, reliée à son compte,
-- complétée par ce qu'elle vient de saisir.
create function public.admin_merge_profile(p_new uuid, p_existing uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare n profiles; e profiles;
begin
  if not app.has_role('adhesions') then raise exception 'Réservé à l''équipe adhésions'; end if;
  select * into n from profiles where id = p_new and owner_id is not null and status = 'pending';
  select * into e from profiles where id = p_existing and owner_id is null;
  if n.id is null or e.id is null or n.kind <> e.kind then
    raise exception 'Ces deux fiches ne peuvent pas être réunies';
  end if;
  update profile_details set profile_id = e.id where profile_id = n.id;
  if exists (select 1 from profile_territories where profile_id = n.id) then
    delete from profile_territories where profile_id = e.id;
    update profile_territories set profile_id = e.id where profile_id = n.id;
  end if;
  if exists (select 1 from profile_sectors where profile_id = n.id) then
    delete from profile_sectors where profile_id = e.id;
    update profile_sectors set profile_id = e.id where profile_id = n.id;
  end if;
  update profile_professions set profile_id = e.id where profile_id = n.id;
  delete from profiles where id = n.id;
  update profiles set owner_id = n.owner_id,
    stage_name = coalesce(n.stage_name, e.stage_name),
    headline = coalesce(n.headline, e.headline),
    commune = coalesce(n.commune, e.commune)
    where id = e.id;
  perform app.log('fiches_reunies', 'profiles', e.id::text,
    jsonb_build_object('compte', n.owner_id));
end $$;
