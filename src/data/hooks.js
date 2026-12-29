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
  const qc = useQueryClient()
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
    const apply = user => {
      if (user && user.id === last?.id) return
      // Someone else on the same device: they must not see what was loaded for the person before.
      if (last) { qc.clear(); setState({ status: 'loading', profile: null }) }
      last = user
      load(user)
    }
    api.getSession().then(apply)
    return api.onAuthChange((user, event) => {
      if (event === 'PASSWORD_RECOVERY') setNewPassword(true)
      if (event === 'SIGNED_OUT') setNewPassword(false)
      apply(user)
    })
  }, [load, qc])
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
/** The latest week before weekStart that has shifts (its Monday), or null. For "copy last week". */
export function useLastPlannedWeek(orgId, weekStart, enabled = true) {
  return useQuery({ queryKey: ['week', orgId, 'lastPlanned', weekStart], queryFn: () => api.lastPlannedWeek(orgId, weekStart), enabled: enabled && !!orgId && !!weekStart })
}
/** Shifts of the whole business between two dates (managers: to spot clashes with time off). */
export function useShiftsBetween(orgId, from, to, enabled = true) {
  return useQuery({ queryKey: ['shiftsBetween', orgId, from, to], queryFn: () => api.shiftsBetween(orgId, from, to), enabled: enabled && !!orgId && !!from && !!to })
}

/**
 * Runs a change, shows what happened, refreshes what's on screen.
 * const act = useAct(); await act(() => api.addRole(...), { done: 'Role added', refresh: ['org'] })
 * done can be a function of the result. undo (also given the result) puts an Undo
 * button in the message: act(() => api.deleteShift(id), { done: 'Removed', undo: () => api.addShift(row) })
 */
export function useAct() {
  const qc = useQueryClient()
  const toast = useToast()
  return useCallback(async function act(fn, { done, undo, refresh = ['org', 'week'] } = {}) {
    try {
      const result = await fn()
      await Promise.all(refresh.map(key => qc.invalidateQueries({ queryKey: [key] })))
      const text = typeof done === 'function' ? done(result) : done
      if (text) toast(text, 'info', undo && { action: { label: t('common.undo'), onClick: () => act(() => undo(result), { done: t('common.undone'), refresh }) } })
      return result ?? true
    } catch (e) {
      toast(e.message === 'stale_version' ? t('error.stale') : e.message === 'changed_since' ? t('error.changedSince') : e.message, 'error')
      return false
    }
  }, [qc, toast])
}
