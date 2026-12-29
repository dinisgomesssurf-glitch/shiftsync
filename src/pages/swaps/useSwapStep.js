import { useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, useAct } from '../../data/hooks'
import { useToast } from '../../ui/Toast'
import { getLocale } from '../../i18n'

/**
 * One step of a swap: do it, email whoever should know, then say what happened.
 * done: text, or (number of people emailed) => text. Returns the offer, or null if it failed.
 */
export function useSwapStep() {
  const act = useAct()
  const toast = useToast()
  const qc = useQueryClient()
  return useCallback(async (step, done, { email = true } = {}) => {
    const swap = await act(step, { refresh: ['swaps', 'week', 'shiftsBetween'] })
    if (!swap) { qc.invalidateQueries({ queryKey: ['swaps'] }); return null } // someone was faster: show how it stands now
    const sent = email ? (await api.notifySwap(swap.id, getLocale()))?.sent || 0 : 0
    toast(typeof done === 'function' ? done(sent) : done)
    return swap
  }, [act, toast, qc])
}
