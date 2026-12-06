import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import en from '../en'
import frCA, { NEEDS_REVIEW } from '../fr-CA'

const placeholders = v => {
  const text = Array.isArray(v) ? '' : typeof v === 'object' ? Object.values(v).join(' ') : v
  return [...new Set(text.match(/\{\w+\}/g) || [])].sort()
}

function sourceFiles(dir) {
  return readdirSync(dir).flatMap(name => {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) return name === '__tests__' || name === 'engine' ? [] : sourceFiles(p)
    return /\.(jsx?|tsx?)$/.test(name) ? [p] : []
  })
}

describe('translations', () => {
  it('French has exactly the English keys', () => {
    expect(Object.keys(frCA).filter(k => !(k in en))).toEqual([])
    expect(Object.keys(en).filter(k => !(k in frCA))).toEqual([])
  })

  it('every French string uses the same {placeholders} as the English one', () => {
    for (const key of Object.keys(en)) expect([key, placeholders(frCA[key])]).toEqual([key, placeholders(en[key])])
  })

  it('plurals have one and other, lists keep their length', () => {
    for (const dict of [en, frCA]) for (const [key, v] of Object.entries(dict)) {
      if (Array.isArray(v)) expect([key, v.length]).toEqual([key, en[key].length])
      else if (typeof v === 'object') expect([key, Object.keys(v).sort()]).toEqual([key, ['one', 'other']])
      else expect([key, typeof v]).toEqual([key, 'string'])
    }
  })

  it('every key flagged for review exists', () => {
    expect(Object.keys(NEEDS_REVIEW).filter(k => !(k in frCA))).toEqual([])
  })

  it('every literal t() key used in the app exists', () => {
    const used = new Set()
    for (const file of sourceFiles(join(dirname(fileURLToPath(import.meta.url)), '../..'))) {
      for (const m of readFileSync(file, 'utf8').matchAll(/\bt\('([\w.-]+)'/g)) used.add(m[1])
    }
    expect(used.size).toBeGreaterThan(100)
    expect([...used].filter(k => !(k in en))).toEqual([])
  })
})
