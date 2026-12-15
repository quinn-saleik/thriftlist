-- Migration 004 (2026-12-15): finds feed, follows, likes, reports, and lists you edit together.
-- Finds post right away (Quinn's choice); any report hides the post until an admin reviews it.
-- Safe to run more than once. Paste into Supabase > SQL Editor > New query > Run.

-- Follows
create table if not exists public.follows (
  follower uuid not null default auth.uid() references public.profiles on delete cascade,
  followee uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower, followee),
  check (follower <> followee)
);
alter table public.follows enable row level security;
drop policy if exists "follows are public" on public.follows;
create policy "follows are public" on public.follows for select using (true);
drop policy if exists "follow as yourself" on public.follows;
create policy "follow as yourself" on public.follows for insert with check (auth.uid() = follower);
drop policy if exists "unfollow as yourself" on public.follows;
create policy "unfollow as yourself" on public.follows for delete using (auth.uid() = follower);
grant select on public.follows to anon, authenticated;
grant insert, delete on public.follows to authenticated;

-- Finds: a photo of something great, tagged to a shop
create table if not exists public.finds (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  store_id text not null,
  photo text not null,                     -- path in the review-photos bucket ({user_id}/...)
  caption text check (char_length(caption) <= 280),
  price text check (char_length(price) <= 20),
  status text not null default 'live' check (status in ('live', 'hidden', 'removed')),
  created_at timestamptz not null default now()
);
create index if not exists finds_recent on public.finds (created_at desc);
create index if not exists finds_store on public.finds (store_id, created_at desc);
alter table public.finds enable row level security;
drop policy if exists "live finds are public" on public.finds;
create policy "live finds are public" on public.finds for select using (
  status = 'live' or auth.uid() = user_id
  or exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));
drop policy if exists "post your own finds" on public.finds;
create policy "post your own finds" on public.finds for insert with check (auth.uid() = user_id and status = 'live');
drop policy if exists "delete own find or admin" on public.finds;
create policy "delete own find or admin" on public.finds for delete using (
  auth.uid() = user_id or exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));
drop policy if exists "admin moderates" on public.finds;
create policy "admin moderates" on public.finds for update using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));
grant select on public.finds to anon, authenticated;
grant insert, update, delete on public.finds to authenticated;

-- Likes
create table if not exists public.find_likes (
  find_id bigint not null references public.finds on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  primary key (find_id, user_id)
);
alter table public.find_likes enable row level security;
drop policy if exists "likes are public" on public.find_likes;
create policy "likes are public" on public.find_likes for select using (true);
drop policy if exists "like as yourself" on public.find_likes;
create policy "like as yourself" on public.find_likes for insert with check (auth.uid() = user_id);
drop policy if exists "unlike as yourself" on public.find_likes;
create policy "unlike as yourself" on public.find_likes for delete using (auth.uid() = user_id);
grant select on public.find_likes to anon, authenticated;
grant insert, delete on public.find_likes to authenticated;

-- Reports: any report hides the find until an admin puts it back (status 'live') or removes it.
create table if not exists public.find_reports (
  find_id bigint not null references public.finds on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  reason text check (char_length(reason) <= 300),
  created_at timestamptz not null default now(),
  primary key (find_id, user_id)
);
alter table public.find_reports enable row level security;
drop policy if exists "report as yourself" on public.find_reports;
create policy "report as yourself" on public.find_reports for insert with check (auth.uid() = user_id);
drop policy if exists "admin reads reports" on public.find_reports;
create policy "admin reads reports" on public.find_reports for select using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));
grant select, insert on public.find_reports to authenticated;

create or replace function public.hide_reported_find() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.finds set status = 'hidden' where id = new.find_id and status = 'live';
  return new;
end $$;
drop trigger if exists on_find_report on public.find_reports;
create trigger on_find_report after insert on public.find_reports for each row execute function public.hide_reported_find();

-- Lists you edit together: the owner shares an invite link with a secret token; anyone who opens it joins.
alter table public.lists add column if not exists edit_token uuid not null default gen_random_uuid();
create table if not exists public.list_members (
  list_id uuid not null references public.lists on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (list_id, user_id)
);
alter table public.list_members enable row level security;
drop policy if exists "see members of your lists" on public.list_members;
create policy "see members of your lists" on public.list_members for select using (
  auth.uid() = user_id or exists (select 1 from public.lists l where l.id = list_id and l.owner_id = auth.uid()));
drop policy if exists "leave a list or owner removes" on public.list_members;
create policy "leave a list or owner removes" on public.list_members for delete using (
  auth.uid() = user_id or exists (select 1 from public.lists l where l.id = list_id and l.owner_id = auth.uid()));
grant select, delete on public.list_members to authenticated;

create or replace function public.is_list_editor(lid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.lists l where l.id = lid and l.owner_id = auth.uid())
      or exists (select 1 from public.list_members m where m.list_id = lid and m.user_id = auth.uid());
$$;

create or replace function public.join_list(lid uuid, token uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  if not exists (select 1 from public.lists where id = lid and edit_token = token) then return false; end if;
  insert into public.list_members (list_id, user_id) values (lid, auth.uid()) on conflict do nothing;
  return true;
end $$;
grant execute on function public.join_list(uuid, uuid) to authenticated;
grant execute on function public.is_list_editor(uuid) to anon, authenticated;

drop policy if exists "view own or shared lists" on public.lists;
create policy "view own or shared lists" on public.lists for select using (auth.uid() = owner_id or shared or public.is_list_editor(id));
drop policy if exists "view items of visible lists" on public.list_items;
create policy "view items of visible lists" on public.list_items for select using (
  exists (select 1 from public.lists l where l.id = list_id and (l.owner_id = auth.uid() or l.shared)) or public.is_list_editor(list_id));
drop policy if exists "owner writes items" on public.list_items;
create policy "owner writes items" on public.list_items for all
  using (public.is_list_editor(list_id)) with check (public.is_list_editor(list_id));

-- The edit token must not leak through shared view-only links: only editors may read it.
-- (Column grants: table-wide SELECT would include edit_token, so grant the other columns one by one.)
revoke select on public.lists from anon, authenticated;
grant select (id, owner_id, name, shared, created_at) on public.lists to anon, authenticated;
create or replace function public.list_edit_token(lid uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select edit_token from public.lists where id = lid and owner_id = auth.uid();
$$;
grant execute on function public.list_edit_token(uuid) to authenticated;

-- Tell the API about the new tables right away.
notify pgrst, 'reload schema';
