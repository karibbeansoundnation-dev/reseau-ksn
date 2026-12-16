-- Espace Adhérent KSN : référentiels, annuaire et adhésions.
-- Tous les droits sont posés ici, dans la base : l'interface ne fait que les refléter.
-- Le schéma « app » n'est pas exposé par l'API : il porte les fonctions internes.

-- Depuis 2026, un nouveau projet Supabase n'ouvre plus les tables à l'API d'office.
-- On l'écrit ici : lecture pour les visiteurs, écriture pour les comptes connectés.
-- Ce sont ensuite les règles RLS qui décident, ligne par ligne.
alter default privileges in schema public grant select on tables to anon;
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema public
  grant execute on functions to anon, authenticated, service_role;

create schema app;
revoke all on schema app from public;
grant usage on schema app to anon, authenticated, service_role;

create function app.today() returns date language sql stable as $$
  select (now() at time zone 'America/Martinique')::date
$$;

-- ---------------------------------------------------------------- Réglages et listes

create table public.settings (
  key text primary key,
  value jsonb not null,
  label text not null
);

create function app.setting_bool(p_key text, p_default boolean) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select value = 'true'::jsonb from settings where key = p_key), p_default)
$$;

create function app.setting_int(p_key text, p_default int) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select (value #>> '{}')::int from settings where key = p_key), p_default)
$$;

create table public.territories (
  id bigint generated always as identity primary key,
  name text not null unique,
  main boolean not null default false,
  position int not null default 100,
  active boolean not null default true
);

create table public.sectors (
  id bigint generated always as identity primary key,
  name text not null unique,
  position int not null default 100,
  active boolean not null default true
);

create table public.professions (
  id bigint generated always as identity primary key,
  name text not null unique,
  position int not null default 100,
  active boolean not null default true
);

-- ---------------------------------------------------------------- Rôles et comptes

create type public.admin_role as enum
  ('super_admin', 'adhesions', 'editorial', 'evenements', 'partenariats', 'moderateur');

create table public.admin_roles (
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.admin_role not null,
  primary key (user_id, role)
);

create table public.account_flags (
  user_id uuid primary key references auth.users (id) on delete cascade,
  suspended boolean not null default false,
  forum_suspended_until timestamptz,
  note text
);

-- Journal : aucune écriture ni effacement possible depuis l'API.
create table public.audit_logs (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  action text not null,
  target_type text,
  target_id text,
  details jsonb
);

create function app.has_role(variadic roles public.admin_role[]) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from admin_roles
    where user_id = auth.uid() and (role = any (roles) or role = 'super_admin')
  )
$$;

create function app.is_staff() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from admin_roles where user_id = auth.uid())
$$;

create function app.is_suspended(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from account_flags where user_id = p_user and suspended)
$$;

create function app.log(p_action text, p_type text, p_target text, p_details jsonb default null)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into audit_logs (actor_id, action, target_type, target_id, details)
  values (auth.uid(), p_action, p_type, p_target, p_details)
$$;
revoke all on function app.log(text, text, text, jsonb) from public;

create function app.audit_row() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  if auth.uid() is not null then
    perform app.log(lower(tg_op), tg_table_name,
      coalesce(r ->> 'id', r ->> 'user_id', r ->> 'key'));
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------- Annuaire

-- Aucune coordonnée (e-mail, téléphone, lien) dans les champs visibles de tous :
-- la mise en relation passe par la messagerie.
create function app.has_contact(t text) returns boolean language sql immutable as $$
  select coalesce(
    t ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}'
    or t ~ '(\d[ .-]?){9,}'
    or t ~* '(https?://|www\.)', false)
$$;

create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  -- vide pour les fiches reprises de l'annuaire actuel, pas encore reliées à un compte
  owner_id uuid references auth.users (id) on delete cascade,
  kind text not null default 'person' check (kind in ('person', 'structure')),
  full_name text not null check (length(trim(full_name)) between 2 and 120),
  stage_name text check (length(stage_name) <= 120),
  headline text check (length(headline) <= 400),
  commune text check (length(commune) <= 80),
  photo_path text,
  status text not null default 'pending' check (status in ('pending', 'published', 'hidden')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, kind),
  constraint pas_de_coordonnees_publiques
    check (not app.has_contact(concat_ws(' ', full_name, stage_name, headline, commune)))
);

