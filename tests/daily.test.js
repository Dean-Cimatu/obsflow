import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, rmSync, existsSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import dayjs from 'dayjs'
import {
  getDailyNotePath,
  ensureDailyNote,
  renderTemplate,
  parseSections,
  findSection,
  appendToSection,
  appendToTasksTable,
  SectionNotFoundError,
  DEFAULT_TEMPLATE_PATH
} from '../src/core/daily.js'

let tmpDir
let vaultPath

beforeEach(() => {
  tmpDir = join(tmpdir(), `obsflow-test-daily-${Date.now()}`)
  vaultPath = join(tmpDir, 'vault')
  mkdirSync(join(vaultPath, '.obsidian'), { recursive: true })
})

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true })
})

const fakeConfig = (overrides = {}) => ({
  dailyNotesFolder: 'Daily Notes',
  templates: { daily: '' },
  ...overrides
})

// ── getDailyNotePath ────────────────────────────────────────────────────────

describe('getDailyNotePath', () => {
  it('returns correct path for today', () => {
    const today = dayjs('2026-04-21')
    const p = getDailyNotePath(vaultPath, 'Daily Notes', today)
    expect(p).toContain('2026-04-21.md')
    expect(p).toContain('Daily Notes')
  })

  it('uses custom folder', () => {
    const p = getDailyNotePath(vaultPath, 'Journal', dayjs('2026-01-01'))
    expect(p).toContain('Journal')
  })
})

// ── renderTemplate ──────────────────────────────────────────────────────────

describe('renderTemplate', () => {
  it('replaces {{date}}', () => {
    const result = renderTemplate('date: {{date}}', dayjs('2026-04-21'))
    expect(result).toContain('2026-04-21')
  })

  it('replaces {{day}}', () => {
    const result = renderTemplate('day: {{day}}', dayjs('2026-04-21'))
    expect(result).toContain('Tuesday')
  })

  it('replaces {{longDate}} with ordinal', () => {
    const result = renderTemplate('{{longDate}}', dayjs('2026-04-21'))
    expect(result).toContain('21st')
    expect(result).toContain('April 2026')
  })

  it('ordinal: 11th, 12th, 13th', () => {
    expect(renderTemplate('{{longDate}}', dayjs('2026-04-11'))).toContain('11th')
    expect(renderTemplate('{{longDate}}', dayjs('2026-04-12'))).toContain('12th')
    expect(renderTemplate('{{longDate}}', dayjs('2026-04-13'))).toContain('13th')
  })

  it('ordinal: 1st, 2nd, 3rd', () => {
    expect(renderTemplate('{{longDate}}', dayjs('2026-04-01'))).toContain('1st')
    expect(renderTemplate('{{longDate}}', dayjs('2026-04-02'))).toContain('2nd')
    expect(renderTemplate('{{longDate}}', dayjs('2026-04-03'))).toContain('3rd')
  })
})

// ── ensureDailyNote ─────────────────────────────────────────────────────────

describe('ensureDailyNote', () => {
  it('creates daily note when absent', () => {
    const date = dayjs('2026-04-21')
    const notePath = ensureDailyNote(vaultPath, fakeConfig(), date)
    expect(existsSync(notePath)).toBe(true)
    const content = readFileSync(notePath, 'utf8')
    expect(content).toContain('## Quick Capture')
    expect(content).toContain('## Tasks')
    expect(content).toContain('2026-04-21')
  })

  it('does not overwrite existing note', () => {
    const date = dayjs('2026-04-21')
    const notePath = getDailyNotePath(vaultPath, 'Daily Notes', date)
    mkdirSync(join(vaultPath, 'Daily Notes'), { recursive: true })
    writeFileSync(notePath, '# existing content', 'utf8')
    ensureDailyNote(vaultPath, fakeConfig(), date)
    expect(readFileSync(notePath, 'utf8')).toBe('# existing content')
  })

  it('creates the Daily Notes folder if missing', () => {
    const date = dayjs('2026-04-21')
    ensureDailyNote(vaultPath, fakeConfig(), date)
    expect(existsSync(join(vaultPath, 'Daily Notes'))).toBe(true)
  })
})

// ── parseSections ───────────────────────────────────────────────────────────

