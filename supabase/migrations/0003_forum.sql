-- Forum des membres : réservé aux adhérents actifs, vérifié dans la base.

create table public.forum_categories (
  id bigint generated always as identity primary key,
  name text not null unique,
  description text,
  position int not null default 100,
  audience text not null default 'membres' check (audience in ('membres', 'structures', 'bureau')),
  writers text not null default 'membres' check (writers in ('membres', 'equipe')),
  active boolean not null default true
);

create table public.forum_threads (
  id uuid primary key default gen_random_uuid(),
  category_id bigint not null references public.forum_categories (id),
  author_id uuid references auth.users (id) on delete set null,
  title text not null check (length(trim(title)) between 3 and 160),
  tags text[] not null default '{}',
  pinned boolean not null default false,
  locked boolean not null default false,
  hidden boolean not null default false,
  solved_post_id uuid,
  created_at timestamptz not null default now(),
  last_post_at timestamptz not null default now()
);
create index threads_categorie on public.forum_threads (category_id, last_post_at desc);

create table public.forum_posts (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.forum_threads (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  body text not null check (length(trim(body)) between 1 and 10000),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  search tsvector generated always as (to_tsvector('french', body)) stored
);
create index posts_fil on public.forum_posts (thread_id, created_at);
create index posts_recherche on public.forum_posts using gin (search);

create table public.forum_post_reactions (
  post_id uuid not null references public.forum_posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('utile', 'merci')),
  primary key (post_id, user_id, kind)
);

create table public.forum_mentions (
  post_id uuid not null references public.forum_posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  primary key (post_id, user_id)
);

create table public.forum_subscriptions (
  user_id uuid not null references auth.users (id) on delete cascade,
  thread_id uuid not null references public.forum_threads (id) on delete cascade,
  frequency text not null default 'immediate'
    check (frequency in ('immediate', 'quotidien', 'hebdomadaire', 'aucune')),
  primary key (user_id, thread_id)
);

create table public.forum_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.forum_posts (id) on delete cascade,
  reporter_id uuid references auth.users (id) on delete set null,
  reason text not null check (length(trim(reason)) between 3 and 500),
  status text not null default 'ouvert' check (status in ('ouvert', 'traite')),
  created_at timestamptz not null default now()
);

create table public.forum_charter_acceptances (
  user_id uuid not null references auth.users (id) on delete cascade,
  version int not null,
  accepted_at timestamptz not null default now(),
  primary key (user_id, version)
);

create function app.can_read_category(p_category bigint) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select app.has_role('moderateur') or exists (
    select 1 from forum_categories c
    where c.id = p_category and c.active and (
      (c.audience = 'membres' and app.is_member())
      or (c.audience = 'structures' and app.is_structure_member(auth.uid()))
      or (c.audience = 'bureau' and app.is_staff())))
$$;

-- Charte acceptée, pas de suspension, compte assez ancien.
create function app.can_publish(p_category bigint) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select app.can_read_category(p_category)
    and (app.is_staff()
         or (select writers from forum_categories where id = p_category) = 'membres')
    and exists (select 1 from forum_charter_acceptances
                where user_id = auth.uid()
                  and version >= app.setting_int('version_charte_forum', 1))
    and not exists (select 1 from account_flags
                    where user_id = auth.uid() and forum_suspended_until > now())
    and (app.is_staff() or exists (
          select 1 from auth.users where id = auth.uid() and created_at <= now()
          - make_interval(hours => app.setting_int('delai_publication_nouveau_compte_heures', 24))))
$$;

create function app.can_reply(p_thread uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from forum_threads t
    where t.id = p_thread and not t.locked and not t.hidden and app.can_publish(t.category_id))
$$;

