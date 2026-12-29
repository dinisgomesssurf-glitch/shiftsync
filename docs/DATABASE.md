# Database reference

The Supabase database (project `goubymjacnemggyhmonu`) once every migration in this repository is applied. Row Level Security is on for every table. `!` = not null. Check the live schema before relying on this for a migration.

## Tables in use

| Table | Columns | Access |
| --- | --- | --- |
| `profiles` | id uuid! (= auth user), name!, username! (unique, lowercase), role! (unused), created_at | Managers read their team's; everyone reads and writes their own. Name up to 80 characters |
| `organizations` | id!, name!, join_code! (unique, 6+ chars), created_by, jurisdiction! (`PT`, `CA-QC`…), timezone!, currency!, locale!, week_starts_on!, staff_see_team!, min_staff_while_open!, rule_overrides jsonb!, plan!, generation_preset! (`balanced`/`cover_first`/`save_money`), labor_budget, assume_available! | Members read; admins update (never `id`, `plan`, `created_by`, `created_at`); only the owner deletes; create via `create_organization()`, at most 10 each |
| `organization_members` | organization_id!, user_id!, role! (`admin`/`member`), contract_type, target_hours, max_hours, senior!, active!, joined_at | Admins read all, staff their own; the team's names come from `list_team()`. Admins update; leave or be removed. The owner and the last manager are protected (`guard_membership`) |
| `member_pay` | organization_id!, user_id!, hourly_rate!, updated_at! | Admins manage; a person reads their own |
| `job_roles` / `member_roles` | name, color / user_id, role_id, is_primary | Members read; admins write |
| `day_settings` | organization_id!, day_index! (0 = Mon), open_time!, close_time!, week_offset! (always 0) | Opening hours. Closed day = open_time equals close_time. Unique (organization_id, week_offset, day_index) |
| `shift_templates` | organization_id!, weekday!, name!, start_time!, end_time!, role_id, min_workers!, target_workers!, break_minutes!, kind! | The usual shifts. Members read; admins write |
| `availability_default` | organization_id!, user_id!, weekday!, start_time!, end_time! | A person's usual week. `00:00–00:00` = any time. One row with `99:99` = can't work any day. Own or admin read; own write |
| `availability` | organization_id!, user_id!, week_start! (Monday), day_index!, slot_index!, is_available!, start_time!, end_time!, week_offset (legacy) | Changes for one specific week; override the usual week. Own or admin read; own write |
| `time_off` | organization_id!, user_id!, start_date!, end_date!, reason, status! (`pending`/`approved`/`rejected`), decided_by, decided_at | Own or admin read; request own (pending only); admins decide |
| `rules` | organization_id!, kind! (`cant_work_with`/`cant_be_alone`/`required_on_shift`/`max_shifts_week`), member_id!, other_member_id, params jsonb!, hard!, weight! | Admins only |
| `schedules` | organization_id!, kind! (`week`/`event`), period_start!, period_end!, event_id, published!, published_at, pending_approval!, version!, generated_at, last_notified_at, week_offset (legacy) | Admins all; staff read published ones. Unique (organization_id, period_start) for weeks |
| `shifts` | schedule_id!, user_id (null = open shift, or worked by someone who left: see person_name), person_name, date!, day_index!, start_time!, end_time! (end ≤ start = overnight), kind! (`regular`/`trial`/`event`), break_minutes!, role_id, locked! | Admins all; staff read published ones (only their own when `staff_see_team` is off) |
| `schedule_runs` | schedule_id!, engine_version!, seed, score, result jsonb, explanations jsonb (the "why" report), duration_ms, created_by | Admins only. The last 10 per schedule are kept |
| `join_attempts` | user_id!, at! | Nobody. Counts wrong join codes: 10 an hour per person |
| `events` / `event_positions` / `event_responses` | Event mode (UI not built yet) | Members read; admins write; staff write their own response |
| `personal_events` | Legacy Personal mode (removed from the UI) | Own only |

## Legacy, not read by the app

`staffing_requirements` (replaced by `shift_templates`), `constraints` (replaced by `rules`).

## Functions

| Function | Who can call | What it does |
| --- | --- | --- |
| `create_organization(org_name)` | signed in | Creates a business and a unique join code, makes the caller admin. search_path includes `extensions`. |
| `join_organization_by_code(code)` | signed in | Adds the caller as a member. Returns null for a wrong code (an error would undo the count of wrong tries); raises `too_many_attempts` after 10 in an hour. |
| `list_team(p_org)` | signed in, member | Names and roles of the team. Hours, pay limits and the rest only for managers, or about yourself. |
| `transfer_ownership(p_org, p_to)` | signed in, owner | Hands the business to another member, who becomes a manager. |
| `delete_my_account()` | signed in | Deletes the caller's account and any business where they are alone. Needs a password sign-in in the last 10 minutes (`sign_in_again`); raises `hand_over_first` (detail = names) while they own a business with other people. |
| `ping()` | anyone | Answers `ok`. For uptime checks, and to wake the database. |
| `check_username_available(uname)` | anyone | No longer used by the app: sign-up makes the username from the person's name. |
| `ensure_week_schedule(p_org, p_week_start)` | signed in, admin of org | Gets or creates the week's schedule row. |
| `save_schedule(p_schedule_id, p_shifts, p_expected_version)` | signed in, admin of org | Replaces all shifts of a schedule in one transaction; raises `stale_version`; rejects non-members and dates outside the period. |
| `is_org_member(org)`, `is_org_admin(org)`, `is_org_owner(org)` | signed in (used by RLS) | Membership checks. The owner is `created_by`; if that account is gone, any manager counts. |
| `get_org_member_emails(org)` | service role only | Used by the `notify-schedule` and `notify-availability` edge functions. |
| `handle_new_user()` | trigger | Creates the profile row on sign-up, from `name` and `username` in the user's metadata. The app also stores `lang` (`en`/`fr-CA`, for the auth emails) and `join_code` (an invite to use after confirming the email; cleared once used) there. |
| `clean_up_after_member`, `leave_before_profile_goes` | triggers | When someone leaves: worked shifts keep their name in `person_name`, later shifts, availability, pay, skills, rules and coming time off are deleted. |
| `guard_membership`, `guard_organization`, `limit_businesses`, `trim_schedule_runs` | triggers | Protect the owner, the last manager and fixed columns; keep limits. |
| `fill_week_start`, `fill_schedule_period`, `fill_shift_date`, `lisbon_monday` | triggers/helpers | Fill date columns for older clients. |

## Migration history (live database)

Applied from the dashboard in May 2026, and rebuilt as one file in `supabase/baseline/may_2026.sql` (kept out of `migrations/` so it is never applied to the live database): `multi_org_support_phase1_tables`, `multi_org_support_phase2_scope_and_migrate`, `multi_org_support_phase3_rls`, `availability_unique_include_org`, `join_codes_infinite_unique`, `profiles_add_username`, `schedules_track_notify`.

In `supabase/migrations/`: `phase1_foundations`, `lock_down_functions`, `fix_create_organization_search_path`, `phase2_templates`, `usual_week_availability`, `launch_hardening`.

## Tests

`supabase/tests/access.test.js` (part of `npm test`) builds the database in memory from the baseline and every migration, then signs in as an owner, a manager, two staff members and a stranger and checks what each can read and change. A new migration is included automatically. Add a case when you add a table or a function.

People who are not signed in can use no table and only the functions marked "anyone". New tables and functions are closed to them by default, so grant access on purpose.
