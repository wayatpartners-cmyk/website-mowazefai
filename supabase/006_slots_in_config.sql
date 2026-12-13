-- The bot reads its free booking slots together with its info (live bot and simulator).
create or replace function public.bot_config_by_key(p_client_key text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(to_jsonb(b), '{}'::jsonb)
         || jsonb_build_object('client_key', c.client_key, 'client_name', c.name, 'plan', c.plan, 'client_status', c.status,
                               'free_slots', case when coalesce(b.booking_enabled, false)
                                 then (select coalesce(array_agg(x), '{}') from public.free_slots_for(c.id, 6) x) else '{}'::text[] end)
  from public.clients c
  left join public.bot_configs b on b.client_id = c.id
  where c.client_key = p_client_key
  limit 1
$$;

create or replace function public.my_bot()
returns jsonb language sql stable security invoker set search_path = public as $$
  select coalesce(to_jsonb(b), '{}'::jsonb)
         || jsonb_build_object('client_key', c.client_key, 'client_name', c.name, 'plan', c.plan,
                               'client_status', c.status, 'chatwoot_account_id', c.chatwoot_account_id,
                               'free_slots', case when coalesce(b.booking_enabled, false) then public.my_free_slots(6) else '{}'::text[] end)
  from public.clients c
  left join public.bot_configs b on b.client_id = c.id
  where c.owner_user_id = auth.uid()
  order by c.created_at desc
  limit 1
$$;
grant execute on function public.my_bot() to authenticated;
