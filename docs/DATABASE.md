# Database reference

Snapshot of the live Supabase database (project `goubymjacnemggyhmonu`), taken 1 Dec 2026. Row Level Security is on for every table. `!` = not null. Check the live schema before relying on this for a migration.

## Tables in use

| Table | Columns | Access |
| --- | --- | --- |
| `profiles` | id uuid! (= auth user), name!, username! (unique, lowercase), role! (unused), created_at | Read self and people in your businesses; write own |
| `organizations` | id!, name!, join_code! (unique, 6+ chars), created_by, jurisdiction! (`PT`, `CA-QC`…), timezone!, currency!, locale!, week_starts_on!, staff_see_team!, min_staff_while_open!, rule_overrides jsonb!, plan!, generation_preset! (`balanced`/`cover_first`/`save_money`), labor_budget, assume_available! | Members read; admins update/delete; create via `create_organization()` |
| `organization_members` | organization_id!, user_id!, role! (`admin`/`member`), contract_type, target_hours, max_hours, senior!, active!, joined_at | Members read co-members; admins update; leave or be removed |
| `member_pay` | organization_id!, user_id!, hourly_rate!, updated_at! | Admins manage; a person reads their own |
| `job_roles` / `member_roles` | name, color / user_id, role_id, is_primary | Members read; admins write |
| `day_settings` | organization_id!, day_index! (0 = Mon), open_time!, close_time!, week_offset! (always 0) | Opening hours. Closed day = open_time equals close_time. Unique (organization_id, week_offset, day_index) |
| `shift_templates` | organization_id!, weekday!, name!, start_time!, end_time!, role_id, min_workers!, target_workers!, break_minutes!, kind! | The usual shifts. Members read; admins write |
| `availability_default` | organization_id!, user_id!, weekday!, start_time!, end_time! | A person's usual week. `00:00–00:00` = any time. One row with `99:99` = can't work any day. Team reads; own write |
| `availability` | organization_id!, user_id!, week_start! (Monday), day_index!, slot_index!, is_available!, start_time!, end_time!, week_offset (legacy) | Changes for one specific week; override the usual week. Team reads; own write |
| `time_off` | organization_id!, user_id!, start_date!, end_date!, start_time and end_time (both or neither; only for part of a single day, end can be `24:00`), reason, status! (`pending`/`approved`/`rejected`), decided_by, decided_at | Own or admin read; request own (pending only); admins decide |
| `calendar_links` | user_id! (primary key), token! (unique, 64 characters), created_at! | Read own; written only by `calendar_link()` |
| `rules` | organization_id!, kind! (`cant_work_with`/`cant_be_alone`/`required_on_shift`/`max_shifts_week`), member_id!, other_member_id, params jsonb!, hard!, weight! | Members read; admins write |
| `schedules` | organization_id!, kind! (`week`/`event`), period_start!, period_end!, event_id, published!, published_at, pending_approval!, version!, generated_at, last_notified_at, week_offset (legacy) | Members read; admins write. Unique (organization_id, period_start) for weeks |
| `shifts` | schedule_id!, user_id (null = open shift), date!, day_index!, start_time!, end_time! (end ≤ start = overnight), kind! (`regular`/`trial`/`event`), break_minutes!, role_id, locked! | Members read; admins write |
| `schedule_runs` | schedule_id!, engine_version!, seed, score, result jsonb, explanations jsonb (the "why" report), duration_ms, created_by | Admins only |
| `events` / `event_positions` / `event_responses` | Event mode (UI not built yet) | Members read; admins write; staff write their own response |
| `personal_events` | Legacy Personal mode (removed from the UI) | Own only |

## Legacy, not read by the app

`staffing_requirements` (replaced by `shift_templates`), `constraints` (replaced by `rules`).

## Functions

| Function | Who can call | What it does |
| --- | --- | --- |
| `create_organization(org_name)` | signed in | Creates a business and a unique join code, makes the caller admin. search_path includes `extensions`. |
| `join_organization_by_code(code)` | signed in | Adds the caller as a member. |
| `check_username_available(uname)` | anyone | No longer used by the app: sign-up makes the username from the person's name. |
| `ensure_week_schedule(p_org, p_week_start)` | signed in, admin of org | Gets or creates the week's schedule row. |
| `save_schedule(p_schedule_id, p_shifts, p_expected_version)` | signed in, admin of org | Replaces all shifts of a schedule in one transaction; raises `stale_version`; rejects dates outside the period and non-members, except someone who already has a shift in that schedule on that date (they worked it and left since). |
| `calendar_link(p_reset)` | signed in | The caller's calendar token, made on first use. `p_reset` replaces it, so the old link stops working. |
| `calendar_feed(p_token)` | anyone with the token | That person's own published shifts from the last 30 days on, in businesses they still belong to. Null for an unknown token. |
| `is_org_member(org)`, `is_org_admin(org)` | anyone (used by RLS) | Membership checks. |
| `get_org_member_emails(org)` | service role only | Used by the `notify-schedule` and `notify-availability` edge functions. |
| `handle_new_user()` | trigger | Creates the profile row on sign-up, from `name` and `username` in the user's metadata. The app also stores `lang` (`en`/`fr-CA`, for the auth emails) and `join_code` (an invite to use after confirming the email; cleared once used) there. |
| `fill_week_start`, `fill_schedule_period`, `fill_shift_date`, `lisbon_monday` | triggers/helpers | Fill date columns for older clients. |

## Migration history (live database)

Applied from the dashboard in May 2026 (not in the repo): `multi_org_support_phase1_tables`, `multi_org_support_phase2_scope_and_migrate`, `multi_org_support_phase3_rls`, `availability_unique_include_org`, `join_codes_infinite_unique`, `profiles_add_username`, `schedules_track_notify`.

In `supabase/migrations/`: `phase1_foundations`, `lock_down_functions`, `fix_create_organization_search_path`, `phase2_templates`, `usual_week_availability`, `part_day_time_off`, `calendar_link`, `save_schedule_past_workers`.