describe('parseSections', () => {
  it('parses all h2 sections', () => {
    const content = '## A\n\ncontent\n\n## B\n\nmore\n'
    const sections = parseSections(content)
    expect(sections.map(s => s.name)).toEqual(['A', 'B'])
  })

  it('sets correct endLine for each section', () => {
    const content = '## A\nline\n## B\nline\n'
    // split('\n') produces 5 elements (trailing \n creates empty final element)
    const sections = parseSections(content)
    expect(sections[0].endLine).toBe(2)
    expect(sections[1].endLine).toBe(content.split('\n').length) // EOF
  })
})

// ── findSection ─────────────────────────────────────────────────────────────

describe('findSection', () => {
  it('finds an existing section', () => {
    const content = '## Quick Capture\n\n## Tasks\n\n'
    const s = findSection(content, 'Quick Capture')
    expect(s).not.toBeNull()
    expect(s.startLine).toBe(0)
    expect(s.endLine).toBe(2)
  })

  it('returns null for missing section', () => {
    expect(findSection('## A\n## B\n', 'Missing')).toBeNull()
  })

  it('subsection ends at next same-level heading', () => {
    const content = '## Learning Log\n\n### Key insights\n\n- item\n\n## Reflection\n'
    const s = findSection(content, 'Key insights')
    expect(s).not.toBeNull()
    expect(s.level).toBe(3)
    expect(s.endLine).toBe(6)
  })
})

// ── appendToSection ─────────────────────────────────────────────────────────

describe('appendToSection', () => {
  const note = [
    '## Quick Capture',
    '',
    '- existing',
    '',
    '## Focus Areas',
    ''
  ].join('\n')

  it('appends before the trailing blank line', () => {
    const updated = appendToSection(note, 'Quick Capture', '- new item')
    const lines = updated.split('\n')
    const qcIdx = lines.indexOf('## Quick Capture')
    const faIdx = lines.indexOf('## Focus Areas')
    const newItemIdx = lines.indexOf('- new item')
    expect(newItemIdx).toBeGreaterThan(qcIdx)
    expect(newItemIdx).toBeLessThan(faIdx)
  })

  it('appends to empty section', () => {
    const empty = '## Quick Capture\n\n## Focus Areas\n'
    const updated = appendToSection(empty, 'Quick Capture', '- first item')
    expect(updated).toContain('- first item')
    expect(updated.indexOf('- first item')).toBeLessThan(updated.indexOf('## Focus Areas'))
  })

  it('throws SectionNotFoundError for missing section', () => {
    expect(() => appendToSection(note, 'NonExistent', '- x'))
      .toThrow(SectionNotFoundError)
  })

  it('SectionNotFoundError message names the section', () => {
    try {
      appendToSection(note, 'Missing', '- x')
    } catch (err) {
      expect(err.sectionName).toBe('Missing')
    }
  })
})

// ── appendToTasksTable ───────────────────────────────────────────────────────

describe('appendToTasksTable', () => {
  const note = [
    '## Tasks',
    '',
    '| Task | Status |',
    '| ---- | ------ |',
    '',
    '## University & Studies',
    ''
  ].join('\n')

  it('appends a new table row after the separator', () => {
    const updated = appendToTasksTable(note, 'review PR')
    expect(updated).toContain('| review PR | [ ] |')
  })

  it('new row appears after separator, not before it', () => {
    const updated = appendToTasksTable(note, 'task one')
    const lines = updated.split('\n')
    const sepIdx = lines.findIndex(l => l.includes('----'))
    const newRowIdx = lines.findIndex(l => l.includes('task one'))
    expect(newRowIdx).toBeGreaterThan(sepIdx)
  })

  it('appends after existing data rows', () => {
    const withData = note.replace(
      '| ---- | ------ |',
      '| ---- | ------ |\n| existing task | [x] |'
    )
    const updated = appendToTasksTable(withData, 'new task')
    const lines = updated.split('\n')
    const existingIdx = lines.findIndex(l => l.includes('existing task'))
    const newIdx = lines.findIndex(l => l.includes('new task'))
    expect(newIdx).toBeGreaterThan(existingIdx)
  })

  it('throws SectionNotFoundError if Tasks section is missing', () => {
    expect(() => appendToTasksTable('## Other\ncontent\n', 'task'))
      .toThrow(SectionNotFoundError)
  })
})
