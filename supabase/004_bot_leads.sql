-- Mowazef AI — leads the bot captures in conversations (name, phone, what they want).
-- The bot marks a lead with a hidden line; n8n saves it here with add_lead() and tells the owner on WhatsApp.
-- One row per customer per client per 24 hours: later messages fill in what was missing.

create table if not exists public.bot_leads (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.clients(id) on delete cascade,
  channel     text,
  customer_id text,
  name        text,
  phone       text,
  request     text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists bot_leads_client_created on public.bot_leads (client_id, created_at desc);

alter table public.bot_leads enable row level security;
drop policy if exists bot_leads_own_select on public.bot_leads;
create policy bot_leads_own_select on public.bot_leads for select to authenticated
  using (client_id in (select id from public.clients where owner_user_id = auth.uid()));
grant select on public.bot_leads to authenticated;

-- Service role only (n8n). Returns changed = true when the lead is new or got new information.
create or replace function public.add_lead(p_client_key text, p_channel text, p_customer_id text,
                                           p_name text, p_phone text, p_request text)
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
    insert into public.bot_leads (client_id, channel, customer_id, name, phone, request)
    values (cid, p_channel, p_customer_id, left(n, 120), left(ph, 40), left(rq, 600)) returning * into l;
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
revoke all on function public.add_lead(text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.add_lead(text, text, text, text, text, text) to service_role;
