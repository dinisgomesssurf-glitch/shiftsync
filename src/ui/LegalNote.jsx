import { Link } from 'react-router-dom'
import { t } from '../i18n'
import { DRAFT } from '../legal/details'

/** One line for the sign-up form, just above the button. */
export default function LegalNote() {
  const links = {
    terms: <Link key="t" to="/terms" target="_blank">{t('legal.termsInline')}</Link>,
    privacy: <Link key="p" to="/privacy" target="_blank">{t('legal.privacyInline')}</Link>,
  }
  return <p className="small muted">{t(DRAFT ? 'legal.noteDraft' : 'legal.note', links)}</p>
}

/** Small links for the bottom of a page. */
export function LegalLinks() {
  return (
    <nav className="legal-links small" aria-label={t('legal.links')}>
      <Link to="/privacy">{t('legal.privacy')}</Link>
      <Link to="/terms">{t('legal.terms')}</Link>
    </nav>
  )
}
