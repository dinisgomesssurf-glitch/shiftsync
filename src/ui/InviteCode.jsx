import { Button } from './kit'
import { useToast } from './Toast'
import { t } from '../i18n'

export default function InviteCode({ code }) {
  const toast = useToast()
  const copy = async text => { try { await navigator.clipboard.writeText(text); toast(t('invite.copied')) } catch { toast(t('invite.copyByHand', { text })) } }
  const message = t('invite.message', { url: window.location.origin, code })
  return (
    <div className="stack">
      <div className="code-box" aria-label={t('invite.codeLabel', { code: code.split('').join(' ') })}>{code}</div>
      <div className="row-wrap">
        <Button icon="copy" onClick={() => copy(code)}>{t('invite.copyCode')}</Button>
        <Button icon="send" onClick={() => copy(message)}>{t('invite.copyMessage')}</Button>
      </div>
    </div>
  )
}
