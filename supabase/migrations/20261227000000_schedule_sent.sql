-- Tell staff when a published week changes.
-- ---------------------------------------------------------------------------
-- schedule_sent keeps a copy of a week's shifts as the team was last told about
-- them. The app compares it with the week as it is now to show the manager
-- "changed since you published", and the notify-schedule-changes edge function
-- uses it to email only the people whose shifts changed.
--
-- Written by the database only: a trigger fills it when a week is published,
-- mark_schedule_sent() when a manager says the team already knows, and the edge
-- function (service role) after sending. Managers can read it, staff can't.
-- ---------------------------------------------------------------------------

begin;

create table if not exists public.schedule_sent (
  schedule_id bigint primary key references public.schedules(id) on delete cascade,
  shifts jsonb not null default '[]'::jsonb, -- [{user_id, date, start_time, end_time}]
  sent_at timestamptz not null default now()
);
alter table public.schedule_sent enable row level security;
revoke all on public.schedule_sent from anon, authenticated;
grant select on public.schedule_sent to authenticated;

drop policy if exists "Sent weeks: admins read" on public.schedule_sent;
create policy "Sent weeks: admins read" on public.schedule_sent for select
  using (exists (select 1 from public.schedules s where s.id = schedule_id and public.is_org_admin(s.organization_id)));

-- Copies the week as it is now. Internal: not callable over the API.
create or replace function public.copy_schedule_sent(p_schedule_id bigint) returns void
language sql security definer set search_path = public as $$
  insert into public.schedule_sent (schedule_id, shifts, sent_at)
  select p_schedule_id,
         coalesce((select jsonb_agg(jsonb_build_object('user_id', sh.user_id, 'date', sh.date, 'start_time', sh.start_time, 'end_time', sh.end_time))
                     from public.shifts sh where sh.schedule_id = p_schedule_id and sh.user_id is not null), '[]'::jsonb),
         now()
  on conflict (schedule_id) do update set shifts = excluded.shifts, sent_at = excluded.sent_at
$$;
revoke all on function public.copy_schedule_sent(bigint) from public, anon, authenticated;

create or replace function public.schedule_published() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.copy_schedule_sent(new.id);
  return null;
end $$;
revoke all on function public.schedule_published() from public, anon, authenticated;

drop trigger if exists schedules_published on public.schedules;
create trigger schedules_published after update of published on public.schedules
  for each row when (new.published and not old.published) execute function public.schedule_published();

-- "They already know": the manager told people another way, or emailed the whole week again.
create or replace function public.mark_schedule_sent(p_schedule_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.schedules s where s.id = p_schedule_id and public.is_org_admin(s.organization_id)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform public.copy_schedule_sent(p_schedule_id);
end $$;
revoke all on function public.mark_schedule_sent(bigint) from public, anon;
grant execute on function public.mark_schedule_sent(bigint) to authenticated;

-- Weeks that are already published: treat them as known to the team.
insert into public.schedule_sent (schedule_id, shifts)
select s.id, coalesce((select jsonb_agg(jsonb_build_object('user_id', sh.user_id, 'date', sh.date, 'start_time', sh.start_time, 'end_time', sh.end_time))
                         from public.shifts sh where sh.schedule_id = s.id and sh.user_id is not null), '[]'::jsonb)
  from public.schedules s
 where s.published
on conflict (schedule_id) do nothing;

commit;
