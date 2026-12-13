-- Mowazef AI — free trial from the website.
-- Anyone who signs up on www.mowazefai.com/dashboard gets a trial account straight away:
-- they fill in their business info and try their own bot in the simulator (10 bot replies),
-- then subscribe to go live. A payment later upgrades the same row (the Whop webhook finds it by email).

alter table public.clients add column if not exists sim_used      integer not null default 0; -- trial replies used
alter table public.clients add column if not exists sim_day       date;                       -- paid: day of sim_day_count
alter table public.clients add column if not exists sim_day_count integer not null default 0;

-- New sign-up: link to the client row their payment created, or open a trial account.
create or replace function public.link_client_owner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.clients set owner_user_id = new.id
   where owner_user_id is null and lower(owner_email) = lower(new.email);
  if not found and coalesce(new.email, '') <> '' then
    insert into public.clients (client_key, name, owner_email, owner_user_id, plan, status, conv_limit)
    values ('c_' || substr(md5(random()::text || new.id::text), 1, 10), split_part(new.email, '@', 1),
            lower(new.email), new.id, null, 'trial', 0);
  end if;
  return new;
end $$;

-- One simulator reply. Trial: 10 in total. Paid: 150 a day, to keep costs safe.
-- p_count = false only checks what is left (the dashboard shows it; the simulated customer is not counted).
create or replace function public.use_sim(p_count boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c   public.clients%rowtype;
  lim integer;
  n   integer;
begin
  select * into c from public.clients where owner_user_id = auth.uid() order by created_at desc limit 1 for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no account'); end if;
  if c.status = 'trial' then
    lim := 10; n := c.sim_used;
    if n >= lim then return jsonb_build_object('ok', false, 'reason', 'trial_limit', 'trial', true, 'remaining', 0, 'limit', lim); end if;
    if p_count then update public.clients set sim_used = sim_used + 1 where id = c.id; n := n + 1; end if;
    return jsonb_build_object('ok', true, 'trial', true, 'remaining', lim - n, 'limit', lim);
  end if;
  if c.status in ('paused', 'cancelled') then return jsonb_build_object('ok', false, 'reason', 'inactive'); end if;
  lim := 150;
  n := case when c.sim_day = current_date then c.sim_day_count else 0 end;
  if n >= lim then return jsonb_build_object('ok', false, 'reason', 'daily_limit', 'trial', false, 'remaining', 0, 'limit', lim); end if;
  if p_count then
    update public.clients set sim_day = current_date, sim_day_count = n + 1 where id = c.id; n := n + 1;
  end if;
  return jsonb_build_object('ok', true, 'trial', false, 'remaining', lim - n, 'limit', lim);
end $$;
revoke all on function public.use_sim(boolean) from public, anon;
grant execute on function public.use_sim(boolean) to authenticated;

-- A trial account subscribes before the bot is connected to real pages.
create or replace function public.approve_my_bot()
returns jsonb language plpgsql security definer set search_path = public as $$
declare cid uuid; st text;
begin
  select c.id, c.status into cid, st from public.clients c join public.bot_configs b on b.client_id = c.id
   where c.owner_user_id = auth.uid() order by c.created_at desc limit 1;
  if cid is null then return jsonb_build_object('ok', false, 'reason', 'no bot info yet'); end if;
  if st = 'trial' then return jsonb_build_object('ok', false, 'reason', 'subscribe_first'); end if;
  update public.bot_configs set status = 'approved', approved_at = now(), notified_at = null where client_id = cid;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.approve_my_bot() from public, anon;
grant execute on function public.approve_my_bot() to authenticated;
