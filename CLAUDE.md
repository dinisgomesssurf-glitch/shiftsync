# ShiftSync — notes for Claude Code

ShiftSync builds staff rotas for small cafés, bars and shops (5–30 staff, mostly part-timers). A manager describes their usual shifts, the team says when they can work, and one click produces a fair week that follows local labour law. The goal is a product Dinis can sell.

- Live app: https://shiftsync-swart.vercel.app
- Demo, no account needed: https://shiftsync-swart.vercel.app/demo (sample data, in memory, nothing saved)
- Repo: github.com/dinisgomesssurf-glitch/shiftsync (default branch `main`)
- Product, pilots and roadmap: `docs/PRODUCT.md`. Database reference: `docs/DATABASE.md`. Backups: `docs/BACKUPS.md`.

## Working with Dinis

- Dinis owns the product. He is a finance student, not a developer, and works on Windows. Explain changes in plain language: what changed for the user, not which function moved. Skip jargon, or explain it in a few words.
- He decides product questions (what to build, pricing, wording a customer sees). Make technical calls yourself and say what you chose.
- Ask before anything that touches production: applying a database migration, merging to `main` (which deploys), deploying the edge function, or deleting data. Everything else, just do it.
- Conversation can be in English or Portuguese. The app's text is in English and Canadian French (see "Translations" below).

## Stack

React 19 + Vite, react-router 7, TanStack Query, Supabase (Postgres + Auth + Edge Functions, EU region), Vercel hosting. Plain JS for the UI. The scheduling engine is TypeScript (Vite compiles it; `tsc` only type-checks). No CSS framework: one hand-written design system.

## Commands

```
npm install
npm run dev         # http://localhost:5173  (demo at /demo)
npm test            # vitest: engine, adapter, translation, legal text and database access tests (must stay green)
npm run typecheck   # tsc on src/engine
npm run lint        # eslint
npm run build       # production build into dist/
```

