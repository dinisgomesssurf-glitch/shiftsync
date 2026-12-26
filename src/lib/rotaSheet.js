// The printed / shared version of a week: one clean page with people down the
// side and days across the top. This file only decides where things go. It
// returns plain rectangles and texts, which are drawn twice from the same list:
// as SVG (preview and print, sharp at any size) and on a canvas (the image).
//
// It never shows hours, pay or time off: this page ends up on a wall and in
// group chats, and those are private.
import { addDaysISO, dayShort, daypart, fmtDayMonth, hhmm, timeRange } from './dates'
import { t } from '../i18n'

const W = 1480, PAD = 40, NAME_W = 214, HEAD_H = 54
const COL_W = (W - PAD * 2 - NAME_W) / 7
const GAP = 6, CELL_PAD = 7

/** The name of a shift: the usual shift with the same day and times, else its skill, else nothing. */
export function shiftLabel({ templates, roles }, s, weekStart) {
  if (s.kind === 'trial') return t('grid.trial')
  const same = (templates || []).filter(x => addDaysISO(weekStart, x.weekday) === s.date && hhmm(x.start_time) === hhmm(s.start_time) && hhmm(x.end_time) === hhmm(s.end_time))
  return (same.find(x => (x.role_id || null) === (s.role_id || null)) || same[0])?.name || roles?.find(r => r.id === s.role_id)?.name || ''
}

/**
 * measure(text, size, weight) → width in px. colors = the design tokens (see sheetColors).
 * open = empty shifts to list at the bottom ("Still to fill"), or [].
 */
export function rotaSheet({ business, weekStart, range, draft, printed, members, shifts, open = [], templates, roles, measure, colors: c }) {
  const items = []
  const rect = (x, y, w, h, fill, o = {}) => items.push({ type: 'rect', x, y, w, h, fill, r: 0, ...o })
  const fit = (text, max, size, weight) => {
    if (measure(text, size, weight) <= max) return text
    let s = text
    while (s.length > 1 && measure(s + '…', size, weight) > max) s = s.slice(0, -1)
    return s.trimEnd() + '…'
  }
  const text = (str, x, y, size, weight, fill, o = {}) => items.push({ type: 'text', text: o.max ? fit(str, o.max, size, weight) : str, x, y, size, weight, fill, anchor: o.anchor || 'start', display: !!o.display })
  const dates = [0, 1, 2, 3, 4, 5, 6].map(i => addDaysISO(weekStart, i))
  const colX = i => PAD + NAME_W + COL_W * i

  const rows = members.map(m => ({
    name: m.name,
    days: dates.map(d => shifts.filter(s => s.user_id === m.id && s.date === d).sort((a, b) => a.start_time.localeCompare(b.start_time))
      .map(s => ({ time: timeRange(s.start_time, s.end_time), label: shiftLabel({ templates, roles }, s, weekStart), part: daypart(s.start_time, s.end_time) }))),
  }))
  if (open.length) rows.push({ name: t('sheet.toFill'), open: true, days: dates.map(d => open.filter(o => o.date === d).map(o => ({ time: timeRange(o.start, o.end), label: o.name }))) })

  // Bigger teams get single-line shifts so the week still fits one page.
  const compact = rows.length > 14
  const chipH = compact ? 34 : 50
  const minRow = compact ? 46 : 64

  // ── Heading ──
  rect(0, 0, W, 0, c.surface, { page: true }) // paper; its height is filled in below
  text(business, PAD, 66, 36, 700, c.ink, { display: true, max: W - PAD * 2 - 420 })
  text(range, W - PAD, 66, 30, 700, c.ink, { display: true, anchor: 'end' })
  if (draft) text(t('sheet.draft'), PAD, 94, 18, 600, c.bad)
  let y = draft ? 114 : 96

  // ── Days ──
  const top = y
  rect(PAD, y, W - PAD * 2, HEAD_H, c.sunken, { r: 14 })
  rect(PAD, y + HEAD_H / 2, W - PAD * 2, HEAD_H / 2, c.sunken) // square bottom corners
  dates.forEach((d, i) => {
    const name = dayShort(i)
    text(name, colX(i) + 12, y + 34, 21, 700, c.ink)
    text(fmtDayMonth(d), colX(i) + 12 + measure(name, 21, 700) + 8, y + 34, 17, 500, c.ink2)
  })
  y += HEAD_H

  // ── People ──
  for (const row of rows) {
    const most = Math.max(0, ...row.days.map(d => d.length))
    const h = Math.max(minRow, most * (chipH + GAP) - GAP + CELL_PAD * 2)
    rect(PAD, y, W - PAD * 2, 1.5, c.line)
    const busy = row.days.some(d => d.length)
    text(row.name, PAD + 12, y + h / 2 + 7, 20, 650, row.open ? c.bad : busy ? c.ink : c.ink3, { max: NAME_W - 22 })
    row.days.forEach((day, i) => day.forEach((s, k) => {
      const x = colX(i) + CELL_PAD, cy = y + CELL_PAD + k * (chipH + GAP), w = COL_W - CELL_PAD * 2
      if (row.open) rect(x, cy, w, chipH, c.surface, { r: 9, stroke: c.bad })
      else rect(x, cy, w, chipH, c[s.part], { r: 9 })
      const ink = row.open ? c.ink : c[`${s.part}Ink`]
      if (compact || !s.label) text(s.time, x + 10, cy + chipH / 2 + 7, 20, 700, ink, { max: w - 16 })
      else {
        text(s.time, x + 10, cy + 22, 20, 700, ink, { max: w - 16 })
        text(s.label, x + 10, cy + 41, 15, 500, ink, { max: w - 16 })
      }
    }))
    y += h
  }
  for (let i = 0; i < 7; i++) rect(colX(i), top, 1.5, y - top, c.line)
  rect(PAD, top, W - PAD * 2, y - top, 'none', { r: 14, stroke: c.lineStrong })

  // ── Footer ──
  rect(PAD, y + 20, 22, 22, c.action, { r: 7 })
  rect(PAD + 5, y + 25.5, 8, 3, c.ink, { r: 1.5 }); rect(PAD + 8, y + 29.5, 10, 3, c.surface, { r: 1.5 }); rect(PAD + 5, y + 33.5, 7, 3, c.ink, { r: 1.5 })
  text(t('sheet.madeWith'), PAD + 32, y + 37, 16, 600, c.ink2)
  text(printed, W - PAD, y + 37, 16, 500, c.ink3, { anchor: 'end' })
  const height = Math.ceil(y + 62)
  items.find(i => i.page).h = height
  return { width: W, height, items }
}

