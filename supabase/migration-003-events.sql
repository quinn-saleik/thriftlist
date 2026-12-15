-- Migration 003 (2026-12-15): events calendar + "Add a shop" submissions. Anyone signed in can suggest an event;
-- it stays hidden until an admin (Quinn) approves it. Safe to run more than once.
-- Paste into Supabase > SQL Editor > New query > Run.

create table if not exists public.events (
  id bigint generated always as identity primary key,
  title text not null check (char_length(title) between 3 and 120),
  kind text not null check (kind in ('sale', 'popup', 'flea', 'deal')),
  starts_on date,                 -- one-off or multi-day events
  ends_on date,
  weekly_day smallint check (weekly_day between 0 and 6),  -- repeating deals: 0 = Sunday
  start_time text check (char_length(start_time) <= 20),
  end_time text check (char_length(end_time) <= 20),
  store_id text,                  -- a ThriftList shop id, if it's at a shop
  place text check (char_length(place) <= 160),
  url text check (char_length(url) <= 400),
  notes text check (char_length(notes) <= 600),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  check (starts_on is not null or weekly_day is not null)
);
alter table public.events enable row level security;

drop policy if exists "read approved, own, or admin" on public.events;
create policy "read approved, own, or admin" on public.events for select using (
  status = 'approved' or auth.uid() = user_id
  or exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));

drop policy if exists "signed-in users suggest (pending only)" on public.events;
create policy "signed-in users suggest (pending only)" on public.events for insert
  with check (auth.uid() = user_id and status = 'pending');

drop policy if exists "admin approves or edits" on public.events;
create policy "admin approves or edits" on public.events for update using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));

drop policy if exists "admin deletes" on public.events;
create policy "admin deletes" on public.events for delete using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));

grant select on public.events to anon, authenticated;
grant insert, update, delete on public.events to authenticated;

-- "Add a shop" submissions (same approval rule). Approved rows are public so the daily GitHub job can
-- copy them into stores.json with only the publishable key. Pending ones are visible to the submitter and admins.
create table if not exists public.shop_submissions (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 2 and 120),
  types text[] not null default '{}',
  price_level text check (price_level in ('$', '$$', '$$$')),
  lat double precision not null check (lat between 34 and 38),
  lng double precision not null check (lng between -90 and -84),
  address text check (char_length(address) <= 200),
  city text check (char_length(city) <= 60),
  zip text check (char_length(zip) <= 10),
  website text check (char_length(website) <= 300),
  notes text check (char_length(notes) <= 600),
  photo text,                               -- path in the review-photos bucket
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'added')),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.shop_submissions enable row level security;
drop policy if exists "read approved, own, or admin" on public.shop_submissions;
create policy "read approved, own, or admin" on public.shop_submissions for select using (
  status in ('approved', 'added') or auth.uid() = user_id
  or exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));
drop policy if exists "signed-in users submit (pending only)" on public.shop_submissions;
create policy "signed-in users submit (pending only)" on public.shop_submissions for insert
  with check (auth.uid() = user_id and status = 'pending');
drop policy if exists "admin reviews" on public.shop_submissions;
create policy "admin reviews" on public.shop_submissions for update using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));
grant select on public.shop_submissions to anon, authenticated;
grant insert, update on public.shop_submissions to authenticated;

-- Tell the API about the new tables right away.
notify pgrst, 'reload schema';
