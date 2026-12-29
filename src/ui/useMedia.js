import { useCallback, useSyncExternalStore } from 'react'

/** Does this CSS media query match right now? Re-renders when it changes. */
export function useMedia(query) {
  const subscribe = useCallback(cb => {
    const m = window.matchMedia(query)
    m.addEventListener('change', cb)
    return () => m.removeEventListener('change', cb)
  }, [query])
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}

/** Same width as the small-screen rules at the end of styles.css. */
export const usePhone = () => useMedia('(max-width: 640px)')
