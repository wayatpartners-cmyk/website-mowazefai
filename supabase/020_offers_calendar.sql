-- Offers with an end date (the bot stops mentioning them by itself), and a private calendar link for bookings.
alter table public.bot_configs add column if not exists offers text;
alter table public.bot_configs add column if not exists offers_until date;
alter table public.clients add column if not exists calendar_token text unique;

-- Every bot (demo and live) reads its info through agent_overlay: current offers go next to the prices.
create or replace function public.agent_overlay(base jsonb, p_client_id uuid, p_agent integer)
returns jsonb language sql stable security definer set search_path to 'public' as $function$
  select r
    || case when btrim(coalesce(r ->> 'offers', '')) <> ''
              and coalesce((r ->> 'offers_until')::date, 'infinity'::date) >= (now() at time zone 'Asia/Amman')::date
         then jsonb_build_object('prices', concat_ws(E'\n', nullif(btrim(r ->> 'prices'), ''),
                'العروض الحالية' || coalesce(' (لغاية ' || (r ->> 'offers_until') || ')', '') || ': ' || btrim(r ->> 'offers')))
         else '{}'::jsonb end
    || jsonb_build_object('rules', concat_ws(E'\n', nullif(btrim(r ->> 'rules'), ''),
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

create or replace function public.my_calendar_token()
returns text language plpgsql security definer set search_path to 'public' as $function$
declare cid uuid; tok text;
begin
  select id, calendar_token into cid, tok from public.clients where owner_user_id = auth.uid() order by created_at desc limit 1;
  if cid is null then return null; end if;
  if tok is null then
    tok := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    update public.clients set calendar_token = tok where id = cid;
  end if;
  return tok;
end $function$;
revoke all on function public.my_calendar_token() from public, anon;
grant execute on function public.my_calendar_token() to authenticated;
