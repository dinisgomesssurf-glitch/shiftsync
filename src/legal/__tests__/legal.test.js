import { describe, expect, it } from 'vitest'
import en from '../en'
import frCA from '../fr-CA'
import { DETAILS, DRAFT } from '../details'

// The same text with every sentence replaced by its placeholders: what must match between languages.
const shape = v => (typeof v === 'string' ? [...new Set(v.match(/\{\w+\}/g) || [])].sort().join(' ')
  : Array.isArray(v) ? v.map(shape)
  : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])))

describe('privacy policy and terms', () => {
  it('say the same thing in both languages, section by section', () => {
    for (const page of ['privacy', 'terms']) {
      expect(frCA[page].sections.length).toBe(en[page].sections.length)
      expect(shape(frCA[page])).toEqual(shape(en[page]))
    }
  })
  it('only use placeholders that exist', () => {
    const used = new Set(JSON.stringify([en, frCA]).match(/\{\w+\}/g))
    expect([...used].map(p => p.slice(1, -1)).filter(p => !(p in DETAILS) && !['privacy', 'terms'].includes(p))).toEqual([])
  })
  it('stay marked as a draft while something still has to be filled in', () => {
    if (Object.values(DETAILS).some(v => !v)) expect(DRAFT).toBe(true)
  })
})
