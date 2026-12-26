import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { api, useApp, useOrgData, useSwaps } from '../../data/hooks'
import { fmtDayLong, timeRange } from '../../lib/dates'
import { hasStarted, offerFor } from '../../lib/swaps'
import { Button, Dialog, Input } from '../../ui/kit'
import { t } from '../../i18n'
import { useSwapStep } from './useSwapStep'

/** Sits on one of your own shifts: offer it to the team, or see how the offer is going. */
export default function ShiftOffer({ shift }) {
  const { org, profile } = useApp()
  const swapsQ = useSwaps(org.id, profile.id)
  const members = useOrgData(org.id).data?.members
  const [asking, setAsking] = useState(false)
  if (!swapsQ.data || shift.kind === 'trial' || hasStarted(shift)) return null

  const offer = offerFor(swapsQ.data, shift)
  if (offer) {
    const taker = members?.find(m => m.id === offer.to_user)?.name.split(' ')[0]
    return <Link to="/swaps" className="chip-action on">{offer.status === 'taken' ? t('swaps.chipTaken', { name: taker || t('common.someone') }) : t('swaps.chipOffered')}</Link>
  }
  return (
    <>
      <button type="button" className="chip-action" onClick={() => setAsking(true)}
        aria-label={t('swaps.offerLabel', { date: fmtDayLong(shift.date), time: timeRange(shift.start_time, shift.end_time) })}>{t('swaps.offer')}</button>
      {/* On the page body: inside the shift chip the dialog would take the chip's colours and sit under the tab bar. */}
      {asking && createPortal(<OfferDialog shift={shift} onClose={() => setAsking(false)} />, document.body)}
    </>
  )
}

function OfferDialog({ shift, onClose }) {
  const step = useSwapStep()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  async function send() {
    setBusy(true)
    const ok = await step(() => api.offerShift(shift.id, note.trim()), sent => (sent ? t('swaps.offeredEmailed', { count: sent }) : t('swaps.offered')))
    setBusy(false)
    if (ok) onClose()
  }
  return (
    <Dialog title={t('swaps.offerTitle')} subtitle={`${fmtDayLong(shift.date)}, ${timeRange(shift.start_time, shift.end_time)}`} onClose={onClose}
      footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" icon="swap" onClick={send} disabled={busy}>{t('swaps.offerButton')}</Button></>}>
      <div className="stack">
        <p>{t('swaps.offerBody')}</p>
        <Input label={t('swaps.note')} value={note} maxLength={200} onChange={e => setNote(e.target.value)}
          placeholder={t('swaps.notePlaceholder')} hint={t('swaps.noteHint')} />
      </div>
    </Dialog>
  )
}
