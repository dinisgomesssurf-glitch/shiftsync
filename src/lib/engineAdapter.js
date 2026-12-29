// Turns database rows into engine input, and engine output back into rows.
// The engine itself knows nothing about Supabase or React.
import { getRulePack, withOverrides, generate, validateSchedule, RULE_PACKS, PERSONAL_RULES, requiredBreakMinutes } from '../engine'
import { addDaysISO, hasStarted, hhmm, nowLocal, parseISO, spanMinutes } from './dates'

export { RULE_PACKS }

export function rulePackFor(org) {
  try { return withOverrides(getRulePack(org?.jurisdiction || 'PT'), org?.rule_overrides || {}) }
  catch { return getRulePack('PT') }
}
export function breakFor(org, start, end) { return requiredBreakMinutes(rulePackFor(org), spanMinutes(start, end)) }

export function toEngineRules(rules) {
  return (rules || []).flatMap(r => {
    if (r.kind === 'cant_work_with' && r.other_member_id) return [{ type: 'cant_work_with', a: r.member_id, b: r.other_member_id, hard: r.hard !== false }]
    if (r.kind === 'cant_be_alone') return [{ type: 'cant_be_alone', memberId: r.member_id }]
    if (r.kind === 'max_shifts_week' && r.params?.max) return [{ type: 'max_shifts_week', memberId: r.member_id, max: Number(r.params.max) }]
    if (r.kind === 'required_on_shift' && r.params?.weekday != null) return [{ type: 'required_on_shift', memberId: r.member_id, weekday: Number(r.params.weekday), start: r.params.start, end: r.params.end }]
    return []
  })
}

export function toEngineMembers(members) {
  return members.map(m => ({
    id: m.id, name: m.name,
    roleIds: m.roleIds?.length ? m.roleIds : undefined, // no roles set = can cover anything
    targetHours: m.target_hours != null ? Number(m.target_hours) : null,
    maxHours: m.max_hours != null ? Number(m.max_hours) : null,
    hourlyRate: m.hourly_rate != null ? Number(m.hourly_rate) : null,
    senior: m.senior !== false,
  }))
}

export function toEngineTemplates(templates) {
  return (templates || []).map(t => ({
    id: t.id, weekday: t.weekday, name: t.name, start: hhmm(t.start_time), end: hhmm(t.end_time),
    roleId: t.role_id || null, min: t.min_workers, target: Math.max(t.min_workers, t.target_workers),
    breakMinutes: t.break_minutes || 0, kind: t.kind || 'regular',
  }))
}

export function toEngineShifts(shifts) {
  return (shifts || []).map(s => ({
    id: String(s.id), memberId: s.user_id || null, date: s.date,
    start: hhmm(s.start_time), end: hhmm(s.end_time), roleId: s.role_id || null,
    breakMinutes: s.break_minutes || 0, kind: s.kind || 'regular', locked: !!s.locked,
  }))
}

/**
 * A usual-week row with these times means "can't work". Only needed when every
 * day is off: without a row, the person would look like they never answered.
 */
export const NEVER = '99:99'

/**
 * Who can work when, for one week. Per person:
 *  1. rows entered for that specific week win;
 *  2. otherwise their usual week applies;
 *  3. otherwise, if the business assumes availability, any time.
 * Returns engine windows plus a per-person source for the UI.
 */
