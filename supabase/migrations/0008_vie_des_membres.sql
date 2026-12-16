-- La vie des membres : subventions, ressources, événements, liste des conversations.
-- Aucun dispositif de financement n'est prérempli : l'équipe les saisit après vérification.
-- Les replays se publient comme des ressources, donc réservés aux adhérents.

create table public.grants (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  funder text not null,
  description text,
  amount text,
  territories text,
  beneficiaries text,
  conditions text,
  documents text,
  opens_on date,
  deadline date,
  url text check (url ~ '^https://'),
  checked_on date not null default current_date,
  published boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.grant_tracking (
  user_id uuid not null references auth.users (id) on delete cascade,
  grant_id uuid not null references public.grants (id) on delete cascade,
  status text not null check (status in
    ('a_etudier', 'eligibilite', 'preparation', 'depose', 'attente', 'accorde', 'refuse')),
  primary key (user_id, grant_id)
);

create table public.resources (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null,
  kind text not null,
  description text,
  author text,
  version text,
  file_path text unique,
  url text check (url ~ '^https://'),
  published boolean not null default false,
  updated_on date not null default current_date,
  created_at timestamptz not null default now(),
  check (file_path is not null or url is not null)
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  kind text not null,
  description text,
  starts_at timestamptz not null,
  tz text not null default 'America/Martinique',
  place text,
  territory text,
  speakers text,
  program text,
  capacity int check (capacity > 0),
  conditions text,
  url text check (url ~ '^https://'),
  published boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.event_registrations (
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null check (status in ('inscrit', 'attente')),
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create function public.register_event(p_event uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare e events; v_status text;
begin
  if not app.is_member() then raise exception 'L''inscription est réservée aux adhérents'; end if;
  select * into e from events where id = p_event and published for update;
  if e.id is null or e.starts_at < now() then raise exception 'Inscriptions closes'; end if;
  v_status := case when e.capacity is not null and (select count(*) from event_registrations
      where event_id = e.id and status = 'inscrit') >= e.capacity
    then 'attente' else 'inscrit' end;
  insert into event_registrations (event_id, user_id, status)
  values (e.id, auth.uid(), v_status) on conflict do nothing;
  return (select status from event_registrations where event_id = e.id and user_id = auth.uid());
end $$;

-- Une place qui se libère revient à la première personne en attente.
create function app.promote_waiting() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.status = 'inscrit' then
    update event_registrations set status = 'inscrit'
    where (event_id, user_id) = (
      select event_id, user_id from event_registrations
      where event_id = old.event_id and status = 'attente' order by created_at limit 1);
  end if;
  return null;
end $$;
create trigger place_liberee after delete on public.event_registrations
  for each row execute function app.promote_waiting();

-- Nombre de places prises, sans révéler qui s'est inscrit.
create function public.event_places() returns table (event_id uuid, taken bigint)
language sql stable security definer set search_path = public, pg_temp as $$
  select r.event_id, count(*) from event_registrations r
  where r.status = 'inscrit' and auth.uid() is not null group by r.event_id
$$;

create function public.my_conversations()
returns table (id uuid, status text, reason text, other_user uuid, other_name text,
  other_profile uuid, last_body text, last_at timestamptz, unread boolean, from_me boolean,
  can_send boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.id, c.status, c.reason, o.uid, coalesce(f.full_name, 'Compte sans fiche'),
    case when f.status = 'published' then f.id end, m.body, c.last_message_at,
    coalesce(m.author_id is distinct from auth.uid()
      and (p.last_read_at is null or p.last_read_at < m.created_at), false),
    coalesce(c.created_by = auth.uid(), false), app.can_send(c.id)
  from conversation_participants p
  join conversations c on c.id = p.conversation_id
  cross join lateral (select case when c.created_by = auth.uid()
    then c.recipient_id else c.created_by end as uid) o
  left join profiles f on f.owner_id = o.uid and f.kind = 'person'
  left join lateral (select x.body, x.author_id, x.created_at from messages x
    where x.conversation_id = c.id order by x.created_at desc limit 1) m on true
  where p.user_id = auth.uid()
  order by c.last_message_at desc
$$;

-- Personne ayant déjà payé avant l'ouverture : ses 12 mois partent de la date du paiement.
create function public.admin_activate_from(p_id uuid, p_paid_on date) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare m memberships; v_months int;
begin
  if not app.has_role('adhesions') then raise exception 'Réservé à l''équipe adhésions'; end if;
  if p_paid_on is null or p_paid_on > app.today() or p_paid_on < app.today() - 366 then
    raise exception 'Date de paiement incorrecte';
  end if;
  perform public.admin_validate_membership(p_id, true);
  select * into m from memberships where id = p_id;
  select coalesce(o.duration_months, p.duration_months) into v_months
    from membership_plans p left join launch_offers o on o.id = m.launch_offer_id
    where p.id = m.plan_id;
  update memberships set starts_on = p_paid_on,
    ends_on = (p_paid_on + make_interval(months => v_months))::date - 1
    where id = p_id and status = 'active';
  perform app.log('adhesion_datee', 'memberships', p_id::text,
    jsonb_build_object('paye_le', p_paid_on));
end $$;

alter table public.grants enable row level security;
alter table public.grant_tracking enable row level security;
alter table public.resources enable row level security;
alter table public.events enable row level security;
alter table public.event_registrations enable row level security;

create policy lire on public.grants for select
  using ((published and app.is_member()) or app.has_role('editorial'));
create policy gerer on public.grants for all
  using (app.has_role('editorial')) with check (app.has_role('editorial'));

create policy gerer on public.grant_tracking for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid()
    and exists (select 1 from public.grants g where g.id = grant_id));

create policy lire on public.resources for select
  using ((published and app.is_member()) or app.has_role('editorial'));
create policy gerer on public.resources for all
  using (app.has_role('editorial')) with check (app.has_role('editorial'));

create policy lire on public.events for select
  using ((published and auth.uid() is not null) or app.has_role('evenements', 'editorial'));
create policy gerer on public.events for all
  using (app.has_role('evenements', 'editorial'))
  with check (app.has_role('evenements', 'editorial'));

create policy lire on public.event_registrations for select
  using (user_id = auth.uid() or app.has_role('evenements'));
create policy annuler on public.event_registrations for delete
  using (user_id = auth.uid() or app.has_role('evenements'));

-- Fichiers des ressources : coffre privé, 10 Mo par fichier.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ressources', 'ressources', false, 10485760, array[
  'application/pdf', 'image/png', 'image/jpeg',
  'application/msword', 'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation'])
on conflict (id) do nothing;

create policy ressources_lire on storage.objects for select to authenticated using (
  bucket_id = 'ressources' and (app.has_role('editorial') or (app.is_member() and exists (
    select 1 from public.resources r where r.file_path = name and r.published))));
create policy ressources_deposer on storage.objects for insert to authenticated
  with check (bucket_id = 'ressources' and app.has_role('editorial'));
create policy ressources_retirer on storage.objects for delete to authenticated
  using (bucket_id = 'ressources' and app.has_role('editorial'));

-- Charte du forum : proposition à faire valider par le Bureau.
insert into public.settings (key, value, label) values ('charte_forum', to_jsonb(array[
  'Je parle en mon nom et je reste courtois.',
  'Je ne fais ni publicité répétée ni démarchage.',
  'Je ne publie pas les coordonnées ou les documents d''une autre personne sans son accord.',
  'Je ne recopie pas à l''extérieur les échanges entre membres sans l''accord de leur auteur.',
  'L''équipe KSN peut masquer un message et suspendre l''accès au forum.'
]), 'Charte du forum');

-- Seul événement daté et annoncé à ce jour.
insert into public.events (title, kind, starts_at, tz, place, conditions, url, published) values (
  'Racines caribéennes, carrière indépendante', 'KSN Talk',
  '2026-12-20 18:00:00+01', 'Europe/Paris', 'Lab by DMG, Gentilly',
  '9 €, gratuit pour les membres une fois l''adhésion validée',
  'https://www.bizouk.com/events/details/racines-caribeennes-carriere-independant/135412', true);
