import { useCallback, useState } from 'react'
import { createPortal } from 'react-dom'
import { api, IS_DEMO, useAct } from '../data/hooks'
import { inviteUrl, newJoinCode } from '../lib/invite'
import { Button, Confirm } from './kit'
import QrCode from './QrCode'
import { useToast } from './Toast'
import { t } from '../i18n'

/** Everything a manager needs to get their team in: a link to send, a QR code to scan or print. */
export default function InviteTeam({ org, canReset }) {
  const toast = useToast()
  const act = useAct()
  const [asking, setAsking] = useState(false)
  const [poster, setPoster] = useState(false)
  const url = inviteUrl(org.join_code, { demo: IS_DEMO })
  const shown = url.replace(/^https?:\/\//, '')
  const canShare = typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches

  const copy = async () => { try { await navigator.clipboard.writeText(url); toast(t('invite.copied')) } catch { toast(t('invite.copyByHand', { text: url })) } }
  const share = async () => {
    try { await navigator.share({ text: t('invite.message', { name: org.name }), url }) }
    catch (e) { if (e.name !== 'AbortError') copy() }
  }
  // The poster exists only while printing. Some phones never say they're done, so the next tap ends it too.
  const print = useCallback(() => {
    const events = ['afterprint', 'pointerdown']
    const done = () => { events.forEach(e => window.removeEventListener(e, done)); setPoster(false) }
    events.forEach(e => window.addEventListener(e, done))
    window.print()
  }, [])

  return (
    <div className="invite">
      <div className="stack">
        <div className="invite-link">{shown}</div>
        <div className="row-wrap">
          {canShare && <Button variant="primary" icon="send" onClick={share}>{t('invite.share')}</Button>}
          <Button variant={canShare ? undefined : 'primary'} icon="link" onClick={copy}>{t('invite.copyLink')}</Button>
          <Button icon="print" onClick={() => setPoster(true)}>{t('invite.print')}</Button>
        </div>
        <p className="small muted">{t('invite.code', { code: <b className="num">{org.join_code}</b> })}</p>
        {canReset && <button type="button" className="btn btn-quiet btn-sm invite-reset" onClick={() => setAsking(true)}>{t('invite.reset')}</button>}
      </div>
      <figure className="invite-qr"><QrCode text={url} label={t('invite.qrLabel')} /><figcaption className="small muted">{t('invite.qrHint')}</figcaption></figure>

      {asking && (
        <Confirm title={t('invite.resetTitle')} confirmLabel={t('invite.reset')} onClose={() => setAsking(false)}
          onConfirm={() => act(() => api.updateOrg(org.id, { join_code: newJoinCode() }), { done: t('invite.resetDone'), refresh: ['org', 'orgs'] })}>
          {t('invite.resetBody')}
        </Confirm>
      )}
      {poster && createPortal(
        <div className="poster">
          <h1>{org.name}</h1>
          <p>{t('invite.posterLead')}</p>
          <QrCode text={url} label={t('invite.qrLabel')} onReady={print} />
          <p className="poster-link">{shown}</p>
          <p className="poster-foot">ShiftSync</p>
        </div>, document.body)}
    </div>
  )
}