-- Informations enrichies : réservées au titulaire, aux adhérents et à l'équipe.
create table public.profile_details (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  bio text check (length(bio) <= 3000),
  skills text[] not null default '{}',
  genres text[] not null default '{}',
  interventions text,
  years_experience int check (years_experience between 0 and 80),
  projects text,
  links jsonb not null default '[]',
  languages text[] not null default '{}',
  available boolean
);

create table public.profile_territories (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  territory_id bigint not null references public.territories (id),
  primary key (profile_id, territory_id)
);

create table public.profile_sectors (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  sector_id bigint not null references public.sectors (id),
  primary key (profile_id, sector_id)
);

create table public.profile_professions (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  profession_id bigint not null references public.professions (id),
  is_main boolean not null default false,
  primary key (profile_id, profession_id)
);

-- Poto-mitan : la fiche de la structure reliée à celle de sa ou son responsable.
create table public.organization_members (
  structure_id uuid not null references public.profiles (id) on delete cascade,
  person_id uuid not null references public.profiles (id) on delete cascade,
  role text,
  primary key (structure_id, person_id)
);

create function app.owns_profile(p_profile uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from profiles where id = p_profile and owner_id = auth.uid())
$$;

create function app.guard_profile() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if auth.uid() is not null and not app.has_role('adhesions', 'moderateur') then
    if tg_op = 'INSERT' then
      new.status := 'pending';
    elsif new.status is distinct from old.status
       or new.owner_id is distinct from old.owner_id
       or new.kind is distinct from old.kind then
      raise exception 'Seul un administrateur peut changer ce champ';
    end if;
  end if;
  return new;
end $$;

create trigger guard_profile before insert or update on public.profiles
  for each row execute function app.guard_profile();

-- ---------------------------------------------------------------- Formules et adhésions

create table public.membership_plans (
  id bigint generated always as identity primary key,
  code text not null unique,
  name text not null,
  audience text not null check (audience in ('individual', 'student', 'structure')),
  price_cents int not null check (price_cents >= 0),
  duration_months int not null default 12 check (duration_months > 0),
  fixed_end_date date,
  active boolean not null default true,
  statutory_category text,
  voting_right boolean,          -- vide tant que le Bureau n'a pas tranché
  helloasso_tier text unique,
  needs_school boolean not null default false,
  needs_proof boolean not null default false,
  benefits jsonb not null default '[]',   -- [{ "label": …, "status": "actif" | "a_venir" }]
  position int not null default 100
);

-- L'offre de lancement n'est pas une formule : c'est un statut qui s'ajoute à une formule.
create table public.launch_offers (
  id bigint generated always as identity primary key,
  name text not null,
  badge_name text not null,
  page_title text not null,
  price_cents int,               -- vide : prix de la formule de base
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on),
  helloasso_tier text unique,
  plan_codes text[] not null,
  duration_months int,
  fixed_end_date date,
  active boolean not null default true
);

create function app.launch_open(o public.launch_offers, d date) returns boolean
language sql immutable as $$
  select o.active and d between o.starts_on and o.ends_on
$$;

create type public.membership_status as enum (
  'demande', 'attente_paiement', 'payee_attente_validation',
  'active', 'expiree', 'annulee', 'remboursee', 'suspendue'
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,  -- la comptabilité reste
  plan_id bigint not null references public.membership_plans (id),
  launch_offer_id bigint references public.launch_offers (id),
  status public.membership_status not null,
  school text,
  amount_cents int,
  starts_on date,
  ends_on date,
  validated_at timestamptz,
  validated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (status <> 'active' or (starts_on is not null and ends_on is not null))
);

create unique index une_demande_en_cours on public.memberships (user_id)
  where status in ('demande', 'attente_paiement', 'payee_attente_validation');
create index memberships_user on public.memberships (user_id, status, ends_on);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid references public.memberships (id) on delete set null,
  source text not null check (source in ('helloasso', 'csv', 'manuel')),
  external_id text not null,
  payer_email text,
  amount_cents int not null,
  tier text,
  state text not null check (state in ('authorized', 'refunded', 'canceled')),
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (source, external_id)  -- une notification reçue deux fois ne compte qu'une fois
);

create table public.launch_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  launch_offer_id bigint not null references public.launch_offers (id),
  membership_id uuid references public.memberships (id) on delete set null,
  granted_at timestamptz not null default now(),
  public_consent boolean not null default false,
  instagram_status text not null default 'a_preparer'
    check (instagram_status in ('a_preparer', 'visuel_pret', 'programmee', 'publiee')),
  instagram_url text
);

