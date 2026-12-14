-- Mowazef AI — product photos the bot can send (catalog), plus the public bucket for the demo media.
-- catalog: [{ "name": "...", "img": "https://...", "link": "https://..." }], at most 40 items.

alter table public.bot_configs add column if not exists catalog jsonb not null default '[]'::jsonb;
alter table public.bot_configs drop constraint if exists bot_configs_catalog_check;
alter table public.bot_configs add constraint bot_configs_catalog_check
  check (jsonb_typeof(catalog) = 'array' and jsonb_array_length(catalog) <= 40);

-- Clients' own product photos: public to read (WhatsApp fetches them), each client writes only in their own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('catalog', 'catalog', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists catalog_own_insert on storage.objects;
create policy catalog_own_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'catalog' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists catalog_own_update on storage.objects;
create policy catalog_own_update on storage.objects for update to authenticated
  using (bucket_id = 'catalog' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists catalog_own_delete on storage.objects;
create policy catalog_own_delete on storage.objects for delete to authenticated
  using (bucket_id = 'catalog' and (storage.foldername(name))[1] = auth.uid()::text);

-- Demo media for the dashboard's recorded examples (voice notes and photos), uploaded once by the team.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('demo', 'demo', true, 3145728, array['audio/mpeg', 'image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do update set public = true;
