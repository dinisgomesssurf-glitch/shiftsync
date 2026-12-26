-- Calendar link: each person can subscribe to their own published shifts from
-- Apple Calendar, Google Calendar and so on. A calendar app can't sign in, so the
-- link itself is the key: a long random token that the person can replace.

create table if not exists public.calendar_links (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  token text not null unique,
  created_at timestamptz not null default now()
);
alter table public.calendar_links enable row level security;
revoke all on public.calendar_links from anon, authenticated;
-- Nobody writes here directly; calendar_link() does. People may see their own row.
grant select on public.calendar_links to authenticated;
drop policy if exists "Calendar links: own read" on public.calendar_links;
create policy "Calendar links: own read" on public.calendar_links for select to authenticated
  using (user_id = (select auth.uid()));

-- The caller's token, made on first use. p_reset = true replaces it, so the old link stops working.
create or replace function public.calendar_link(p_reset boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  fresh text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  result text;
begin
  if me is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into public.calendar_links as l (user_id, token) values (me, fresh)
  on conflict (user_id) do update
     set token = case when p_reset then excluded.token else l.token end,
         created_at = case when p_reset then now() else l.created_at end
  returning l.token into result;
  return result;
end $$;
revoke execute on function public.calendar_link(boolean) from public, anon;
grant execute on function public.calendar_link(boolean) to authenticated;

-- What a calendar app may see with a token: that person's own shifts, only from
-- published schedules of businesses they still belong to, from 30 days ago on.
-- Returns null for an unknown token. Callable without signing in on purpose.
create or replace function public.calendar_feed(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('shifts', coalesce((
    select jsonb_agg(jsonb_build_object(
        'org', o.id, 'business', o.name, 'timezone', o.timezone,
        'date', s.date, 'start', s.start_time, 'end', s.end_time, 'break', s.break_minutes, 'kind', s.kind,
        'role', r.name,
        'name', (select t.name from public.shift_templates t
                  where t.organization_id = o.id and t.weekday = extract(isodow from s.date)::int - 1
                    and t.start_time = s.start_time and t.end_time = s.end_time
                  order by (t.role_id is not distinct from s.role_id) desc, t.created_at limit 1)
      ) order by s.date, s.start_time)
      from public.shifts s
      join public.schedules c on c.id = s.schedule_id and c.published
      join public.organizations o on o.id = c.organization_id
      join public.organization_members m on m.organization_id = o.id and m.user_id = l.user_id
      left join public.job_roles r on r.id = s.role_id
     where s.user_id = l.user_id and s.date >= current_date - 30
  ), '[]'::jsonb))
  from public.calendar_links l
  where l.token = p_token and length(p_token) = 64
$$;
revoke execute on function public.calendar_feed(text) from public;
grant execute on function public.calendar_feed(text) to anon, authenticated;
