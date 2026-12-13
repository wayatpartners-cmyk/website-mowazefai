-- Mowazef AI — knowledge base files, extra agents (numbers), automatic follow-ups, reports.
-- What each plan includes matches the pricing page.

-- ---------- Plan features ----------
alter table public.plans add column if not exists kb_mb     integer not null default 50;
alter table public.plans add column if not exists agents    integer not null default 1;
alter table public.plans add column if not exists followups boolean not null default false;
alter table public.plans add column if not exists reports   text    not null default 'basic'
  check (reports in ('basic', 'weekly', 'detailed'));
update public.plans set kb_mb = 50,   agents = 1, followups = false, reports = 'basic'    where key = 'launch';
update public.plans set kb_mb = 50,   agents = 1, followups = false, reports = 'weekly'   where key = 'core';
update public.plans set kb_mb = 200,  agents = 1, followups = false, reports = 'detailed' where key = 'pro';
update public.plans set kb_mb = 500,  agents = 2, followups = true,  reports = 'detailed' where key = 'growth';
update public.plans set kb_mb = 2048, agents = 3, followups = true,  reports = 'detailed' where key = 'scale';

-- A trial (or a paused subscription) gets a small knowledge base to try, and one agent.
create or replace function public.client_features(p_client_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when c.status = 'active' and p.key is not null
    then jsonb_build_object('kb_mb', p.kb_mb, 'agents', p.agents, 'followups', p.followups, 'reports', p.reports)
    else jsonb_build_object('kb_mb', 5, 'agents', 1, 'followups', false, 'reports', 'basic') end
  from public.clients c left join public.plans p on p.key = c.plan
  where c.id = p_client_id
$$;
revoke all on function public.client_features(uuid) from public, anon, authenticated;

-- ---------- Knowledge base ----------
-- Files are read in the browser; only their text is kept (in chunks). The plan's MB limit counts the files' size.
create table if not exists public.kb_docs (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid not null references public.clients(id) on delete cascade,
  agent      smallint not null default 0 check (agent between 0 and 3),   -- 0 = every agent
  name       text not null,
  bytes      bigint not null check (bytes >= 0),
  chars      integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists kb_docs_client on public.kb_docs (client_id, created_at desc);
alter table public.kb_docs enable row level security;
drop policy if exists kb_docs_own_select on public.kb_docs;
create policy kb_docs_own_select on public.kb_docs for select to authenticated
  using (client_id in (select id from public.clients where owner_user_id = auth.uid()));
drop policy if exists kb_docs_own_delete on public.kb_docs;
create policy kb_docs_own_delete on public.kb_docs for delete to authenticated
  using (client_id in (select id from public.clients where owner_user_id = auth.uid()));
grant select, delete on public.kb_docs to authenticated;

create table if not exists public.kb_chunks (
  id        bigint generated always as identity primary key,
  doc_id    uuid not null references public.kb_docs(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  agent     smallint not null default 0,
  body      text not null,
  tsv       tsvector not null
);
create index if not exists kb_chunks_tsv on public.kb_chunks using gin (tsv);
create index if not exists kb_chunks_client on public.kb_chunks (client_id, doc_id, id);
alter table public.kb_chunks enable row level security;   -- no policies: only the functions below read it

-- Arabic-friendly search text: no diacritics, one form of alef / yaa / taa marbuta, no "ال" / "وال" / "بال" ... prefix.
create or replace function public.kb_norm(t text)
returns text language sql immutable as $$
  select regexp_replace(
           translate(regexp_replace(lower(coalesce(t, '')), '[\u064B-\u065F\u0670\u0640]', '', 'g'), 'أإآٱىة', 'اااايه'),
           '(^|[^ء-يa-z0-9])(وال|بال|كال|فال|لل|ال)([ء-يa-z0-9]{2,})', '\1\3', 'g')
$$;

create or replace function public.kb_query(q text)
returns tsquery language sql immutable as $$
  select case when count(*) = 0 then null
              else to_tsquery('simple', string_agg(distinct w || ':*', ' | ')) end
  from regexp_split_to_table(public.kb_norm(left(q, 600)), '[^ء-يa-z0-9]+') w
  where length(w) >= 3 and w not in (
    'بدي', 'بدك', 'شو', 'ايش', 'عندكم', 'عندك', 'في', 'من', 'على', 'هل', 'ممكن', 'اذا', 'انا', 'انت', 'هاد', 'هاي',
    'هذا', 'هذه', 'عن', 'مع', 'الي', 'اللي', 'بس', 'كيف', 'وين', 'متى', 'ليش', 'لو', 'مرحبا', 'اهلا', 'السلام',
    'عليكم', 'لسا', 'كمان', 'يعطيك', 'العافيه', 'شكرا', 'يسلمو', 'لكم', 'لكن', 'يعني', 'اي', 'ولا', 'لا', 'نعم',
    'the', 'and', 'you', 'for', 'what', 'how', 'can', 'are', 'your', 'with', 'have', 'does', 'please')
$$;

-- The text the bot reads for one question: everything when the knowledge base is small, else the best matches.
create or replace function public.kb_search_for(p_client_id uuid, p_agent integer, p_q text)
returns text[] language plpgsql stable security definer set search_path = public as $$
declare total bigint; tq tsquery; res text[];
begin
  select coalesce(sum(length(body)), 0) into total from public.kb_chunks
   where client_id = p_client_id and agent in (0, coalesce(p_agent, 1));
  if total = 0 then return '{}'; end if;
  if total <= 6000 then
    select array_agg(body order by doc_id, id) into res from public.kb_chunks
     where client_id = p_client_id and agent in (0, coalesce(p_agent, 1));
    return res;
  end if;
  tq := public.kb_query(p_q);
  if tq is null then return '{}'; end if;
  select array_agg(body) into res from (
    select body from public.kb_chunks
     where client_id = p_client_id and agent in (0, coalesce(p_agent, 1)) and tsv @@ tq
     order by ts_rank(tsv, tq) desc, id limit 4) x;
  return coalesce(res, '{}');
end $$;
revoke all on function public.kb_search_for(uuid, integer, text) from public, anon, authenticated;

-- The signed-in client adds a file's text. Refuses when the plan's space is used up.
create or replace function public.kb_add(p_name text, p_bytes bigint, p_agent integer, p_chunks text[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare cid uuid; lim bigint; used bigint; n integer; d uuid; ch text; total integer := 0;
begin
  select id into cid from public.clients where owner_user_id = auth.uid() order by created_at desc limit 1;
  if cid is null then return jsonb_build_object('ok', false, 'reason', 'no account'); end if;
  lim := (public.client_features(cid) ->> 'kb_mb')::bigint * 1024 * 1024;
  select coalesce(sum(bytes), 0), count(*) into used, n from public.kb_docs where client_id = cid;
  if n >= 300 then return jsonb_build_object('ok', false, 'reason', 'too many files'); end if;
  if p_bytes is null or p_bytes < 0 or used + p_bytes > lim then
    return jsonb_build_object('ok', false, 'reason', 'quota', 'used', used, 'limit', lim);
  end if;
  if coalesce(array_length(p_chunks, 1), 0) = 0 then return jsonb_build_object('ok', false, 'reason', 'empty'); end if;
  if array_length(p_chunks, 1) > 4000 then return jsonb_build_object('ok', false, 'reason', 'too big'); end if;
  insert into public.kb_docs (client_id, agent, name, bytes)
  values (cid, least(greatest(coalesce(p_agent, 0), 0), 3), left(coalesce(nullif(btrim(p_name), ''), 'ملف'), 160), p_bytes)
  returning id into d;
  foreach ch in array p_chunks loop
    ch := left(btrim(ch), 3000);
    continue when ch = '';
    total := total + length(ch);
    insert into public.kb_chunks (doc_id, client_id, agent, body, tsv)
    values (d, cid, least(greatest(coalesce(p_agent, 0), 0), 3), ch, to_tsvector('simple', public.kb_norm(ch)));
  end loop;
  update public.kb_docs set chars = total where id = d;
  return jsonb_build_object('ok', true, 'id', d, 'used', used + p_bytes, 'limit', lim);
end $$;
revoke all on function public.kb_add(text, bigint, integer, text[]) from public, anon;
grant execute on function public.kb_add(text, bigint, integer, text[]) to authenticated;

-- ---------- Extra agents (one more WhatsApp number each) ----------
-- Agent 1 is the main bot (bot_configs). Agents 2 and 3 take every empty field from agent 1.
create table if not exists public.bot_agents (
  client_id       uuid not null references public.clients(id) on delete cascade,
  slot            smallint not null check (slot between 2 and 3),
  label           text,
  business_name   text,
  about           text,
  services        text,
  prices          text,
  hours           text,
  location        text,
  booking         text,
  faq             text,
  rules           text,
  handoff_contact text,
  updated_at      timestamptz not null default now(),
  primary key (client_id, slot)
);
alter table public.bot_agents enable row level security;
drop policy if exists bot_agents_own_all on public.bot_agents;
create policy bot_agents_own_all on public.bot_agents for all to authenticated
  using (client_id in (select id from public.clients where owner_user_id = auth.uid()))
  with check (client_id in (select id from public.clients where owner_user_id = auth.uid())
              and slot <= (public.client_features(client_id) ->> 'agents')::int);
grant select, insert, update, delete on public.bot_agents to authenticated;
-- client_features() is security definer and only used inside the policy above.
grant execute on function public.client_features(uuid) to authenticated;
revoke all on function public.client_features(uuid) from anon;

create or replace function public.agent_overlay(base jsonb, p_client_id uuid, p_agent integer)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when coalesce(p_agent, 1) <= 1 then base || jsonb_build_object('agent', 1)
    else base
      || coalesce((select jsonb_object_agg(k, v) from jsonb_each(to_jsonb(a) - 'client_id' - 'slot' - 'updated_at' - 'label') e(k, v)
                   where jsonb_typeof(v) = 'string' and btrim(v #>> '{}') <> ''), '{}'::jsonb)
      || jsonb_build_object('agent', coalesce(a.slot, p_agent), 'agent_label', a.label) end
  from (select 1) one
  left join public.bot_agents a on a.client_id = p_client_id and a.slot = p_agent
$$;
revoke all on function public.agent_overlay(jsonb, uuid, integer) from public, anon, authenticated;

-- ---------- Follow-ups and reminders (Growth and Scale) ----------
alter table public.bot_configs add column if not exists followup_enabled boolean not null default false;
alter table public.bot_configs add column if not exists followup_hours integer not null default 24
  check (followup_hours between 2 and 168);
alter table public.bot_configs add column if not exists followup_text text;
alter table public.bot_configs add column if not exists reminder_enabled boolean not null default false;
alter table public.bot_configs add column if not exists reminder_hours integer not null default 24
  check (reminder_hours between 1 and 72);

alter table public.bot_leads    add column if not exists agent smallint not null default 1;
alter table public.bot_leads    add column if not exists followup_at timestamptz;
alter table public.appointments add column if not exists agent smallint not null default 1;
alter table public.appointments add column if not exists reminded_at timestamptz;
alter table public.conversations add column if not exists agent smallint not null default 1;
alter table public.clients      add column if not exists weekly_report_at timestamptz;

-- add_lead / book_appointment also remember which agent (number) the customer wrote to.
drop function if exists public.add_lead(text, text, text, text, text, text);
create or replace function public.add_lead(p_client_key text, p_channel text, p_customer_id text,
                                           p_name text, p_phone text, p_request text, p_agent integer default 1)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  cid uuid;
  l   public.bot_leads%rowtype;
  n   text := nullif(btrim(coalesce(p_name, '')), '');
  ph  text := nullif(btrim(coalesce(p_phone, '')), '');
  rq  text := nullif(btrim(coalesce(p_request, '')), '');
begin
  select id into cid from public.clients where client_key = p_client_key;
  if cid is null then return jsonb_build_object('ok', false, 'reason', 'client not found'); end if;
  if n is null and ph is null and rq is null then return jsonb_build_object('ok', false, 'reason', 'empty'); end if;
  select * into l from public.bot_leads
   where client_id = cid and customer_id = p_customer_id and created_at > now() - interval '24 hours'
   order by created_at desc limit 1 for update;
  if not found then
    insert into public.bot_leads (client_id, channel, customer_id, name, phone, request, agent)
    values (cid, p_channel, p_customer_id, left(n, 120), left(ph, 40), left(rq, 600), least(greatest(coalesce(p_agent, 1), 1), 3))
    returning * into l;
    return jsonb_build_object('ok', true, 'id', l.id, 'changed', true, 'is_new', true);
  end if;
  if coalesce(n, l.name, '') = coalesce(l.name, '') and coalesce(ph, l.phone, '') = coalesce(l.phone, '')
     and coalesce(rq, l.request, '') = coalesce(l.request, '') then
    return jsonb_build_object('ok', true, 'id', l.id, 'changed', false, 'is_new', false);
  end if;
  update public.bot_leads set name = coalesce(left(n, 120), name), phone = coalesce(left(ph, 40), phone),
         request = coalesce(left(rq, 600), request), updated_at = now()
   where id = l.id;
  return jsonb_build_object('ok', true, 'id', l.id, 'changed', true, 'is_new', false);
end $$;
revoke all on function public.add_lead(text, text, text, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.add_lead(text, text, text, text, text, text, integer) to service_role;

drop function if exists public.book_appointment(text, text, text, text, text, text, text);
create or replace function public.book_appointment(p_client_key text, p_start text, p_name text, p_phone text,
                                                   p_service text, p_channel text, p_customer_id text, p_agent integer default 1)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  cid uuid; mins integer; a public.appointments%rowtype; slot text;
begin
  select c.id, b.slot_minutes into cid, mins from public.clients c join public.bot_configs b on b.client_id = c.id
   where c.client_key = p_client_key;
  if cid is null then return jsonb_build_object('ok', false, 'reason', 'client not found'); end if;
  perform pg_advisory_xact_lock(hashtext(cid::text));
  slot := to_char(p_start::timestamp, 'YYYY-MM-DD HH24:MI');
  if not exists (select 1 from public.free_slots_for(cid, 14) f where f = slot) then
    return jsonb_build_object('ok', false, 'reason', 'taken');
  end if;
  insert into public.appointments (client_id, starts_at, minutes, name, phone, service, channel, customer_id, agent)
  values (cid, slot::timestamp at time zone 'Asia/Amman', mins, left(nullif(btrim(p_name), ''), 120),
          left(nullif(btrim(p_phone), ''), 40), left(nullif(btrim(p_service), ''), 300), p_channel, p_customer_id,
          least(greatest(coalesce(p_agent, 1), 1), 3))
  returning * into a;
  return jsonb_build_object('ok', true, 'id', a.id, 'slot', slot);
exception when others then
  return jsonb_build_object('ok', false, 'reason', 'bad time');
end $$;
revoke all on function public.book_appointment(text, text, text, text, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.book_appointment(text, text, text, text, text, text, text, integer) to service_role;

-- The meter also remembers the agent (number).
create or replace function public.set_conversation_agent(p_client_key text, p_customer_id text, p_agent integer)
returns void language sql security definer set search_path = public as $$
  update public.conversations v set agent = least(greatest(coalesce(p_agent, 1), 1), 3)
   where v.id = (select v2.id from public.conversations v2 join public.clients c on c.id = v2.client_id
                  where c.client_key = p_client_key and v2.customer_id = p_customer_id
                  order by v2.started_at desc limit 1)
$$;
revoke all on function public.set_conversation_agent(text, text, integer) from public, anon, authenticated;
grant execute on function public.set_conversation_agent(text, text, integer) to service_role;

-- ---------- What the bot reads ----------
-- Live bot (service role): the client's info for this agent, its free slots, plan features and the knowledge
-- that matches the customer's message.
create or replace function public.bot_context(p_client_key text, p_agent integer default 1, p_q text default '')
returns jsonb language sql stable security definer set search_path = public as $$
  select public.agent_overlay(public.bot_config_by_key(p_client_key), c.id,
           least(greatest(coalesce(p_agent, 1), 1), (public.client_features(c.id) ->> 'agents')::int))
         || jsonb_build_object('features', public.client_features(c.id),
                               'kb', to_jsonb(public.kb_search_for(c.id, coalesce(p_agent, 1), p_q)))
  from public.clients c where c.client_key = p_client_key
$$;
revoke all on function public.bot_context(text, integer, text) from public, anon, authenticated;
grant execute on function public.bot_context(text, integer, text) to service_role;

-- The signed-in client: their bot (with plan features).
create or replace function public.my_bot()
returns jsonb language sql stable security invoker set search_path = public as $$
  select coalesce(to_jsonb(b), '{}'::jsonb)
         || jsonb_build_object('client_key', c.client_key, 'client_name', c.name, 'plan', c.plan,
                               'client_status', c.status, 'chatwoot_account_id', c.chatwoot_account_id,
                               'free_slots', case when coalesce(b.booking_enabled, false) then public.my_free_slots(6) else '{}'::text[] end,
                               'features', case when c.status = 'active' and p.key is not null
                                 then jsonb_build_object('kb_mb', p.kb_mb, 'agents', p.agents, 'followups', p.followups, 'reports', p.reports)
                                 else jsonb_build_object('kb_mb', 5, 'agents', 1, 'followups', false, 'reports', 'basic') end)
  from public.clients c
  left join public.bot_configs b on b.client_id = c.id
  left join public.plans p on p.key = c.plan
  where c.owner_user_id = auth.uid()
  order by c.created_at desc
  limit 1
$$;
grant execute on function public.my_bot() to authenticated;

-- Simulator: the same as the live bot, for one of the signed-in client's agents.
create or replace function public.my_context(p_agent integer default 1, p_q text default '')
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare cid uuid; base jsonb; f jsonb;
begin
  select id into cid from public.clients where owner_user_id = auth.uid() order by created_at desc limit 1;
  if cid is null then return '{}'::jsonb; end if;
  f := public.client_features(cid);
  base := public.my_bot();
  return public.agent_overlay(base, cid, least(greatest(coalesce(p_agent, 1), 1), (f ->> 'agents')::int))
         || jsonb_build_object('kb', to_jsonb(public.kb_search_for(cid, coalesce(p_agent, 1), p_q)));
end $$;
revoke all on function public.my_context(integer, text) from public, anon;
grant execute on function public.my_context(integer, text) to authenticated;

-- ---------- Reports ----------
-- One report for a client over the last p_days days (Amman days), compared with the days before.
create or replace function public.report_for(p_client_id uuid, p_days integer)
returns jsonb language sql stable security definer set search_path = public as $$
  with r as (select least(greatest(coalesce(p_days, 7), 1), 90) as d),
  t as (select (now() - make_interval(days => (select d from r))) as since,
               (now() - make_interval(days => 2 * (select d from r))) as before),
  conv as (select * from public.conversations where client_id = p_client_id and started_at >= (select before from t)),
  lds  as (select * from public.bot_leads where client_id = p_client_id and created_at >= (select before from t)),
  aps  as (select * from public.appointments where client_id = p_client_id and created_at >= (select before from t) and status = 'booked')
  select jsonb_build_object(
    'days', (select d from r),
    'conv',       (select count(*) from conv where started_at >= (select since from t)),
    'conv_prev',  (select count(*) from conv where started_at <  (select since from t)),
    'customers',  (select count(distinct customer_id) from conv where started_at >= (select since from t)),
    'returning',  (select count(*) from (select customer_id from public.conversations
                     where client_id = p_client_id and started_at >= (select since from t)
                     group by customer_id having count(*) > 1) z),
    'leads',      (select count(*) from lds where created_at >= (select since from t)),
    'leads_prev', (select count(*) from lds where created_at <  (select since from t)),
    'appts',      (select count(*) from aps where created_at >= (select since from t)),
    'appts_prev', (select count(*) from aps where created_at <  (select since from t)),
    'daily', coalesce((select jsonb_agg(jsonb_build_object('d', to_char(g.day, 'YYYY-MM-DD'),
                 'conv',  (select count(*) from conv  where (started_at at time zone 'Asia/Amman')::date = g.day),
                 'leads', (select count(*) from lds   where (created_at at time zone 'Asia/Amman')::date = g.day),
                 'appts', (select count(*) from aps   where (created_at at time zone 'Asia/Amman')::date = g.day))
                 order by g.day)
               from generate_series((now() at time zone 'Asia/Amman')::date - ((select d from r) - 1),
                                    (now() at time zone 'Asia/Amman')::date, interval '1 day') g(day)), '[]'::jsonb),
    'hours', (select jsonb_agg(coalesce(h.n, 0) order by s.hr) from generate_series(0, 23) s(hr)
               left join (select extract(hour from started_at at time zone 'Asia/Amman')::int hr, count(*) n
                            from conv where started_at >= (select since from t) group by 1) h on h.hr = s.hr),
    'channels', coalesce((select jsonb_object_agg(k, n) from (select coalesce(channel, 'واتساب') k, count(*) n
                 from conv where started_at >= (select since from t) group by 1) x), '{}'::jsonb),
    'agents', coalesce((select jsonb_object_agg(k, n) from (select agent::text k, count(*) n
                 from conv where started_at >= (select since from t) group by 1) x), '{}'::jsonb),
    'words', coalesce((select jsonb_agg(w) from (
                 select w from lds, regexp_split_to_table(public.kb_norm(coalesce(request, '')), '[^ء-يa-z0-9]+') w
                  where created_at >= (select since from t) and length(w) >= 3
                    and w not in ('بدي', 'موعد', 'حجز', 'عندكم', 'سعر', 'كم', 'شو', 'بكرا', 'الساعه', 'يوم', 'الصبح', 'المسا', 'العصر')
                  group by w order by count(*) desc, w limit 8) x), '[]'::jsonb)
  )
$$;
revoke all on function public.report_for(uuid, integer) from public, anon, authenticated;

-- The dashboard asks for its own report. Weekly reports: the last 7 days. Detailed: 7, 30 or 90 days, plus hours and words.
create or replace function public.my_report(p_days integer default 7)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare cid uuid; lvl text; r jsonb;
begin
  select id into cid from public.clients where owner_user_id = auth.uid() order by created_at desc limit 1;
  if cid is null then return jsonb_build_object('level', 'none'); end if;
  lvl := public.client_features(cid) ->> 'reports';
  if lvl = 'basic' then return jsonb_build_object('level', 'basic'); end if;
  r := public.report_for(cid, case when lvl = 'detailed' and p_days in (7, 30, 90) then p_days else 7 end);
  if lvl = 'weekly' then r := r - 'hours' - 'words' - 'agents' - 'channels'; end if;
  return r || jsonb_build_object('level', lvl);
end $$;
revoke all on function public.my_report(integer) from public, anon;
grant execute on function public.my_report(integer) to authenticated;

-- ---------- Scheduled jobs (n8n, service role) ----------
-- Follow-ups due: a lead that did not book and did not write again, after the client's chosen hours (at most 7 days old).
-- Reminders due: booked appointments within the client's chosen hours (booked at least an hour earlier).
-- Weekly reports: Sunday from 10:00 Amman time, once a week, for plans with reports.
create or replace function public.due_jobs()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'followups', coalesce((select jsonb_agg(x) from (
      select l.id, c.client_key, l.agent, l.customer_id, l.name, l.request,
             coalesce(nullif(b.business_name, ''), c.name) as business, b.followup_text as text
        from public.bot_leads l
        join public.clients c on c.id = l.client_id
        join public.plans p on p.key = c.plan
        join public.bot_configs b on b.client_id = c.id
       where c.status = 'active' and p.followups and b.followup_enabled and b.status in ('approved', 'live')
         and l.followup_at is null and l.channel = 'واتساب' and coalesce(l.customer_id, '') <> ''
         and l.created_at <= now() - make_interval(hours => b.followup_hours)
         and l.created_at > now() - interval '7 days'
         and not exists (select 1 from public.appointments a where a.client_id = c.id
                          and a.created_at >= l.created_at - interval '1 day'
                          and (a.customer_id = l.customer_id
                               or (l.phone is not null and regexp_replace(a.phone, '\D', '', 'g') = regexp_replace(l.phone, '\D', '', 'g'))))
         and not exists (select 1 from public.conversations v where v.client_id = c.id and v.customer_id = l.customer_id
                          and v.started_at > l.created_at + interval '1 minute')
       order by l.created_at limit 40) x), '[]'::jsonb),
    'reminders', coalesce((select jsonb_agg(x) from (
      select a.id, c.client_key, a.agent, a.customer_id, a.name, a.service,
             to_char(a.starts_at at time zone 'Asia/Amman', 'YYYY-MM-DD HH24:MI') as slot,
             coalesce(nullif(b.business_name, ''), c.name) as business, b.location
        from public.appointments a
        join public.clients c on c.id = a.client_id
        join public.plans p on p.key = c.plan
        join public.bot_configs b on b.client_id = c.id
       where c.status = 'active' and p.followups and b.reminder_enabled and b.status in ('approved', 'live')
         and a.status = 'booked' and a.reminded_at is null and a.channel = 'واتساب' and coalesce(a.customer_id, '') <> ''
         and a.starts_at > now() + interval '30 minutes'
         and a.starts_at <= now() + make_interval(hours => b.reminder_hours)
         and a.created_at <= now() - interval '1 hour'
       order by a.starts_at limit 40) x), '[]'::jsonb),
    'reports', case when extract(dow from now() at time zone 'Asia/Amman') = 0
                     and extract(hour from now() at time zone 'Asia/Amman') >= 10
      then coalesce((select jsonb_agg(x) from (
        select c.id as client_id, c.client_key, coalesce(nullif(b.business_name, ''), c.name) as business,
               public.report_for(c.id, 7) as r
          from public.clients c join public.plans p on p.key = c.plan
          left join public.bot_configs b on b.client_id = c.id
         where c.status = 'active' and p.reports in ('weekly', 'detailed')
           and (c.weekly_report_at is null or c.weekly_report_at < now() - interval '6 days')
         limit 40) x), '[]'::jsonb)
      else '[]'::jsonb end)
$$;

create or replace function public.mark_jobs(p_followups uuid[] default '{}', p_reminders uuid[] default '{}', p_reports uuid[] default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  update public.bot_leads    set followup_at = now()      where id = any(coalesce(p_followups, '{}'));
  update public.appointments set reminded_at = now()      where id = any(coalesce(p_reminders, '{}'));
  update public.clients      set weekly_report_at = now() where id = any(coalesce(p_reports, '{}'));
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.mark_jobs(uuid[], uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.mark_jobs(uuid[], uuid[], uuid[]) to service_role;

revoke all on function public.due_jobs() from public, anon, authenticated;
grant execute on function public.due_jobs() to service_role;
