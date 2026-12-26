-- Launch hardening: what staff can read, who can remove whom, leaving a business,
-- deleting an account, and limits against guessing and filling up the database.
-- Checked by supabase/tests/access.test.js (part of `npm test`).

-- ── 1. Staff read only what they need ──────────────────────────────────────
-- Rules ("can't work with …") are the manager's private notes.
drop policy if exists "Rules: members read" on public.rules;
drop policy if exists "Constraints org read" on public.constraints;
drop policy if exists "Constraints: managers read" on public.constraints;
create policy "Constraints: managers read" on public.constraints for select to authenticated
  using (public.is_org_admin(organization_id));

-- Availability: your own, or everyone's if you are a manager.
drop policy if exists "Availability org read" on public.availability;
drop policy if exists "Availability: own or manager" on public.availability;
create policy "Availability: own or manager" on public.availability for select to authenticated
  using (user_id = (select auth.uid()) or public.is_org_admin(organization_id));
drop policy if exists "Usual week: team reads" on public.availability_default;
drop policy if exists "Usual week: own or manager" on public.availability_default;
create policy "Usual week: own or manager" on public.availability_default for select to authenticated
  using (user_id = (select auth.uid()) or public.is_org_admin(organization_id));

-- Drafts stay with managers. Staff see published weeks, and only their own
-- shifts when the business turned "staff see the whole team" off.
drop policy if exists "Schedules org read" on public.schedules;
drop policy if exists "Schedules: managers all, staff published" on public.schedules;
create policy "Schedules: managers all, staff published" on public.schedules for select to authenticated
  using (public.is_org_admin(organization_id) or (published and public.is_org_member(organization_id)));
drop policy if exists "Shifts org read" on public.shifts;
drop policy if exists "Shifts: managers all, staff published" on public.shifts;
create policy "Shifts: managers all, staff published" on public.shifts for select to authenticated
  using (exists (
    select 1 from public.schedules s join public.organizations o on o.id = s.organization_id
     where s.id = shifts.schedule_id
       and (public.is_org_admin(s.organization_id)
            or (s.published and public.is_org_member(s.organization_id)
                and (o.staff_see_team or shifts.user_id = (select auth.uid()))))));

-- Colleagues' contract, hours and experience are for managers. Staff read their
-- own row; the app gets the team's names from list_team().
drop policy if exists "Members see co-members" on public.organization_members;
drop policy if exists "Members: own or manager" on public.organization_members;
create policy "Members: own or manager" on public.organization_members for select to authenticated
  using (user_id = (select auth.uid()) or public.is_org_admin(organization_id));
drop policy if exists "Profiles self read/write" on public.profiles;
drop policy if exists "Profiles: own or my team" on public.profiles;
create policy "Profiles: own or my team" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or exists (
    select 1 from public.organization_members m
     where m.user_id = profiles.id and public.is_org_admin(m.organization_id)));

