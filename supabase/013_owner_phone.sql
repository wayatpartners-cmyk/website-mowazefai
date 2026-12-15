-- Mowazef AI — the client's own WhatsApp number (to reach them), separate from the number their bot runs on.
alter table public.clients add column if not exists owner_phone text;

-- Digits only, international form. Jordanian 07XXXXXXXX becomes 9627XXXXXXXX.
create or replace function public.normalize_phone(p text)
returns text language sql immutable as $$
  select case
    when d ~ '^07[0-9]{8}$' then '962' || substr(d, 2)
    when d ~ '^7[789][0-9]{7}$' then '962' || d
    when d ~ '^[0-9]{9,15}$' then d
    else null end
  from (select regexp_replace(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '^00', '') as d) x;
$$;

create or replace function public.set_my_phone(p_phone text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n text := public.normalize_phone(p_phone);
begin
  if n is null then return jsonb_build_object('ok', false, 'reason', 'invalid'); end if;
  update public.clients set owner_phone = n where owner_user_id = auth.uid();
  return jsonb_build_object('ok', found, 'phone', n);
end $$;
revoke all on function public.set_my_phone(text) from public, anon;
grant execute on function public.set_my_phone(text) to authenticated;

create or replace function public.my_phone()
returns text language sql stable security definer set search_path = public as $$
  select owner_phone from public.clients where owner_user_id = auth.uid() order by created_at desc limit 1;
$$;
revoke all on function public.my_phone() from public, anon;
grant execute on function public.my_phone() to authenticated;

-- /admin shows the owner's own number first.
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
        'email', owner_email, 'name', coalesce(business_name, name), 'type', business_type, 'whatsapp', coalesce(owner_phone, whatsapp),
        'status', status, 'paid', paid, 'plan', plan_name, 'price', price_usd, 'tried', sim_used,
        'bot', bot_status, 'convs', convs, 'source', signup_source, 'campaign', signup_campaign, 'created', created_at)
        order by created_at desc) from (select * from c order by created_at desc limit 500) t), '[]'::jsonb)
  ) into res;
  return res;
end $$;
revoke all on function public.admin_overview(integer) from public, anon;
grant execute on function public.admin_overview(integer) to authenticated;

create or replace function public.admin_meta_requests()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'client_id', m.client_id, 'email', c.owner_email, 'name', coalesce(b.business_name, c.name), 'whatsapp', coalesce(c.owner_phone, c.whatsapp),
      'page', m.page, 'instagram', m.instagram, 'note', m.note, 'status', m.status, 'admin_note', m.admin_note,
      'requested', m.requested_at, 'updated', m.updated_at)
      order by (m.status = 'connected'), m.requested_at desc)
    from public.meta_connects m join public.clients c on c.id = m.client_id
    left join public.bot_configs b on b.client_id = c.id), '[]'::jsonb);
end $$;
revoke all on function public.admin_meta_requests() from public, anon;
grant execute on function public.admin_meta_requests() to authenticated;
