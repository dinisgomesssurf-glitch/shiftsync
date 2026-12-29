import { useState } from 'react'
import { t } from '../i18n'
import { Field } from './kit'

/** Password box with a Show button, so nobody has to type it twice to be sure. */
export default function PasswordInput({ label, hint, ...rest }) {
  const [shown, setShown] = useState(false)
  return (
    <Field label={label} hint={hint}>{id => (
      <div className="input-wrap">
        <input id={id} className="input" type={shown ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck="false" {...rest} />
        <button type="button" className="btn btn-quiet btn-sm" aria-pressed={shown} aria-label={shown ? t('login.hidePassword') : t('login.showPassword')} onClick={() => setShown(!shown)}>{shown ? t('login.hide') : t('login.show')}</button>
      </div>
    )}</Field>
  )
}
