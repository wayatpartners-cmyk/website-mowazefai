-- Each product with its price, sizes, colours, material, stock, photo and link (already applied).
-- [{ "name","price","sizes","colors","material","details","stock","img","link" }], at most 200. The bot reads the same facts from "prices".
alter table public.bot_configs add column if not exists products jsonb not null default '[]'::jsonb;
alter table public.bot_configs drop constraint if exists bot_configs_products_check;
alter table public.bot_configs add constraint bot_configs_products_check check (jsonb_typeof(products) = 'array' and jsonb_array_length(products) <= 200);
