-- Migration 007 (2026-12-15): privacy defaults and spam limits.
-- Safe to run more than once. Paste into Supabase > SQL Editor > New query > Run. Needs 005 and 006 first.

-- Giving log entries start private.
alter table public.donations alter column public set default false;

-- Profile switch: show badges and neighborhood publicly (off = they aren't stored at all).
alter table public.profiles add column if not exists show_extras boolean not null default true;

-- A find is hidden after 2 reports from different people (or 1 from an admin) until an admin reviews it.
create or replace function public.hide_reported_find() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(distinct user_id) from public.find_reports where find_id = new.find_id) >= 2
     or exists (select 1 from public.profiles p where p.id = new.user_id and p.is_admin) then
    update public.finds set status = 'hidden' where id = new.find_id and status = 'live';
  end if;
  return new;
end $$;

-- Admins can clear reports when they put a find back, so it isn't re-hidden by old reports.
drop policy if exists "admin clears reports" on public.find_reports;
create policy "admin clears reports" on public.find_reports for delete using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));
grant delete on public.find_reports to authenticated;

-- Daily limits: 10 finds per person, 5 feedback notes per person, 40 anonymous feedback notes overall.
create or replace function public.limit_finds() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.finds where user_id = new.user_id and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Daily limit reached: 10 finds a day';
  end if;
  return new;
end $$;
drop trigger if exists finds_daily_limit on public.finds;
create trigger finds_daily_limit before insert on public.finds for each row execute function public.limit_finds();

create or replace function public.limit_feedback() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is not null and (select count(*) from public.feedback where user_id = new.user_id and created_at > now() - interval '1 day') >= 5 then
    raise exception 'Daily limit reached: 5 notes a day';
  end if;
  if new.user_id is null and (select count(*) from public.feedback where user_id is null and created_at > now() - interval '1 day') >= 40 then
    raise exception 'Too much anonymous feedback today. Please sign in to send more.';
  end if;
  return new;
end $$;
drop trigger if exists feedback_daily_limit on public.feedback;
create trigger feedback_daily_limit before insert on public.feedback for each row execute function public.limit_feedback();

notify pgrst, 'reload schema';
