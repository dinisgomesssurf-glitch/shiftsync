-- Shift swaps: a staff member offers one of their shifts, a colleague takes it,
-- a manager approves, and only then does the rota change.
--
-- Who can change what:
--  * Nobody reads or writes shift_swaps directly. Every step goes through one of
--    the functions below, which check who is asking and what state the offer is in.
--  * The only function that touches public.shifts is decide_shift_swap(), and it
--    refuses anyone who isn't a manager of that business.
--
-- An offer points at a shift by who, when and which week, not by shifts.id:
-- save_schedule() deletes and re-creates every row of a week, so ids don't last
-- ("Fill empty shifts" would lose every offer). If the shift is moved, removed or
-- given to someone else, no shift matches any more and the offer simply can't be
-- taken or approved.

begin;

create table public.shift_swaps (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  schedule_id bigint not null references public.schedules(id) on delete cascade,
  from_user uuid not null references public.profiles(id) on delete cascade,
  date date not null,
  start_time text not null,
  end_time text not null,
  note text check (char_length(note) <= 200),
  -- open: waiting for a colleague · taken: waiting for a manager ·
  -- approved / declined: a manager decided · cancelled: withdrawn by the person
  status text not null default 'open' check (status in ('open', 'taken', 'approved', 'declined', 'cancelled')),
  to_user uuid references public.profiles(id) on delete cascade,
  decided_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  emailed text[] not null default '{}', -- which emails went out, so none is sent twice
  check (to_user is distinct from from_user),
  check (status not in ('taken', 'approved') or to_user is not null)
);
-- One live offer per shift.
create unique index shift_swaps_live_uq on public.shift_swaps (schedule_id, from_user, date, start_time, end_time)
  where status in ('open', 'taken');
create index shift_swaps_org_date_idx on public.shift_swaps (organization_id, date);

-- Row Level Security with no policies, and no grants: the table can't be read or
-- written over the API at all. Reading goes through list_shift_swaps() below.
alter table public.shift_swaps enable row level security;
revoke all on public.shift_swaps from anon, authenticated;

-- ── Helpers (not callable over the API) ────────────────────────────────────
-- When a shift starts or ends, in the business's local time. An end at or
-- before the start is the next day.
create function public.swap_shift_start(p_date date, p_start text) returns timestamp
language sql immutable set search_path = public, pg_temp as $$
  select p_date + p_start::time
$$;
create function public.swap_shift_end(p_date date, p_start text, p_end text) returns timestamp
language sql immutable set search_path = public, pg_temp as $$
  select p_date + p_end::time + case when p_end::time <= p_start::time then interval '1 day' else interval '0' end
$$;

-- Raises unless the offered shift is still there, published and not started.
create function public.swap_check_shift(r public.shift_swaps) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare tz text;
begin
  if not exists (select 1 from public.shifts s join public.schedules c on c.id = s.schedule_id and c.published
                  where s.schedule_id = r.schedule_id and s.user_id = r.from_user and s.date = r.date
                    and s.start_time = r.start_time and s.end_time = r.end_time) then
    raise exception 'shift_changed';
  end if;
  select o.timezone into tz from public.organizations o where o.id = r.organization_id;
  if public.swap_shift_start(r.date, r.start_time) <= (now() at time zone tz) then
    raise exception 'shift_started';
  end if;
end $$;

revoke all on function public.swap_shift_start(date, text) from public, anon, authenticated;
revoke all on function public.swap_shift_end(date, text, text) from public, anon, authenticated;
revoke all on function public.swap_check_shift(public.shift_swaps) from public, anon, authenticated;

