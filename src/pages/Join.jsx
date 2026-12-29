import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, useApp } from '../data/hooks'
import { codeFrom } from '../lib/invite'
import { Button, Input, Spinner } from '../ui/kit'
import { Brand } from '../app/Shell'
import { useToast } from '../ui/Toast'
import LanguageSwitch from '../ui/LanguageSwitch'
import { t } from '../i18n'

/** What went wrong with a join code, in words. */
export const joinError = e => (/not found|invalid/i.test(e.message) ? t('welcome.badCode') : /too_many_attempts/.test(e.message) ? t('welcome.tooManyCodes') : e.message)

// Where an invite link lands once you're signed in.
// auto = they created an account or signed in through the link, so they've
// already said yes: join straight away. Otherwise ask with one button.
// onDone(code, where) also takes them to `where`, or to their usual first screen.
export default function Join({ code: invited, auto, onStart, onDone }) {
  const { orgs, setOrgId } = useApp()
  const toast = useToast()
  const qc = useQueryClient()
  const [code, setCode] = useState(invited)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(auto)
  const member = orgs.find(o => o.join_code?.toUpperCase() === invited)
  const started = useRef(false)

  const join = useCallback(value => {
    onStart(invited)
    return api.joinOrg(value).then(async id => {
      await qc.invalidateQueries({ queryKey: ['orgs'] })
      setOrgId(id)
      onDone(invited, '/availability')
      toast(t('join.done'))
    }).catch(e => { setErr(joinError(e)); setBusy(false) })
  }, [invited, onDone, onStart, qc, setOrgId, toast])

  useEffect(() => {
    if (started.current) return
    if (member) { started.current = true; setOrgId(member.id); onDone(invited) }
    else if (auto) { started.current = true; join(invited) }
  }, [auto, invited, join, member, onDone, setOrgId])

  function submit(e) {
    e.preventDefault()
    const c = codeFrom(code)
    if (!c) return setErr(t('welcome.needCode'))
    setErr(''); setBusy(true)
    started.current = true // once they're in, `member` turns true: join() already takes them on
    join(c)
  }

  if (member || busy) return <div className="center-screen"><Spinner /></div>
  return (
    <div className="wizard">
      <div className="spread"><Brand /><LanguageSwitch /></div>
      <form className="card stack" style={{ marginTop: 40 }} onSubmit={submit}>
        <div><h1>{t('join.title')}</h1><p className="muted" style={{ marginTop: 6 }}>{t('join.lead')}</p></div>
        {err && <Input label={t('welcome.joinCode')} value={code} onChange={e => setCode(e.target.value.toUpperCase())} className="code-input" />}
        {err && <div className="note note-bad" role="alert">{err}</div>}
        <Button type="submit" variant="primary" size="lg" block>{t('join.button')}</Button>
        <Button variant="quiet" block onClick={() => onDone(invited)}>{t('join.notNow')}</Button>
      </form>
    </div>
  )
}