`.env` holds `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. It is committed on purpose: the anon key is public (it ships in the browser bundle) and the Vercel build may rely on it. Never put a secret in it (service-role key, Resend key, Stripe key). Secrets go in Vercel or Supabase environment settings; personal overrides go in `.env.local` (ignored). Before untracking `.env`, confirm both variables exist in Vercel's project settings. The demo at `/demo` works without Supabase.

## Code map

| Path | What it is |
| --- | --- |
| `src/engine/` | The scheduling engine (TypeScript, no React, no Supabase). `generate.ts` builds a rota, `validate.ts` independently re-checks every hard rule, `rulePacks.ts` holds labour law per jurisdiction, `fixtures/` are real and synthetic test teams. |
| `src/lib/engineAdapter.js` | Converts database rows ↔ engine input/output. Also `effectiveAvailability`, `openSlots`, `candidatesFor`, `checkWeek`. |
| `src/lib/dates.js` | Date/time helpers. Dates are ISO strings `YYYY-MM-DD`, times `HH:MM`, weeks start Monday. |
| `src/data/supabaseApi.js` | Every database call. Pages never import `supabase` directly. |
| `src/data/demoApi.js` | Same interface, in memory, with a sample Montreal juice bar. Used when the URL starts with `/demo`. |
| `src/data/hooks.js` | `useSession`, `useOrgData`, `useWeek`, `useAct` (run a change → toast → refresh queries). `api` is either the Supabase or demo API. |
| `src/ui/` | Design system components (`kit.jsx`: Button, Input, Select, Switch, Dialog, Confirm, Menu…), `Icon`, `Toast`. |
| `src/i18n/` | Translations: `en.js` (source), `fr-CA.js` (with `NEEDS_REVIEW`), `index.jsx` (`t()`, `I18nProvider`, `fmtMoney`), `engineText.js` (engine codes → sentences). |
| `src/lib/invite.js` | Invite links and join codes: reads a code out of a typed code or a pasted link, makes new codes, remembers an invite while someone signs up. |
| `src/lib/setup.js` | Suggested shifts in guided setup, for weekdays and weekends. |
| `src/styles.css` | All styles and design tokens. |
| `src/app/` | `App.jsx` (session gate, routes), `Shell.jsx` (sidebar / mobile tab bar, business switcher, demo bar). |
| `src/legal/` | Privacy policy and terms, in English and French. `details.js` holds who runs the service and `DRAFT`; missing details show as highlighted gaps on the page. |
| `src/pages/` | One file per screen: `Schedule` (+ `schedule/WeekGrid`, `schedule/ShiftDialogs`), `Team`, `TimeOff`, `Settings`, `Setup`, `Welcome`, `Login`, `MyShifts`, `MyAvailability`, `Account`, `Legal`, `Join` (invite links), `NewPassword` (after a reset email). |
| `supabase/baseline/` | The May 2026 schema as one file. For tests and rebuilding only; never apply it to the live database. |
| `supabase/migrations/` | Migrations from November 2026 onwards (see "Database" below). |
| `supabase/tests/` | Builds the database in memory and checks who can read and change what. |
| `scripts/` | `backup.sh` and `restore.sh`, used by the nightly backup workflow (see `docs/BACKUPS.md`). |
| `supabase/functions/notify-schedule/` | Edge function that emails the team when a rota is published (Resend), in the publishing manager's language. `email.ts` holds the words and layout, with no network calls, so tests can render it. Leaves colleagues' shifts out for staff when `staff_see_team` is off. |
| `supabase/functions/notify-availability/` | Edge function behind "Remind them": emails people who haven't said when they can work, at most once a day each. |
| `supabase/functions/notify-time-off/` | Edge function that emails a person when their time-off request is approved or declined, in English or French (`lang` from the app). |

Routes: managers get `/schedule/:week?`, `/team`, `/settings`, `/setup`. Everyone gets `/shifts/:week?`, `/availability` and `/time-off` (managers approve there, staff ask). `/account` (rename, download my data, leave, delete account) works without a business too. `/privacy` and `/terms` are open to anyone. `/welcome` creates or joins a business. `/join/:code` is the invite link: it opens on sign-up, or asks a signed-in person before joining (`useInvite` in `App.jsx`). Week URLs use the Monday date, e.g. `/schedule/2026-12-07`.

## How the important pieces work

**Engine.** Stage A turns shift templates (`min` = must fill, `target` = nice to have) into one slot per person needed, adding legally required breaks. Stage B places people: required-on-shift rules first, then hardest slots first, a repair step for empty required slots, then seeded local search (simulated annealing). Fair hours: each person's fair share is proportional to the availability they offer while there is work, up to their target ("hours they'd like"); leftover hours go to whoever still has room. The output goes through `validateSchedule`, and anything that breaks a personal hard rule is left open rather than published. Every empty slot gets a plain-English reason. Same input + seed = same rota. A 30-person week takes about 160 ms. Presets: `balanced`, `cover_first`, `save_money`.

**Availability** for one week, per person: rows in `availability` for that `week_start` win. Otherwise their usual week from `availability_default` applies. Otherwise, if `organizations.assume_available` is true, they count as free any time. A row with `00:00–00:00` means "any time that day". A usual week of a single `99:99` row (`NEVER` in `engineAdapter.js`) means "can't work any day", so it counts as an answer.

**Saving a rota** always goes through the `save_schedule(schedule_id, shifts jsonb, expected_version)` RPC. It replaces all shifts in one transaction and raises `stale_version` if someone saved first. Single-shift edits (add, change, remove from the grid) write to `shifts` directly. Get or create a week with the `ensure_week_schedule(org, week_start)` RPC.

**Roles.** `organization_members.role` is `admin` (shown as "Manager") or `member`. All access control is Row Level Security keyed on `is_org_member(org)` / `is_org_admin(org)`. Pay lives in `member_pay`, readable only by admins and the person themselves. The owner is `organizations.created_by` (`src/lib/owner.js`, `is_org_owner()`): only they can delete the business, and database triggers stop anyone from removing them or the last manager.

**What staff can read.** Published weeks, the team's names, and their own details. Not drafts, colleagues' availability, limits or reasons, and not the rules. Staff screens get the team from the `list_team()` RPC, so don't read `organization_members` or `profiles` for colleagues.

**When someone leaves**, a trigger keeps the shifts they worked under `shifts.person_name` (with `user_id` null) and deletes their later shifts, availability, pay, rules and coming time off. `toEngineShifts` skips those rows and `save_schedule` never deletes them.

**Errors from the database** are short codes (`hand_over_first`, `stale_version`…). `src/lib/errors.js` turns them into sentences; add new codes there and an `error.*` text in both languages.

## Rules to keep

- **Engine changes:** add or update a test in `src/engine/__tests__`. The Phase 2 gate test (engine vs. old generator) must keep passing. Never weaken the validator to make a test pass.
- **Labour law:** rule packs in `rulePacks.ts` are starting points, not legal advice. Every value must be checked by a local lawyer before launch in that jurisdiction. Cite a source in the commit when changing a value. Breaks are added automatically; overtime is a cost, never a hard limit.
- **Privacy:** no real staff names or data in the repo (fixtures use pseudonyms; Quebec Law 25 and GDPR apply). Never log or print keys, and never commit a secret.
- **UI:** build screens from `src/ui/kit.jsx` and the classes in `styles.css`; don't add inline-styled one-offs or new CSS frameworks. Use the tokens: plum ink `--ink`, tangerine action `--action`, warm paper `--paper`. Shift chips are coloured by time of day (`daypart()`). Fonts are Bricolage Grotesque (headings) and Figtree (body). The direction Dinis chose is "warm and friendly".
- **Security headers** live in `vercel.json`. The page may only load from our own address and Supabase, so a new outside service (error reports, captcha, fonts) needs its address added to `Content-Security-Policy`. Fonts are served by us; don't link to Google Fonts.
- **Legal text:** it's a draft until a lawyer has checked it. When a feature starts storing something new about people, or uses a new provider, update `src/legal/en.js` and `fr-CA.js` and the date in `details.js`.
- **Copy:** sentence case, plain verbs, address the user as "you". Buttons say what they do ("Build schedule", "Publish"). Errors say what happened and how to fix it. Avoid jargon such as "template", "constraint" or "org" in the interface; say "shift", "rule", "business".
- **Translations:** never hard-code interface text. Add a key to `src/i18n/en.js` and `src/i18n/fr-CA.js` and call `t('key', vars)`; plurals are `{ one, other }`. Use the date helpers (`dayShort`, `fmtHours`, `fmtDayLong`…) and `fmtMoney`, which follow the language. The engine returns codes + `params`; word them in `engineText.js`, not in the engine. Add doubtful French to `NEEDS_REVIEW`. `src/i18n/__tests__` fails if a key is missing in either language.
- **Mobile:** staff screens are phone-first. Check new screens at 390px wide.
- **Data access:** every new database call goes in `supabaseApi.js` and gets a matching function in `demoApi.js`, so the demo keeps working.

## Database

Supabase project `goubymjacnemggyhmonu` (name `shiftsync`, region eu-west-2, free plan).

- **It hibernates when idle.** If SQL calls time out while the dashboard says healthy, wake it with any REST request, e.g. open `https://goubymjacnemggyhmonu.supabase.co/rest/v1/rpc/ping?apikey=<publishable key>` in a browser, then retry. The `/wake-db` command describes this.
- Migrations in `supabase/migrations/` start in November 2026. The original May 2026 schema (profiles, organizations, organization_members, join codes, etc.) was applied from the dashboard and is rebuilt in `supabase/baseline/may_2026.sql`, checked against the live database in December 2026. To rebuild from scratch, run the baseline, then the migrations in order; the access tests do exactly that.
- Write a new migration as a timestamped file in `supabase/migrations/`, test it locally if possible, then apply it with Dinis's OK (Supabase MCP `apply_migration` or `supabase db push`). Apply migrations **before** merging code that needs them.
- After any schema change, run Supabase's security advisors. Expected leftovers: `check_username_available` and `ping` are callable by anon on purpose. Add a case to `supabase/tests/access.test.js` for every new table or function. "Leaked password protection" needs the Pro plan.
- `SECURITY DEFINER` functions must set `search_path`. Anything using `gen_random_bytes` needs `public, extensions` (this broke business creation once).

