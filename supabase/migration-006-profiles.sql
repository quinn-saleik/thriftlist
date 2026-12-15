-- Migration 006 (2026-12-15): public thrifter profiles, badges, giving log, shared crawls, wishlists.
-- Safe to run more than once. Paste into Supabase > SQL Editor > New query > Run.

-- Thrifter card fields (profiles are public)
alter table public.profiles add column if not exists bio text check (char_length(bio) <= 160);
alter table public.profiles add column if not exists home_area text check (char_length(home_area) <= 40);
alter table public.profiles add column if not exists style text check (char_length(style) <= 30);
alter table public.profiles add column if not exists avatar text check (char_length(avatar) <= 200);   -- path in review-photos bucket
alter table public.profiles add column if not exists fav_stores text[] not null default '{}' check (cardinality(fav_stores) <= 3);
alter table public.profiles add column if not exists wishlist text[] not null default '{}' check (cardinality(wishlist) <= 8);
alter table public.profiles add column if not exists badges text[] not null default '{}' check (cardinality(badges) <= 40);
alter table public.profiles add column if not exists stats jsonb not null default '{}';

-- Giving log: donations you made (public by default, can be private)
create table if not exists public.donations (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  store_id text not null,
  items text check (char_length(items) <= 200),
  given_on date not null default current_date,
  public boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists donations_user on public.donations (user_id, given_on desc);
alter table public.donations enable row level security;
drop policy if exists "public or own donations" on public.donations;
create policy "public or own donations" on public.donations for select using (public or auth.uid() = user_id);
drop policy if exists "log your own donations" on public.donations;
create policy "log your own donations" on public.donations for insert with check (auth.uid() = user_id);
drop policy if exists "edit own donations" on public.donations;
create policy "edit own donations" on public.donations for update using (auth.uid() = user_id);
drop policy if exists "delete own donations" on public.donations;
create policy "delete own donations" on public.donations for delete using (auth.uid() = user_id);
grant select on public.donations to anon, authenticated;
grant insert, update, delete on public.donations to authenticated;

-- Shared crawls: a finished route posted to your profile
create table if not exists public.crawl_posts (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  stops text[] not null check (cardinality(stops) between 1 and 12),
  crawl_date date not null default current_date,
  note text check (char_length(note) <= 280),
  created_at timestamptz not null default now()
);
create index if not exists crawl_posts_user on public.crawl_posts (user_id, created_at desc);
alter table public.crawl_posts enable row level security;
drop policy if exists "crawls are public" on public.crawl_posts;
create policy "crawls are public" on public.crawl_posts for select using (true);
drop policy if exists "post your own crawl" on public.crawl_posts;
create policy "post your own crawl" on public.crawl_posts for insert with check (auth.uid() = user_id);
drop policy if exists "delete own crawl" on public.crawl_posts;
create policy "delete own crawl" on public.crawl_posts for delete using (auth.uid() = user_id);
grant select on public.crawl_posts to anon, authenticated;
grant insert, delete on public.crawl_posts to authenticated;

-- Answer someone's wishlist with a find
alter table public.finds add column if not exists for_user uuid references public.profiles on delete set null;
alter table public.finds add column if not exists for_tag text check (char_length(for_tag) <= 40);

notify pgrst, 'reload schema';
