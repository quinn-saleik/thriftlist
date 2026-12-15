-- Migration 005 (2026-12-15): feedback from the About tab. Anyone can send; only admins can read.
-- Safe to run more than once. Paste into Supabase > SQL Editor > New query > Run.
create table if not exists public.feedback (
  id bigint generated always as identity primary key,
  user_id uuid default auth.uid() references public.profiles on delete set null,
  kind text not null default 'idea' check (kind in ('idea', 'bug', 'shop', 'other')),
  message text not null check (char_length(message) between 1 and 2000),
  email text check (char_length(email) <= 200),
  status text not null default 'new' check (status in ('new', 'done')),
  created_at timestamptz not null default now()
);
alter table public.feedback enable row level security;
drop policy if exists "anyone can send feedback" on public.feedback;
create policy "anyone can send feedback" on public.feedback for insert with check (status = 'new' and (user_id is null or user_id = auth.uid()));
drop policy if exists "admins read feedback" on public.feedback;
create policy "admins read feedback" on public.feedback for select using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));
drop policy if exists "admins update feedback" on public.feedback;
create policy "admins update feedback" on public.feedback for update using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));
grant insert on public.feedback to anon, authenticated;
grant select, update on public.feedback to authenticated;

notify pgrst, 'reload schema';
