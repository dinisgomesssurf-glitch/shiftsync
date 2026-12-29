import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { api, IS_DEMO, useApp, useOrgData, useSwaps } from '../data/hooks'
import { todayISO } from '../lib/dates'
import { countNew, groupSwaps } from '../lib/swaps'
import { Avatar, Menu, Segmented } from '../ui/kit'
import Icon from '../ui/Icon'
import { languageMenuItem } from '../ui/LanguageSwitch'
import { LOCALES, t, useI18n } from '../i18n'

export function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark" aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 18 18"><rect x="1" y="2" width="9" height="3.6" rx="1.8" fill="#2A1F33"/><rect x="5" y="7.2" width="12" height="3.6" rx="1.8" fill="#FFFBF6"/><rect x="1" y="12.4" width="8" height="3.6" rx="1.8" fill="#2A1F33"/></svg>
      </span>
      ShiftSync
    </div>
  )
}

export default function Shell() {
  const { profile, orgs, org, isManager, setOrgId } = useApp()
  const navigate = useNavigate()
  const { locale, setLocale } = useI18n()
  const orgQ = useOrgData(org.id)
  // Managers see how many time-off requests wait for an answer.
  const waiting = isManager ? (orgQ.data?.timeOff || []).filter(r => r.status === 'pending' && r.end_date >= todayISO()).length : 0
  // Swaps: managers see how many need an answer, staff how many are new to them.
  const swaps = groupSwaps(useSwaps(org.id, profile.id).data, profile.id, isManager)
  const swapCount = isManager ? swaps.waiting.length : countNew(profile.id, swaps.offers)
  const links = isManager
    ? [['/schedule', 'calendar', t('nav.schedule')], ['/team', 'team', t('nav.team')], ['/swaps', 'swap', t('nav.swaps'), swapCount], ['/time-off', 'away', t('nav.timeOff'), waiting], ['/settings', 'settings', t('nav.settings')]]
    : [['/shifts', 'shifts', t('nav.myShifts')], ['/swaps', 'swap', t('nav.swaps'), swapCount], ['/availability', 'clock', t('nav.availability')], ['/time-off', 'away', t('nav.timeOff')]]
  const badge = n => (n ? <span className="nav-badge" aria-label={t('nav.waiting', { count: n })}>{n}</span> : null)

  const orgItems = [
    { heading: t('shell.yourBusinesses') },
    ...orgs.map(o => ({ label: o.name + (o.id === org.id ? '  ✓' : ''), onClick: () => { setOrgId(o.id); navigate('/') } })),
    'divider',
    { label: t('shell.addBusiness'), icon: 'plus', onClick: () => navigate('/welcome') },
  ]
  const userItems = [
    isManager && { label: t('nav.myShifts'), icon: 'shifts', onClick: () => navigate('/shifts') },
    isManager && { label: t('nav.myAvailability'), icon: 'clock', onClick: () => navigate('/availability') },
    isManager && 'divider',
    languageMenuItem(locale, setLocale),
    'divider',
    { label: t('shell.signOut'), onClick: () => api.signOut() },
  ]
  const orgButton = p => <button type="button" className="org-btn" {...p}><span className="name">{org.name}</span><Icon name="down" size={16} /></button>

  return (
    <div className="shell">
      {IS_DEMO && <DemoBar />}
      <aside className="side">
        <Brand />
        <Menu align="left" items={orgItems} trigger={orgButton} />
        <nav className="nav" aria-label={t('nav.main')}>
          {links.map(([to, icon, label, n]) => <NavLink key={to} to={to}><Icon name={icon} />{label}{badge(n)}</NavLink>)}
        </nav>
        <div className="side-foot">
          <Menu align="left" up items={userItems} trigger={p => (
            <button type="button" className="user-btn" {...p}>
              <Avatar name={profile.name} id={profile.id} />
              <span className="grow"><b style={{ display: 'block', fontSize: 14 }}>{profile.name}</b><span className="small muted">{isManager ? t('role.manager') : t('role.member')}</span></span>
            </button>
          )} />
        </div>
      </aside>

      <div style={{ minWidth: 0 }}>
        <header className="mobile-top">
          <Menu align="left" items={orgItems} trigger={orgButton} />
          <Menu items={userItems} trigger={p => <button type="button" className="icon-btn" aria-label={t('shell.account')} {...p}><Avatar name={profile.name} id={profile.id} /></button>} />
        </header>
        <main className="main"><Outlet /></main>
      </div>

      <nav className="tabbar" aria-label={t('nav.main')}>
        {links.map(([to, icon, label, n]) => <NavLink key={to} to={to}><span className="tab-icon"><Icon name={icon} size={22} />{badge(n)}</span>{label}</NavLink>)}
      </nav>
    </div>
  )
}

function DemoBar() {
  const { isManager } = useApp()
  const navigate = useNavigate()
  const { locale, setLocale } = useI18n()
  const other = LOCALES.find(l => l.code !== locale)
  return (
    <div className="demo-bar">
      <span className="demo-long">{t('demo.bar')}</span><span className="demo-short">{t('demo.short')}</span>
      <Segmented label={t('demo.viewAs')} value={isManager ? 'm' : 's'} options={[['m', t('demo.manager')], ['s', t('demo.staff')]]}
        onChange={v => { api.demoSwitchUser(v === 'm' ? 'maya' : 'zoe'); navigate('/') }} />
      <button type="button" className="demo-lang" lang={other.code} aria-label={other.label} onClick={() => setLocale(other.code)}>
        <span className="demo-long">{other.label}</span><span className="demo-short">{other.code.slice(0, 2).toUpperCase()}</span>
      </button>
    </div>
  )
}
