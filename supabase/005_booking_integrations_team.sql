-- Mowazef AI — automatic booking, CRM integrations, Google Sheets link, team (Chatwoot) link.

-- ---------- Client extras ----------
alter table public.clients add column if not exists chatwoot_account_id integer;  -- set by the Whop webhook
alter table public.clients add column if not exists export_token text unique;     -- private Google Sheets / CSV link

-- ---------- Booking settings (per client, on their bot) ----------
alter table public.bot_configs add column if not exists booking_enabled boolean not null default false;
alter table public.bot_configs add column if not exists slot_minutes integer not null default 30
  check (slot_minutes between 10 and 240);
alter table public.bot_configs add column if not exists slot_capacity integer not null default 1
  check (slot_capacity between 1 and 20);
-- Working hours by weekday (0 = Sunday … 6 = Saturday), Amman time: {"6":["10:00","18:00"], ...}
alter table public.bot_configs add column if not exists work_hours jsonb not null
  default '{"6":["10:00","18:00"],"0":["10:00","18:00"],"1":["10:00","18:00"],"2":["10:00","18:00"],"3":["10:00","18:00"],"4":["10:00","18:00"]}'::jsonb;

create table if not exists public.appointments (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.clients(id) on delete cascade,
  starts_at   timestamptz not null,
  minutes     integer not null default 30,
  name        text,
  phone       text,
  service     text,
  channel     text,
  customer_id text,
  status      text not null default 'booked' check (status in ('booked', 'cancelled')),
  created_at  timestamptz not null default now()
);
create index if not exists appointments_client_start on public.appointments (client_id, starts_at);
alter table public.appointments enable row level security;
drop policy if exists appointments_own_select on public.appointments;
create policy appointments_own_select on public.appointments for select to authenticated
  using (client_id in (select id from public.clients where owner_user_id = auth.uid()));
grant select on public.appointments to authenticated;

-- Free slots for the next p_days days (Amman time), as 'YYYY-MM-DD HH24:MI' text.
create or replace function public.free_slots_for(p_client_id uuid, p_days integer default 7)
returns setof text language plpgsql stable security definer set search_path = public as $$
declare
  b public.bot_configs%rowtype;
  d date;
  wh jsonb;
  t0 time; t1 time;
  s timestamp;
  tz text := 'Asia/Amman';
  now_local timestamp := (now() at time zone 'Asia/Amman');
begin
  select * into b from public.bot_configs where client_id = p_client_id;
  if not found or not b.booking_enabled then return; end if;
  for i in 0 .. greatest(1, least(p_days, 14)) - 1 loop
    d := (now_local::date + i);
    wh := b.work_hours -> (extract(dow from d)::int)::text;
    continue when wh is null or jsonb_array_length(wh) < 2;
    begin t0 := (wh ->> 0)::time; t1 := (wh ->> 1)::time; exception when others then continue; end;
    s := d + t0;
    while s + make_interval(mins => b.slot_minutes) <= d + t1 loop
      if s > now_local + interval '30 minutes' and (
        select count(*) from public.appointments a
         where a.client_id = p_client_id and a.status = 'booked'
           and a.starts_at < (s + make_interval(mins => b.slot_minutes)) at time zone tz
           and a.starts_at + make_interval(mins => a.minutes) > s at time zone tz
      ) < b.slot_capacity then
        return next to_char(s, 'YYYY-MM-DD HH24:MI');
      end if;
      s := s + make_interval(mins => b.slot_minutes);
    end loop;
  end loop;
end $$;
revoke all on function public.free_slots_for(uuid, integer) from public, anon, authenticated;

-- Live bot (service role): free slots by client key.
create or replace function public.free_slots(p_client_key text, p_days integer default 6)
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(x), '{}') from public.free_slots_for(
    (select id from public.clients where client_key = p_client_key), p_days) x
$$;
revoke all on function public.free_slots(text, integer) from public, anon, authenticated;
grant execute on function public.free_slots(text, integer) to service_role;

-- Simulator (the signed-in client): their own free slots.
create or replace function public.my_free_slots(p_days integer default 6)
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(x), '{}') from public.free_slots_for(
    (select id from public.clients where owner_user_id = auth.uid() order by created_at desc limit 1), p_days) x
$$;
revoke all on function public.my_free_slots(integer) from public, anon;
grant execute on function public.my_free_slots(integer) to authenticated;