## Shipping

1. Work on a branch, never directly on `main`.
2. `npm test && npm run typecheck && npm run lint && npm run build` must all pass. CI (`.github/workflows/ci.yml`) runs the same on every pull request.
3. Open a pull request. Vercel builds a preview for every branch. Preview URLs are protected; to show one to someone without a Vercel login, create a share link (Vercel MCP `get_access_to_vercel_url`; links last about 23 hours).
4. Check UI changes in a browser: desktop and phone width, `/demo` in both Manager and Staff view.
5. With Dinis's OK: apply any migration, then merge. Merging to `main` deploys production on Vercel.
6. If an edge function changed, deploy it (Supabase MCP `deploy_edge_function`, `verify_jwt: true`).

The `/ship` command walks through this.

## Known gaps (see docs/PRODUCT.md for the full roadmap)

- Not built yet: shift swaps and drops, event mode UI (tables exist), iCal feed, PDF/print export, availability deadline reminders, Portuguese translation, each person's language saved to their account (emails use the deciding manager's language for now), billing, landing page. The legal pages are drafts with gaps for the operator's details.
- The timetable treats a shift whose end is before its start as overnight; the grid shows it on its start day only.
- `staffing_requirements`, `constraints` and `day_settings.week_offset` are legacy and no longer used by the app (`day_settings` is still the opening-hours table).
- Backups are ready but switched off until the repository is private and two secrets are set (`docs/BACKUPS.md`).
