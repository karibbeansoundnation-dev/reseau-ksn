-- Invitation à l'espace envoyée après un paiement HelloAsso validé.
-- La base ne fait que contrôler le droit (équipe adhésions) et écrire au journal :
-- l'e-mail lui-même part de la fonction serveur api/invitation.js.

create function public.admin_invite_member(p_email text, p_prenom text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not app.has_role('adhesions') then raise exception 'Réservé à l''équipe adhésions'; end if;
  if p_email is null or lower(trim(p_email)) !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'Adresse e-mail invalide';
  end if;
  perform app.log('invitation_espace', 'invitation', lower(trim(p_email)),
    jsonb_build_object('prenom', left(coalesce(trim(p_prenom), ''), 80)));
end $$;
revoke all on function public.admin_invite_member(text, text) from public, anon;
grant execute on function public.admin_invite_member(text, text) to authenticated;
