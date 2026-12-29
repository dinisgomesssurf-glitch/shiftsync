# ShiftSync — product, pilots and roadmap

The full v2 spec (Nov 2026, with diagrams) lives as a Claude Doc: https://claude.ai/artifact/UytvcYTTyQrLHN6r5E8dzg. This file holds the decisions that still matter and what is left to build.

## Who it's for

Independent cafés, restaurants, bars and shops with 5–30 staff, mostly part-timers. The buyer is the owner or manager, who builds the rota today in Excel, WhatsApp or on paper and loses 2–4 hours a week doing it.

**Why us over Planday, Deputy, 7shifts or Homebase:**
- The generator does the work. For most competitors, auto-scheduling is weak or limited to top tiers.
- Labour rules per country are built in and checked automatically.
- It's simple for staff: set a usual week once, then just get shifts.

## Decisions made

| Topic | Decision |
| --- | --- |
| Markets | Portugal first, Canada second; Quebec is the first Canadian province. |
| Shift model | Shift templates by default ("Opening 08:30–14:00, 2 people"). A flexible demand curve is a later, advanced option. |
| Pricing (to validate) | Flat price per location with a staff limit, not per user. A larger package above 25 staff. Check competitor prices before fixing numbers. |
| Team visibility | The owner decides whether staff see the whole team or only their own shifts. Default: whole team. |
| Fairness | Hours follow availability: the more useful availability someone offers, the bigger their share, up to the hours they'd like. Leftover hours go to whoever still has room. Staff are told this on the availability screen. (Dec 2026; replaces "close to target hours".) |
| Minimum staff | Owner sets the fewest people while open; 1 is a valid, deliberate choice. |
| Trial shifts | New hires do trial shifts (kind `trial`) that don't count towards cover and must overlap a senior colleague. |
| Visual style | Warm and friendly. Personal mode was removed. |
| Hourly pay | Pilots track hourly rates, so labour cost is part of the engine. |
| When someone leaves | Shifts they worked stay on record under their name. Shifts to come, availability, pay and rules are deleted. |
| Owner | Whoever created the business. Only the owner can delete it, and nobody can remove the owner; they hand it over first. |

## Pilots

1. **Juice bar, Montreal (Quebec rules).** About 9 staff and 3 shift shapes a day (opening, midday, closing). Weekends need about twice weekday staff. One person alone on quiet mornings is deliberate. A real week from May 2026 is in `src/engine/fixtures/juiceBarMontreal.ts` (names replaced with pseudonyms). Open question for the owner: are 30-minute meal breaks given today, and are they paid? Quebec requires one after 5 hours, which affects 16 of 26 shifts in that week.
2. **Event organizer.** Events usually run 22:00–04:00, staffed mostly by the same people (volunteers today; model them as paid hourly). Needs event mode: dated events with positions, staff reply available or not, and the same engine and labour rules across events and weekly shifts.

Quebec pilot needs before real staff data goes in: Canadian French (unless the owner is happy in English) and Quebec Law 25 basics (privacy notice, consent, a named person responsible). Decide whether EU-hosted data is acceptable or a Canadian region is needed.

## Labour rule packs

Defined in `src/engine/rulePacks.ts`: PT, ES, FR, DE, CA-QC, CA-ON, CA-BC. Each is a starting point; collective agreements can change values, and a local lawyer must check each pack before launch there. Sources are cited in the Claude Doc spec.

## Status

| Phase | Status |
| --- | --- |
| 1. Foundations: real dates instead of week offsets, period schedules, atomic saves, rules table, events/time off/pay tables, engine skeleton and validator, CI | Done (PR #1) |
| 2. New engine: templates, all rules, rule packs, locked shifts, fill gaps, presets, labour cost, explanations | Done (PR #2) |
| UI rebuild: design system, people × days schedule, guided setup, Team and Settings, phone-first staff screens, usual-week availability, `/demo` | PR #4 |
| 3. Product flow and pilots | Next |
| 4. Commercial | Later |

## Phase 3 — product flow (next)

- [x] Time-off requests: staff request, manager approves (`/time-off`). Requests block scheduling unless declined (pending ones too). The person is emailed when a manager approves or declines (`notify-time-off` edge function).
- [ ] Shift swaps and drops: offer a shift, eligible colleagues claim it, manager approves in one tap.
- [ ] Event mode for the event organizer (tables `events`, `event_positions`, `event_responses` exist; `schedules.kind = 'event'`).
- [ ] Overnight shifts drawn across midnight in the schedule grid.
- [ ] iCal feed per person; PDF/print rota; CSV of hours for payroll.
- [x] Who hasn't set availability: shown on Team and before building a week, with a reminder email (`notify-availability`) or a message to copy.
- [ ] Availability deadline, with automatic reminders.
- [ ] Owner vs. manager roles: the owner is protected and can hand over or make managers (Dec 2026). Not started: optional approval step before publishing.
- [ ] Translations: EN, PT, FR (Canadian French for Quebec). Canadian French first version done (Dec 2026), pending native review of `NEEDS_REVIEW` strings; time-off email in French when the deciding manager uses French; schedule-published and reminder emails follow the manager's language too; PT not started.
- [x] Joining and setup: one-tap invite link with QR code and printable poster, forgot password, different weekend shifts in guided setup (Dec 2026).
- [ ] Gate: both pilots use it for 4 weeks in a row.

## Phase 4 — commercial

- [ ] Stripe billing, 14-day trial without a card, plan checked in RLS and UI.
- [x] Data export and account deletion (`/account`).
- [ ] Legal: privacy policy and terms exist as drafts (`/privacy`, `/terms`, text in `src/legal/`). Still needed: a lawyer's check, the missing details in `src/legal/details.js` (who runs the service, address, contact email), a data processing agreement, Quebec Law 25.
- [ ] Own domain, landing page per language, onboarding emails.
- [ ] Check the "ShiftSync" name is free to use in target markets.
- [ ] Flexible demand mode (engine designs shift times from a demand curve).
- [ ] Gate: first paying customer.

## Housekeeping

- [x] Baseline for the May 2026 schema: `supabase/baseline/may_2026.sql`, rebuilt from the live database and checked against it.
- [ ] Backups: set up the nightly copy and practise one restore (`docs/BACKUPS.md`).
- [ ] Drop legacy tables `staffing_requirements` and `constraints` once nothing reads them.
- [ ] Supabase free projects hibernate when idle; before pilots, consider the Pro plan (also enables leaked-password protection).
