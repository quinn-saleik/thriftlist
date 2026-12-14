-- Migration 002 (2026-12-14): favorites, visited, and custom lists with view-only share links.
-- Safe to run more than once. Paste into Supabase > SQL Editor > New query > Run.

-- Favorite / visited flags: private to each user.
create table if not exists public.user_stores (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  store_id text not null,
  favorite boolean not null default false,
  visited boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, store_id)
);
alter table public.user_stores enable row level security;
drop policy if exists "own flags only" on public.user_stores;
create policy "own flags only" on public.user_stores for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update, delete on public.user_stores to authenticated;

-- Custom lists. The list id is a random UUID, so a shared link can't be guessed.
create table if not exists public.lists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  shared boolean not null default false,  -- true = anyone with the link can view (not edit)
  created_at timestamptz not null default now()
);
alter table public.lists enable row level security;
drop policy if exists "view own or shared lists" on public.lists;
create policy "view own or shared lists" on public.lists for select using (auth.uid() = owner_id or shared);
drop policy if exists "owner writes lists" on public.lists;
create policy "owner writes lists" on public.lists for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
grant select on public.lists to anon, authenticated;
grant insert, update, delete on public.lists to authenticated;

create table if not exists public.list_items (
  list_id uuid not null references public.lists on delete cascade,
  store_id text not null,
  added_at timestamptz not null default now(),
  primary key (list_id, store_id)
);
alter table public.list_items enable row level security;
drop policy if exists "view items of visible lists" on public.list_items;
create policy "view items of visible lists" on public.list_items for select using (
  exists (select 1 from public.lists l where l.id = list_id and (l.owner_id = auth.uid() or l.shared)));
drop policy if exists "owner writes items" on public.list_items;
create policy "owner writes items" on public.list_items for all
  using (exists (select 1 from public.lists l where l.id = list_id and l.owner_id = auth.uid()))
  with check (exists (select 1 from public.lists l where l.id = list_id and l.owner_id = auth.uid()));
grant select on public.list_items to anon, authenticated;
grant insert, update, delete on public.list_items to authenticated;

-- Check: should list the three new tables.
select table_name from information_schema.tables
where table_schema = 'public' and table_name in ('user_stores', 'lists', 'list_items');