/** Fonts the sheet uses, for the canvas and for measuring. */
export const sheetFont = (size, weight, display) => `${weight} ${size}px ${display ? "'Bricolage Grotesque', " : ''}Figtree, system-ui, sans-serif`

/** The design tokens the sheet needs, read from the page's stylesheet. */
export function sheetColors() {
  const css = getComputedStyle(document.documentElement)
  const v = name => css.getPropertyValue(name).trim()
  return {
    surface: v('--surface'), sunken: v('--sunken'), line: v('--line'), lineStrong: v('--line-strong'), ink: v('--ink'), ink2: v('--ink-2'), ink3: v('--ink-3'), action: v('--action'), bad: v('--bad'),
    morning: v('--morning'), morningInk: v('--morning-ink'), midday: v('--midday'), middayInk: v('--midday-ink'),
    evening: v('--evening'), eveningInk: v('--evening-ink'), night: v('--night'), nightInk: v('--night-ink'),
  }
}

/** Draws the sheet on a canvas and returns a PNG file. */
export async function sheetToPng(sheet, filename, scale = 2) {
  const canvas = document.createElement('canvas')
  canvas.width = sheet.width * scale
  canvas.height = sheet.height * scale
  const g = canvas.getContext('2d')
  g.scale(scale, scale)
  for (const i of sheet.items) {
    if (i.type === 'rect') {
      const inset = i.stroke ? 1 : 0
      g.beginPath()
      g.roundRect(i.x + inset, i.y + inset, i.w - inset * 2, i.h - inset * 2, i.r)
      if (i.fill !== 'none') { g.fillStyle = i.fill; g.fill() }
      if (i.stroke) { g.strokeStyle = i.stroke; g.lineWidth = 2; g.stroke() }
    } else {
      g.font = sheetFont(i.size, i.weight, i.display)
      g.fillStyle = i.fill
      g.textAlign = i.anchor
      g.fillText(i.text, i.x, i.y)
    }
  }
  const blob = await new Promise(done => canvas.toBlob(done, 'image/png'))
  if (!blob) throw new Error('no image')
  return new File([blob], filename, { type: 'image/png' })
}
