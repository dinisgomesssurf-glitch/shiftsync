import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, useApp, useAct, useOrgData } from '../data/hooks'
import { RULE_PACKS } from '../lib/engineAdapter'
import { openDays, suggestShifts, suggestWeekend, templateRows, weekendHoursDiffer } from '../lib/setup'
import { Button, IconButton, Select, Spinner, Switch } from '../ui/kit'
import HoursEditor from '../ui/HoursEditor'
import InviteTeam from '../ui/InviteTeam'
import { Brand } from '../app/Shell'
import { t } from '../i18n'

const CURRENCY = { PT: 'EUR', ES: 'EUR', FR: 'EUR', DE: 'EUR', 'CA-QC': 'CAD', 'CA-ON': 'CAD', 'CA-BC': 'CAD' }

export default function Setup() {
  const { org } = useApp()
  const navigate = useNavigate()
  const act = useAct()
  const q = useOrgData(org.id)
  const [step, setStep] = useState(0)
  const [place, setPlace] = useState(null)
  const [hours, setHours] = useState(null)
  const [shifts, setShifts] = useState(null)
  const [weekend, setWeekend] = useState(undefined) // undefined = not decided yet, null = same as weekdays
  const [busy, setBusy] = useState(false)
  if (q.isLoading || !q.data) return <Spinner />

  const jurisdiction = place ?? q.data.org.jurisdiction ?? 'PT'
  const h = hours ?? q.data.hours
  const names = { day: t('setup.dayShift'), opening: t('setup.opening'), closing: t('setup.closing') }
  const days = openDays(h)
  const list = shifts ?? suggestShifts(h[[...days.week, ...days.weekend][0]], names)
  const canDiffer = days.week.length > 0 && days.weekend.length > 0
  const weekendList = !canDiffer ? null : weekend === undefined ? (weekendHoursDiffer(h) ? suggestWeekend(h, list, names) : null) : weekend

  async function next() {
    setBusy(true)
    let ok = true
    if (step === 0) {
      ok = await act(async () => {
        await api.updateOrg(org.id, { jurisdiction, currency: CURRENCY[jurisdiction] || 'EUR' })
        await api.saveHours(org.id, h.map(x => ({ open_time: x.open_time, close_time: x.close_time })))
      }, { refresh: ['org'] })
    }
    if (step === 1) {
      const rows = templateRows(h, list, weekendList)
      if (rows.length && !q.data.templates.length) ok = await act(() => api.addTemplates(org.id, rows), { refresh: ['org'] })
    }
    setBusy(false)
    if (!ok) return
    if (step === 2) navigate('/schedule')
    else setStep(step + 1)
  }

  return (
    <div className="wizard">
      <div className="spread"><Brand /><Button variant="quiet" size="sm" onClick={() => navigate('/schedule')}>{t('setup.finishLater')}</Button></div>
      <div className="progress" role="img" aria-label={t('setup.step', { n: step + 1 })}>{[0, 1, 2].map(i => <i key={i} className={i <= step ? 'on' : ''} />)}</div>

      {step === 0 && (
        <div className="stack-lg">
          <div><h1>{t('setup.whereTitle')}</h1><p className="muted" style={{ marginTop: 6 }}>{t('setup.whereLead')}</p></div>
          <div className="card stack">
            <Select label={t('setup.location')} value={jurisdiction} onChange={e => setPlace(e.target.value)}>
              {Object.values(RULE_PACKS).map(p => <option key={p.jurisdiction} value={p.jurisdiction}>{t(`place.${p.jurisdiction}`)}</option>)}
            </Select>
            <div><div className="label" style={{ marginBottom: 4 }}>{t('setup.openingHours')}</div><HoursEditor hours={h} onChange={setHours} /></div>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="stack-lg">
          <div><h1>{t('setup.shiftsTitle')}</h1><p className="muted" style={{ marginTop: 6 }}>{t('setup.shiftsLead')}</p></div>
          {q.data.templates.length > 0 ? (
            <div className="note">{t('setup.haveShifts', { count: q.data.templates.length })}</div>
          ) : (
            <>
              <div className="card stack">
                {weekendList && <h2>{t('days.weekdays')}</h2>}
                <ShiftRows id="w" list={list} onChange={setShifts} />
              </div>
              {canDiffer && (
                <div className="card stack">
                  <Switch checked={!!weekendList} onChange={on => setWeekend(on ? suggestWeekend(h, list, names) : null)}>
                    <b>{t('setup.weekends')}</b> <span className="muted small">{t('setup.weekendsHint')}</span>
                  </Switch>
                  {weekendList && <ShiftRows id="e" list={weekendList} onChange={setWeekend} />}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {step === 2 && (
        <div className="stack-lg">
          <div><h1>{t('setup.inviteTitle')}</h1><p className="muted" style={{ marginTop: 6 }}>{t('setup.inviteLead')}</p></div>
          <div className="card"><InviteTeam org={q.data.org} /></div>
          <div className="note">{t('setup.inviteNote')}</div>
        </div>
      )}

      <div className="spread" style={{ marginTop: 28 }}>
        {step > 0 ? <Button onClick={() => setStep(step - 1)}>{t('common.back')}</Button> : <span />}
        <Button variant="primary" size="lg" onClick={next} disabled={busy}>{step === 2 ? t('setup.goSchedule') : t('common.continue')}</Button>
      </div>
    </div>
  )
}

/** One line per shift: name, times and how many people. */
function ShiftRows({ id, list, onChange }) {
  const set = (i, patch) => onChange(list.map((s, j) => (j === i ? { ...s, ...patch } : s)))
  return (
    <>
      {list.map((s, i) => (
        <div key={i} className="setup-shift">
          <div className="field name"><label htmlFor={`${id}n${i}`}>{t('common.name')}</label><input id={`${id}n${i}`} className="input" value={s.name} maxLength={60} onChange={e => set(i, { name: e.target.value })} /></div>
          <div className="field"><label htmlFor={`${id}s${i}`}>{t('common.from')}</label><input id={`${id}s${i}`} className="input" type="time" step="900" value={s.start} onChange={e => set(i, { start: e.target.value })} /></div>
          <div className="field"><label htmlFor={`${id}e${i}`}>{t('common.to')}</label><input id={`${id}e${i}`} className="input" type="time" step="900" value={s.end} onChange={e => set(i, { end: e.target.value })} /></div>
          <div className="field people"><label htmlFor={`${id}p${i}`}>{t('setup.people')}</label><input id={`${id}p${i}`} className="input" type="number" min="1" max="30" value={s.people} onChange={e => set(i, { people: e.target.value })} /></div>
          <IconButton icon="trash" label={t('setup.removeShift', { name: s.name })} onClick={() => onChange(list.filter((_, j) => j !== i))} />
        </div>
      ))}
      <div><Button icon="plus" size="sm" onClick={() => onChange([...list, { name: t('setup.shift'), start: '10:00', end: '16:00', people: 1 }])}>{t('setup.addAnother')}</Button></div>
    </>
  )
}
