import { useState } from 'react'
import { api, useAct, useApp } from '../../data/hooks'
import { isOwner, ownerId } from '../../lib/owner'
import { t } from '../../i18n'
import { Button, Confirm, More, Switch } from '../../ui/kit'

/** In a person's window: whether they're a manager, and handing the business over to them. */
export default function AccessSection({ data, person }) {
  const { profile } = useApp()
  const act = useAct()
  const [confirm, setConfirm] = useState(false)
  const { org, members } = data
  const name = person.name.split(' ')[0]
  const me = person.id === profile.id
  if (person.id === ownerId(org, members)) return <p className="small muted">{me ? t('person.youOwn') : t('person.isOwner', { name })}</p>

  const refresh = ['org', 'orgs']
  return (
    <More title={t('person.access')} hint={person.role === 'admin' ? t('role.manager') : t('role.member')}>
      <Switch checked={person.role === 'admin'}
        onChange={on => act(() => api.setManager(org.id, person.id, on), { done: on ? t('person.nowManager', { name }) : t('person.nowStaff', { name }), refresh })}>
        {t('person.managerSwitch')}
      </Switch>
      {!me && isOwner(org, members, profile.id) && <div><Button size="sm" onClick={() => setConfirm(true)}>{t('person.handOver', { name })}</Button></div>}
      {confirm && <Confirm title={t('person.handOverTitle', { name })} confirmLabel={t('person.handOver', { name })} onClose={() => setConfirm(false)}
        onConfirm={() => act(() => api.handOver(org.id, person.id), { done: t('person.handedOver', { name }), refresh })}>{t('person.handOverBody', { name })}</Confirm>}
    </More>
  )
}
