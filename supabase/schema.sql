-- ThriftList Nashville: Supabase schema. Paste into Supabase > SQL Editor and run once.
-- After this, also run repair-001.sql (table grants, profile backfill, Google names).
-- Store records stay in public/data/stores.json (edited in git). Tables here reference them by store_id ("tn-0001").

-- Profiles: one per signed-in user, created automatically on sign-up.
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "profiles readable by all" on public.profiles for select using (true);
create policy "update own profile" on public.profiles for update using (auth.uid() = id)
  with check (auth.uid() = id and is_admin = (select p.is_admin from public.profiles p where p.id = auth.uid()));

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(split_part(new.email, '@', 1), 40));
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Reviews: public, one per user per store (edit to update). Scores are 1-5; only overall is required.
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  store_id text not null check (store_id ~ '^[a-z]{2}-\d{4}$'),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  overall smallint not null check (overall between 1 and 5),
  prices smallint check (prices between 1 and 5),        -- 5 = great deals
  selection smallint check (selection between 1 and 5),
  quality smallint check (quality between 1 and 5),
  vibe smallint check (vibe between 1 and 5),
  organization smallint check (organization between 1 and 5),
  body text check (char_length(body) <= 2000),
  photo_paths text[] not null default '{}' check (cardinality(photo_paths) <= 4),
  visited_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (store_id, user_id)
);
create index if not exists reviews_store_idx on public.reviews (store_id);
alter table public.reviews enable row level security;
create policy "reviews readable by all" on public.reviews for select using (true);
create policy "insert own review" on public.reviews for insert with check (auth.uid() = user_id);
create policy "update own review" on public.reviews for update using (auth.uid() = user_id);
create policy "delete own review or admin" on public.reviews for delete using (
  auth.uid() = user_id or exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));

-- Per-store averages for list badges and the rating filter.
create or replace view public.store_ratings with (security_invoker = true) as
select store_id,
  count(*)::int as review_count,
  round(avg(overall), 2) as overall,
  round(avg(prices), 2) as prices,
  round(avg(selection), 2) as selection,
  round(avg(quality), 2) as quality,
  round(avg(vibe), 2) as vibe,
  round(avg(organization), 2) as organization
from public.reviews group by store_id;

-- Private notes: only the author can see them.
create table if not exists public.notes (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  store_id text not null,
  body text not null check (char_length(body) <= 4000),
  updated_at timestamptz not null default now(),
  primary key (user_id, store_id)
);
alter table public.notes enable row level security;
create policy "own notes only" on public.notes for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Requests: "add this store", "this closed", "hours are wrong". Only admins read them.
create table if not exists public.store_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('add', 'closed', 'fix')),
  store_id text,
  message text not null check (char_length(message) between 3 and 2000),
  status text not null default 'open' check (status in ('open', 'done', 'rejected')),
  created_at timestamptz not null default now()
);
alter table public.store_requests enable row level security;
create policy "signed-in users can submit" on public.store_requests for insert with check (auth.uid() = user_id);
create policy "see own or admin sees all" on public.store_requests for select using (
  auth.uid() = user_id or exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));
create policy "admin updates" on public.store_requests for update using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));

-- Review photos: public bucket, users upload only into their own folder ({user_id}/...).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('review-photos', 'review-photos', true, 2097152, array['image/jpeg', 'image/webp'])
on conflict (id) do nothing;
create policy "upload own photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'review-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "delete own photos" on storage.objects for delete to authenticated
  using (bucket_id = 'review-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- After you sign in once, make yourself admin:
--   update public.profiles set is_admin = true where id = (select id from auth.users where email = 'YOU@example.com');