-- ── Read: the offers this person may see ───────────────────────────────────
-- The team sees offers nobody has taken yet. After that it's between the two
-- people and their managers. A function rather than a policy, because colleagues
-- may not be allowed to read the shift itself (organizations.staff_see_team).
-- live = the shift is still there and published, so the offer can go ahead.
create function public.list_shift_swaps(p_org uuid, p_from date)
returns table (id uuid, schedule_id bigint, from_user uuid, to_user uuid, date date, start_time text, end_time text,
               note text, status text, decided_by uuid, created_at timestamptz, updated_at timestamptz,
               role_id uuid, break_minutes int, live boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select w.id, w.schedule_id, w.from_user, w.to_user, w.date, w.start_time, w.end_time,
         w.note, w.status, w.decided_by, w.created_at, w.updated_at,
         s.role_id, coalesce(s.break_minutes, 0), s.id is not null
    from public.shift_swaps w
    left join lateral (
      select sh.id, sh.role_id, sh.break_minutes
        from public.shifts sh join public.schedules c on c.id = sh.schedule_id and c.published
       where w.status in ('open', 'taken') and sh.schedule_id = w.schedule_id and sh.user_id = w.from_user
         and sh.date = w.date and sh.start_time = w.start_time and sh.end_time = w.end_time
       limit 1) s on true
   where w.organization_id = p_org and w.date >= p_from
     and public.is_org_member(p_org)
     and (w.status = 'open' or w.from_user = auth.uid() or w.to_user = auth.uid() or public.is_org_admin(p_org))
   order by w.date, w.start_time, w.created_at
$$;

-- ── Staff: offer one of your own shifts ────────────────────────────────────
create function public.offer_shift(p_shift_id bigint, p_note text default null)
returns public.shift_swaps
language plpgsql security definer set search_path = public, pg_temp as $$
declare sh public.shifts; org uuid; r public.shift_swaps;
begin
  select * into sh from public.shifts where id = p_shift_id;
  -- One answer for "not yours", "doesn't exist" and "not published", so ids can't be probed.
  if not found or auth.uid() is null or sh.user_id is distinct from auth.uid() then
    raise exception 'shift_changed';
  end if;
  select c.organization_id into org from public.schedules c where c.id = sh.schedule_id;
  if not public.is_org_member(org) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if sh.kind = 'trial' then raise exception 'trial_shift'; end if;

  r.id := gen_random_uuid();
  r.organization_id := org; r.schedule_id := sh.schedule_id; r.from_user := sh.user_id;
  r.date := sh.date; r.start_time := sh.start_time; r.end_time := sh.end_time;
  r.note := nullif(trim(left(p_note, 200)), '');
  perform public.swap_check_shift(r);

  begin
    insert into public.shift_swaps (id, organization_id, schedule_id, from_user, date, start_time, end_time, note)
    values (r.id, r.organization_id, r.schedule_id, r.from_user, r.date, r.start_time, r.end_time, r.note)
    returning * into r;
  exception when unique_violation then
    raise exception 'already_offered';
  end;
  return r;
end $$;

-- ── Staff: take back your own offer (also after someone took it) ───────────
create function public.withdraw_shift_offer(p_swap_id uuid)
returns public.shift_swaps
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.shift_swaps;
begin
  update public.shift_swaps set status = 'cancelled', updated_at = now()
   where id = p_swap_id and from_user = auth.uid() and status in ('open', 'taken')
     and public.is_org_member(organization_id)
  returning * into r;
  if not found then raise exception 'swap_gone'; end if;
  return r;
end $$;

-- ── Staff: take a colleague's shift. Nothing moves until a manager approves ─
create function public.take_shift(p_swap_id uuid)
returns public.shift_swaps
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.shift_swaps;
begin
  -- The row lock settles it when two people tap at the same moment.
  select * into r from public.shift_swaps where id = p_swap_id for update;
  if not found or auth.uid() is null or not public.is_org_member(r.organization_id)
     or r.status <> 'open' or r.from_user = auth.uid() then
    raise exception 'swap_gone';
  end if;
  perform public.swap_check_shift(r);
  if exists (select 1 from public.shifts s join public.schedules c on c.id = s.schedule_id
              where c.organization_id = r.organization_id and c.published and s.user_id = auth.uid()
                and s.date between r.date - 1 and r.date + 1
                and public.swap_shift_start(s.date, s.start_time) < public.swap_shift_end(r.date, r.start_time, r.end_time)
                and public.swap_shift_end(s.date, s.start_time, s.end_time) > public.swap_shift_start(r.date, r.start_time)) then
    raise exception 'already_working';
  end if;
  update public.shift_swaps set status = 'taken', to_user = auth.uid(), updated_at = now()
   where id = r.id returning * into r;
  return r;
end $$;

-- ── Staff: changed your mind before the manager answered. Back on offer ────
create function public.release_shift(p_swap_id uuid)
returns public.shift_swaps
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.shift_swaps;
begin
  update public.shift_swaps set status = 'open', to_user = null, updated_at = now()
   where id = p_swap_id and to_user = auth.uid() and status = 'taken'
     and public.is_org_member(organization_id)
  returning * into r;
  if not found then raise exception 'swap_gone'; end if;
  return r;
end $$;

-- ── Managers: approve or decline. The only step that changes the rota ──────
-- Approving moves the shift to the colleague and raises the week's version, so a
-- rota screen that was open meanwhile can't save the old names back over it.
-- Approving after the shift has started is allowed: the hours should show who
-- really worked. Declining also closes an offer nobody has taken.
create function public.decide_shift_swap(p_swap_id uuid, p_approve boolean)
returns public.shift_swaps
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.shift_swaps; sid bigint;
begin
  select * into r from public.shift_swaps where id = p_swap_id for update;
  if not found or not public.is_org_admin(r.organization_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_approve is null then raise exception 'p_approve is required'; end if;

  if p_approve then
    if r.status <> 'taken' then raise exception 'swap_gone'; end if;
    if not exists (select 1 from public.organization_members m
                    where m.organization_id = r.organization_id and m.user_id = r.to_user) then
      raise exception 'taker_left';
    end if;
    perform 1 from public.schedules where id = r.schedule_id for update; -- same lock order as save_schedule
    select s.id into sid from public.shifts s
     where s.schedule_id = r.schedule_id and s.user_id = r.from_user and s.date = r.date
       and s.start_time = r.start_time and s.end_time = r.end_time
     order by s.id limit 1 for update;
    if sid is null then raise exception 'shift_changed'; end if;
    update public.shifts set user_id = r.to_user where id = sid;
    update public.schedules set version = version + 1 where id = r.schedule_id;
    -- schedule_sent (20261227000000) remembers the shifts the team was last told
    -- about. Both people hear about the swap by email, so record it there too, and
    -- only it: other changes the manager hasn't sent yet must stay unsent.
    if to_regclass('public.schedule_sent') is not null then
      update public.schedule_sent ss
         set shifts = (select coalesce(jsonb_agg(
               case when e->>'user_id' = r.from_user::text and e->>'date' = r.date::text
                     and e->>'start_time' = r.start_time and e->>'end_time' = r.end_time
                    then jsonb_set(e, '{user_id}', to_jsonb(r.to_user::text)) else e end order by n), '[]'::jsonb)
             from jsonb_array_elements(ss.shifts) with ordinality as x(e, n))
       where ss.schedule_id = r.schedule_id;
    end if;
  elsif r.status not in ('open', 'taken') then
    raise exception 'swap_gone';
  end if;

  update public.shift_swaps
     set status = case when p_approve then 'approved' else 'declined' end, decided_by = auth.uid(), updated_at = now()
   where id = r.id returning * into r;
  return r;
end $$;

-- Supabase grants new functions to everyone by default, so be explicit.
revoke all on function public.list_shift_swaps(uuid, date) from public, anon;
revoke all on function public.offer_shift(bigint, text) from public, anon;
revoke all on function public.withdraw_shift_offer(uuid) from public, anon;
revoke all on function public.take_shift(uuid) from public, anon;
revoke all on function public.release_shift(uuid) from public, anon;
revoke all on function public.decide_shift_swap(uuid, boolean) from public, anon;
grant execute on function public.list_shift_swaps(uuid, date) to authenticated;
grant execute on function public.offer_shift(bigint, text) to authenticated;
grant execute on function public.withdraw_shift_offer(uuid) to authenticated;
grant execute on function public.take_shift(uuid) to authenticated;
grant execute on function public.release_shift(uuid) to authenticated;
grant execute on function public.decide_shift_swap(uuid, boolean) to authenticated;

commit;
