// Rebuilds the whole database in memory (PGlite, no server needed) from
// supabase/baseline and supabase/migrations, then checks who can read and do what.
// Every migration in the folder is included, so a new one that opens a hole fails here.
import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest'

const dir = new URL('../', import.meta.url)
const read = path => readFileSync(new URL(path, dir), 'utf8')
const migrations = readdirSync(new URL('migrations/', dir)).filter(f => f.endsWith('.sql')).sort()

let db, snapshot
const people = ['owner', 'manager', 'ana', 'ben', 'stranger']
const id = Object.fromEntries(people.map((p, i) => [p, `00000000-0000-4000-8000-00000000000${i + 1}`]))
const cafe = '00000000-0000-4000-8000-0000000000c1'
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)

/** Runs one query the way the app does: as a signed-in person, with Row Level Security on. */
async function as(who, sql, params = [], claims = {}) {
  return db.transaction(async tx => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(who ? { sub: id[who], role: 'authenticated', ...claims } : {})])
    await tx.exec(`set local role ${who ? 'authenticated' : 'anon'}`)
    return (await tx.query(sql, params)).rows
  })
}
const admin = async (sql, params) => (await db.query(sql, params)).rows
const count = async (who, table) => (await as(who, `select count(*)::int as n from ${table}`))[0].n
const freshSignIn = (secondsAgo = 5) => ({ amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) - secondsAgo }] })

async function fresh() {
  const d = new PGlite({ extensions: { pgcrypto }, ...(snapshot ? { loadDataDir: snapshot } : {}) })
  await d.waitReady
  return d
}

beforeAll(async () => {
  db = await fresh()
  await db.exec(read('tests/supabase_stub.sql'))
  await db.exec(read('baseline/may_2026.sql'))
  for (const f of migrations) {
    try { await db.exec(read(`migrations/${f}`)) } catch (e) { throw new Error(`${f}: ${e.message}`, { cause: e }) }
  }
  // A café with an owner, a second manager and two staff; two weeks: one published, one draft.
  for (const p of people) await admin(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [id[p], `${p}@example.test`, { name: p[0].toUpperCase() + p.slice(1), username: `user_${p}` }])
  await admin(`insert into organizations (id, name, join_code, created_by, timezone) values ($1, 'Test Café', 'CAFE77', $2, 'Europe/Lisbon')`, [cafe, id.owner])
  for (const [p, role] of [['owner', 'admin'], ['manager', 'admin'], ['ana', 'member'], ['ben', 'member']])
    await admin(`insert into organization_members (organization_id, user_id, role, target_hours, max_hours, senior) values ($1, $2, $3, 20, 30, false)`, [cafe, id[p], role])
  for (const p of ['ana', 'ben']) {
    await admin(`insert into member_pay values ($1, $2, 12.5)`, [cafe, id[p]])
    await admin(`insert into availability_default (organization_id, user_id, weekday, start_time, end_time) values ($1, $2, 1, '09:00', '17:00')`, [cafe, id[p]])
    await admin(`insert into availability (organization_id, user_id, week_start, day_index) values ($1, $2, $3, 0)`, [cafe, id[p], day(7)])
    await admin(`insert into time_off (organization_id, user_id, start_date, end_date, reason, status) values ($1, $2, $3, $3, 'doctor', 'approved'), ($1, $2, $4, $4, 'trip', 'pending')`, [cafe, id[p], day(-20), day(20)])
  }
  await admin(`insert into rules (organization_id, kind, member_id, other_member_id) values ($1, 'cant_work_with', $2, $3)`, [cafe, id.ana, id.ben])
  await admin(`insert into schedules (organization_id, period_start, period_end, published) values ($1, $2, $3, true), ($1, $4, $5, false)`, [cafe, day(-3), day(3), day(4), day(10)])
  for (const [n, d] of [[1, -2], [1, 2], [2, 5]]) for (const p of ['ana', 'ben'])
    await admin(`insert into shifts (schedule_id, user_id, date, start_time, end_time) values ($1, $2, $3, '09:00', '13:00')`, [n, id[p], day(d)])
  snapshot = await db.dumpDataDir('none')
}, 120_000)

beforeEach(async () => { await db?.close(); db = await fresh() }, 60_000)
afterAll(async () => { await db?.close() })