create function app.check_post() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' then
    if new.body is distinct from old.body then new.edited_at := now(); end if;
  elsif (select count(*) from forum_posts
         where author_id = new.author_id and created_at > now() - interval '1 hour')
        >= app.setting_int('limite_publications_par_heure', 20) then
    raise exception 'Trop de publications, réessayez plus tard';
  end if;
  if (select count(*) from regexp_matches(new.body, '(https?://|www\.)', 'gi'))
     > app.setting_int('liens_max_par_message', 3) then
    raise exception 'Trop de liens dans le message';
  end if;
  return new;
end $$;
create trigger controle before insert or update on public.forum_posts
  for each row execute function app.check_post();

create function app.on_post() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update forum_threads set last_post_at = new.created_at where id = new.thread_id;
  insert into notifications (user_id, kind, data)
  select s.user_id, 'reponse_forum', jsonb_build_object('sujet', new.thread_id, 'message', new.id)
  from forum_subscriptions s
  where s.thread_id = new.thread_id and s.frequency = 'immediate'
    and s.user_id <> new.author_id and app.member_active(s.user_id);
  insert into forum_subscriptions (user_id, thread_id)
  values (new.author_id, new.thread_id) on conflict do nothing;
  return null;
end $$;
create trigger apres_publication after insert on public.forum_posts
  for each row execute function app.on_post();

create function app.on_mention() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into notifications (user_id, kind, data)
  select new.user_id, 'mention_forum', jsonb_build_object('sujet', p.thread_id, 'message', p.id)
  from forum_posts p
  where p.id = new.post_id and p.author_id <> new.user_id and app.member_active(new.user_id);
  return null;
end $$;
create trigger apres_mention after insert on public.forum_mentions
  for each row execute function app.on_mention();

create function public.create_thread(
  p_category bigint, p_title text, p_body text, p_tags text[] default '{}')
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if not app.can_publish(p_category) then
    raise exception 'Publication impossible dans cette catégorie';
  end if;
  insert into forum_threads (category_id, author_id, title, tags)
  values (p_category, auth.uid(), p_title, p_tags) returning id into v_id;
  insert into forum_posts (thread_id, author_id, body) values (v_id, auth.uid(), p_body);
  return v_id;
end $$;

