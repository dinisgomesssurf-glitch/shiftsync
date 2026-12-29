// Every database call the app makes, in one place. Pages never import supabase
// directly; they use the hooks in ./hooks.js, which call these functions.
// demoApi.js implements the same functions in memory.
import { emailLink, supabase } from '../lib/supabase'
import { addDaysISO, toMins } from '../lib/dates'

const must = ({ data, error }) => { if (error) throw Object.assign(new Error(error.message), { details: error.details }); return data }

export const supabaseApi = {
  // ── Session ──
  async getSession() {
    const { data } = await supabase.auth.getSession()
    return data.session?.user || null
  },
  onAuthChange(cb) {
    const { data } = supabase.auth.onAuthStateChange((event, session) => cb(session?.user || null, event))
    return () => data.subscription.unsubscribe()
  },
  async getProfile(user) {
    const p = must(await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle())
    return p ? { ...p, email: user.email, inviteCode: user.user_metadata?.join_code || null } : null
  },
  signIn: (email, password) => supabase.auth.signInWithPassword({ email, password }),
  signUp: (email, password, meta) => supabase.auth.signUp({ email, password, options: { data: { ...meta, role: 'member' }, emailRedirectTo: window.location.origin } }),
  resend: email => supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: window.location.origin } }),
  signOut: () => supabase.auth.signOut(),
  /** How this page was opened, if from a link in an email: { resetPassword, expired }. */
  emailLink: () => emailLink,
  sendPasswordReset: email => supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin }),
  setPassword: password => supabase.auth.updateUser({ password }),
  /** The invite code someone signed up with travels with their account, so it also works when they confirm on another device. Clear it once used. */
  clearInviteCode: () => supabase.auth.updateUser({ data: { join_code: null } }),

  // ── Businesses ──
  async listOrgs(userId) {
    const rows = must(await supabase.from('organization_members')
      .select('role, organizations:organization_id(id, name, join_code)').eq('user_id', userId))
    return rows.filter(r => r.organizations).map(r => ({ ...r.organizations, role: r.role }))
  },
  createOrg: async name => must(await supabase.rpc('create_organization', { org_name: name })),
  /** The database answers null for a wrong code (an error would undo its count of wrong guesses). */
  async joinOrg(code) {
    const id = must(await supabase.rpc('join_organization_by_code', { code }))
    if (!id) throw new Error('invalid join code')
    return id
  },
  updateOrg: async (id, patch) => must(await supabase.from('organizations').update(patch).eq('id', id).select().single()),
  /** Only the owner can. For anyone else the database deletes nothing, without an error. */
  async deleteOrg(id) {
    if (!must(await supabase.from('organizations').delete().eq('id', id).select('id')).length) throw new Error('not allowed')
  },
  leaveOrg: async (orgId, userId) => must(await supabase.from('organization_members').delete().eq('organization_id', orgId).eq('user_id', userId)),

  // ── Your account ──
  renameMe: async (userId, name) => must(await supabase.from('profiles').update({ name }).eq('id', userId)),
  /** Everything stored about the signed-in person, for "Download my data". Row Level Security limits it to them. */
  async exportMyData(user) {
    const about = (await supabase.auth.getUser()).data.user?.user_metadata || {} // what sign-up stored next to the account
    const mine = (table, columns, by = 'user_id') => supabase.from(table).select(columns).eq(by, user.id).then(must)
    const [profile, memberships, pay, skills, usualWeek, availability, timeOff, shifts, notes] = await Promise.all([
      mine('profiles', 'name, username, created_at', 'id'),
      mine('organization_members', 'role, joined_at, target_hours, max_hours, contract_type, experienced:senior, business:organization_id(name)'),
      mine('member_pay', 'hourly_rate, updated_at, business:organization_id(name)'),
      mine('member_roles', 'skill:role_id(name), business:organization_id(name)'),
      mine('availability_default', 'weekday, start_time, end_time, business:organization_id(name)'),
      mine('availability', 'week_start, day_index, is_available, start_time, end_time, business:organization_id(name)'),
      mine('time_off', 'start_date, end_date, reason, status, created_at, decided_at, business:organization_id(name)'),
      supabase.from('shifts').select('date, start_time, end_time, break_minutes, kind, schedule:schedule_id(business:organization_id(name))').eq('user_id', user.id).order('date').then(must),
      mine('personal_events', 'week_start, day_index, start_time, end_time, title, created_at'),
    ])
    return { account: { ...profile[0], email: user.email, language: about.lang || null, unusedInvite: about.join_code || null }, memberships, pay, skills, usualWeek, availability, timeOff, shifts, notes }
  },
  /** Checks the password again, then deletes the account. Throws 'wrong_password' or the database's reason. */
  async deleteAccount(user, password) {
    const { error } = await supabase.auth.signInWithPassword({ email: user.email, password })
    if (error) throw new Error(/invalid/i.test(error.message) ? 'wrong_password' : error.message)
    must(await supabase.rpc('delete_my_account'))
    await supabase.auth.signOut({ scope: 'local' })
  },

  /** Everything about a business that doesn't change week to week. */
  async getOrg(orgId) {
    const [org, mem, roles, mroles, pay, tpl, rules, hours, timeOff, defaults] = await Promise.all([
      supabase.from('organizations').select('*').eq('id', orgId).single(),
      supabase.rpc('list_team', { p_org: orgId }), // staff get names only; managers also get hours and contracts
      supabase.from('job_roles').select('*').eq('organization_id', orgId).order('name'),
      supabase.from('member_roles').select('user_id, role_id').eq('organization_id', orgId),
      supabase.from('member_pay').select('user_id, hourly_rate').eq('organization_id', orgId),
      supabase.from('shift_templates').select('*').eq('organization_id', orgId).order('weekday').order('start_time'),
      supabase.from('rules').select('*').eq('organization_id', orgId).order('created_at'),
      supabase.from('day_settings').select('*').eq('organization_id', orgId).order('day_index'),
      supabase.from('time_off').select('*').eq('organization_id', orgId),
      supabase.from('availability_default').select('*').eq('organization_id', orgId),
    ].map(q => q.then(must)))
    const rolesByUser = {}
    for (const r of mroles) (rolesByUser[r.user_id] ||= []).push(r.role_id)
    const payByUser = Object.fromEntries(pay.map(p => [p.user_id, p.hourly_rate]))
    const members = mem.map(r => ({ ...r, roleIds: rolesByUser[r.id] || [], hourly_rate: payByUser[r.id] ?? null }))
      .sort((a, b) => a.name.localeCompare(b.name))
    const byDay = Object.fromEntries(hours.map(h => [h.day_index, h]))
    const fullHours = [0, 1, 2, 3, 4, 5, 6].map(i => ({ day_index: i, open_time: byDay[i]?.open_time || '08:30', close_time: byDay[i]?.close_time || '18:00' }))
    return { org, members, roles, templates: tpl, rules, hours: fullHours, hoursSet: hours.length > 0, timeOff, defaults }
  },

  /** One week: the schedule, its shifts, that week's availability changes and the last generator report. */
  async getWeek(orgId, weekStart) {
    const [schedule, weekRows] = await Promise.all([
      supabase.from('schedules').select('*').eq('organization_id', orgId).eq('kind', 'week').eq('period_start', weekStart).maybeSingle().then(must),
      supabase.from('availability').select('*').eq('organization_id', orgId).eq('week_start', weekStart).then(must),
    ])
    let shifts = [], report = null
    if (schedule) {
      const [s, run] = await Promise.all([
        supabase.from('shifts').select('*').eq('schedule_id', schedule.id).then(must),
        supabase.from('schedule_runs').select('explanations').eq('schedule_id', schedule.id).order('created_at', { ascending: false }).limit(1).maybeSingle()
          .then(r => r.error ? null : r.data), // members can't read runs; that's fine
      ])
      shifts = s; report = run?.explanations || null
    }
    return { schedule, shifts, weekRows, report }
  },

  async historyHours(orgId, weekStart) {
    const rows = must(await supabase.from('shifts')
      .select('user_id, start_time, end_time, break_minutes, date, schedules!inner(organization_id)')
      .eq('schedules.organization_id', orgId).gte('date', addDaysISO(weekStart, -28)).lte('date', addDaysISO(weekStart, -1)))
    const out = {}
    for (const s of rows) {
      if (!s.user_id) continue
      let m = toMins(s.end_time) - toMins(s.start_time); if (m <= 0) m += 1440
      out[s.user_id] = (out[s.user_id] || 0) + (m - (s.break_minutes || 0)) / 60
    }
    return out
  },

  // ── Schedule ──
  ensureWeek: async (orgId, weekStart) => must(await supabase.rpc('ensure_week_schedule', { p_org: orgId, p_week_start: weekStart })),
  saveSchedule: async (scheduleId, shifts, version) => must(await supabase.rpc('save_schedule', { p_schedule_id: scheduleId, p_shifts: shifts, p_expected_version: version })),
  logRun: async row => { await supabase.from('schedule_runs').insert(row) },
  addShift: async row => must(await supabase.from('shifts').insert(row).select().single()),
  updateShift: async (id, patch) => must(await supabase.from('shifts').update(patch).eq('id', id).select().single()),
  deleteShift: async id => must(await supabase.from('shifts').delete().eq('id', id)),
  setPublished: async (scheduleId, published) => must(await supabase.from('schedules')
    .update({ published, pending_approval: false, ...(published ? { published_at: new Date().toISOString() } : {}) }).eq('id', scheduleId)),
  /** Emails the team their week, in lang ('en' | 'fr-CA'). Never throws: the week is published either way. */
  async notify(scheduleId, changeType, lang) {
    try {
      const { data, error } = await supabase.functions.invoke('notify-schedule', { body: { schedule_id: scheduleId, change_type: changeType, lang } })
      return error ? null : data
    } catch { return null }
  },

  // ── Settings ──
  saveHours: async (orgId, hours) => must(await supabase.from('day_settings').upsert(
    hours.map((h, i) => ({ organization_id: orgId, week_offset: 0, day_index: i, open_time: h.open_time, close_time: h.close_time })),
    { onConflict: 'organization_id,week_offset,day_index' })),
  addTemplates: async (orgId, rows) => must(await supabase.from('shift_templates').insert(rows.map(r => ({ ...r, organization_id: orgId }))).select()),
  updateTemplate: async (id, patch) => must(await supabase.from('shift_templates').update(patch).eq('id', id)),
  deleteTemplates: async ids => must(await supabase.from('shift_templates').delete().in('id', ids)),

  // ── Team ──
  addRole: async (orgId, name) => must(await supabase.from('job_roles').insert({ organization_id: orgId, name }).select().single()),
  deleteRole: async id => must(await supabase.from('job_roles').delete().eq('id', id)),
  setMemberRole: async (orgId, userId, roleId, on) => must(on
    ? await supabase.from('member_roles').insert({ organization_id: orgId, user_id: userId, role_id: roleId })
    : await supabase.from('member_roles').delete().eq('user_id', userId).eq('role_id', roleId)),
  async saveMember(orgId, userId, d) {
    must(await supabase.from('organization_members').update({
      target_hours: d.target_hours, max_hours: d.max_hours, senior: d.senior, contract_type: d.contract_type || null,
    }).eq('organization_id', orgId).eq('user_id', userId))
    must(d.hourly_rate == null
      ? await supabase.from('member_pay').delete().eq('organization_id', orgId).eq('user_id', userId)
      : await supabase.from('member_pay').upsert({ organization_id: orgId, user_id: userId, hourly_rate: d.hourly_rate, updated_at: new Date().toISOString() }))
  },
  setManager: async (orgId, userId, on) => must(await supabase.from('organization_members').update({ role: on ? 'admin' : 'member' }).eq('organization_id', orgId).eq('user_id', userId)),
  handOver: async (orgId, userId) => must(await supabase.rpc('transfer_ownership', { p_org: orgId, p_to: userId })),
  removeMember: async (orgId, userId) => must(await supabase.from('organization_members').delete().eq('organization_id', orgId).eq('user_id', userId)),
  addRule: async (orgId, row) => must(await supabase.from('rules').insert({ ...row, organization_id: orgId }).select().single()),
  deleteRule: async id => must(await supabase.from('rules').delete().eq('id', id)),

  // ── Time off ──
  // Staff can only add pending requests for themselves and withdraw them while
  // pending; managers approve, decline or cancel (Row Level Security enforces this).
  requestTimeOff: async (orgId, userId, { start_date, end_date, reason }) => must(await supabase.from('time_off')
    .insert({ organization_id: orgId, user_id: userId, start_date, end_date, reason: reason || null, status: 'pending' }).select().single()),
  decideTimeOff: async (id, status, deciderId) => must(await supabase.from('time_off')
    .update({ status, decided_by: deciderId, decided_at: new Date().toISOString() }).eq('id', id).select().single()),
  /** Emails the person their answer, in lang ('en' | 'fr-CA'). Never throws: the decision is saved either way. */
  async notifyTimeOff(id, lang) {
    try {
      const { data, error } = await supabase.functions.invoke('notify-time-off', { body: { time_off_id: id, lang } })
      return error ? null : data
    } catch { return null }
  },
  deleteTimeOff: async id => must(await supabase.from('time_off').delete().eq('id', id)),
  /** Every shift of the business between two dates, to spot clashes with time off. */
  shiftsBetween: async (orgId, from, to) => must(await supabase.from('shifts')
    .select('id, user_id, date, start_time, end_time, schedules!inner(organization_id, period_start)')
    .eq('schedules.organization_id', orgId).gte('date', from).lte('date', to)),

  // ── Availability ──
  /** Emails everyone who hasn't said when they can work that week, in lang. Never throws. */
  async remindAvailability(orgId, weekStart, lang) {
    try {
      const { data, error } = await supabase.functions.invoke('notify-availability', { body: { organization_id: orgId, week_start: weekStart, lang } })
      return error ? null : data
    } catch { return null }
  },
  async saveUsualWeek(orgId, userId, rows) {
    must(await supabase.from('availability_default').delete().eq('organization_id', orgId).eq('user_id', userId))
    if (rows.length) must(await supabase.from('availability_default').insert(rows.map(r => ({ ...r, organization_id: orgId, user_id: userId }))))
  },
  /** rows = null removes the week's changes, so the usual week applies again. */
  async saveWeekAvailability(orgId, userId, weekStart, rows) {
    must(await supabase.from('availability').delete().eq('organization_id', orgId).eq('user_id', userId).eq('week_start', weekStart))
    if (rows?.length) must(await supabase.from('availability').insert(rows.map((r, i) => ({
      organization_id: orgId, user_id: userId, week_start: weekStart, day_index: r.day_index, slot_index: i,
      is_available: r.is_available, start_time: r.start_time, end_time: r.end_time,
    }))))
  },
}