create table public.student_verifications (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.memberships (id) on delete cascade,
  file_path text,
  status text not null default 'a_verifier' check (status in ('a_verifier', 'validee', 'refusee')),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

-- Une adhésion est active si elle l'est en base ET si la date du jour (Martinique) la couvre :
-- l'expiration ne dépend d'aucune tâche planifiée.
create function app.member_active(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select not app.is_suspended(p_user) and exists (
    select 1 from memberships
    where user_id = p_user and status = 'active'
      and app.today() between starts_on and ends_on
  )
$$;

create function app.is_member() returns boolean language sql stable as $$
  select auth.uid() is not null and app.member_active(auth.uid())
$$;

create function app.is_structure_member(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select app.member_active(p_user) and exists (
    select 1 from memberships m join membership_plans p on p.id = m.plan_id
    where m.user_id = p_user and m.status = 'active'
      and app.today() between m.starts_on and m.ends_on and p.audience = 'structure'
  )
$$;

create function app.proof_ok(p_membership uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from student_verifications
                 where membership_id = p_membership and status = 'validee')
$$;

create function app.activate(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  m memberships; p membership_plans; o launch_offers;
  v_start date; v_end date;
begin
  select * into m from memberships where id = p_id for update;
  select * into p from membership_plans where id = m.plan_id;
  select * into o from launch_offers where id = m.launch_offer_id;
  -- renouvellement anticipé : la nouvelle période commence après la précédente
  select greatest(app.today(), coalesce(max(ends_on) + 1, app.today())) into v_start
    from memberships where user_id = m.user_id and id <> m.id and status = 'active';
  v_end := coalesce(o.fixed_end_date, p.fixed_end_date,
    (v_start + make_interval(months => coalesce(o.duration_months, p.duration_months)))::date - 1);
  update memberships set status = 'active', starts_on = v_start, ends_on = v_end where id = p_id;
  if m.launch_offer_id is not null then
    insert into launch_members (user_id, launch_offer_id, membership_id)
    values (m.user_id, m.launch_offer_id, m.id) on conflict (user_id) do nothing;
  end if;
  perform app.log('adhesion_activee', 'memberships', p_id::text);
end $$;
revoke all on function app.activate(uuid) from public;

create function public.request_membership(
  p_plan text, p_launch boolean default false, p_school text default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare p membership_plans; o launch_offers; v_id uuid;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  select * into p from membership_plans where code = p_plan and active;
  if not found then raise exception 'Formule indisponible'; end if;
  if p.needs_school and coalesce(trim(p_school), '') = '' then
    raise exception 'Établissement ou formation obligatoire';
  end if;
  if p_launch then
    select * into o from launch_offers x
      where app.launch_open(x, app.today()) and p.code = any (x.plan_codes) limit 1;
    if not found then raise exception 'Offre de lancement indisponible'; end if;
  end if;
  if exists (select 1 from memberships where user_id = auth.uid()
             and status in ('demande', 'attente_paiement', 'payee_attente_validation')) then
    raise exception 'Une demande est déjà en cours';
  end if;
  insert into memberships (user_id, plan_id, launch_offer_id, school, amount_cents, status)
  values (auth.uid(), p.id, o.id, nullif(trim(p_school), ''),
    coalesce(o.price_cents, p.price_cents),
    case when app.setting_bool('validation_avant_paiement', true)
         then 'demande' else 'attente_paiement' end::membership_status)
  returning id into v_id;
  return v_id;
end $$;

create function app.apply_payment(p_payment uuid, p_user uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  pay payments; p membership_plans; o launch_offers; m memberships;
begin
  select * into pay from payments where id = p_payment for update;
  if pay.membership_id is not null then return 'deja_rattache'; end if;
  if pay.state <> 'authorized' then return 'paiement_non_valable'; end if;
  if p_user is null then return 'a_rapprocher'; end if;

  select * into m from memberships
    where user_id = p_user and status in ('demande', 'attente_paiement')
    order by created_at desc limit 1;

  select * into o from launch_offers where helloasso_tier = pay.tier;
  if found then
    if not app.launch_open(o, (pay.paid_at at time zone 'America/Martinique')::date) then
      return 'a_rapprocher';
    end if;
    select * into p from membership_plans where code = any (o.plan_codes)
      order by (id = m.plan_id) desc nulls last, position limit 1;
  else
    select * into p from membership_plans where helloasso_tier = pay.tier;
  end if;

  if p.id is null
     or (m.id is not null and m.plan_id <> p.id)
     or pay.amount_cents < coalesce(o.price_cents, p.price_cents) then
    return 'a_rapprocher';
  end if;

  if m.id is null then
    if exists (select 1 from memberships
               where user_id = p_user and status = 'payee_attente_validation') then
      return 'a_rapprocher';
    end if;
    insert into memberships (user_id, plan_id, status)
    values (p_user, p.id, 'demande') returning * into m;
  end if;

  update payments set membership_id = m.id where id = pay.id;
  update memberships set launch_offer_id = coalesce(launch_offer_id, o.id),
    amount_cents = pay.amount_cents where id = m.id;

  if (m.validated_at is not null or app.setting_bool('activation_automatique', false))
     and (not p.needs_proof or app.proof_ok(m.id)) then
    perform app.activate(m.id);
    return 'active';
  end if;
  update memberships set status = 'payee_attente_validation' where id = m.id;
  return 'attente_validation';
end $$;
revoke all on function app.apply_payment(uuid, uuid) from public;

-- Appelée uniquement par le serveur, après vérification du paiement auprès de HelloAsso.
create function public.record_payment(
  p_source text, p_external_id text, p_email text, p_amount_cents int,
  p_tier text, p_state text, p_paid_at timestamptz default now())
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_user uuid; pay payments;
begin
  insert into payments (source, external_id, payer_email, amount_cents, tier, state, paid_at)
  values (p_source, p_external_id, lower(p_email), p_amount_cents, p_tier, p_state, p_paid_at)
  on conflict (source, external_id) do nothing returning id into v_id;

  if v_id is null then
    select * into pay from payments
      where source = p_source and external_id = p_external_id for update;
    if p_state in ('refunded', 'canceled') and pay.state = 'authorized' then
      update payments set state = p_state where id = pay.id;
      if not exists (select 1 from payments
                     where membership_id = pay.membership_id and state = 'authorized') then
        update memberships set status = 'remboursee' where id = pay.membership_id;
        delete from launch_members where membership_id = pay.membership_id;
        perform app.log('adhesion_remboursee', 'memberships', pay.membership_id::text);
      end if;
      return 'rembourse';
    end if;
    return 'doublon';
  end if;

  if p_state <> 'authorized' then return 'enregistre'; end if;
  -- seule une adresse confirmée permet de rattacher un paiement à un compte
  select id into v_user from auth.users
    where lower(email) = lower(p_email) and email_confirmed_at is not null;
  return app.apply_payment(v_id, v_user);
end $$;
revoke all on function public.record_payment(text, text, text, int, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.record_payment(text, text, text, int, text, text, timestamptz)
  to service_role;

create function public.admin_validate_membership(
  p_id uuid, p_paid_elsewhere boolean default false)
returns public.membership_status
language plpgsql security definer set search_path = public, pg_temp as $$
declare m memberships; p membership_plans;
begin
  if not app.has_role('adhesions') then raise exception 'Réservé à l''équipe adhésions'; end if;
  select * into m from memberships where id = p_id for update;
  if m.id is null or m.status not in ('demande', 'attente_paiement', 'payee_attente_validation')
    then raise exception 'Cette adhésion ne peut pas être validée'; end if;
  select * into p from membership_plans where id = m.plan_id;
  if p.needs_proof and not app.proof_ok(m.id) then
    raise exception 'Justificatif non vérifié';
  end if;
  update memberships set validated_at = now(), validated_by = auth.uid() where id = m.id;
  if p_paid_elsewhere
     or exists (select 1 from payments where membership_id = m.id and state = 'authorized') then
    perform app.activate(m.id);
  else
    update memberships set status = 'attente_paiement' where id = m.id;
  end if;
  perform app.log('adhesion_validee', 'memberships', m.id::text,
    jsonb_build_object('regle_hors_ligne', p_paid_elsewhere));
  return (select status from memberships where id = m.id);
end $$;

create function public.admin_set_membership_status(
  p_id uuid, p_status public.membership_status, p_reason text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not app.has_role('adhesions') then raise exception 'Réservé à l''équipe adhésions'; end if;
  if p_status not in ('annulee', 'suspendue', 'active') then
    raise exception 'Statut non modifiable à la main';
  end if;
  update memberships set status = p_status where id = p_id;
  perform app.log('adhesion_' || p_status, 'memberships', p_id::text,
    jsonb_build_object('motif', p_reason));
end $$;

create function public.admin_attach_payment(p_payment uuid, p_user uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not app.has_role('adhesions') then raise exception 'Réservé à l''équipe adhésions'; end if;
  perform app.log('paiement_rapproche', 'payments', p_payment::text,
    jsonb_build_object('compte', p_user));
  return app.apply_payment(p_payment, p_user);
end $$;

-- Relie à un compte une fiche reprise de l'annuaire actuel.
create function public.admin_link_profile(p_profile uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not app.has_role('adhesions') then raise exception 'Réservé à l''équipe adhésions'; end if;
  update profiles set owner_id = p_user where id = p_profile and owner_id is null;
  if not found then raise exception 'Fiche introuvable ou déjà reliée'; end if;
  perform app.log('fiche_reliee', 'profiles', p_profile::text,
    jsonb_build_object('compte', p_user));
end $$;

create function public.launch_offers_on_sale() returns setof public.launch_offers
language sql stable security definer set search_path = public, pg_temp as $$
  select * from launch_offers o where app.launch_open(o, app.today())
$$;

create function public.set_launch_consent(p_consent boolean) returns void
language sql security definer set search_path = public, pg_temp as $$
  update launch_members set public_consent = p_consent where user_id = auth.uid()
$$;

-- Badges d'une fiche. Le badge de lancement reste après l'expiration.
create function public.profile_badges(p_profile uuid) returns text[]
language sql stable security definer set search_path = public, pg_temp as $$
  select array_remove(array[
    case when app.member_active(p.owner_id) then 'Membre KSN' end,
    (select o.badge_name from launch_members l join launch_offers o on o.id = l.launch_offer_id
      where l.user_id = p.owner_id)
  ], null)
  from profiles p
  where p.id = p_profile and (p.status = 'published' or p.owner_id = auth.uid())
$$;

-- Page publique des premiers membres : uniquement avec leur accord.
create function public.launch_members_public()
returns table (profile_id uuid, full_name text, headline text, badge_name text)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.id, p.full_name, p.headline, o.badge_name
  from launch_members l
  join launch_offers o on o.id = l.launch_offer_id
  join profiles p on p.owner_id = l.user_id and p.kind = 'person' and p.status = 'published'
  where l.public_consent and not app.is_suspended(l.user_id)
  order by l.granted_at
$$;

-- ---------------------------------------------------------------- Droits (RLS)

alter table public.settings enable row level security;
alter table public.territories enable row level security;
alter table public.sectors enable row level security;
alter table public.professions enable row level security;
alter table public.admin_roles enable row level security;
alter table public.account_flags enable row level security;
alter table public.audit_logs enable row level security;
alter table public.profiles enable row level security;
alter table public.profile_details enable row level security;
alter table public.profile_territories enable row level security;
alter table public.profile_sectors enable row level security;
alter table public.profile_professions enable row level security;
alter table public.organization_members enable row level security;
alter table public.membership_plans enable row level security;
alter table public.launch_offers enable row level security;
alter table public.memberships enable row level security;
alter table public.payments enable row level security;
alter table public.launch_members enable row level security;
alter table public.student_verifications enable row level security;

create policy lire on public.settings for select using (true);
create policy gerer on public.settings for all
  using (app.has_role('super_admin')) with check (app.has_role('super_admin'));

create policy lire on public.territories for select using (true);
create policy gerer on public.territories for all
  using (app.has_role('editorial')) with check (app.has_role('editorial'));
create policy lire on public.sectors for select using (true);
create policy gerer on public.sectors for all
  using (app.has_role('editorial')) with check (app.has_role('editorial'));
create policy lire on public.professions for select using (true);
create policy gerer on public.professions for all
  using (app.has_role('editorial')) with check (app.has_role('editorial'));

create policy lire on public.admin_roles for select
  using (user_id = auth.uid() or app.has_role('super_admin'));
create policy gerer on public.admin_roles for all
  using (app.has_role('super_admin')) with check (app.has_role('super_admin'));

create policy lire on public.account_flags for select
  using (user_id = auth.uid() or app.has_role('adhesions', 'moderateur'));
-- la modération ne suspend que le forum (fonction suspend_forum), jamais le compte
create policy gerer on public.account_flags for all
  using (app.has_role('adhesions')) with check (app.has_role('adhesions'));

create policy lire on public.audit_logs for select using (app.has_role('super_admin'));

create policy lire on public.profiles for select using (
  (status = 'published' and not app.is_suspended(owner_id))
  or owner_id = auth.uid() or app.has_role('adhesions', 'moderateur'));
create policy creer on public.profiles for insert with check (
  (owner_id = auth.uid() and (kind = 'person' or app.is_structure_member(auth.uid())))
  or app.has_role('adhesions'));
create policy modifier on public.profiles for update
  using (owner_id = auth.uid() or app.has_role('adhesions', 'moderateur'))
  with check (owner_id = auth.uid() or app.has_role('adhesions', 'moderateur'));
create policy supprimer on public.profiles for delete
  using (owner_id = auth.uid() or app.has_role('adhesions'));

create policy lire on public.profile_details for select using (
  app.owns_profile(profile_id) or app.has_role('adhesions', 'moderateur')
  or (app.is_member() and exists (
        select 1 from public.profiles p where p.id = profile_id and p.status = 'published')));
create policy gerer on public.profile_details for all
  using (app.owns_profile(profile_id) or app.has_role('adhesions'))
  with check (app.owns_profile(profile_id) or app.has_role('adhesions'));

-- les listes d'une fiche suivent la visibilité de la fiche
create policy lire on public.profile_territories for select
  using (exists (select 1 from public.profiles p where p.id = profile_id));
create policy gerer on public.profile_territories for all
  using (app.owns_profile(profile_id) or app.has_role('adhesions'))
  with check (app.owns_profile(profile_id) or app.has_role('adhesions'));
create policy lire on public.profile_sectors for select
  using (exists (select 1 from public.profiles p where p.id = profile_id));
create policy gerer on public.profile_sectors for all
  using (app.owns_profile(profile_id) or app.has_role('adhesions'))
  with check (app.owns_profile(profile_id) or app.has_role('adhesions'));
create policy lire on public.profile_professions for select
  using (exists (select 1 from public.profiles p where p.id = profile_id));
create policy gerer on public.profile_professions for all
  using (app.owns_profile(profile_id) or app.has_role('adhesions'))
  with check (app.owns_profile(profile_id) or app.has_role('adhesions'));
create policy lire on public.organization_members for select
  using (exists (select 1 from public.profiles p where p.id = structure_id));
create policy gerer on public.organization_members for all
  using ((app.owns_profile(structure_id) and app.owns_profile(person_id))
         or app.has_role('adhesions'))
  with check ((app.owns_profile(structure_id) and app.owns_profile(person_id))
         or app.has_role('adhesions'));

create policy lire on public.membership_plans for select
  using (active or app.has_role('adhesions'));
create policy gerer on public.membership_plans for all
  using (app.has_role('adhesions')) with check (app.has_role('adhesions'));

create policy lire on public.launch_offers for select using (true);
create policy gerer on public.launch_offers for all
  using (app.has_role('adhesions')) with check (app.has_role('adhesions'));

-- adhésions et paiements : lecture seule ; toute écriture passe par les fonctions ci-dessus
create policy lire on public.memberships for select
  using (user_id = auth.uid() or app.has_role('adhesions'));
create policy lire on public.payments for select using (
  app.has_role('adhesions') or exists (
    select 1 from public.memberships m where m.id = membership_id and m.user_id = auth.uid()));

create policy lire on public.launch_members for select
  using (user_id = auth.uid() or app.has_role('adhesions', 'editorial'));
create policy suivre on public.launch_members for update
  using (app.has_role('adhesions', 'editorial'))
  with check (app.has_role('adhesions', 'editorial'));

create policy lire on public.student_verifications for select using (
  app.has_role('adhesions') or exists (
    select 1 from public.memberships m where m.id = membership_id and m.user_id = auth.uid()));
create policy deposer on public.student_verifications for insert with check (
  app.has_role('adhesions') or (
    status = 'a_verifier' and reviewed_by is null and exists (
      select 1 from public.memberships m
      where m.id = membership_id and m.user_id = auth.uid())));
create policy verifier on public.student_verifications for update
  using (app.has_role('adhesions')) with check (app.has_role('adhesions'));

create trigger audit after insert or update or delete on public.settings
  for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.admin_roles
  for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.account_flags
  for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.membership_plans
  for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.launch_offers
  for each row execute function app.audit_row();
create trigger audit after update on public.student_verifications
  for each row execute function app.audit_row();
create trigger audit after update of status on public.profiles
  for each row execute function app.audit_row();
