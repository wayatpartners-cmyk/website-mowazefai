-- Mowazef AI — Facebook pages / Instagram accounts that clients shared with the Mowazef AI portfolio.
-- Filled by the n8n "auto-connect" workflow; read by the n8n Messenger/Instagram router. Never readable from the browser.
create table if not exists public.meta_pages (
  page_id      text primary key,
  page_name    text,
  ig_id        text,
  ig_username  text,
  page_token   text,
  client_id    uuid references public.clients(id) on delete set null,
  subscribed   boolean not null default false,
  error        text,
  connected_at timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists meta_pages_ig_idx on public.meta_pages (ig_id);
create index if not exists meta_pages_client_idx on public.meta_pages (client_id);
alter table public.meta_pages enable row level security;   -- no policies: only the service role (n8n) can read or write

-- Router lookup: page id or Instagram id → client key + token (service role only).
create or replace function public.meta_route(p_id text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('page_id', m.page_id, 'page_token', m.page_token, 'client_key', c.client_key,
                            'is_ig', (m.ig_id = p_id))
    from public.meta_pages m join public.clients c on c.id = m.client_id
   where (m.page_id = p_id or m.ig_id = p_id) and m.page_token is not null
   limit 1;
$$;
revoke all on function public.meta_route(text) from public, anon, authenticated;

-- Admin: pages that arrived but could not be matched to a client (shown on /admin to assign by hand).
create or replace function public.admin_meta_pages()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('page_id', page_id, 'page_name', page_name, 'ig_username', ig_username,
      'client_email', (select owner_email from public.clients c where c.id = m.client_id), 'subscribed', subscribed, 'error', error,
      'connected_at', connected_at) order by connected_at desc) from public.meta_pages m), '[]'::jsonb);
end $$;
revoke all on function public.admin_meta_pages() from public, anon;
grant execute on function public.admin_meta_pages() to authenticated;

create or replace function public.admin_assign_page(p_page text, p_email text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select id into cid from public.clients where lower(owner_email) = lower(trim(p_email)) order by created_at desc limit 1;
  if cid is null then return jsonb_build_object('ok', false, 'reason', 'no client'); end if;
  update public.meta_pages set client_id = cid, updated_at = now() where page_id = p_page;
  insert into public.meta_connects (client_id, page, status) values (cid, p_page, 'connected')
    on conflict (client_id) do update set status = 'connected', updated_at = now();
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.admin_assign_page(text, text) from public, anon;
grant execute on function public.admin_assign_page(text, text) to authenticated;
