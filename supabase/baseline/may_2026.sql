-- ShiftSync: the database as it stood after the May 2026 dashboard migrations,
-- before the files in supabase/migrations/. Rebuilt on 26 Dec 2026 from the live
-- database's own definitions, because the May migrations were never saved to the repo.
--
-- Use it only to build a NEW, empty database: run this file first, then every file in
-- supabase/migrations/ in order. It lives outside supabase/migrations/ on purpose, so
-- that `supabase db push` never tries to run it against the live project.
-- `npm test` rebuilds the database this way and then checks the access rules.

create extension if not exists pgcrypto with schema extensions;

-- ── Tables ─────────────────────────────────────────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  role text not null default 'member' check (role in ('admin','member')), -- legacy, unused
  created_at timestamptz default now(),
  username text not null constraint profiles_username_format check (username ~ '^[A-Za-z0-9_]{3,24}$')
);
create unique index profiles_username_uq on public.profiles (lower(username));

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  join_code text not null unique,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now()
);

create table public.organization_members (
  id bigserial primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('admin','member')),
  joined_at timestamptz default now(),
  unique (organization_id, user_id)
);
create index organization_members_org_idx on public.organization_members (organization_id);
create index organization_members_user_idx on public.organization_members (user_id);

create table public.availability (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  week_offset int not null,
  day_index int not null check (day_index between 0 and 6),
  is_available boolean not null default true,
  start_time text not null default '08:30',
  end_time text not null default '19:00',
  created_at timestamptz default now(),
  slot_index int not null default 0,
  organization_id uuid not null constraint availability_org_fk references public.organizations(id) on delete cascade
);
create index availability_org_week_idx on public.availability (organization_id, week_offset);
create unique index availability_org_user_week_day_slot_uq
  on public.availability (organization_id, user_id, week_offset, day_index, slot_index);

create table public.constraints (
  id bigint generated always as identity primary key,
  type text not null,
  person text not null,
  detail text default '',
  created_at timestamptz default now(),
  organization_id uuid not null constraint constraints_org_fk references public.organizations(id) on delete cascade
);
create index constraints_org_idx on public.constraints (organization_id);

create table public.day_settings (
  id bigint generated always as identity primary key,
  week_offset int not null default 0,
  day_index int not null check (day_index between 0 and 6),
  open_time text not null default '08:30',
  close_time text not null default '19:00',
  created_at timestamptz default now(),
  organization_id uuid not null constraint day_settings_org_fk references public.organizations(id) on delete cascade
);
create index day_settings_org_idx on public.day_settings (organization_id);
create unique index day_settings_org_day_week_uq on public.day_settings (organization_id, week_offset, day_index);

create table public.personal_events (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  week_offset int not null,
  day_index int not null check (day_index between 0 and 6),
  start_time text not null default '09:00',
  end_time text not null default '10:00',
  title text not null default 'Personal',
  kind text not null default 'busy' check (kind in ('busy','reminder')),
  created_at timestamptz default now()
);
create index personal_events_user_week_idx on public.personal_events (user_id, week_offset);

create table public.schedules (
  id bigint generated always as identity primary key,
  week_offset int not null,
  published boolean not null default false,
  created_at timestamptz default now(),
  pending_approval boolean not null default false,
  organization_id uuid not null constraint schedules_org_fk references public.organizations(id) on delete cascade,
  published_at timestamptz,
  last_notified_at timestamptz
);
create index schedules_org_idx on public.schedules (organization_id);
create unique index schedules_org_week_uq on public.schedules (organization_id, week_offset);

