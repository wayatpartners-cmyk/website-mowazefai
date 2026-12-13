-- Mowazef AI — chat widget for the client's own website.
-- The client pastes one line on their site with a public widget key (not their client key).

alter table public.clients add column if not exists widget_key text unique;
alter table public.bot_configs add column if not exists widget_color text not null default '#e8443a'
  check (widget_color ~ '^#[0-9a-fA-F]{6}$');
alter table public.bot_configs add column if not exists widget_greeting text;
alter table public.bot_configs add column if not exists widget_position text not null default 'right'
  check (widget_position in ('right', 'left'));

-- The signed-in client's widget key (made once).
create or replace function public.my_widget_key()
returns text language plpgsql security definer set search_path = public as $$
declare cid uuid; k text;
begin
  select id, widget_key into cid, k from public.clients where owner_user_id = auth.uid() order by created_at desc limit 1;
  if cid is null then return null; end if;
  if k is null then
    k := 'w_' || left(md5(random()::text || clock_timestamp()::text || cid::text), 24);
    update public.clients set widget_key = k where id = cid;
  end if;
  return k;
end $$;
revoke all on function public.my_widget_key() from public, anon;
grant execute on function public.my_widget_key() to authenticated;

-- The widget workflow (service role): which client a widget key belongs to, and how the widget looks.
create or replace function public.widget_client(p_key text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'client_key', c.client_key,
    'name', coalesce(nullif(b.business_name, ''), c.name),
    'live', c.status = 'active' and coalesce(b.status, 'draft') in ('approved', 'live'),
    'color', coalesce(b.widget_color, '#e8443a'),
    'greeting', coalesce(nullif(btrim(b.widget_greeting), ''), 'أهلين 👋 كيف بنقدر نساعدك؟'),
    'position', coalesce(b.widget_position, 'right'))
  from public.clients c left join public.bot_configs b on b.client_id = c.id
  where p_key ~ '^w_[a-f0-9]{24}$' and c.widget_key = p_key
$$;
revoke all on function public.widget_client(text) from public, anon, authenticated;
grant execute on function public.widget_client(text) to service_role;
