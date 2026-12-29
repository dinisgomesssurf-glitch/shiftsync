import { lazy, Suspense, useCallback, useMemo, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { api, AppContext, useOrgs, useSession } from '../data/hooks'
import { codeFromPath, forgetInvite, rememberedInvite } from '../lib/invite'
import { t } from '../i18n'
import { LoadError } from '../ui/kit'
import Shell from './Shell'
import Login from '../pages/Login'
import NewPassword from '../pages/NewPassword'
import Join from '../pages/Join'
import Welcome from '../pages/Welcome'
import Setup from '../pages/Setup'
import Schedule from '../pages/Schedule'
import Team from '../pages/Team'
import Settings from '../pages/Settings'
import MyShifts from '../pages/MyShifts'
import MyAvailability from '../pages/MyAvailability'
import TimeOff from '../pages/TimeOff'
import Account from '../pages/Account'

const Legal = lazy(() => import('../pages/Legal')) // long texts, loaded only when opened

const remember = { get: () => { try { return localStorage.getItem('shiftsync.org') } catch { return null } }, set: v => { try { localStorage.setItem('shiftsync.org', v) } catch { /* private mode */ } } }

const Loading = ({ children }) => <div className="center-screen"><div className="stack center"><div className="spinner" />{children}</div></div>

export default function App() {
  const page = useLocation().pathname.replace(/\/$/, '')
  // The legal pages open for everyone, signed in or not.
  if (page === '/privacy' || page === '/terms') return <Suspense fallback={<Loading />}><Legal page={page.slice(1)} /></Suspense>
  return <Session />
}

function Session() {
  const session = useSession()
  const invite = codeFromPath(useLocation().pathname)
  if (session.status === 'loading') return <Loading />
  if (session.status === 'waking') return <Loading><p className="muted" role="status">{t('session.waking')}</p></Loading>
  if (session.status === 'error') return <div className="center-screen"><LoadError retry={session.reload} /></div>
  if (session.status === 'out') return <Login key={invite} invite={invite} />
  if (session.newPassword) return <NewPassword email={session.profile.email} onDone={session.passwordDone} />
  return <SignedIn profile={session.profile} reloadProfile={session.reload} />
}

/**
 * An invite link still to be used: from the address, or from signing up through
 * one (remembered in this browser, or on the account when they confirmed their
 * email on another device). auto = they already agreed by signing up or in.
 */
function useInvite(profile, orgs) {
  const { pathname } = useLocation()
  const inPath = codeFromPath(pathname)
  const [saved, setSaved] = useState(() => rememberedInvite())
  const [onAccount, setOnAccount] = useState(profile.inviteCode)
  const [using, setUsing] = useState(null) // the code being used now: keeps Join on screen while the team list refreshes
  const [used, setUsed] = useState(null)
  const [landing, setLanding] = useState(null) // where to go once it's used; cleared on arrival
  if (landing && pathname === landing) setLanding(null)
  const agreed = [saved, orgs?.length === 0 ? onAccount : null].filter(Boolean)
  const code = using || (inPath !== used && inPath) || agreed[0] || null
  const done = useCallback((c, to) => {
    forgetInvite(); setSaved(null); setUsing(null); setUsed(c); setLanding(to || null)
    if (onAccount) { setOnAccount(null); api.clearInviteCode() }
  }, [onAccount])
  return { code, auto: agreed.includes(code), start: setUsing, done, landing }
}

function SignedIn({ profile, reloadProfile }) {
  const orgsQ = useOrgs(profile.id)
  const [orgId, setOrgIdState] = useState(remember.get)
  const orgs = orgsQ.data
  const invite = useInvite(profile, orgs)
  const org = orgs?.find(o => o.id === orgId) || orgs?.[0] || null
  const ctx = useMemo(() => ({
    profile, reloadProfile, orgs: orgs || [], org, isManager: org?.role === 'admin',
    setOrgId: id => { remember.set(id); setOrgIdState(id) },
  }), [profile, reloadProfile, orgs, org])

  if (orgsQ.isLoading) return <div className="center-screen"><div className="spinner" /></div>
  if (orgsQ.error) return <div className="center-screen"><LoadError error={orgsQ.error} retry={orgsQ.refetch} /></div>

  if (invite.code) return <AppContext.Provider value={ctx}><Join key={invite.code} code={invite.code} auto={invite.auto} onStart={invite.start} onDone={invite.done} /></AppContext.Provider>

  const home = invite.landing || (ctx.isManager ? '/schedule' : '/shifts')
  const manager = el => (ctx.isManager ? el : <Navigate to="/shifts" replace />)
  return (
    <AppContext.Provider value={ctx}>
      {!org ? (
        <Routes><Route path="/account" element={<Account alone />} /><Route path="*" element={<Welcome first />} /></Routes>
      ) : (
        <Routes>
          <Route path="/welcome" element={<Welcome />} />
          <Route path="/setup" element={manager(<Setup />)} />
          <Route element={<Shell />}>
            <Route path="/schedule/:week?" element={manager(<Schedule />)} />
            <Route path="/team" element={manager(<Team />)} />
            <Route path="/settings" element={manager(<Settings />)} />
            <Route path="/shifts/:week?" element={<MyShifts />} />
            <Route path="/availability" element={<MyAvailability />} />
            <Route path="/time-off" element={<TimeOff />} />
            <Route path="/account" element={<Account />} />
            <Route path="*" element={<Navigate to={home} replace />} />
          </Route>
        </Routes>
      )}
    </AppContext.Provider>
  )
}

