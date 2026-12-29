import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, IS_DEMO, useApp } from '../../data/hooks'
import { fmtList, getLocale, t } from '../../i18n'
import { Button } from '../../ui/kit'
import { useToast } from '../../ui/Toast'

/**
 * "Remind them": emails everyone still missing. If the emails can't go out, the
 * button turns into a message to copy into the team's group chat instead.
 */
export function RemindButton({ weekStart, size = 'sm' }) {
  const { org } = useApp()
  const toast = useToast()
  const [state, setState] = useState('idle') // 'idle' | 'busy' | 'sent' | 'failed'
  async function send() {
    setState('busy')
    const res = await api.remindAvailability(org.id, weekStart, getLocale())
    if (res?.sent > 0) { setState('sent'); toast(t('missing.reminded', { count: res.sent })) }
    else { setState('failed'); toast(t('missing.notSent'), 'error') }
  }
  async function copy() {
    const text = t('missing.message', { name: org.name, url: `${window.location.origin}${IS_DEMO ? '/demo' : ''}/availability` })
    try { await navigator.clipboard.writeText(text); toast(t('missing.copied')) } catch { toast(t('invite.copyByHand', { text })) }
  }
  if (state === 'failed') return <Button size={size} icon="copy" onClick={copy}>{t('missing.copyMessage')}</Button>
  return <Button size={size} icon={state === 'sent' ? 'check' : 'send'} disabled={state !== 'idle'} onClick={send}>{state === 'sent' ? t('missing.remindedButton') : t('missing.remind')}</Button>
}

/** Who hasn't said when they can work, what that means for the week, and what to do about it. people: team members. */
export default function MissingAvailability({ people, assumed, weekStart }) {
  const { profile } = useApp()
  const navigate = useNavigate()
  if (!people.length) return null
  const me = people.some(p => p.id === profile.id)
  const others = people.filter(p => p.id !== profile.id)
  const names = others.slice(0, 5).map(p => p.name)
  if (others.length > 5) names.push(t('missing.more', { count: others.length - 5 }))
  return (
    <div className="note note-warn missing">
      <div className="grow">
        <b>{others.length ? t('missing.title', { count: others.length }) : t('missing.titleYou')}</b>
        {others.length > 0 && <div>{fmtList(names)}</div>}
        <div className="small">{assumed ? t('missing.assumed') : t('missing.leftOut')}</div>
      </div>
      <div className="row-wrap">
        {others.length > 0 && <RemindButton weekStart={weekStart} />}
        {me && <Button size="sm" onClick={() => navigate('/availability')}>{t('missing.setMine')}</Button>}
      </div>
    </div>
  )
}
