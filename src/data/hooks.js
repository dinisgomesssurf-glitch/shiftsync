// React hooks over the API: loading, caching and refreshing in one place.
import { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabaseApi } from './supabaseApi'
import { demoApi } from './demoApi'
import { useToast } from '../ui/Toast'
import { errorText } from '../lib/errors'

export const IS_DEMO = typeof window !== 'undefined' && /^\/demo(\/|$)/.test(window.location.pathname)
export const api = IS_DEMO ? demoApi : supabaseApi

const RESETTING = 'shiftsync.resetting' // survives a reload halfway through choosing a new password
const resetting = {
  get: () => { try { return sessionStorage.getItem(RESETTING) === '1' } catch { return false } },
  set: on => { try { if (on) sessionStorage.setItem(RESETTING, '1'); else sessionStorage.removeItem(RESETTING) } catch { /* private mode */ } },
}

/**
 * Who is signed in. status: 'loading' | 'waking' | 'error' | 'out' | 'in'
 * The free database sleeps when nobody uses it and needs up to a minute to wake.
 * So a slow or failed first call shows 'waking' and is tried again, never shown as "signed out".
 * newPassword is true after opening a "reset your password" email, until passwordDone().
 */
export function useSession() {
  const [state, setState] = useState({ status: 'loading', profile: null })
  const [again, setAgain] = useState(0)
  const [newPassword, setNewPassword] = useState(() => api.emailLink().resetPassword || resetting.get())
  useEffect(() => { resetting.set(newPassword) }, [newPassword])
  const passwordDone = useCallback(() => setNewPassword(false), [])
  useEffect(() => {
    let last, timer, stopped = false
    const load = async (user, tries = 0) => {
      clearTimeout(timer)
      const current = () => !stopped && user?.id === last?.id
      if (!user) return setState({ status: 'out', profile: null })
      const slow = setTimeout(() => current() && setState(s => (s.status === 'loading' ? { status: 'waking', profile: null } : s)), 4000)
      try {
        const profile = await api.getProfile(user)
        if (!current()) return
        if (!profile) { await api.signOut(); return setState({ status: 'out', profile: null }) }
        setState({ status: 'in', profile })
      } catch {
        if (!current()) return
        if (tries >= 10) return setState(s => (s.status === 'in' ? s : { status: 'error', profile: null }))
        setState(s => (s.status === 'in' && s.profile.id === user.id ? s : { status: 'waking', profile: null }))
        timer = setTimeout(() => load(user, tries + 1), 5000)
      } finally { clearTimeout(slow) }
    }
    const apply = user => { if (user?.id !== last?.id || !user) { last = user; load(user) } }
    api.getSession().then(apply)
    const off = api.onAuthChange((user, event) => {
      if (event === 'PASSWORD_RECOVERY') setNewPassword(true)
      if (event === 'SIGNED_OUT') setNewPassword(false)
      apply(user)
    })
    return () => { stopped = true; clearTimeout(timer); off() }
  }, [again])
  /** Reads the profile again: after a new name, or to try again after an error. */
  const reload = useCallback(() => {
    setState(s => (s.status === 'in' ? s : { status: 'loading', profile: null }))
    setAgain(n => n + 1)
  }, [])
  return { ...state, reload, newPassword, passwordDone }
}

export const AppContext = createContext(null)
/** { profile, reloadProfile, orgs, org (current business incl. role), isManager, setOrgId } */
export const useApp = () => useContext(AppContext)

export function useOrgs(userId) {
  return useQuery({ queryKey: ['orgs', userId], queryFn: () => api.listOrgs(userId), enabled: !!userId })
}
export function useOrgData(orgId) {
  return useQuery({ queryKey: ['org', orgId], queryFn: () => api.getOrg(orgId), enabled: !!orgId })
}
export function useWeek(orgId, weekStart) {
  return useQuery({ queryKey: ['week', orgId, weekStart], queryFn: () => api.getWeek(orgId, weekStart), enabled: !!orgId && !!weekStart })
}
/** Shifts of the whole business between two dates (managers: to spot clashes with time off). */
export function useShiftsBetween(orgId, from, to, enabled = true) {
  return useQuery({ queryKey: ['shiftsBetween', orgId, from, to], queryFn: () => api.shiftsBetween(orgId, from, to), enabled: enabled && !!orgId && !!from && !!to })
}

/**
 * Runs a change, shows what happened, refreshes what's on screen.
 * const act = useAct(); await act(() => api.addRole(...), { done: 'Role added', refresh: ['org'] })
 */
export function useAct() {
  const qc = useQueryClient()
  const toast = useToast()
  return useCallback(async (fn, { done, refresh = ['org', 'week'] } = {}) => {
    try {
      const result = await fn()
      await Promise.all(refresh.map(key => qc.invalidateQueries({ queryKey: [key] })))
      if (done) toast(done)
      return result ?? true
    } catch (e) {
      toast(errorText(e), 'error')
      return false
    }
  }, [qc, toast])
}
