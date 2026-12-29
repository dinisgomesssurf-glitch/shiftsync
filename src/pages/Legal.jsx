import { Fragment, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Brand } from '../app/Shell'
import { DETAILS, DRAFT, UPDATED } from '../legal/details'
import en from '../legal/en'
import frCA from '../legal/fr-CA'
import { parseISO } from '../lib/dates'
import { getLocale, intlLocale, t, useI18n } from '../i18n'
import LanguageSwitch from '../ui/LanguageSwitch'
import { LegalLinks } from '../ui/LegalNote'

const TEXT = { en, 'fr-CA': frCA }

/** Fills in {operator}, {email}… and turns {privacy} and {terms} into links. */
function rich(text) {
  return text.split(/\{(\w+)\}/g).map((part, i) => {
    if (i % 2 === 0) return part
    if (part === 'privacy' || part === 'terms') return <Link key={i} to={`/${part}`}>{t(part === 'privacy' ? 'legal.privacyInline' : 'legal.termsInline')}</Link>
    const value = DETAILS[part]?.[getLocale()] ?? DETAILS[part]
    if (!value) return <mark key={i}>[{t(`legal.gap.${part}`)}, {t('legal.toFill')}]</mark>
    return part === 'email' ? <a key={i} href={`mailto:${value}`}>{value}</a> : <Fragment key={i}>{value}</Fragment>
  })
}

function Block({ block }) {
  if (typeof block === 'string') return <p>{rich(block)}</p>
  if (Array.isArray(block)) return <ul>{block.map((line, i) => <li key={i}>{rich(line)}</li>)}</ul>
  return (
    <div className="legal-table" tabIndex={0}>
      <table>
        <thead><tr>{block.head.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{block.rows.map(row => <tr key={row[0]}>{row.map((cell, i) => (i ? <td key={i} data-label={block.head[i]}>{cell}</td> : <th key={i} scope="row">{cell}</th>))}</tr>)}</tbody>
      </table>
    </div>
  )
}

export default function Legal({ page }) {
  const { locale } = useI18n()
  const { lead, sections } = TEXT[locale][page]
  const title = t(page === 'privacy' ? 'legal.privacy' : 'legal.terms')
  useEffect(() => {
    window.scrollTo(0, 0)
    document.title = `${title} · ShiftSync`
    return () => { document.title = 'ShiftSync' }
  }, [title])
  return (
    <div className="wizard legal">
      <div className="spread"><Brand /><LanguageSwitch /></div>
      <main className="stack-lg">
        <div className="stack">
          <h1>{title}</h1>
          <p className="muted">{rich(lead)}</p>
          <p className="small muted">{t('legal.updated', { date: parseISO(UPDATED).toLocaleDateString(intlLocale(), { dateStyle: 'long' }) })}</p>
          {DRAFT && <div className="note note-warn"><span><b>{t('legal.draftTitle')}.</b> {t('legal.draftBody')}</span></div>}
        </div>
        {sections.map(s => (
          <section key={s.title} className="stack">
            <h2>{s.title}</h2>
            {s.blocks.map((b, i) => <Block key={i} block={b} />)}
          </section>
        ))}
        <LegalLinks />
        <p><Link to="/">{t('legal.backToApp')}</Link></p>
      </main>
    </div>
  )
}
