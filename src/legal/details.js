// Facts the legal pages need that only the owner of ShiftSync can fill in.
// A value is text, or { en: '…', 'fr-CA': '…' } when it differs by language.
// While a value is null, the page shows a marked gap. Keep DRAFT true until a
// lawyer has checked both languages; it shows the "draft" banner and softens the
// line on the sign-up form.
export const DRAFT = true
export const UPDATED = '2026-12-27'
export const DETAILS = {
  operator: null, // the person or company that runs ShiftSync, as registered
  address: null,
  email: null, // for privacy questions; must be an inbox somebody reads
  law: null, // e.g. 'Portuguese law, and the courts of Lisbon'
  limits: null, // the liability clause a lawyer writes
}
