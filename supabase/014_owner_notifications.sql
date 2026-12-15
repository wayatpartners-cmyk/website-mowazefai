-- Mowazef AI — WhatsApp alerts for Aya: new sign-up, number added, first bot trial, payment, Meta connect request.
-- The database posts each event to her n8n webhook (mowazef-notify); n8n sends the WhatsApp message through Evolution API.
create extension if not exists pg_net;

create or replace function public.mz_notify(p_kind text, p_data jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(
    url := 'https://blue-wasp-140187.hostingersite.com/webhook/mowazef-notify',
    body := jsonb_build_object('kind', p_kind, 'at', now()) || coalesce(p_data, '{}'::jsonb),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-mz-token', '<NOTIFY_TOKEN>')
  );
exception when others then null;  -- an alert must never block a sign-up or a payment
end $$;
revoke all on function public.mz_notify(text, jsonb) from public, anon, authenticated;

create or replace function public.mz_clients_events()
returns trigger language plpgsql security definer set search_path = public as $$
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
    if coalesce(old.status, '') <> 'active' and new.status = 'active' then perform public.mz_notify('paid', base); end if;
  end if;
  return new;
end $$;
drop trigger if exists mz_clients_events on public.clients;
create trigger mz_clients_events after insert or update on public.clients
  for each row execute function public.mz_clients_events();

create or replace function public.mz_meta_events()
returns trigger language plpgsql security definer set search_path = public as $$
declare c public.clients%rowtype;
begin
  if new.status <> 'requested' or (tg_op = 'UPDATE' and old.status = 'requested' and old.requested_at = new.requested_at) then return new; end if;
  select * into c from public.clients where id = new.client_id;
  perform public.mz_notify('meta', jsonb_build_object('email', c.owner_email, 'name', c.name, 'phone', c.owner_phone,
                                                     'page', new.page, 'instagram', new.instagram, 'note', new.note));
  return new;
end $$;
drop trigger if exists mz_meta_events on public.meta_connects;
create trigger mz_meta_events after insert or update on public.meta_connects
  for each row execute function public.mz_meta_events();
