// Shared building blocks. Every screen is made from these, so they all look alike.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import Icon from './Icon'
import { clockTime, initials, quarterHours, tintFor } from '../lib/dates'
import { t } from '../i18n'

export function Button({ variant, size, block, icon, children, className = '', ...rest }) {
  const cls = ['btn', variant && `btn-${variant}`, size && `btn-${size}`, block && 'btn-block', className].filter(Boolean).join(' ')
  return <button type="button" className={cls} {...rest}>{icon && <Icon name={icon} size={18} />}{children}</button>
}

export function IconButton({ icon, label, outlined, className = '', ...rest }) {
  return <button type="button" className={`icon-btn${outlined ? ' outlined' : ''} ${className}`} aria-label={label} title={label} {...rest}><Icon name={icon} /></button>
}

export function Field({ label, hint, error, children }) {
  const id = useId()
  return (
    <div className="field">
      {label && <label htmlFor={id}>{label}</label>}
      {typeof children === 'function' ? children(id) : children}
      {error ? <span className="error">{error}</span> : hint ? <span className="hint">{hint}</span> : null}
    </div>
  )
}

export function Input({ label, hint, error, narrow, className = '', ...rest }) {
  return <Field label={label} hint={hint} error={error}>{id => <input id={id} className={`input${narrow ? ' narrow' : ''} ${className}`} {...rest} />}</Field>
}

export function Select({ label, hint, children, ...rest }) {
  return <Field label={label} hint={hint}>{id => <select id={id} className="input" {...rest}>{children}</select>}</Field>
}

/**
 * Picks a time in quarter hours, always on the 24-hour clock. The browser's own time box
 * follows the phone's settings and may say "11:00 AM" while the schedule says "11".
 * after = the start time this one belongs to: later times come first, and times past midnight say so.
 * sameDay = stop at midnight instead (value 24:00).
 */
export function TimeSelect({ value, onChange, after, sameDay, ...rest }) {
  const times = quarterHours(after, sameDay)
  if (value && !times.includes(value)) times.unshift(value) // typed before, like 8:10
  return (
    <select className="input time" value={value} onChange={e => onChange(e.target.value)} {...rest}>
      {times.map(x => <option key={x} value={x}>{after && (x === '00:00' || x === '24:00') ? t('time.midnight') : after && x < after ? t('time.nextDay', { time: clockTime(x) }) : clockTime(x)}</option>)}
    </select>
  )
}

export function Switch({ checked, onChange, children }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={!!checked} onChange={e => onChange(e.target.checked)} />
      <span className="track" /><span>{children}</span>
    </label>
  )
}

export function Segmented({ value, onChange, options, label }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([v, text]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>{text}</button>)}
    </div>
  )
}

export function Avatar({ name, id, size }) {
  return <span className={`avatar ${size || ''}`} style={{ background: tintFor(id || name) }} aria-hidden="true">{initials(name)}</span>
}

export function Tag({ kind, children }) { return <span className={`tag${kind ? ` tag-${kind}` : ''}`}>{children}</span> }

export function Spinner() { return <div className="center-screen" style={{ minHeight: 240 }}><div className="spinner" role="status" aria-label={t('common.loading')} /></div> }

export function Empty({ title, children, action }) {
  return <div className="empty"><h2>{title}</h2><p>{children}</p>{action}</div>
}

export function LoadError({ error, retry }) {
  return <Empty title={t('load.title')} action={<Button onClick={retry}>{t('load.retry')}</Button>}>{error?.message || t('load.connection')}</Empty>
}

export function Dialog({ title, subtitle, onClose, width, children, footer }) {
  const ref = useRef(null)
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    ref.current?.querySelector('input, select, button:not(.dialog-close)')?.focus()
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [onClose])
  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title} ref={ref} style={width ? { '--w': `${width}px` } : undefined}>
        <div className="dialog-head">
          <div><h2>{title}</h2>{subtitle && <p className="muted small" style={{ marginTop: 3 }}>{subtitle}</p>}</div>
          <IconButton icon="close" className="dialog-close" label={t('common.close')} onClick={onClose} />
        </div>
        {children}
        {footer && <div className="dialog-foot">{footer}</div>}
      </div>
    </div>
  )
}

/** Asks before something that can't be undone. */
export function Confirm({ title, children, confirmLabel, onConfirm, onClose }) {
  return (
    <Dialog title={title} onClose={onClose} width={400}
      footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="ink" onClick={() => { onConfirm(); onClose() }}>{confirmLabel}</Button></>}>
      <p className="muted">{children}</p>
    </Dialog>
  )
}

/** A button that opens a small menu. items: [{label, onClick, danger, icon}] | 'divider' | {heading} */
export function Menu({ trigger, items, align = 'right', up }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const panel = useRef(null)
  // Slide a menu that would stick out of a narrow screen back into view.
  useLayoutEffect(() => {
    if (!open) return
    const { left, right } = panel.current.getBoundingClientRect()
    const by = left < 8 ? 8 - left : Math.min(0, document.documentElement.clientWidth - 8 - right)
    if (by) panel.current.style.translate = `${by}px`
  }, [open])
  useEffect(() => {
    if (!open) return
    const close = e => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const key = e => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', key) }
  }, [open])
  return (
    <div className="menu-wrap" ref={ref}>
      {trigger({ onClick: () => setOpen(o => !o), 'aria-expanded': open, 'aria-haspopup': 'menu' })}
      {open && (
        <div ref={panel} className={`menu${align === 'left' ? ' left' : ''}${up ? ' up' : ''}`} role="menu">
          {items.filter(Boolean).map((it, i) => it === 'divider' ? <hr key={i} />
            : it.heading ? <div key={i} className="menu-label">{it.heading}</div>
            : <button key={i} type="button" role="menuitem" className={it.danger ? 'danger' : ''} onClick={() => { setOpen(false); it.onClick() }}>
                {it.icon && <Icon name={it.icon} size={18} />}{it.label}
              </button>)}
        </div>
      )}
    </div>
  )
}

export function DayPicker({ value, onChange, labels }) {
  return (
    <div className="daypick" role="group" aria-label={t('common.days')}>
      {labels.map((d, i) => (
        <button key={d} type="button" aria-pressed={value.includes(i)}
          onClick={() => onChange(value.includes(i) ? value.filter(x => x !== i) : [...value, i].sort())}>{d}</button>
      ))}
    </div>
  )
}

/** Folds away settings most people never need. Closed by default. */
export function More({ title = t('common.moreOptions'), hint, children }) {
  return (
    <details className="more">
      <summary><span className="grow"><b>{title}</b>{hint && <span className="small muted" style={{ display: 'block' }}>{hint}</span>}</span><Icon name="down" size={18} /></summary>
      <div className="stack more-body">{children}</div>
    </details>
  )
}
