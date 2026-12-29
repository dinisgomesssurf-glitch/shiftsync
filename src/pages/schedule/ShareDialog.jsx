import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { addDaysISO, fmtDayLong, fmtWeekRange, shortTime, nowLocal } from '../../lib/dates'
import { rotaSheet, sheetColors, sheetFont, sheetToPng } from '../../lib/rotaSheet'
import { t } from '../../i18n'
import { Button, Dialog, Spinner, Switch } from '../../ui/kit'
import { useToast } from '../../ui/Toast'

let pen
const measure = (text, size, weight) => {
  pen ||= document.createElement('canvas').getContext('2d')
  pen.font = sheetFont(size, weight)
  return pen.measureText(text).width
}
/** The image and the text widths need the real fonts, not the fallback ones. */
const fontsReady = () => Promise.all([sheetFont(20, 500), sheetFont(20, 700), sheetFont(36, 700, true)].map(f => document.fonts.load(f))).catch(() => {})

/** Print the week, save it as an image, or send it to a group chat. */
export default function ShareDialog({ data, weekStart, shifts, open, published, onClose }) {
  const toast = useToast()
  const [ready, setReady] = useState(false)
  const [withOpen, setWithOpen] = useState(true)
  const [busy, setBusy] = useState(false)
  useEffect(() => { let on = true; fontsReady().then(() => on && setReady(true)); return () => { on = false } }, [])

  const sheet = useMemo(() => {
    if (!ready) return null
    const now = nowLocal()
    return rotaSheet({
      business: data.org.name, weekStart, draft: !published, printed: t('sheet.asOf', { date: fmtDayLong(now.date), time: shortTime(now.time) }),
      range: `${fmtWeekRange(weekStart)} ${addDaysISO(weekStart, 6).slice(0, 4)}`,
      members: data.members, templates: data.templates, roles: data.roles, shifts, open: withOpen ? open : [],
      measure, colors: sheetColors(),
    })
  }, [ready, withOpen, data, weekStart, shifts, open, published])

  const canShare = useMemo(() => {
    try { return !!navigator.canShare?.({ files: [new File(['x'], 'x.png', { type: 'image/png' })] }) } catch { return false }
  }, [])

  async function withImage(then) {
    setBusy(true)
    try { await then(await sheetToPng(sheet, `${t('sheet.file')}-${weekStart}.png`)) }
    catch (e) { if (e.name !== 'AbortError') toast(t('sheet.failed'), 'error') } // AbortError: they closed the share menu
    setBusy(false)
  }
  const share = () => withImage(file => navigator.share({ files: [file], title: `${data.org.name}, ${fmtWeekRange(weekStart)}` }))
  const save = () => withImage(file => {
    const url = URL.createObjectURL(file)
    const a = Object.assign(document.createElement('a'), { href: url, download: file.name })
    document.body.append(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
    toast(t('sheet.saved'))
  })

  return (
    <Dialog title={t('sheet.title')} subtitle={published ? undefined : t('sheet.draftNote')} onClose={onClose} width={720}
      footer={<>
        <Button icon="print" onClick={() => window.print()} disabled={!sheet}>{t('sheet.print')}</Button>
        <Button icon="download" variant={canShare ? undefined : 'primary'} onClick={save} disabled={!sheet || busy}>{t('sheet.save')}</Button>
        {canShare && <Button icon="send" variant="primary" onClick={share} disabled={!sheet || busy}>{t('sheet.share')}</Button>}
      </>}>
      <div className="stack">
        {sheet ? <div className="sheet-preview"><SheetSvg sheet={sheet} label={t('sheet.preview')} /></div> : <Spinner />}
        {open.length > 0 && <Switch checked={withOpen} onChange={setWithOpen}>{t('sheet.withOpen')}</Switch>}
      </div>
      {sheet && <PrintPage sheet={sheet} />}
    </Dialog>
  )
}

/** What the printer gets: only the sheet, on one page, turned whichever way fits best. */
function PrintPage({ sheet }) {
  useEffect(() => {
    document.body.classList.add('printing-sheet')
    return () => document.body.classList.remove('printing-sheet')
  }, [])
  return createPortal(
    <div className="print-sheet" aria-hidden="true">
      <style>{`@page { size: ${sheet.height > sheet.width * 0.85 ? 'portrait' : 'landscape'}; margin: 9mm; }`}</style>
      <SheetSvg sheet={sheet} />
    </div>, document.body)
}

function SheetSvg({ sheet, label }) {
  return (
    <svg viewBox={`0 0 ${sheet.width} ${sheet.height}`} preserveAspectRatio="xMidYMin meet" role={label ? 'img' : undefined} aria-label={label}>
      {sheet.items.map((i, n) => {
        if (i.type === 'text') return <text key={n} x={i.x} y={i.y} fill={i.fill} textAnchor={i.anchor} style={{ font: sheetFont(i.size, i.weight, i.display) }}>{i.text}</text>
        const inset = i.stroke ? 1 : 0
        return <rect key={n} x={i.x + inset} y={i.y + inset} width={i.w - inset * 2} height={i.h - inset * 2} rx={i.r} fill={i.fill} stroke={i.stroke} strokeWidth={i.stroke ? 2 : undefined} />
      })}
    </svg>
  )
}
