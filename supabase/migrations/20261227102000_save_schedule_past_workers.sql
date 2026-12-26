-- save_schedule refused any row for someone who has left the team. Rebuilding or
-- undoing a week that is under way keeps the shifts that already happened, so it
-- failed when one of those was worked by a person who has since left. Now such a
-- row is accepted if that person already has a shift in this schedule on that date.
-- Everything else is unchanged.
--
-- 20261227210000_launch_hardening has a newer save_schedule that includes this rule and
-- also keeps the shifts on record for deleted accounts (shifts.person_name). If that one
-- was applied first, this file changes nothing: putting this version back would delete
-- those shifts.
do $guard$
begin
if exists (select 1 from information_schema.columns
            where table_schema = 'public' and table_name = 'shifts' and column_name = 'person_name') then
  raise notice 'save_schedule is already newer than this migration; left as it is';
  return;
end if;
execute $sql$
create or replace function public.save_schedule(p_schedule_id bigint, p_shifts jsonb, p_expected_version integer default null)
returns integer language plpgsql security definer set search_path = public as $$
declare s public.schedules; bad int;
begin
  select * into s from public.schedules where id = p_schedule_id for update;
  if not found then raise exception 'schedule not found'; end if;
  if not public.is_org_admin(s.organization_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_expected_version is not null and s.version <> p_expected_version then
    raise exception 'stale_version' using detail = format('expected %s, current %s', p_expected_version, s.version);
  end if;
  select count(*) into bad
    from jsonb_to_recordset(coalesce(p_shifts, '[]'::jsonb)) as x(user_id uuid, date date)
   where (x.user_id is not null
          and not exists (
            select 1 from public.organization_members m
             where m.organization_id = s.organization_id and m.user_id = x.user_id)
          and not exists (
            select 1 from public.shifts old
             where old.schedule_id = p_schedule_id and old.user_id = x.user_id and old.date = x.date))
      or x.date is null or x.date < s.period_start or x.date > s.period_end;
  if bad > 0 then
    raise exception 'invalid shifts: % row(s) have a non-member or a date outside the period', bad;
  end if;
  delete from public.shifts where schedule_id = p_schedule_id;
  insert into public.shifts (schedule_id, user_id, date, day_index, start_time, end_time, kind, break_minutes, role_id, locked)
  select p_schedule_id, x.user_id, x.date, (x.date - s.period_start), x.start_time, x.end_time,
         coalesce(x.kind, 'regular'), coalesce(x.break_minutes, 0), x.role_id, coalesce(x.locked, false)
    from jsonb_to_recordset(coalesce(p_shifts, '[]'::jsonb))
         as x(user_id uuid, date date, start_time text, end_time text, kind text, break_minutes int, role_id uuid, locked boolean);
  update public.schedules set version = version + 1, generated_at = now()
   where id = p_schedule_id
  returning version into s.version;
  return s.version;
end $$
$sql$;
end $guard$;