create table public.shifts (
  id bigint generated always as identity primary key,
  schedule_id bigint not null references public.schedules(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  day_index int not null constraint shifts_day_index_check check (day_index between 0 and 6),
  start_time text not null,
  end_time text not null,
  created_at timestamptz default now()
);

create table public.staffing_requirements (
  id bigint generated always as identity primary key,
  day_index int not null check (day_index between 0 and 6),
  start_time text not null,
  end_time text not null,
  min_workers int not null default 1,
  label text default '',
  created_at timestamptz default now(),
  organization_id uuid not null constraint staffing_requirements_org_fk references public.organizations(id) on delete cascade
);
create index staffing_requirements_org_idx on public.staffing_requirements (organization_id);

-- ── Functions ──────────────────────────────────────────────────────────────
create function public.is_org_member(org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.organization_members
    where organization_id = org and user_id = auth.uid()
  );
$$;

create function public.is_org_admin(org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.organization_members
    where organization_id = org and user_id = auth.uid() and role = 'admin'
  );
$$;

create function public.check_username_available(uname text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (
    select 1 from public.profiles
    where lower(username) = lower(trim(uname))
  );
$$;

create function public.get_org_member_emails(org uuid)
returns table (user_id uuid, name text, username text, email text)
language sql security definer set search_path = public, auth as $$
  select om.user_id, p.name, p.username, u.email::text
  from public.organization_members om
  join public.profiles p on p.id = om.user_id
  join auth.users u      on u.id = om.user_id
  where om.organization_id = org;
$$;

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_name     text;
  v_username text;
begin
  v_name     := nullif(trim(coalesce(new.raw_user_meta_data->>'name','')), '');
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
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.create_organization(org_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  new_id uuid;
  code   text;
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; -- 31 unambiguous chars
  alen     constant int  := length(alphabet);
  code_len int := 6;
  attempts int := 0;
  i int;
  random_byte int;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  -- Generate codes; retry on collision; grow length if collisions persist
  loop
    code := '';
    for i in 1..code_len loop
      random_byte := (get_byte(gen_random_bytes(1), 0))::int;
      code := code || substr(alphabet, (random_byte % alen) + 1, 1);
    end loop;

    exit when not exists (select 1 from public.organizations where join_code = code);

    attempts := attempts + 1;
    -- Every 20 collisions, expand the code length so the keyspace grows
    if attempts >= 20 and code_len < 12 then
      code_len := code_len + 1;
      attempts := 0;
    end if;

    -- Hard safety bail-out (should never trigger; keyspace is astronomical)
    if attempts > 200 and code_len = 12 then
      raise exception 'could not generate unique join code';
    end if;
  end loop;

  insert into public.organizations (name, join_code, created_by)
  values (trim(org_name), code, auth.uid())
  returning id into new_id;

  insert into public.organization_members (organization_id, user_id, role)
  values (new_id, auth.uid(), 'admin');

  return new_id;
end;
$$;

create function public.join_organization_by_code(code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  org_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  select id into org_id from public.organizations
  where lower(join_code) = lower(trim(code));

  if org_id is null then
    raise exception 'invalid join code';
  end if;

  insert into public.organization_members (organization_id, user_id, role)
  values (org_id, auth.uid(), 'member')
  on conflict (organization_id, user_id) do nothing;

  return org_id;
end;
$$;

-- ── Row Level Security ─────────────────────────────────────────────────────
alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.availability enable row level security;
alter table public.constraints enable row level security;
alter table public.day_settings enable row level security;
alter table public.personal_events enable row level security;
alter table public.schedules enable row level security;
alter table public.shifts enable row level security;
alter table public.staffing_requirements enable row level security;

create policy "Profiles insert own" on public.profiles for insert with check (auth.uid() = id);
create policy "Profiles self read/write" on public.profiles for select using (
  id = auth.uid() or exists (
    select 1 from public.organization_members m1
    join public.organization_members m2 on m1.organization_id = m2.organization_id
    where m1.user_id = auth.uid() and m2.user_id = profiles.id));
create policy "Profiles update own" on public.profiles for update using (auth.uid() = id);

create policy "Members read their orgs" on public.organizations for select using (public.is_org_member(id));
create policy "Admins update their orgs" on public.organizations for update using (public.is_org_admin(id));
create policy "Admins delete their orgs" on public.organizations for delete using (public.is_org_admin(id));

-- Policies that a later migration removes with `drop policy if exists` are left out.

create policy "Members see co-members" on public.organization_members for select using (public.is_org_member(organization_id));
create policy "Admins manage members" on public.organization_members for update using (public.is_org_admin(organization_id));
create policy "Members can leave or admins can remove" on public.organization_members for delete
  using (user_id = auth.uid() or public.is_org_admin(organization_id));

create policy "Availability org read" on public.availability for select using (public.is_org_member(organization_id));
create policy "Availability self write" on public.availability for insert
  with check (public.is_org_member(organization_id) and user_id = auth.uid());
create policy "Availability self update" on public.availability for update
  using (public.is_org_member(organization_id) and user_id = auth.uid());
create policy "Availability self delete" on public.availability for delete
  using (public.is_org_member(organization_id) and (user_id = auth.uid() or public.is_org_admin(organization_id)));

create policy "Constraints org read" on public.constraints for select using (public.is_org_member(organization_id));
create policy "Constraints admin write" on public.constraints for insert with check (public.is_org_admin(organization_id));
create policy "Constraints admin update" on public.constraints for update using (public.is_org_admin(organization_id));
create policy "Constraints admin delete" on public.constraints for delete using (public.is_org_admin(organization_id));

create policy "Day settings org read" on public.day_settings for select using (public.is_org_member(organization_id));
create policy "Day settings admin write" on public.day_settings for insert with check (public.is_org_admin(organization_id));
create policy "Day settings admin update" on public.day_settings for update using (public.is_org_admin(organization_id));
create policy "Day settings admin delete" on public.day_settings for delete using (public.is_org_admin(organization_id));

create policy "Personal events private" on public.personal_events for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "Schedules org read" on public.schedules for select using (public.is_org_member(organization_id));
create policy "Schedules admin write" on public.schedules for insert with check (public.is_org_admin(organization_id));
create policy "Schedules admin update" on public.schedules for update using (public.is_org_admin(organization_id));
create policy "Schedules admin delete" on public.schedules for delete using (public.is_org_admin(organization_id));

create policy "Shifts org read" on public.shifts for select
  using (exists (select 1 from public.schedules s where s.id = shifts.schedule_id and public.is_org_member(s.organization_id)));
create policy "Shifts admin write" on public.shifts for insert
  with check (exists (select 1 from public.schedules s where s.id = shifts.schedule_id and public.is_org_admin(s.organization_id)));
create policy "Shifts admin update" on public.shifts for update
  using (exists (select 1 from public.schedules s where s.id = shifts.schedule_id and public.is_org_admin(s.organization_id)));
create policy "Shifts admin delete" on public.shifts for delete
  using (exists (select 1 from public.schedules s where s.id = shifts.schedule_id and public.is_org_admin(s.organization_id)));

create policy "Staffing req org read" on public.staffing_requirements for select using (public.is_org_member(organization_id));
create policy "Staffing req admin write" on public.staffing_requirements for insert with check (public.is_org_admin(organization_id));
create policy "Staffing req admin update" on public.staffing_requirements for update using (public.is_org_admin(organization_id));
create policy "Staffing req admin delete" on public.staffing_requirements for delete using (public.is_org_admin(organization_id));
