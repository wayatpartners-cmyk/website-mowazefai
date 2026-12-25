-- 7 free days on the client's own number (founder offer), started by the admin.
-- While it runs the client is 'active' on the core plan with trial_ends_at set, so linking and approving work.
-- When it ends without a payment the client becomes 'paused' and the bot stops replying.
-- A Whop payment sets whop_membership_id, which makes the client a real subscriber (never paused by the trial).
alter table public.clients add column if not exists trial_ends_at timestamptz;

create or replace function public.is_paying(p_status text, p_plan text, p_trial_ends timestamptz, p_whop text)
returns boolean language sql immutable set search_path to 'public' as $$
  select p_status = 'active' and p_plan is not null and (p_trial_ends is null or p_whop is not null)
$$;

create or replace function public.admin_start_trial(p_email text)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare c public.clients%rowtype;
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into c from public.clients where lower(owner_email) = lower(trim(p_email)) order by created_at desc limit 1 for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no client'); end if;
  if c.trial_ends_at is not null then return jsonb_build_object('ok', false, 'reason', 'already used'); end if;
  if c.status <> 'trial' then return jsonb_build_object('ok', false, 'reason', 'not on trial'); end if;
  update public.clients set status = 'active', plan = 'core', conv_limit = null, period_start = now(),
         trial_ends_at = now() + interval '7 days' where id = c.id;
  return jsonb_build_object('ok', true, 'ends', now() + interval '7 days');
end $function$;

-- For clients who pay outside Whop (cash, transfer): keeps the bot on as a normal subscription.
create or replace function public.admin_confirm_paid(p_email text)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare cid uuid;
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select id into cid from public.clients where lower(owner_email) = lower(trim(p_email)) and trial_ends_at is not null
   order by created_at desc limit 1;
  if cid is null then return jsonb_build_object('ok', false, 'reason', 'no client'); end if;
  update public.clients set status = 'active', plan = coalesce(plan, 'core'), trial_ends_at = null, period_start = now() where id = cid;
  return jsonb_build_object('ok', true);
end $function$;

create or replace function public.mz_end_trials()
returns integer language sql security definer set search_path to 'public' as $function$
  with x as (
    update public.clients set status = 'paused'
     where status = 'active' and trial_ends_at < now() and whop_membership_id is null
    returning 1)
  select count(*)::int from x
$function$;

revoke all on function public.admin_start_trial(text), public.admin_confirm_paid(text), public.mz_end_trials() from public, anon;
revoke all on function public.mz_end_trials() from authenticated;
grant execute on function public.admin_start_trial(text), public.admin_confirm_paid(text) to authenticated;

-- "Paid" alerts and the admin numbers must not count a free trial as a payment.
create or replace function public.mz_clients_events()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare base jsonb;
begin
  if lower(coalesce(new.owner_email, '')) in (select email from public.admins) then return new; end if;
  base := jsonb_build_object('email', new.owner_email, 'name', new.name, 'phone', new.owner_phone,
                             'source', new.signup_source, 'plan', new.plan);
  if tg_op = 'INSERT' then
    perform public.mz_notify('signup', base);
  else
    if old.owner_phone is null and new.owner_phone is not null then perform public.mz_notify('phone', base); end if;
    if coalesce(old.sim_used, 0) = 0 and coalesce(new.sim_used, 0) > 0 then perform public.mz_notify('tried', base); end if;
    if new.status = 'active' and (new.trial_ends_at is null or new.whop_membership_id is not null)
       and not (coalesce(old.status, '') = 'active' and (old.trial_ends_at is null or old.whop_membership_id is not null))
    then perform public.mz_notify('paid', base); end if;
  end if;
  return new;
end $function$;

do $do$
declare d text := pg_get_functiondef('public.admin_overview(integer)'::regprocedure); n text;
begin
  n := replace(d, $a$(c.status = 'active' and c.plan is not null) as paid$a$, $a$public.is_paying(c.status, c.plan, c.trial_ends_at, c.whop_membership_id) as paid$a$);
  n := replace(n, $a$'bot', bot_status,$a$, $a$'bot', bot_status, 'trial_ends', trial_ends_at,$a$);
  if n = d or position('is_paying' in n) = 0 or position('trial_ends_at,' in n) = 0 then raise exception 'admin_overview changed, patch by hand'; end if;
  execute n;
end $do$;

-- Selling rules added to every bot (demo and live) after the client's own rules.
create or replace function public.agent_overlay(base jsonb, p_client_id uuid, p_agent integer)
returns jsonb language sql stable security definer set search_path to 'public' as $function$
  select r || jsonb_build_object('rules', concat_ws(E'\n', nullif(btrim(r ->> 'rules'), ''),
    'إذا الزبون ذكر معلومة (نوع شغله، ميزانيته، مقاسه، اسمه)، استخدمها وما تسأله عنها كمان مرة.',
    'إذا سأل عن خصم، أو كان متردد أو خايف يدفع، اذكر أول إشي أي عرض أو تجربة مجانية موجودة بالمعلومات فوق. إذا ما في عرض، ما تخترع.',
    'ما تستخدم رموز تنسيق مثل النجوم ** أو #.'))
  from (
    select case when coalesce(p_agent, 1) <= 1 then base || jsonb_build_object('agent', 1)
      else base
        || coalesce((select jsonb_object_agg(k, v) from jsonb_each(to_jsonb(a) - 'client_id' - 'slot' - 'updated_at' - 'label') e(k, v)
                     where jsonb_typeof(v) = 'string' and btrim(v #>> '{}') <> ''), '{}'::jsonb)
        || jsonb_build_object('agent', coalesce(a.slot, p_agent), 'agent_label', a.label) end as r
    from (select 1) one
    left join public.bot_agents a on a.client_id = p_client_id and a.slot = p_agent
  ) q
$function$;

select cron.schedule('mz-end-trials', '*/15 * * * *', 'select public.mz_end_trials()');
