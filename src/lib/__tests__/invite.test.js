import { describe, expect, it } from 'vitest'
import { codeFrom, codeFromPath, inviteUrl, newJoinCode, usernameFrom } from '../invite'

describe('invite codes', () => {
  it('reads a code however it was typed or pasted', () => {
    expect(codeFrom('juice7')).toBe('JUICE7')
    expect(codeFrom(' abc 123 ')).toBe('ABC123')
    expect(codeFrom('https://shiftsync-swart.vercel.app/join/abc123')).toBe('ABC123')
    expect(codeFrom('Join us: https://x.test/join/ABC123?utm=1')).toBe('ABC123')
    expect(codeFrom('')).toBe('')
    expect(codeFrom(null)).toBe('')
  })
  it('reads a code from the address, and only from an invite address', () => {
    expect(codeFromPath('/join/abc123')).toBe('ABC123')
    expect(codeFromPath('/join/abc123/')).toBe('ABC123')
    expect(codeFromPath('/join/')).toBe(null)
    expect(codeFromPath('/schedule/2026-12-07')).toBe(null)
  })
  it('a link leads back to the same code', () => {
    const url = inviteUrl('JUICE7', { origin: 'https://x.test' })
    expect(url).toBe('https://x.test/join/JUICE7')
    expect(codeFromPath(new URL(url).pathname)).toBe('JUICE7')
    expect(inviteUrl('JUICE7', { origin: 'https://x.test', demo: true })).toBe('https://x.test/demo/join/JUICE7')
  })
  it('new codes have no letters people mix up, and survive being read back', () => {
    for (let i = 0; i < 200; i++) {
      const code = newJoinCode()
      expect(code).toMatch(/^[A-HJKMNP-Z2-9]{8}$/)
      expect(codeFrom(code)).toBe(code)
    }
  })
})

describe('usernames made from a name', () => {
  const allowed = /^[a-z0-9_]{3,24}$/ // the database refuses anything else
  it('are always accepted by the database', () => {
    for (const name of ['Léo Gagnon', 'Zoé', 'Marie-Ève Bélanger-Desrochers', '李雷', '', '__', 'O’Neil']) expect([name, usernameFrom(name)]).toEqual([name, expect.stringMatching(allowed)])
  })
  it('keep the name readable and differ each time', () => {
    expect(usernameFrom('Léo Gagnon')).toMatch(/^leo_gagnon_/)
    expect(usernameFrom('Léo')).not.toBe(usernameFrom('Léo'))
  })
})
