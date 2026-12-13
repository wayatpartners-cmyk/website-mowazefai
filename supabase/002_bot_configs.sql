-- Mowazef AI — one bot template for every client.
-- Each client fills their business info once (dashboard), tests the bot in a simulated chat,
-- approves it, and the same template bot answers their customers from this row.

create table if not exists public.bot_configs (
  client_id       uuid primary key references public.clients(id) on delete cascade,
  business_name   text,
  business_type   text,
  city            text,
  about           text,
  services        text,
  prices          text,
  hours           text,
  location        text,
  booking         text,       -- how customers book or order (link, steps)
  faq             text,
  rules           text,       -- things the bot must or must not do
  handoff_contact text,       -- who takes over when the bot should not answer
  tone            text not null default 'أردنية ودودة',
  status          text not null default 'draft' check (status in ('draft','approved','live')),
  approved_at     timestamptz,
  notified_at     timestamptz, -- when Aya was told the client approved
  updated_at      timestamptz not null default now()
);

alter table public.bot_configs enable row level security;

drop policy if exists bot_configs_own_select on public.bot_configs;
create policy bot_configs_own_select on public.bot_configs for select to authenticated
  using (client_id in (select id from public.clients where owner_user_id = auth.uid()));

drop policy if exists bot_configs_own_insert on public.bot_configs;
create policy bot_configs_own_insert on public.bot_configs for insert to authenticated
  with check (client_id in (select id from public.clients where owner_user_id = auth.uid()));

drop policy if exists bot_configs_own_update on public.bot_configs;
create policy bot_configs_own_update on public.bot_configs for update to authenticated
  using (client_id in (select id from public.clients where owner_user_id = auth.uid()))
  with check (client_id in (select id from public.clients where owner_user_id = auth.uid()));

grant select, insert, update on public.bot_configs to authenticated;

-- Clients may not approve or go live by writing the status column directly; use approve_my_bot().
create or replace function public.bot_configs_guard()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  -- current_user is 'authenticated' for a client's own request, and the function owner inside
  -- approve_my_bot() (security definer), so only direct client writes are forced back to draft.
  -- Editing the info after approval sends it back to draft so the client re-tests it.
  if current_user = 'authenticated' then
    new.status := 'draft'; new.approved_at := null; new.notified_at := null;
  end if;
  return new;
end $$;

drop trigger if exists bot_configs_guard on public.bot_configs;
create trigger bot_configs_guard before insert or update on public.bot_configs
  for each row execute function public.bot_configs_guard();

-- The signed-in client's bot (used by the dashboard simulator through n8n, with the client's own token).
create or replace function public.my_bot()
returns jsonb language sql stable security invoker set search_path = public as $$
  select coalesce(to_jsonb(b), '{}'::jsonb)
         || jsonb_build_object('client_key', c.client_key, 'client_name', c.name, 'plan', c.plan, 'client_status', c.status)
  from public.clients c
  left join public.bot_configs b on b.client_id = c.id
  where c.owner_user_id = auth.uid()
  order by c.created_at desc
  limit 1
$$;
grant execute on function public.my_bot() to authenticated;

-- The client approves their tested bot. Security definer so the guard above does not reset it.
create or replace function public.approve_my_bot()
returns jsonb language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  select c.id into cid from public.clients c join public.bot_configs b on b.client_id = c.id
   where c.owner_user_id = auth.uid() order by c.created_at desc limit 1;
  if cid is null then return jsonb_build_object('ok', false, 'reason', 'no bot info yet'); end if;
  update public.bot_configs set status = 'approved', approved_at = now(), notified_at = null where client_id = cid;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.approve_my_bot() from public, anon;
grant execute on function public.approve_my_bot() to authenticated;

-- For the live bot (service role only): config by the client's key.
create or replace function public.bot_config_by_key(p_client_key text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(to_jsonb(b), '{}'::jsonb)
         || jsonb_build_object('client_key', c.client_key, 'client_name', c.name, 'plan', c.plan, 'client_status', c.status)
  from public.clients c
  left join public.bot_configs b on b.client_id = c.id
  where c.client_key = p_client_key
  limit 1
$$;
revoke all on function public.bot_config_by_key(text) from public, anon, authenticated;
grant execute on function public.bot_config_by_key(text) to service_role;

-- Approved bots Aya has not been told about yet (n8n polls this, then marks them).
create or replace function public.approved_bots_to_notify()
returns setof jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('client_id', c.id, 'client_key', c.client_key, 'name', coalesce(b.business_name, c.name),
                            'owner_email', c.owner_email, 'whatsapp', c.whatsapp, 'approved_at', b.approved_at)
  from public.bot_configs b join public.clients c on c.id = b.client_id
  where b.status = 'approved' and b.notified_at is null
$$;
revoke all on function public.approved_bots_to_notify() from public, anon, authenticated;
grant execute on function public.approved_bots_to_notify() to service_role;

create or replace function public.mark_bot_notified(p_client_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.bot_configs set notified_at = now() where client_id = p_client_id
$$;
revoke all on function public.mark_bot_notified(uuid) from public, anon, authenticated;
grant execute on function public.mark_bot_notified(uuid) to service_role;
