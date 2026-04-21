import { describe, it, expect } from 'vitest'
import { join } from 'path'
import { buildObsidianUrl } from '../src/core/editor.js'

describe('buildObsidianUrl', () => {
  it('encodes vault name from basename', () => {
    const url = buildObsidianUrl('/Users/dean/MyVault', '/Users/dean/MyVault/Daily Notes/2026-04-21.md')
    expect(url).toContain('vault=MyVault')
  })

  it('encodes relative file path', () => {
    const url = buildObsidianUrl('/vault', '/vault/Daily Notes/2026-04-21.md')
    expect(url).toContain('file=Daily%20Notes%2F2026-04-21.md')
  })

  it('uses obsidian:// scheme', () => {
    const url = buildObsidianUrl('/vault', '/vault/note.md')
    expect(url).toMatch(/^obsidian:\/\/open\?/)
  })

  it('includes both vault and file params', () => {
    const url = buildObsidianUrl('/vault', '/vault/sub/note.md')
    expect(url).toContain('vault=')
    expect(url).toContain('file=')
  })

  it('handles vault names with spaces', () => {
    const url = buildObsidianUrl('/Users/dean/My Vault', '/Users/dean/My Vault/note.md')
    expect(url).toContain('My%20Vault')
  })

  it('handles nested paths', () => {
    const url = buildObsidianUrl('/vault', '/vault/Projects/ObsFlow.md')
    expect(url).toContain('Projects%2FObsFlow.md')
  })
})

describe('yesterday date math', () => {
  // These tests import dayjs directly to verify the date arithmetic used in the daily command
  it('subtracting 1 day from a Monday gives Sunday', async () => {
    const dayjs = (await import('dayjs')).default
    const monday = dayjs('2026-04-20') // Monday
    const sunday = monday.subtract(1, 'day')
    expect(sunday.format('dddd')).toBe('Sunday')
    expect(sunday.format('YYYY-MM-DD')).toBe('2026-04-19')
  })

  it('subtracting 2 days gives the day before yesterday', async () => {
    const dayjs = (await import('dayjs')).default
    const today = dayjs('2026-04-21')
    expect(today.subtract(2, 'day').format('YYYY-MM-DD')).toBe('2026-04-19')
  })

  it('subtracting N days works for arbitrary N', async () => {
    const dayjs = (await import('dayjs')).default
    const d = dayjs('2026-04-21')
    expect(d.subtract(7, 'day').format('YYYY-MM-DD')).toBe('2026-04-14')
  })
})