create or replace function public.list_team(p_org uuid)
returns table (id uuid, name text, role text, target_hours numeric, max_hours numeric, senior boolean, contract_type text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, m.role,
         case when x.sees_all or p.id = auth.uid() then m.target_hours end,
         case when x.sees_all or p.id = auth.uid() then m.max_hours end,
         case when x.sees_all or p.id = auth.uid() then m.senior end,
         case when x.sees_all or p.id = auth.uid() then m.contract_type end
    from public.organization_members m
    join public.profiles p on p.id = m.user_id
   cross join (select public.is_org_admin(p_org) as sees_all) x
   where m.organization_id = p_org and public.is_org_member(p_org)
$$;
revoke all on function public.list_team(uuid) from public, anon;
grant execute on function public.list_team(uuid) to authenticated;

-- ── 2. The owner ───────────────────────────────────────────────────────────
-- The owner is organizations.created_by: whoever created the business, until they
-- hand it over. Other managers run the rota but can't remove the owner or delete
-- the business. If there is no owner any more, any manager counts as one.
create or replace function public.is_org_owner(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_org_admin(org) and exists (
    select 1 from public.organizations o
     where o.id = org
       and (o.created_by = auth.uid() or not exists (
             select 1 from public.organization_members m
              where m.organization_id = o.id and m.user_id = o.created_by and m.role = 'admin')))
$$;
revoke all on function public.is_org_owner(uuid) from public, anon;
grant execute on function public.is_org_owner(uuid) to authenticated;

drop policy if exists "Admins delete their orgs" on public.organizations;
drop policy if exists "Owner deletes the business" on public.organizations;
create policy "Owner deletes the business" on public.organizations for delete to authenticated
  using (public.is_org_owner(id));

-- Plan and owner can't be changed through the API, only by our own functions.
create or replace function public.guard_organization() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated')
     and (new.id, new.plan, new.created_by, new.created_at) is distinct from (old.id, old.plan, old.created_by, old.created_at) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists guard_organization on public.organizations;
create trigger guard_organization before update on public.organizations
  for each row execute function public.guard_organization();

-- Nobody can demote or remove the owner, and a business always keeps a manager.
create or replace function public.guard_membership() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_alone boolean;
begin
  if tg_op = 'UPDATE' then
    if new.user_id <> old.user_id or new.organization_id <> old.organization_id then
      raise exception 'not allowed' using errcode = '42501';
    end if;
    if new.role = old.role then return new; end if;
  end if;
  if old.role = 'admin' and auth.uid() is not null then -- no auth.uid(): maintenance from the dashboard
    -- Locks the business, so two managers can't demote each other at the same moment.
    select created_by into v_owner from public.organizations where id = old.organization_id for update;
    -- Not found: the whole business is being deleted, so there is nothing left to protect.
    if found and exists (select 1 from public.profiles where id = old.user_id) then
      v_alone := not exists (select 1 from public.organization_members
                              where organization_id = old.organization_id and user_id <> old.user_id);
      if old.user_id = v_owner and not v_alone then
        if old.user_id = auth.uid() then raise exception 'hand_over_first'; end if;
        raise exception 'owner_protected';
      end if;
      if not exists (select 1 from public.organization_members
                      where organization_id = old.organization_id and user_id <> old.user_id and role = 'admin') then
        raise exception 'last_manager';
      end if;
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists guard_membership on public.organization_members;
create trigger guard_membership before update or delete on public.organization_members
  for each row execute function public.guard_membership();

create or replace function public.transfer_ownership(p_org uuid, p_to uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.organizations where id = p_org for update;
  if not public.is_org_owner(p_org) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.organization_members where organization_id = p_org and user_id = p_to) then
    raise exception 'not a member';
  end if;
  update public.organizations set created_by = p_to where id = p_org;
  update public.organization_members set role = 'admin' where organization_id = p_org and user_id = p_to;
end $$;
revoke all on function public.transfer_ownership(uuid, uuid) from public, anon;
grant execute on function public.transfer_ownership(uuid, uuid) to authenticated;

-- ── 3. Leaving a business, or being removed ────────────────────────────────
-- Past shifts stay in the business's records under the person's name, because
-- employers must keep working-time records. person_name holds that name once the
-- link to the account is gone.
alter table public.shifts add column if not exists person_name text;
comment on column public.shifts.person_name is 'Name of someone who has left, kept on shifts they already worked. user_id is null then.';
-- Deleting an account must never erase a business's past weeks.
alter table public.shifts drop constraint if exists shifts_user_id_fkey;
alter table public.shifts add constraint shifts_user_id_fkey
  foreign key (user_id) references public.profiles(id) on delete set null;

create or replace function public.clean_up_after_member() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_zone text; v_now timestamp; v_name text;
begin
  select timezone into v_zone from public.organizations where id = old.organization_id;
  if not found then return null; end if; -- the business itself is being deleted
  begin
    v_now := now() at time zone v_zone;
  exception when others then
    v_now := now() at time zone 'UTC';
  end;
  select name into v_name from public.profiles where id = old.user_id;

  -- Shifts still to come go back to "nobody yet". The new version number makes an
  -- open Schedule page notice that the week changed.
  with gone as (
    delete from public.shifts sh using public.schedules s
     where s.id = sh.schedule_id and s.organization_id = old.organization_id and sh.user_id = old.user_id
       and (sh.date > v_now::date or (sh.date = v_now::date and sh.start_time > to_char(v_now, 'HH24:MI')))
    returning sh.schedule_id
  )
  update public.schedules set version = version + 1 where id in (select schedule_id from gone);

  update public.shifts sh set user_id = null, person_name = v_name
    from public.schedules s
   where s.id = sh.schedule_id and s.organization_id = old.organization_id and sh.user_id = old.user_id;

  delete from public.availability where organization_id = old.organization_id and user_id = old.user_id;
  delete from public.availability_default where organization_id = old.organization_id and user_id = old.user_id;
  delete from public.member_pay where organization_id = old.organization_id and user_id = old.user_id;
  delete from public.member_roles where organization_id = old.organization_id and user_id = old.user_id;
  delete from public.rules where organization_id = old.organization_id and old.user_id in (member_id, other_member_id);
  delete from public.time_off where organization_id = old.organization_id and user_id = old.user_id
     and (status = 'pending' or end_date >= v_now::date);
  update public.time_off set reason = null where organization_id = old.organization_id and user_id = old.user_id;
  return null;
end $$;
drop trigger if exists clean_up_after_member on public.organization_members;
create trigger clean_up_after_member after delete on public.organization_members
  for each row execute function public.clean_up_after_member();

-- An account deleted from the Supabase dashboard gets the same clean-up.
create or replace function public.leave_before_profile_goes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.organization_members where user_id = old.id;
  return old;
end $$;
drop trigger if exists leave_before_profile_goes on public.profiles;
create trigger leave_before_profile_goes before delete on public.profiles
  for each row execute function public.leave_before_profile_goes();

-- Rebuilding a week must not drop the shifts of people who have left.
create or replace function public.save_schedule(p_schedule_id bigint, p_shifts jsonb, p_expected_version int default null)
returns int
language plpgsql security definer set search_path = public as $$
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
   where (x.user_id is not null and not exists (
            select 1 from public.organization_members m
             where m.organization_id = s.organization_id and m.user_id = x.user_id)
          and not exists ( -- already worked that day in this week, and has left since
            select 1 from public.shifts old
             where old.schedule_id = p_schedule_id and old.user_id = x.user_id and old.date = x.date))
      or x.date is null or x.date < s.period_start or x.date > s.period_end;
  if bad > 0 then
    raise exception 'invalid shifts: % row(s) have a non-member or a date outside the period', bad;
  end if;

  delete from public.shifts where schedule_id = p_schedule_id and person_name is null;
  insert into public.shifts (schedule_id, user_id, date, day_index, start_time, end_time, kind, break_minutes, role_id, locked)
  select p_schedule_id, x.user_id, x.date, (x.date - s.period_start), x.start_time, x.end_time,
         coalesce(x.kind, 'regular'), coalesce(x.break_minutes, 0), x.role_id, coalesce(x.locked, false)
    from jsonb_to_recordset(coalesce(p_shifts, '[]'::jsonb))
         as x(user_id uuid, date date, start_time text, end_time text, kind text, break_minutes int, role_id uuid, locked boolean);

  update public.schedules set version = version + 1, generated_at = now()
   where id = p_schedule_id
  returning version into s.version;
  return s.version;
end $$;

-- ── 4. Deleting your own account ───────────────────────────────────────────
-- The app asks for the password again first, so a phone left unlocked isn't enough.
-- Raises: sign_in_again, hand_over_first (detail = the businesses in the way).
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_signed_in bigint; v_blocked text;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select max((a->>'timestamp')::bigint) into v_signed_in
    from jsonb_array_elements(case when jsonb_typeof(auth.jwt()->'amr') = 'array' then auth.jwt()->'amr' else '[]'::jsonb end) a
   where jsonb_typeof(a) = 'object' and a->>'method' = 'password';
  if v_signed_in is null or v_signed_in < extract(epoch from now()) - 600 then
    raise exception 'sign_in_again';
  end if;

  perform 1 from public.organizations o
    join public.organization_members m on m.organization_id = o.id and m.user_id = v_uid
    order by o.id for update of o;
  -- Businesses that have other people but would be left without an owner or a manager.
  select string_agg(o.name, ', ' order by o.name) into v_blocked
    from public.organizations o
    join public.organization_members me on me.organization_id = o.id and me.user_id = v_uid and me.role = 'admin'
   where exists (select 1 from public.organization_members x where x.organization_id = o.id and x.user_id <> v_uid)
     and (o.created_by = v_uid
          or not exists (select 1 from public.organization_members x
                          where x.organization_id = o.id and x.user_id <> v_uid and x.role = 'admin'));
  if v_blocked is not null then
    raise exception 'hand_over_first' using detail = v_blocked;
  end if;

  -- A business with nobody else in it goes with the account.
  delete from public.organizations o
   where exists (select 1 from public.organization_members m where m.organization_id = o.id and m.user_id = v_uid)
     and not exists (select 1 from public.organization_members m where m.organization_id = o.id and m.user_id <> v_uid);
  delete from public.organization_members where user_id = v_uid;
  delete from auth.users where id = v_uid; -- takes the profile and everything linked to it
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ── 5. Limits ──────────────────────────────────────────────────────────────
-- Join codes: ten wrong guesses an hour. A wrong code returns null instead of
-- raising, because an error would also undo the row that counts the attempt.
create table if not exists public.join_attempts (
  user_id uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now()
);
create index if not exists join_attempts_user_idx on public.join_attempts (user_id, at);
alter table public.join_attempts enable row level security; -- no policies: only the function below uses it
revoke all on public.join_attempts from anon, authenticated;

create or replace function public.join_organization_by_code(code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  org_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  -- One attempt at a time per person, so parallel requests can't slip past the count.
  perform pg_advisory_xact_lock(hashtextextended('join:' || auth.uid()::text, 0));
  delete from public.join_attempts where user_id = auth.uid() and at < now() - interval '1 day';
  if (select count(*) from public.join_attempts where user_id = auth.uid() and at > now() - interval '1 hour') >= 10 then
    raise exception 'too_many_attempts';
  end if;

  select id into org_id from public.organizations
  where join_code = upper(trim(code));

  if org_id is null then
    insert into public.join_attempts (user_id) values (auth.uid());
    return null;
  end if;

  insert into public.organization_members (organization_id, user_id, role)
  values (org_id, auth.uid(), 'member')
  on conflict (organization_id, user_id) do nothing;

  return org_id;
end;
$$;

create or replace function public.limit_businesses() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.created_by is not null
     and (select count(*) from public.organizations where created_by = new.created_by) >= 10 then
    raise exception 'too_many_businesses';
  end if;
  return new;
end $$;
drop trigger if exists limit_businesses on public.organizations;
create trigger limit_businesses before insert on public.organizations
  for each row execute function public.limit_businesses();

-- Names are cut to a sensible length at sign-up, and text fields can't be used to fill the database.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_name     text;
  v_username text;
begin
  v_name     := left(nullif(trim(coalesce(new.raw_user_meta_data->>'name','')), ''), 80);
  v_username := lower(nullif(trim(coalesce(new.raw_user_meta_data->>'username','')), ''));

  if v_name is null then
    raise exception 'name is required at signup';
  end if;
  if v_username is null then
    raise exception 'username is required at signup';
  end if;
  if v_username !~ '^[a-z0-9_]{3,24}$' then
    raise exception 'username must be 3–24 chars: lowercase letters, digits, underscore';
  end if;
  if exists (select 1 from public.profiles where lower(username) = v_username) then
    raise exception 'username already taken';
  end if;

  insert into public.profiles (id, name, username, role)
  values (new.id, v_name, v_username, 'member');

  return new;
end;
$$;

alter table public.profiles drop constraint if exists profiles_name_length;
alter table public.profiles add constraint profiles_name_length check (char_length(trim(name)) between 1 and 80);
alter table public.time_off drop constraint if exists time_off_reason_length;
alter table public.time_off add constraint time_off_reason_length check (char_length(reason) <= 500);
alter table public.organizations drop constraint if exists organizations_join_code_format;
alter table public.organizations add constraint organizations_join_code_format check (join_code ~ '^[A-Z0-9]{6,16}$');
alter table public.organizations drop constraint if exists organizations_settings_size;
alter table public.organizations add constraint organizations_settings_size check (
  char_length(timezone) <= 64 and char_length(currency) <= 8 and char_length(locale) <= 16
  and char_length(jurisdiction) <= 32 and char_length(rule_overrides::text) <= 4000);
alter table public.rules drop constraint if exists rules_params_size;
alter table public.rules add constraint rules_params_size check (char_length(params::text) <= 2000);

-- Each build keeps a report. Only the latest is ever shown, so keep ten per week.
create or replace function public.trim_schedule_runs() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.schedule_runs where schedule_id = new.schedule_id and id not in (
    select id from public.schedule_runs where schedule_id = new.schedule_id order by created_at desc, id limit 10);
  return null;
end $$;
drop trigger if exists trim_schedule_runs on public.schedule_runs;
create trigger trim_schedule_runs after insert on public.schedule_runs
  for each row execute function public.trim_schedule_runs();

-- ── 6. Nothing for people who aren't signed in ─────────────────────────────
-- Row Level Security already returned nothing to them; now they can't even ask.
-- The only things left open are the username check on the sign-up form and ping().
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke truncate, references, trigger on tables from authenticated;
alter default privileges in schema public revoke execute on functions from anon;
alter default privileges revoke execute on functions from public;

revoke all on function public.is_org_member(uuid), public.is_org_admin(uuid) from public, anon;
grant execute on function public.is_org_member(uuid), public.is_org_admin(uuid) to authenticated, service_role;
revoke all on function public.lisbon_monday(timestamptz) from public, anon;
grant execute on function public.lisbon_monday(timestamptz) to authenticated, service_role;
-- Trigger functions: never called directly.
revoke all on function public.fill_week_start(), public.fill_schedule_period(), public.fill_shift_date(),
  public.guard_organization(), public.guard_membership(), public.clean_up_after_member(),
  public.leave_before_profile_goes(), public.limit_businesses(), public.trim_schedule_runs(),
  public.handle_new_user() from public, anon, authenticated;

-- For an uptime monitor: answers 'ok' and keeps the free database from going to sleep.
create or replace function public.ping() returns text
language sql stable set search_path = '' as $$ select 'ok'::text $$;
revoke all on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;

-- ── 7. Indexes on columns that point at other tables ───────────────────────
-- Without them, deleting an account or a business reads whole tables.
create index if not exists availability_user_idx on public.availability (user_id);
create index if not exists availability_default_user_idx on public.availability_default (user_id);
create index if not exists member_pay_user_idx on public.member_pay (user_id);
create index if not exists member_roles_org_idx on public.member_roles (organization_id);
create index if not exists member_roles_role_idx on public.member_roles (role_id);
create index if not exists rules_member_idx on public.rules (member_id);
create index if not exists rules_other_member_idx on public.rules (other_member_id);
create index if not exists time_off_user_idx on public.time_off (user_id);
create index if not exists time_off_decided_by_idx on public.time_off (decided_by);
create index if not exists schedule_runs_schedule_idx on public.schedule_runs (schedule_id, created_at);
create index if not exists schedule_runs_created_by_idx on public.schedule_runs (created_by);
create index if not exists shift_templates_role_idx on public.shift_templates (role_id);
create index if not exists shifts_role_idx on public.shifts (role_id);
create index if not exists events_created_by_idx on public.events (created_by);
create index if not exists event_positions_event_idx on public.event_positions (event_id);
create index if not exists event_positions_role_idx on public.event_positions (role_id);
create index if not exists event_responses_user_idx on public.event_responses (user_id);
create index if not exists organizations_created_by_idx on public.organizations (created_by);
