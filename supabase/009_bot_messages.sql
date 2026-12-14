-- Mowazef AI — the conversations the bot answered, for the client's dashboard (WhatsApp and website).
-- Kept 120 days.

create table if not exists public.bot_messages (
  id          bigint generated always as identity primary key,
  client_id   uuid not null references public.clients(id) on delete cascade,
  customer_id text not null,
  channel     text,
  agent       smallint not null default 1,
  role        text not null check (role in ('customer', 'bot')),
  body        text not null,
  created_at  timestamptz not null default now()
);
create index if not exists bot_messages_thread on public.bot_messages (client_id, customer_id, created_at);
create index if not exists bot_messages_recent on public.bot_messages (client_id, created_at desc);
alter table public.bot_messages enable row level security;
drop policy if exists bot_messages_own_select on public.bot_messages;
create policy bot_messages_own_select on public.bot_messages for select to authenticated
  using (client_id in (select id from public.clients where owner_user_id = auth.uid()));
grant select on public.bot_messages to authenticated;

-- The live bot (service role) saves each exchange: the customer's message and the bot's reply.
create or replace function public.log_exchange(p_client_key text, p_customer_id text, p_channel text, p_agent integer,
                                               p_in text, p_out text)
returns void language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  select id into cid from public.clients where client_key = p_client_key;
  if cid is null or coalesce(p_customer_id, '') = '' then return; end if;
  if coalesce(btrim(p_in), '') <> '' then
    insert into public.bot_messages (client_id, customer_id, channel, agent, role, body)
    values (cid, p_customer_id, p_channel, least(greatest(coalesce(p_agent, 1), 1), 3), 'customer', left(p_in, 4000));
  end if;
  if coalesce(btrim(p_out), '') <> '' then
    insert into public.bot_messages (client_id, customer_id, channel, agent, role, body, created_at)
    values (cid, p_customer_id, p_channel, least(greatest(coalesce(p_agent, 1), 1), 3), 'bot', left(p_out, 4000),
            now() + interval '1 millisecond');
  end if;
end $$;
revoke all on function public.log_exchange(text, text, text, integer, text, text) from public, anon, authenticated;
grant execute on function public.log_exchange(text, text, text, integer, text, text) to service_role;

-- The dashboard's list: one row per customer, newest first, with their name when the bot saved them as a lead.
create or replace function public.my_threads(p_limit integer default 60)
returns table (customer_id text, channel text, agent smallint, last_body text, last_role text, last_at timestamptz,
               messages bigint, name text, phone text)
language sql stable security definer set search_path = public as $$
  with me as (select id from public.clients where owner_user_id = auth.uid() order by created_at desc limit 1),
  t as (
    select m.customer_id, max(m.created_at) as last_at, count(*) as messages
      from public.bot_messages m where m.client_id = (select id from me)
     group by m.customer_id
     order by max(m.created_at) desc
     limit least(greatest(coalesce(p_limit, 60), 1), 200))
  select t.customer_id, l.channel, l.agent, l.body, l.role, t.last_at, t.messages, ld.name, ld.phone
    from t
    join lateral (select channel, agent, body, role from public.bot_messages m
                   where m.client_id = (select id from me) and m.customer_id = t.customer_id
                   order by created_at desc limit 1) l on true
    left join lateral (select name, phone from public.bot_leads b
                        where b.client_id = (select id from me) and b.customer_id = t.customer_id
                        order by created_at desc limit 1) ld on true
   order by t.last_at desc
$$;
revoke all on function public.my_threads(integer) from public, anon;
grant execute on function public.my_threads(integer) to authenticated;

-- Old messages go after 120 days (run with the scheduled jobs).
create or replace function public.prune_messages()
returns void language sql security definer set search_path = public as $$
  delete from public.bot_messages where created_at < now() - interval '120 days'
$$;
revoke all on function public.prune_messages() from public, anon, authenticated;

create or replace function public.mark_jobs(p_followups uuid[] default '{}', p_reminders uuid[] default '{}', p_reports uuid[] default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  update public.bot_leads    set followup_at = now()      where id = any(coalesce(p_followups, '{}'));
  update public.appointments set reminded_at = now()      where id = any(coalesce(p_reminders, '{}'));
  update public.clients      set weekly_report_at = now() where id = any(coalesce(p_reports, '{}'));
  perform public.prune_messages();
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.mark_jobs(uuid[], uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.mark_jobs(uuid[], uuid[], uuid[]) to service_role;
