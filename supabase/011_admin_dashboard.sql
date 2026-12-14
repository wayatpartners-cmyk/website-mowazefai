-- Mowazef AI — owner dashboard (/admin) for Aya only.
-- Visitors (own light tracking, no cookies banner needed: a random id in localStorage, no personal data),
-- sign-ups, who tried the bot, who paid, and where each sign-up came from (Reels, Google, WhatsApp...).

-- Who may open /admin. Add another email here to give someone access.
create table if not exists public.admins (email text primary key);
alter table public.admins enable row level security;            -- no policies: not readable from the browser
insert into public.admins (email) values ('wayat.partners@gmail.com') on conflict do nothing;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where email = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- Page visits: the browser can only add rows, never read them.
create table if not exists public.page_views (
  id         bigserial primary key,
  created_at timestamptz not null default now(),
  visitor    text not null check (char_length(visitor) between 8 and 64),
  path       text not null check (char_length(path) <= 200),
  source     text check (char_length(source) <= 60),
  campaign   text check (char_length(campaign) <= 100)
);
create index if not exists page_views_created_idx on public.page_views (created_at);
alter table public.page_views enable row level security;
drop policy if exists page_views_insert on public.page_views;
create policy page_views_insert on public.page_views for insert to anon, authenticated with check (true);
grant insert on public.page_views to anon, authenticated;
grant usage on sequence public.page_views_id_seq to anon, authenticated;

-- Where a client first came from (set once, from the first visit on this browser).
alter table public.clients add column if not exists signup_source   text;
alter table public.clients add column if not exists signup_campaign text;

create or replace function public.set_my_source(p_source text, p_campaign text default null)
returns void language sql security definer set search_path = public as $$
  update public.clients
     set signup_source = left(p_source, 60), signup_campaign = left(p_campaign, 100)
   where owner_user_id = auth.uid() and signup_source is null and coalesce(p_source, '') <> '';
$$;
revoke all on function public.set_my_source(text, text) from public, anon;
grant execute on function public.set_my_source(text, text) to authenticated;

-- Everything /admin shows, in one call. Only for emails in public.admins.
create or replace function public.admin_overview(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  since timestamptz := now() - make_interval(days => greatest(1, least(p_days, 365)));
  res   jsonb;
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;

  with v as (select * from public.page_views where created_at >= since and path not like '/admin%'),
  c as (
    select c.*, p.name_ar as plan_name, p.price_usd,
           (c.status = 'active' and c.plan is not null) as paid,
           b.business_name, b.business_type, b.status as bot_status,
           (select count(*) from public.conversations x where x.client_id = c.id and x.started_at >= since) as convs
      from public.clients c
      left join public.plans p on p.key = c.plan
      left join public.bot_configs b on b.client_id = c.id
     where lower(coalesce(c.owner_email, '')) not in (select email from public.admins)
  )
  select jsonb_build_object(
    'days', p_days,
    'visitors',  (select count(distinct visitor) from v),
    'views',     (select count(*) from v),
    'signups',   (select count(*) from c where created_at >= since),
    'tried',     (select count(*) from c where created_at >= since and sim_used > 0),
    'paid',      (select count(*) from c where paid),
    'paid_new',  (select count(*) from c where paid and created_at >= since),
    'mrr_usd',   (select coalesce(sum(price_usd), 0) from c where paid),
    'by_day', coalesce((select jsonb_agg(jsonb_build_object('d', d, 'v', n, 's', s) order by d) from (
        select g::date as d,
               (select count(distinct visitor) from v where v.created_at::date = g::date) as n,
               (select count(*) from c where c.created_at::date = g::date) as s
          from generate_series(since::date, now()::date, interval '1 day') g) t), '[]'::jsonb),
    'sources', coalesce((select jsonb_agg(jsonb_build_object('source', source, 'visitors', n) order by n desc) from (
        select coalesce(nullif(source, ''), 'direct') as source, count(distinct visitor) as n from v group by 1) t), '[]'::jsonb),
    'pages', coalesce((select jsonb_agg(jsonb_build_object('path', path, 'visitors', n) order by n desc) from (
        select path, count(distinct visitor) as n from v group by 1 order by 2 desc limit 8) t), '[]'::jsonb),
    'clients', coalesce((select jsonb_agg(jsonb_build_object(
        'email', owner_email, 'name', coalesce(business_name, name), 'type', business_type, 'whatsapp', whatsapp,
        'status', status, 'paid', paid, 'plan', plan_name, 'price', price_usd, 'tried', sim_used,
        'bot', bot_status, 'convs', convs, 'source', signup_source, 'campaign', signup_campaign, 'created', created_at)
        order by created_at desc) from (select * from c order by created_at desc limit 500) t), '[]'::jsonb)
  ) into res;
  return res;
end $$;
revoke all on function public.admin_overview(integer) from public, anon;
grant execute on function public.admin_overview(integer) to authenticated;
