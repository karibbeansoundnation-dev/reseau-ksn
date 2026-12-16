-- Messagerie professionnelle et notifications.
-- L'équipe KSN n'a aucun droit de lecture sur les conversations : elle ne voit que
-- l'extrait d'un message signalé par l'une des personnes qui l'ont reçu.

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references auth.users (id) on delete set null,
  recipient_id uuid references auth.users (id) on delete set null,
  reason text not null check (reason in (
    'collaboration', 'prestataire', 'opportunite', 'devis', 'partenariat',
    'booking', 'financement', 'echange', 'autre')),
  status text not null check (status in ('demande', 'ouverte', 'refusee')),
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

create table public.conversation_participants (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  last_read_at timestamptz,
  archived boolean not null default false,
  muted boolean not null default false,
  primary key (conversation_id, user_id)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  body text not null check (length(trim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index messages_fil on public.messages (conversation_id, created_at);
create index messages_auteur on public.messages (author_id, created_at);

create table public.user_blocks (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table public.message_reports (
  id uuid primary key default gen_random_uuid(),
  message_id uuid references public.messages (id) on delete set null,
  reporter_id uuid references auth.users (id) on delete set null,
  author_id uuid references auth.users (id) on delete set null,
  excerpt text not null,
  reason text not null,
  status text not null default 'ouvert' check (status in ('ouvert', 'traite')),
  created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  data jsonb not null default '{}',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user on public.notifications (user_id, created_at desc);

create function app.blocked(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from user_blocks
    where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a))
$$;

create function app.in_conversation(p_conversation uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from conversation_participants
    where conversation_id = p_conversation and user_id = auth.uid())
$$;

-- Qui peut écrire : un adhérent actif, ou la personne qui a été contactée.
-- Une personne sans adhésion (ou expirée) n'écrit jamais dans un fil qu'elle a ouvert.
create function app.can_send(p_conversation uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from conversations c
    where c.id = p_conversation and c.status = 'ouverte'
      and auth.uid() in (c.created_by, c.recipient_id)
      and c.created_by is not null and c.recipient_id is not null
      and not app.blocked(c.created_by, c.recipient_id)
      and not app.is_suspended(auth.uid())
      and (app.is_member() or c.recipient_id = auth.uid())
  )
$$;

create function app.limit_messages() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if (select count(*) from messages
      where author_id = new.author_id and created_at > now() - interval '1 hour')
     >= app.setting_int('limite_messages_par_heure', 60) then
    raise exception 'Trop de messages envoyés, réessayez plus tard';
  end if;
  return new;
end $$;
create trigger limite before insert on public.messages
  for each row execute function app.limit_messages();

create function app.on_message() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update conversations set last_message_at = new.created_at where id = new.conversation_id;
  insert into notifications (user_id, kind, data)
  select p.user_id,
    case when c.status = 'demande' then 'demande_contact' else 'message' end,
    jsonb_build_object('conversation', c.id)
  from conversation_participants p join conversations c on c.id = p.conversation_id
  where p.conversation_id = new.conversation_id
    and p.user_id is distinct from new.author_id and not p.muted;
  return null;
end $$;
create trigger apres_message after insert on public.messages
  for each row execute function app.on_message();

create function public.start_conversation(p_profile uuid, p_reason text, p_body text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_to uuid; c conversations; v_id uuid;
begin
  if not app.is_member() then
    raise exception 'La prise de contact est réservée aux adhérents';
  end if;
  select owner_id into v_to from profiles where id = p_profile and status = 'published';
  if v_to is null then
    raise exception 'Cette fiche n''est pas encore reliée à un compte';
  end if;
  if v_to = auth.uid() then raise exception 'C''est votre propre fiche'; end if;
  if app.blocked(auth.uid(), v_to) or app.is_suspended(v_to) then
    raise exception 'Contact impossible';
  end if;

  select * into c from conversations
    where (created_by = auth.uid() and recipient_id = v_to)
       or (created_by = v_to and recipient_id = auth.uid())
    order by created_at desc limit 1;
  if c.id is not null then
    if c.status = 'refusee' then raise exception 'Contact impossible'; end if;
    if app.can_send(c.id) then
      insert into messages (conversation_id, author_id, body)
      values (c.id, auth.uid(), p_body);
    end if;
    return c.id;
  end if;

  if (select count(*) from conversations
      where created_by = auth.uid() and created_at > now() - interval '1 day')
     >= app.setting_int('limite_nouvelles_conversations_par_jour', 20) then
    raise exception 'Trop de nouvelles prises de contact aujourd''hui';
  end if;

  insert into conversations (created_by, recipient_id, reason, status)
  values (auth.uid(), v_to, p_reason,
    case when app.member_active(v_to)
              and not app.setting_bool('acceptation_entre_adherents', false)
         then 'ouverte' else 'demande' end)
  returning id into v_id;
  insert into conversation_participants (conversation_id, user_id)
  values (v_id, auth.uid()), (v_id, v_to);
  insert into messages (conversation_id, author_id, body) values (v_id, auth.uid(), p_body);
  return v_id;
end $$;

create function public.answer_request(p_conversation uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c conversations;
begin
  update conversations set status = case when p_accept then 'ouverte' else 'refusee' end
    where id = p_conversation and recipient_id = auth.uid() and status = 'demande'
    returning * into c;
  if c.id is null then raise exception 'Demande introuvable'; end if;
  insert into notifications (user_id, kind, data)
  select c.created_by,
    case when p_accept then 'demande_acceptee' else 'demande_refusee' end,
    jsonb_build_object('conversation', c.id)
  where c.created_by is not null;
end $$;

create function public.report_message(p_message uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare m messages;
begin
  select * into m from messages where id = p_message;
  if m.id is null or not app.in_conversation(m.conversation_id) then
    raise exception 'Message introuvable';
  end if;
  insert into message_reports (message_id, reporter_id, author_id, excerpt, reason)
  values (m.id, auth.uid(), m.author_id, m.body, p_reason);
end $$;

alter table public.conversations enable row level security;
alter table public.conversation_participants enable row level security;
alter table public.messages enable row level security;
alter table public.user_blocks enable row level security;
alter table public.message_reports enable row level security;
alter table public.notifications enable row level security;

create policy lire on public.conversations for select using (app.in_conversation(id));
create policy lire on public.conversation_participants for select
  using (app.in_conversation(conversation_id));
create policy regler on public.conversation_participants for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- seuls ces réglages sont modifiables : changer conversation_id ouvrirait le fil d'autrui
revoke update on public.conversation_participants from anon, authenticated;
grant update (last_read_at, archived, muted) on public.conversation_participants to authenticated;

create policy lire on public.messages for select using (app.in_conversation(conversation_id));
create policy ecrire on public.messages for insert
  with check (author_id = auth.uid() and app.can_send(conversation_id));
-- la date n'est pas au choix de l'expéditeur : elle sert à l'anti-spam
revoke insert on public.messages from anon, authenticated;
grant insert (conversation_id, author_id, body) on public.messages to authenticated;

create policy gerer on public.user_blocks for all
  using (blocker_id = auth.uid()) with check (blocker_id = auth.uid());

create policy lire on public.message_reports for select using (app.has_role('moderateur'));
create policy traiter on public.message_reports for update
  using (app.has_role('moderateur')) with check (app.has_role('moderateur'));

create policy lire on public.notifications for select using (user_id = auth.uid());
create policy marquer on public.notifications for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke update on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;
