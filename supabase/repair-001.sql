-- Repair 001 (2026-12-14): fixes "couldn't save" on reviews and display names.
-- Safe to run more than once. Paste into Supabase > SQL Editor > New query > Run.
-- Needs schema.sql to have been run first (it errors with "relation ... does not exist" if not).

-- 1. Table permissions for signed-in and anonymous users. RLS policies still decide which rows.
grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.reviews, public.store_ratings to anon, authenticated;
grant insert, update on public.profiles to authenticated;
grant insert, update, delete on public.reviews to authenticated;
grant select, insert, update, delete on public.notes to authenticated;
grant select, insert on public.store_requests to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- 2. Let a signed-in user create their own profile if the sign-up trigger missed it.
drop policy if exists "insert own profile" on public.profiles;
create policy "insert own profile" on public.profiles for insert with check (auth.uid() = id and is_admin = false);

-- 3. Use the Google name for new profiles when there is one.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), split_part(new.email, '@', 1)), 40))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- 4. Create profiles for anyone who signed in before this ran.
insert into public.profiles (id, display_name)
select id, left(coalesce(nullif(raw_user_meta_data->>'full_name', ''), split_part(email, '@', 1)), 40)
from auth.users
on conflict (id) do nothing;

-- 5. Check: should show users = profiles, and policies >= 12.
select (select count(*) from auth.users) as users,
       (select count(*) from public.profiles) as profiles,
       (select count(*) from pg_policies where schemaname = 'public') as policies;
