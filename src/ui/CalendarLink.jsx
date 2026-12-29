import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, IS_DEMO, useAct } from '../data/hooks'
import { getLocale, t } from '../i18n'
import { Button, Confirm, Dialog, LoadError, Spinner } from './kit'
import Icon from './Icon'
import { useToast } from './Toast'

/** Put my shifts in my own calendar: one private link that calendar apps keep reading (see api/calendar.js). */
export default function CalendarLink({ onClose }) {
  const act = useAct()
  const toast = useToast()
  const [renewing, setRenewing] = useState(false)
  const link = useQuery({ queryKey: ['calendarLink'], queryFn: () => api.calendarLink(), enabled: !IS_DEMO, staleTime: Infinity })

  const address = link.data && `${window.location.host}/calendar/${link.data}.ics${getLocale().startsWith('fr') ? '?lang=fr' : ''}`
  const copy = async () => {
    const url = `${window.location.protocol}//${address}`
    try { await navigator.clipboard.writeText(url); toast(t('invite.copied')) } catch { toast(t('invite.copyByHand', { text: url })) }
  }
  if (renewing) return (
    <Confirm title={t('calendar.renewTitle')} confirmLabel={t('calendar.renew')} onClose={() => setRenewing(false)}
      onConfirm={() => act(() => api.calendarLink(true), { done: t('calendar.renewed'), refresh: ['calendarLink'] })}>{t('calendar.renewLead')}</Confirm>
  )
  return (
    <Dialog title={t('calendar.title')} subtitle={t('calendar.lead')} onClose={onClose} width={480}>
      {link.error ? <LoadError error={link.error} retry={link.refetch} /> : !address && !IS_DEMO ? <Spinner /> : (
        <div className="stack">
          {IS_DEMO && <div className="note">{t('calendar.demo')}</div>}
          <Choice label={t('calendar.apple')} hint={t('calendar.appleHint')} href={address && `webcal://${address}`} />
          <Choice label={t('calendar.google')} hint={t('calendar.googleHint')} href={address && `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(`webcal://${address}`)}`} newTab />
          <div className="cal-choice">
            <Button icon="copy" disabled={!address} onClick={copy}>{t('calendar.copy')}</Button>
            <span className="small muted">{t('calendar.copyHint')}</span>
          </div>
          <p className="small muted">{t('calendar.delay')}</p>
          <p className="small muted">{t('calendar.private')}</p>
          {address && <div><Button size="sm" onClick={() => setRenewing(true)}>{t('calendar.renew')}</Button></div>}
        </div>
      )}
    </Dialog>
  )
}

function Choice({ label, hint, href, newTab }) {
  return (
    <div className="cal-choice">
      {href ? <a className="btn" href={href} {...(newTab ? { target: '_blank', rel: 'noreferrer' } : {})}><Icon name="calendar" size={18} />{label}</a>
        : <Button icon="calendar" disabled>{label}</Button>}
      <span className="small muted">{hint}</span>
    </div>
  )
}
