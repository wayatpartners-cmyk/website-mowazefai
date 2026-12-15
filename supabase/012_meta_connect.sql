-- Mowazef AI — Facebook Messenger + Instagram connection requests.
-- Until the Meta app passes App Review, each client adds Aya to their Meta Business Suite and she connects
-- the page by hand. The client asks from their dashboard and follows the status there; Aya sees the queue on /admin.
-- status: requested (client says they added us) → in_progress (Aya is connecting) → connected | problem

create table if not exists public.meta_connects (
  client_id    uuid primary key references public.clients(id) on delete cascade,
  page         text check (char_length(page) <= 200),
  instagram    text check (char_length(instagram) <= 100),
  note         text check (char_length(note) <= 500),
  status       text not null default 'requested' check (status in ('requested', 'in_progress', 'connected', 'problem')),
  admin_note   text check (char_length(admin_note) <= 500),
  requested_at timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
alter table public.meta_connects enable row level security;
drop policy if exists meta_connects_own_read on public.meta_connects;
create policy meta_connects_own_read on public.meta_connects for select to authenticated
  using (client_id in (select id from public.clients where owner_user_id = auth.uid()));
grant select on public.meta_connects to authenticated;

-- Client: "I added you". Paid clients only (the bot goes live on their pages).
create or replace function public.request_meta_connect(p_page text, p_instagram text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.clients%rowtype;
begin
  select * into c from public.clients where owner_user_id = auth.uid() order by created_at desc limit 1;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no account'); end if;
  if c.status <> 'active' then return jsonb_build_object('ok', false, 'reason', 'subscribe_first'); end if;
  if coalesce(trim(p_page), '') = '' and coalesce(trim(p_instagram), '') = '' then
    return jsonb_build_object('ok', false, 'reason', 'empty');
  end if;
  insert into public.meta_connects (client_id, page, instagram, note, status, requested_at, updated_at)
  values (c.id, left(trim(p_page), 200), left(trim(both '@ ' from p_instagram), 100), left(p_note, 500), 'requested', now(), now())
  on conflict (client_id) do update
    set page = excluded.page, instagram = excluded.instagram, note = excluded.note,
        status = case when meta_connects.status = 'connected' then 'connected' else 'requested' end,
        requested_at = now(), updated_at = now();
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.request_meta_connect(text, text, text) from public, anon;
grant execute on function public.request_meta_connect(text, text, text) to authenticated;

-- Aya: the queue, newest first.
create or replace function public.admin_meta_requests()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'client_id', m.client_id, 'email', c.owner_email, 'name', coalesce(b.business_name, c.name), 'whatsapp', c.whatsapp,
      'page', m.page, 'instagram', m.instagram, 'note', m.note, 'status', m.status, 'admin_note', m.admin_note,
      'requested', m.requested_at, 'updated', m.updated_at)
      order by (m.status = 'connected'), m.requested_at desc)
    from public.meta_connects m join public.clients c on c.id = m.client_id
    left join public.bot_configs b on b.client_id = c.id), '[]'::jsonb);
end $$;
revoke all on function public.admin_meta_requests() from public, anon;
grant execute on function public.admin_meta_requests() to authenticated;

-- Aya: move a request along (the client sees it in their dashboard).
create or replace function public.admin_set_meta(p_client uuid, p_status text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_status not in ('requested', 'in_progress', 'connected', 'problem') then raise exception 'bad status'; end if;
  update public.meta_connects set status = p_status, admin_note = left(p_note, 500), updated_at = now() where client_id = p_client;
  return jsonb_build_object('ok', found);
end $$;
revoke all on function public.admin_set_meta(uuid, text, text) from public, anon;
grant execute on function public.admin_set_meta(uuid, text, text) to authenticated;
