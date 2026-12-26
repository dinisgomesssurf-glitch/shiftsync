-- Time off for part of one day ("Saturday morning, exam").
-- Both times empty = whole days, as before. Times are "HH:MM" in the business's
-- local time; end_time can be 24:00 for "until the end of the day".
-- Safe to apply before the app code that uses it: existing rows and inserts don't change.
alter table public.time_off
  add column if not exists start_time text,
  add column if not exists end_time text;

alter table public.time_off drop constraint if exists time_off_part_day_check;
alter table public.time_off add constraint time_off_part_day_check check (
  (start_time is null and end_time is null)
  or (start_time is not null and end_time is not null
      and start_date = end_date
      and start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      and end_time ~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$'
      and start_time < end_time)
);
