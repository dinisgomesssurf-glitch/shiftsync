import { createContext, useCallback, useContext, useEffect, useState } from 'react'

const Ctx = createContext(() => {})
/**
 * const toast = useToast()
 * toast('Saved')   toast('Something broke', 'error')
 * toast('Week cleared', 'info', { action: { label: 'Undo', onClick } })   stays 10 seconds
 */
export const useToast = () => useContext(Ctx)

export function ToastProvider({ children }) {
  const [items, setItems] = useState([])
  const close = useCallback(id => setItems(list => list.filter(t => t.id !== id)), [])
  const push = useCallback((text, kind = 'info', { action } = {}) => {
    // Only the latest change can be undone from here, so an older button goes away.
    setItems(list => [...list.filter(t => !(action && t.action)).slice(-2), { id: Math.random(), text, kind, action }])
  }, [])
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map(t => <Toast key={t.id} toast={t} onClose={() => close(t.id)} />)}
      </div>
    </Ctx.Provider>
  )
}

function Toast({ toast, onClose }) {
  const { text, kind, action } = toast
  const [held, setHeld] = useState(false) // don't vanish under someone's finger, mouse or keyboard focus
  useEffect(() => {
    if (held) return
    const timer = setTimeout(onClose, action ? 10_000 : kind === 'error' ? 5000 : 2800)
    return () => clearTimeout(timer)
    // onClose is a new function on every render; only `held` should restart the clock.
  }, [held]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!action) return <div className={`toast ${kind}`}>{text}</div>
  return (
    <div className={`toast ${kind} has-action`} onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <span>{text}</span>
      <button type="button" onClick={() => { onClose(); action.onClick() }}>{action.label}</button>
    </div>
  )
}
