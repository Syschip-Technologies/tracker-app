-- Supabase Free pauses a project without regular database activity (T0035, KIM K9).
-- The Supabase keep-alive workflow reads this one row with the public key; nothing else uses it.
-- Idempotent: run once per project in the SQL editor (preview and production).
create table if not exists public.keep_alive (id smallint primary key check (id = 1));
insert into public.keep_alive (id) values (1) on conflict do nothing;
alter table public.keep_alive enable row level security;
revoke all on public.keep_alive from anon, authenticated;
grant select on public.keep_alive to anon;
drop policy if exists keep_alive_read on public.keep_alive;
create policy keep_alive_read on public.keep_alive for select to anon using (true);