export function effectiveAvailability({ members, weekRows, defaults, weekStart, assumeAvailable }) {
  const windows = [], source = {}
  for (const m of members) {
    const wk = (weekRows || []).filter(r => r.user_id === m.id)
    const df = (defaults || []).filter(r => r.user_id === m.id)
    if (wk.length) {
      source[m.id] = 'week'
      for (const r of wk) if (r.is_available !== false) windows.push({ memberId: m.id, date: addDaysISO(weekStart, r.day_index), start: hhmm(r.start_time), end: hhmm(r.end_time) })
    } else if (df.length) {
      source[m.id] = 'usual'
      for (const r of df) if (hhmm(r.start_time) !== NEVER) windows.push({ memberId: m.id, date: addDaysISO(weekStart, r.weekday), start: hhmm(r.start_time), end: hhmm(r.end_time) })
    } else if (assumeAvailable) {
      source[m.id] = 'assumed'
      for (let d = 0; d < 7; d++) windows.push({ memberId: m.id, date: addDaysISO(weekStart, d), start: '00:00', end: '00:00' }) // 24h
    } else source[m.id] = 'none'
  }
  return { windows, source }
}

function baseInput({ org, members, templates, weekRows, defaults, timeOff, rules, hours, weekStart }) {
  const { windows } = effectiveAvailability({ members, weekRows, defaults, weekStart, assumeAvailable: org?.assume_available !== false })
  return {
    periodStart: weekStart,
    periodEnd: addDaysISO(weekStart, 6),
    rulePack: rulePackFor(org),
    members: toEngineMembers(members),
    templates: toEngineTemplates(templates),
    availability: windows,
    checkAvailability: true,
    // Time off blocks scheduling unless it was declined: a request still waiting counts too.
    timeOff: (timeOff || []).filter(t => t.status !== 'rejected').map(t => ({ memberId: t.user_id, startDate: t.start_date, endDate: t.end_date, ...(t.start_time ? { start: t.start_time, end: t.end_time } : {}), status: t.status === 'pending' ? 'pending' : 'approved' })),
    openingHours: (hours || []).map((d, i) => ({ weekday: i, open: hhmm(d.open_time), close: hhmm(d.close_time) })).filter(d => d.open !== d.close),
    minStaffWhileOpen: org?.min_staff_while_open || 0,
    rules: toEngineRules(rules),
  }
}

export function runGenerator(ctx) {
  const t0 = performance.now()
  const input = {
    ...baseInput(ctx),
    lockedShifts: ctx.lockedShifts || [],
    preset: ctx.org?.generation_preset || 'balanced',
    laborBudget: ctx.org?.labor_budget != null ? Number(ctx.org.labor_budget) : null,
    historyHours: ctx.historyHours || {},
    seed: ctx.seed ?? 1,
    notBefore: ctx.notBefore || null,
  }
  const result = generate(input)
  return { input, result, durationMs: Math.round(performance.now() - t0) }
}

/**
 * Copies another week's shifts into this one. Each person keeps the shifts they can
 * still do; the rest are left out, with the reason, so they show up as open shifts.
 * Trial shifts are one-offs, so they are not copied. Meant for a week with no shifts yet.
 */
export function copyWeek(ctx, fromShifts, fromWeekStart, now = nowLocal()) {
  const base = baseInput(ctx)
  const names = new Map(ctx.members.map(m => [m.id, m.name]))
  const days = Math.round((parseISO(ctx.weekStart) - parseISO(fromWeekStart)) / 86400000)
  const moved = toEngineShifts(fromShifts)
    .filter(s => s.memberId && s.kind !== 'trial')
    .map(s => ({ ...s, id: `copy-${s.id}`, date: addDaysISO(s.date, days), locked: false, breakMinutes: Math.max(s.breakMinutes, breakFor(ctx.org, s.start, s.end)) }))
    .filter(s => !hasStarted(s.date, s.start, now))
    .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start))
  const shifts = [], left = []
  for (const s of moved) {
    const code = !names.has(s.memberId) ? 'left_team'
      : validateSchedule({ ...base, shifts: [...shifts, s] }).violations.find(v => PERSONAL_RULES.has(v.code) && v.shiftIds.includes(s.id))?.code
    if (code) left.push({ shift: s, name: names.get(s.memberId) || '', code })
    else shifts.push(s)
  }
  return { shifts, left, limits: base.rulePack }
}

