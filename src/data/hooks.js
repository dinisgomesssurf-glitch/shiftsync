// React hooks over the API: loading, caching and refreshing in one place.
import { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabaseApi } from './supabaseApi'
import { demoApi } from './demoApi'
import { useToast } from '../ui/Toast'
import { t } from '../i18n'

export const IS_DEMO = typeof window !== 'undefined' && /^\/demo(\/|$)/.test(window.location.pathname)
export const api = IS_DEMO ? demoApi : supabaseApi

const RESETTING = 'shiftsync.resetting' // survives a reload halfway through choosing a new password
const resetting = {
  get: () => { try { return sessionStorage.getItem(RESETTING) === '1' } catch { return false } },
  set: on => { try { if (on) sessionStorage.setItem(RESETTING, '1'); else sessionStorage.removeItem(RESETTING) } catch { /* private mode */ } },
}

/**
 * Who is signed in. status: 'loading' | 'out' | 'in'.
 * newPassword is true after opening a "reset your password" email, until passwordDone().
 */
export function useSession() {
  const [state, setState] = useState({ status: 'loading', profile: null })
  const [newPassword, setNewPassword] = useState(() => api.emailLink().resetPassword || resetting.get())
  useEffect(() => { resetting.set(newPassword) }, [newPassword])
  const passwordDone = useCallback(() => setNewPassword(false), [])
  const load = useCallback(async user => {
    if (!user) return setState({ status: 'out', profile: null })
    try {
      const profile = await api.getProfile(user)
      if (!profile) { await api.signOut(); return setState({ status: 'out', profile: null }) }
      setState({ status: 'in', profile })
    } catch { setState({ status: 'out', profile: null }) }
  }, [])
  useEffect(() => {
    let last
    const apply = user => { if (user?.id !== last?.id || !user) { last = user; load(user) } }
    api.getSession().then(apply)
    return api.onAuthChange((user, event) => {
      if (event === 'PASSWORD_RECOVERY') setNewPassword(true)
      if (event === 'SIGNED_OUT') setNewPassword(false)
      apply(user)
    })
  }, [load])
  return { ...state, newPassword, passwordDone }
}

export const AppContext = createContext(null)
/** { profile, orgs, org (current business incl. role), isManager, setOrgId } */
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

/** Shift offers this person may see, from two weeks ago onwards. */
export function useSwaps(orgId, userId) {
  return useQuery({ queryKey: ['swaps', orgId, userId], queryFn: () => api.getSwaps(orgId), enabled: !!orgId && !!userId })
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
      // A changed or published week can make a swap possible or impossible.
      const keys = refresh.includes('week') ? [...new Set([...refresh, 'swaps'])] : refresh
      await Promise.all(keys.map(key => qc.invalidateQueries({ queryKey: [key] })))
      if (done) toast(done)
      return result ?? true
    } catch (e) {
      toast(e.message === 'stale_version' ? t('error.stale') : e.message, 'error')
      return false
    }
  }, [qc, toast])
}