-- Live bot (service role): book a slot the customer chose. Refuses a time that is not free.
create or replace function public.book_appointment(p_client_key text, p_start text, p_name text, p_phone text,
                                                   p_service text, p_channel text, p_customer_id text)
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
  insert into public.appointments (client_id, starts_at, minutes, name, phone, service, channel, customer_id)
  values (cid, slot::timestamp at time zone 'Asia/Amman', mins, left(nullif(btrim(p_name), ''), 120),
          left(nullif(btrim(p_phone), ''), 40), left(nullif(btrim(p_service), ''), 300), p_channel, p_customer_id)
  returning * into a;
  return jsonb_build_object('ok', true, 'id', a.id, 'slot', slot);
exception when others then
  return jsonb_build_object('ok', false, 'reason', 'bad time');
end $$;
revoke all on function public.book_appointment(text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.book_appointment(text, text, text, text, text, text, text) to service_role;

-- The client cancels one of their appointments from the dashboard.
create or replace function public.cancel_my_appointment(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  update public.appointments set status = 'cancelled'
   where id = p_id and client_id in (select id from public.clients where owner_user_id = auth.uid());
  return jsonb_build_object('ok', found);
end $$;
revoke all on function public.cancel_my_appointment(uuid) from public, anon;
grant execute on function public.cancel_my_appointment(uuid) to authenticated;

-- ---------- CRM integrations ----------
create table if not exists public.client_integrations (
  client_id     uuid primary key references public.clients(id) on delete cascade,
  hubspot_token text,
  odoo_url      text,
  odoo_db       text,
  odoo_login    text,
  odoo_key      text,
  webhook_url   text,
  updated_at    timestamptz not null default now()
);
alter table public.client_integrations enable row level security;
drop policy if exists integrations_own_all on public.client_integrations;
create policy integrations_own_all on public.client_integrations for all to authenticated
  using (client_id in (select id from public.clients where owner_user_id = auth.uid()))
  with check (client_id in (select id from public.clients where owner_user_id = auth.uid()));
grant select, insert, update on public.client_integrations to authenticated;

-- Live bot (service role): where to send a client's leads.
create or replace function public.integrations_for_key(p_client_key text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(to_jsonb(i) - 'client_id' - 'updated_at', '{}'::jsonb) || jsonb_build_object('business', coalesce(b.business_name, c.name))
  from public.clients c
  left join public.client_integrations i on i.client_id = c.id
  left join public.bot_configs b on b.client_id = c.id
  where c.client_key = p_client_key
$$;
revoke all on function public.integrations_for_key(text) from public, anon, authenticated;
grant execute on function public.integrations_for_key(text) to service_role;

-- ---------- Google Sheets / CSV link ----------
create or replace function public.my_export_token()
returns text language plpgsql security definer set search_path = public as $$
declare cid uuid; tok text;
begin
  select id, export_token into cid, tok from public.clients where owner_user_id = auth.uid() order by created_at desc limit 1;
  if cid is null then return null; end if;
  if tok is null then
    tok := md5(random()::text || clock_timestamp()::text || cid::text) || md5(random()::text);
    update public.clients set export_token = tok where id = cid;
  end if;
  return tok;
end $$;
revoke all on function public.my_export_token() from public, anon;
grant execute on function public.my_export_token() to authenticated;

-- ---------- my_bot(): also the Chatwoot account (team) ----------
create or replace function public.my_bot()
returns jsonb language sql stable security invoker set search_path = public as $$
  select coalesce(to_jsonb(b), '{}'::jsonb)
         || jsonb_build_object('client_key', c.client_key, 'client_name', c.name, 'plan', c.plan,
                               'client_status', c.status, 'chatwoot_account_id', c.chatwoot_account_id)
  from public.clients c
  left join public.bot_configs b on b.client_id = c.id
  where c.owner_user_id = auth.uid()
  order by c.created_at desc
  limit 1
$$;
grant execute on function public.my_bot() to authenticated;

-- ---------- Editing a live bot keeps it live ----------
-- A client's own writes can never set the status (only approve_my_bot() can), and editing the info
-- after approval no longer takes the bot offline.
create or replace function public.bot_configs_guard()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if current_user = 'authenticated' then
    if tg_op = 'INSERT' then
      new.status := 'draft'; new.approved_at := null; new.notified_at := null;
    else
      new.status := old.status; new.approved_at := old.approved_at; new.notified_at := old.notified_at;
    end if;
  end if;
  return new;
end $$;
