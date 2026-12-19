-- Mowazef AI — 1) save the WhatsApp number at sign-up, 2) nudge people who signed up but never tried the bot.
--
-- Why: of 41 trial sign-ups who never tried the bot, only 5 had a number on file, because the number was
-- asked for after the trial. Now the sign-up form sends it in the user's metadata and this trigger stores it.
-- Then, once an hour, everyone who signed up 1 to 48 hours ago and has not tried the bot is sent ONE time
-- to the n8n webhook "trial-nudge", which messages them on WhatsApp (or email when there is no number).
--
-- Run once in Supabase → SQL Editor. Safe to run again.

-- 1) Phone from sign-up metadata --------------------------------------------------------------
create or replace function public.link_client_owner()
returns trigger language plpgsql security definer set search_path = public as $$
declare ph text := public.normalize_phone(new.raw_user_meta_data ->> 'phone');
begin
  update public.clients set owner_user_id = new.id,
         owner_phone = coalesce(owner_phone, ph)
   where owner_user_id is null and lower(owner_email) = lower(new.email);
  if not found and coalesce(new.email, '') <> '' then
    insert into public.clients (client_key, name, owner_email, owner_user_id, plan, status, conv_limit, owner_phone)
    values ('c_' || substr(md5(random()::text || new.id::text), 1, 10), split_part(new.email, '@', 1),
            lower(new.email), new.id, null, 'trial', 0, ph);
  end if;
  return new;
end $$;

-- 2) One nudge per sign-up that never tried the bot ---------------------------------------------
alter table public.clients add column if not exists nudged_at timestamptz;

create or replace function public.mz_trial_nudges()
returns integer language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0;
begin
  for r in
    select c.id, c.name, c.owner_email, c.owner_phone, b.business_type
      from public.clients c
      left join public.bot_configs b on b.client_id = c.id
     where c.status = 'trial'
       and coalesce(c.sim_used, 0) = 0
       and c.nudged_at is null
       and c.created_at between now() - interval '48 hours' and now() - interval '1 hour'
       and lower(coalesce(c.owner_email, '')) not in (select email from public.admins)
     limit 50
  loop
    perform net.http_post(
      url := 'https://blue-wasp-140187.hostingersite.com/webhook/trial-nudge',
      body := jsonb_build_object(
        'name', r.name, 'email', r.owner_email, 'phone', r.owner_phone,
        'business_type', r.business_type,
        'link', 'https://www.mowazefai.com/dashboard?utm_source=nudge&utm_medium=' ||
                case when r.owner_phone is null then 'email' else 'whatsapp' end),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-mz-token', '<NOTIFY_TOKEN>')
    );
    update public.clients set nudged_at = now() where id = r.id;
    n := n + 1;
  end loop;
  return n;
exception when others then return n;   -- a nudge must never break anything else
end $$;
revoke all on function public.mz_trial_nudges() from public, anon, authenticated;

-- 3) Every hour --------------------------------------------------------------------------------
create extension if not exists pg_cron;
select cron.unschedule('mz-trial-nudges') where exists (select 1 from cron.job where jobname = 'mz-trial-nudges');
select cron.schedule('mz-trial-nudges', '7 * * * *', $$select public.mz_trial_nudges()$$);