/** What copyWeek left out, in the shape of a generator report, so open shifts can say why. */
export function copyReport({ left, limits }) {
  const bySlot = new Map()
  for (const { shift: s, name, code } of left) {
    const key = `${s.date}|${s.start}|${s.end}`
    if (!bySlot.has(key)) bySlot.set(key, { slot: { date: s.date, start: s.start, end: s.end, roleId: s.roleId }, breakdown: { counts: {}, blocked: [], limits: {
      minRestHours: limits.minRestHours, maxDailyHours: limits.maxDailyHours, maxWeeklyHours: limits.maxWeeklyHours, weeklyRestHours: limits.weeklyRestHours } } })
    bySlot.get(key).breakdown.blocked.push({ name, code })
  }
  return { unfilled: [...bySlot.values()] }
}

// Rules about a whole week; the rest are about one day.
const WEEK_RULES = new Set(['max_weekly_hours', 'contract_max_hours', 'max_shifts_week', 'weekly_rest'])
/** Is a rule problem still worth showing, or is it about something that's already over? */
export function stillMatters(v, now = nowLocal()) {
  const p = v.params || {}
  if (WEEK_RULES.has(v.code)) return addDaysISO(p.date, 6) >= now.date
  const day = p.date2 || p.date
  if (!day || day > now.date) return true
  return day === now.date && !(p.start && p.end > p.start && p.end <= now.time)
}

/** Rule check of a week as it stands (after manual edits too). */
export function checkWeek(ctx, shifts) {
  return validateSchedule({ ...baseInput(ctx), shifts: toEngineShifts(shifts) }).violations
}

/** Why (or whether) each person could take one extra shift. Used by the assign dialog. */
export function candidatesFor(ctx, shifts, slot) {
  const base = baseInput(ctx)
  const existing = toEngineShifts(shifts)
  const before = new Set(validateSchedule({ ...base, shifts: existing }).violations.map(v => v.code + '|' + v.memberId + '|' + v.message))
  return ctx.members.map(m => {
    const trial = { id: '__new__', memberId: m.id, date: slot.date, start: slot.start, end: slot.end, roleId: slot.roleId || null, breakMinutes: breakFor(ctx.org, slot.start, slot.end) }
    const problems = validateSchedule({ ...base, shifts: [...existing, trial] }).violations
      .filter(v => v.memberId === m.id && v.code !== 'break_required' && !before.has(v.code + '|' + v.memberId + '|' + v.message))
    return { member: m, ok: problems.length === 0, problems }
  }).sort((a, b) => Number(b.ok) - Number(a.ok) || a.member.name.localeCompare(b.member.name))
}

/** Engine shifts → payload for the save_schedule RPC. */
export function toSavePayload(shifts) {
  return shifts.map(s => ({
    user_id: s.memberId, date: s.date, start_time: s.start, end_time: s.end,
    kind: s.kind || 'regular', break_minutes: s.breakMinutes || 0, role_id: s.roleId || null, locked: !!s.locked,
  }))
}

/** Template slots not yet covered by a shift with the same day and times. */
export function openSlots(templates, shifts, weekStart) {
  const out = []
  const used = new Set()
  for (const t of templates || []) {
    const date = addDaysISO(weekStart, t.weekday)
    const start = hhmm(t.start_time), end = hhmm(t.end_time)
    let filled = 0
    for (const s of shifts || []) {
      if (!s.user_id || used.has(s.id)) continue
      if (s.date === date && hhmm(s.start_time) === start && hhmm(s.end_time) === end && (!t.role_id || s.role_id === t.role_id || !s.role_id)) {
        if (filled < t.target_workers) { used.add(s.id); filled++ }
      }
    }
    for (let h = filled; h < Math.max(t.min_workers, t.target_workers); h++)
      out.push({ key: `${t.id}-${h}`, templateId: t.id, name: t.name, date, weekday: t.weekday, start, end, roleId: t.role_id || null, required: h < t.min_workers })
  }
  return out
}