describe('reading', () => {
  it('gives people who are not signed in nothing at all', async () => {
    const tables = await admin(`select tablename as t from pg_tables where schemaname = 'public'`)
    expect(tables.length).toBeGreaterThan(15)
    for (const { t } of tables) await expect(as(null, `select * from public.${t}`), t).rejects.toThrow(/permission denied/)
    expect(await as(null, `select ping() as p, check_username_available('user_ana') as free`)).toEqual([{ p: 'ok', free: false }])
  })
  it('gives other signed-in people nothing about a business they are not in', async () => {
    for (const t of ['organizations', 'organization_members', 'member_pay', 'schedules', 'shifts', 'rules', 'availability', 'availability_default', 'time_off', 'shift_templates', 'day_settings', 'job_roles'])
      expect(await count('stranger', t), t).toBe(0)
    expect(await count('stranger', 'profiles')).toBe(1) // their own
    expect(await as('stranger', `select * from list_team($1)`, [cafe])).toEqual([])
  })
  it('has Row Level Security on for every table', async () => {
    expect(await admin(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`)).toEqual([])
  })
  it('hides drafts from staff and shows them to managers', async () => {
    expect(await count('ana', 'schedules')).toBe(1)
    expect(await count('ana', 'shifts')).toBe(4)
    expect(await count('manager', 'schedules')).toBe(2)
    expect(await count('manager', 'shifts')).toBe(6)
  })
  it('shows staff only their own shifts when the business says so', async () => {
    await as('owner', `update organizations set staff_see_team = false where id = $1`, [cafe])
    const rows = await as('ana', `select distinct user_id from shifts`)
    expect(rows).toEqual([{ user_id: id.ana }])
    expect(await count('manager', 'shifts')).toBe(6)
  })
  it('keeps rules, pay, availability, time off and work details private from colleagues', async () => {
    expect(await count('ana', 'rules')).toBe(0)
    for (const t of ['member_pay', 'availability', 'availability_default', 'time_off', 'organization_members'])
      expect(await as('ana', `select distinct user_id from ${t}`), t).toEqual([{ user_id: id.ana }])
    expect(await count('manager', 'rules')).toBe(1)
    expect(await count('manager', 'availability')).toBe(2)
  })
  it('gives staff their team by name, without anyone else’s hours', async () => {
    const team = await as('ana', `select * from list_team($1) order by name`, [cafe])
    expect(team.map(m => m.name)).toEqual(['Ana', 'Ben', 'Manager', 'Owner'])
    expect(team[0]).toMatchObject({ target_hours: '20.00', senior: false })
    expect(team[1]).toMatchObject({ role: 'member', target_hours: null, max_hours: null, senior: null, contract_type: null })
    expect((await as('manager', `select * from list_team($1) where name = 'Ben'`, [cafe]))[0].target_hours).toBe('20.00')
  })
})

describe('managers and the owner', () => {
  it('stops staff from promoting themselves, adding people or changing the business', async () => {
    await as('ana', `update organization_members set role = 'admin' where user_id = $1`, [id.ana])
    await as('ana', `update organizations set name = 'Hacked' where id = $1`, [cafe])
    expect(await admin(`select role from organization_members where user_id = $1`, [id.ana])).toEqual([{ role: 'member' }])
    expect(await admin(`select name from organizations`)).toEqual([{ name: 'Test Café' }])
    await expect(as('stranger', `insert into organization_members (organization_id, user_id, role) values ($1, $2, 'admin')`, [cafe, id.stranger])).rejects.toThrow(/row-level security/)
    await expect(as('stranger', `insert into organizations (name, join_code) values ('X', 'XXXXXX')`)).rejects.toThrow(/row-level security/)
  })
  it('lets a manager promote staff, but not swap a membership to someone else', async () => {
    await as('manager', `update organization_members set role = 'admin' where user_id = $1`, [id.ana])
    expect((await as('ana', `select is_org_admin($1) as ok`, [cafe]))[0].ok).toBe(true)
    await expect(as('manager', `update organization_members set user_id = $1 where user_id = $2`, [id.stranger, id.ben])).rejects.toThrow(/not allowed/)
  })
  it('protects the owner from other managers', async () => {
    await expect(as('manager', `delete from organization_members where user_id = $1`, [id.owner])).rejects.toThrow(/owner_protected/)
    await expect(as('manager', `update organization_members set role = 'member' where user_id = $1`, [id.owner])).rejects.toThrow(/owner_protected/)
    expect(await as('manager', `delete from organizations where id = $1 returning id`, [cafe])).toEqual([])
    await expect(as('manager', `update organizations set created_by = $2 where id = $1`, [cafe, id.manager])).rejects.toThrow(/not allowed/)
    await expect(as('manager', `select transfer_ownership($1, $2)`, [cafe, id.manager])).rejects.toThrow(/not allowed/)
  })
  it('keeps the plan out of reach of the app', async () => {
    await expect(as('owner', `update organizations set plan = 'pro' where id = $1`, [cafe])).rejects.toThrow(/not allowed/)
  })
  it('lets the owner hand over, then step down or leave', async () => {
    await expect(as('owner', `delete from organization_members where user_id = $1`, [id.owner])).rejects.toThrow(/hand_over_first/)
    await expect(as('owner', `select transfer_ownership($1, $2)`, [cafe, id.stranger])).rejects.toThrow(/not a member/)
    await as('owner', `select transfer_ownership($1, $2)`, [cafe, id.ana])
    expect((await as('ana', `select is_org_owner($1) as ok`, [cafe]))[0].ok).toBe(true)
    expect((await as('owner', `select is_org_owner($1) as ok`, [cafe]))[0].ok).toBe(false)
    await as('owner', `delete from organization_members where user_id = $1`, [id.owner])
    expect(await count('owner', 'organizations')).toBe(0)
  })
  it('never leaves a business without a manager', async () => {
    await as('owner', `delete from organization_members where user_id = $1`, [id.manager])
    await admin(`update organizations set created_by = null`)
    await expect(as('owner', `update organization_members set role = 'member' where user_id = $1`, [id.owner])).rejects.toThrow(/last_manager/)
    await expect(as('owner', `delete from organization_members where user_id = $1`, [id.owner])).rejects.toThrow(/last_manager/)
  })
  it('lets the owner delete the business with everything in it', async () => {
    expect(await as('owner', `delete from organizations where id = $1 returning id`, [cafe])).toEqual([{ id: cafe }])
    for (const t of ['organization_members', 'shifts', 'schedules', 'member_pay', 'time_off', 'rules']) expect(await admin(`select * from ${t}`), t).toEqual([])
    expect(await admin(`select * from profiles`)).toHaveLength(5)
  })
})

describe('leaving and deleting an account', () => {
  const afterAnaLeft = async () => {
    // Worked shifts stay under Ana's name; shifts to come are free again; Ben's are untouched.
    expect(await admin(`select user_id, person_name, date < current_date as past from shifts where person_name is not null`)).toEqual([{ user_id: null, person_name: 'Ana', past: true }])
    expect(await admin(`select * from shifts where user_id = $1`, [id.ana])).toEqual([])
    expect(await admin(`select * from shifts where user_id = $1`, [id.ben])).toHaveLength(3)
    for (const t of ['member_pay', 'availability', 'availability_default'])
      expect(await admin(`select user_id from ${t}`), t).toEqual([{ user_id: id.ben }])
    expect(await admin(`select * from rules`)).toEqual([])
  }
  it('cleans up when a manager removes someone', async () => {
    const [{ version }] = await admin(`select version from schedules where not published`)
    await as('manager', `delete from organization_members where user_id = $1`, [id.ana])
    await afterAnaLeft()
    expect(await admin(`select status, reason from time_off where user_id = $1`, [id.ana])).toEqual([{ status: 'approved', reason: null }])
    expect((await admin(`select version from schedules where not published`))[0].version).toBe(version + 1)
    expect(await count('ana', 'shifts')).toBe(0)
  })
  it('keeps worked shifts of someone who left when the week is rebuilt', async () => {
    await as('ana', `delete from organization_members where user_id = $1`, [id.ana])
    await as('manager', `select save_schedule(1, '[]'::jsonb)`)
    expect(await admin(`select person_name from shifts where schedule_id = 1`)).toEqual([{ person_name: 'Ana' }])
  })
  it('asks for a recent sign-in with the password', async () => {
    await expect(as('ana', `select delete_my_account()`)).rejects.toThrow(/sign_in_again/)
    await expect(as('ana', `select delete_my_account()`, [], freshSignIn(3600))).rejects.toThrow(/sign_in_again/)
    await expect(as('ana', `select delete_my_account()`, [], { amr: ['password'] })).rejects.toThrow(/sign_in_again/)
    await expect(as(null, `select delete_my_account()`)).rejects.toThrow(/permission denied/)
  })
  it('deletes the account and keeps the business’s past weeks', async () => {
    await as('ana', `select delete_my_account()`, [], freshSignIn())
    await afterAnaLeft()
    expect(await admin(`select 1 from auth.users where id = $1 union all select 1 from profiles where id = $1 union all select 1 from time_off where user_id = $1`, [id.ana])).toEqual([])
  })
  it('makes an owner hand over first, and names the business', async () => {
    const err = await as('owner', `select delete_my_account()`, [], freshSignIn()).catch(e => e)
    expect(err.message).toMatch(/hand_over_first/)
    expect(err.detail).toBe('Test Café')
    await as('owner', `select transfer_ownership($1, $2)`, [cafe, id.manager])
    await as('owner', `select delete_my_account()`, [], freshSignIn())
    expect(await admin(`select * from organization_members`)).toHaveLength(3)
  })
  it('deletes a business that has nobody else in it', async () => {
    await as('stranger', `select create_organization('Solo Bar')`)
    await as('stranger', `select delete_my_account()`, [], freshSignIn())
    expect(await admin(`select name from organizations`)).toEqual([{ name: 'Test Café' }])
  })
  it('does the same clean-up when an account is deleted from the dashboard', async () => {
    await admin(`delete from auth.users where id = $1`, [id.ana])
    await afterAnaLeft()
    await admin(`delete from auth.users where id = $1`, [id.owner])
    expect((await as('manager', `select is_org_owner($1) as ok`, [cafe]))[0].ok).toBe(true)
  })
})

describe('limits', () => {
  it('accepts a right code and stops after ten wrong ones', async () => {
    for (let i = 0; i < 10; i++) expect((await as('stranger', `select join_organization_by_code('NOPE${10 + i}') as org`))[0].org).toBe(null)
    await expect(as('stranger', `select join_organization_by_code('CAFE77')`)).rejects.toThrow(/too_many_attempts/)
    await admin(`update join_attempts set at = at - interval '2 hours'`)
    expect((await as('stranger', `select join_organization_by_code(' cafe77 ') as org`))[0].org).toBe(cafe)
    expect(await admin(`select role from organization_members where user_id = $1`, [id.stranger])).toEqual([{ role: 'member' }])
    await expect(as('stranger', `select * from join_attempts`)).rejects.toThrow(/permission denied/)
  })
  it('caps businesses per person and text sizes', async () => {
    for (let i = 0; i < 10; i++) await as('stranger', `select create_organization('Bar ${i}')`)
    await expect(as('stranger', `select create_organization('One more')`)).rejects.toThrow(/too_many_businesses/)
    await expect(as('ana', `update profiles set name = repeat('x', 200) where id = $1`, [id.ana])).rejects.toThrow(/profiles_name_length/)
    await expect(as('owner', `update organizations set join_code = 'short' where id = $1`, [cafe])).rejects.toThrow(/join_code_format/)
  })
  it('keeps the last ten build reports per week', async () => {
    for (let i = 0; i < 12; i++) await as('manager', `insert into schedule_runs (schedule_id, engine_version, seed) values (1, 'x', ${i})`)
    expect((await admin(`select seed::int from schedule_runs order by created_at`)).map(r => r.seed)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
  })
  it('gives no function to people who are not signed in, except the ones on purpose', async () => {
    // calendar_feed: a calendar app can't sign in, so its long random link is the key.
    const onPurpose = ['calendar_feed', 'check_username_available', 'ping']
    const open = await admin(`select proname from pg_proc p where pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute') order by 1`)
    expect(open.map(r => r.proname).filter(name => !onPurpose.includes(name))).toEqual([])
  })
  it('pins search_path on every function that runs with extra rights', async () => {
    expect(await admin(`select proname from pg_proc where pronamespace = 'public'::regnamespace and prosecdef and not coalesce(array_to_string(proconfig, ',') like '%search_path=%', false)`)).toEqual([])
  })
})
