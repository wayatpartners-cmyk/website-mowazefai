-- Free trial: 20 bot replies in the simulator (was 10). Everything else in use_sim is unchanged.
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
    lim := 20; n := c.sim_used;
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
