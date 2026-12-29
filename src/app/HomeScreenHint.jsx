import { useState } from 'react'
import { openInstallPrompt, useInstallWay } from '../lib/install'
import { remember } from '../lib/remember'
import { t } from '../i18n'
import { Button, Dialog, IconButton } from '../ui/kit'
import Icon from '../ui/Icon'

/**
 * One line, once, on a phone: ShiftSync can live on the home screen.
 * Returns { hint, item, dialog }: the line itself, an entry for the account menu
 * so people can find it again later, and the steps when they're open.
 */
export function useHomeScreen({ off } = {}) {
  const way = useInstallWay()
  const [done, setDone] = useState(() => !!remember.get('homeHint'))
  const [steps, setSteps] = useState(false)
  if (off || !way) return { hint: null, item: null, dialog: null }

  const finish = () => { remember.set('homeHint', true); setDone(true) }
  const start = () => { finish(); if (way === 'prompt') openInstallPrompt(); else setSteps(true) }
  return {
    item: { label: t('home.menu'), icon: 'phone', onClick: start },
    hint: done ? null : (
      <div className="home-hint">
        <Icon name="phone" />
        <span className="grow">{t('home.lead')}</span>
        <Button size="sm" onClick={start}>{way === 'prompt' ? t('home.add') : t('home.how')}</Button>
        <IconButton icon="close" label={t('home.dismiss')} onClick={finish} />
      </div>
    ),
    dialog: steps ? (
      <Dialog title={t('home.title')} onClose={() => setSteps(false)} footer={<Button variant="primary" onClick={() => setSteps(false)}>{t('home.done')}</Button>}>
        <ol className="home-steps">
          <li><span className="n">1</span><span className="grow">{way === 'ios' ? t('home.ios1', { icon: <Icon key="i" name="share" size={18} /> }) : t('home.android1')}</span></li>
          <li><span className="n">2</span><span className="grow">{way === 'ios' ? t('home.ios2') : t('home.android2')}</span></li>
        </ol>
        {way === 'ios' && <p className="small muted">{t('home.iosSignIn')}</p>}
      </Dialog>
    ) : null,
  }
}