create function public.mark_solution(p_post uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update forum_threads t set solved_post_id = p_post
  from forum_posts p
  where p.id = p_post and t.id = p.thread_id
    and ((t.author_id = auth.uid() and app.is_member()) or app.has_role('moderateur'));
  if not found then raise exception 'Action non autorisée'; end if;
end $$;

create function public.moderate_forum(
  p_target text, p_id uuid, p_action text, p_reason text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not app.has_role('moderateur') then raise exception 'Réservé à la modération'; end if;
  if p_target = 'sujet' and p_action in ('masquer', 'afficher') then
    update forum_threads set hidden = (p_action = 'masquer') where id = p_id;
  elsif p_target = 'sujet' and p_action in ('epingler', 'desepingler') then
    update forum_threads set pinned = (p_action = 'epingler') where id = p_id;
  elsif p_target = 'sujet' and p_action in ('verrouiller', 'deverrouiller') then
    update forum_threads set locked = (p_action = 'verrouiller') where id = p_id;
  elsif p_target = 'sujet' and p_action = 'supprimer' then
    delete from forum_threads where id = p_id;
  elsif p_target = 'message' and p_action in ('masquer', 'afficher') then
    update forum_posts set hidden = (p_action = 'masquer') where id = p_id;
    update forum_reports set status = 'traite' where post_id = p_id;
  elsif p_target = 'message' and p_action = 'supprimer' then
    delete from forum_posts where id = p_id;
  else
    raise exception 'Action inconnue';
  end if;
  perform app.log('forum_' || p_action, p_target, p_id::text,
    jsonb_build_object('motif', p_reason));
end $$;

create function public.suspend_forum(p_user uuid, p_until timestamptz, p_reason text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not app.has_role('moderateur') then raise exception 'Réservé à la modération'; end if;
  insert into account_flags (user_id, forum_suspended_until) values (p_user, p_until)
  on conflict (user_id) do update set forum_suspended_until = excluded.forum_suspended_until;
  perform app.log('forum_suspension', 'users', p_user::text,
    jsonb_build_object('jusqu_au', p_until, 'motif', p_reason));
end $$;

-- Page de présentation pour les non-adhérents : des nombres, aucun contenu.
create function public.forum_overview() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'sujets', (select count(*) from forum_threads where not hidden),
    'membres_actifs_30_jours', (select count(distinct author_id) from forum_posts
                                where created_at > now() - interval '30 days'))
$$;

-- Signature des messages : le nom reste affiché même si l'adhésion de l'auteur a expiré.
create function public.author_cards(p_users uuid[])
returns table (user_id uuid, profile_id uuid, full_name text)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.owner_id, p.id, p.full_name from profiles p
  where p.owner_id = any (p_users) and p.kind = 'person'
    and (app.is_member() or app.is_staff())
$$;

alter table public.forum_categories enable row level security;
alter table public.forum_threads enable row level security;
alter table public.forum_posts enable row level security;
alter table public.forum_post_reactions enable row level security;
alter table public.forum_mentions enable row level security;
alter table public.forum_subscriptions enable row level security;
alter table public.forum_reports enable row level security;
alter table public.forum_charter_acceptances enable row level security;

create policy lire on public.forum_categories for select
  using (active or app.has_role('moderateur'));
create policy gerer on public.forum_categories for all
  using (app.has_role('moderateur')) with check (app.has_role('moderateur'));

create policy lire on public.forum_threads for select using (
  app.can_read_category(category_id) and (not hidden or app.has_role('moderateur')));

-- la visibilité d'un message découle de celle de son sujet
create policy lire on public.forum_posts for select using (
  exists (select 1 from public.forum_threads t where t.id = thread_id)
  and (not hidden or app.has_role('moderateur')));
create policy repondre on public.forum_posts for insert with check (
  author_id = auth.uid() and not hidden and app.can_reply(thread_id));
create policy corriger on public.forum_posts for update
  using (author_id = auth.uid() and app.can_reply(thread_id))
  with check (author_id = auth.uid());
create policy retirer on public.forum_posts for delete
  using (author_id = auth.uid() and app.can_reply(thread_id));
revoke insert, update on public.forum_posts from anon, authenticated;
grant insert (thread_id, author_id, body) on public.forum_posts to authenticated;
grant update (body) on public.forum_posts to authenticated;

create policy lire on public.forum_post_reactions for select
  using (exists (select 1 from public.forum_posts p where p.id = post_id));
create policy reagir on public.forum_post_reactions for insert with check (
  user_id = auth.uid() and app.is_member()
  and exists (select 1 from public.forum_posts p where p.id = post_id));
create policy retirer on public.forum_post_reactions for delete using (user_id = auth.uid());

create policy lire on public.forum_mentions for select
  using (exists (select 1 from public.forum_posts p where p.id = post_id));
create policy mentionner on public.forum_mentions for insert with check (
  exists (select 1 from public.forum_posts p
          where p.id = post_id and p.author_id = auth.uid()));

create policy gerer on public.forum_subscriptions for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid()
    and exists (select 1 from public.forum_threads t where t.id = thread_id));

create policy signaler on public.forum_reports for insert with check (
  reporter_id = auth.uid() and status = 'ouvert'
  and exists (select 1 from public.forum_posts p where p.id = post_id));
create policy lire on public.forum_reports for select using (app.has_role('moderateur'));
create policy traiter on public.forum_reports for update
  using (app.has_role('moderateur')) with check (app.has_role('moderateur'));

create policy lire on public.forum_charter_acceptances for select
  using (user_id = auth.uid() or app.has_role('moderateur'));
create policy accepter on public.forum_charter_acceptances for insert
  with check (user_id = auth.uid());
