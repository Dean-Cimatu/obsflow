import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, rmSync, writeFileSync, readFileSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import dayjs from 'dayjs'
import {
  parseTodosFromNote,
  sortAndAssignIds,
  applyMultipleDone,
  extractMetadata
} from '../src/core/todos.js'

let tmpDir, vaultPath

beforeEach(() => {
  tmpDir = join(tmpdir(), `obsflow-todos-${Date.now()}`)
  vaultPath = join(tmpDir, 'vault')
  mkdirSync(join(vaultPath, '.obsidian'), { recursive: true })
})

afterEach(() => { rmSync(tmpDir, { recursive: true, force: true }) })

function note(name, content) {
  const p = join(vaultPath, name + '.md')
  mkdirSync(join(vaultPath), { recursive: true })
  writeFileSync(p, content, 'utf8')
  return p
}

// ── extractMetadata ────────────────────────────────────────────────────────

describe('extractMetadata', () => {
  it('extracts due date from 📅 emoji', () => {
    expect(extractMetadata('fix bug 📅 2026-04-21').dueDate).toBe('2026-04-21')
  })

  it('extracts #tags', () => {
    expect(extractMetadata('fix #bug #urgent').tags).toEqual(['bug', 'urgent'])
  })

  it('extracts @mentions', () => {
    expect(extractMetadata('ask @dean for review').mentions).toEqual(['dean'])
  })

  it('extracts [[Project]] links', () => {
    expect(extractMetadata('work on [[ObsFlow]]').projects).toEqual(['ObsFlow'])
  })

  it('returns nulls/empty arrays when nothing present', () => {
    const m = extractMetadata('plain task')
    expect(m.dueDate).toBeNull()
    expect(m.tags).toHaveLength(0)
    expect(m.mentions).toHaveLength(0)
    expect(m.projects).toHaveLength(0)
  })

  it('handles combined metadata', () => {
    const m = extractMetadata('fix [[Auth]] bug #security @alice 📅 2026-05-01')
    expect(m.dueDate).toBe('2026-05-01')
    expect(m.tags).toContain('security')
    expect(m.mentions).toContain('alice')
    expect(m.projects).toContain('Auth')
  })
})

// ── parseTodosFromNote — checkbox format ───────────────────────────────────

describe('parseTodosFromNote — checkbox', () => {
  it('finds open checkbox todos', () => {
    const p = note('A', '- [ ] task one\n- [ ] task two\n')
    const todos = parseTodosFromNote(p, 'A.md')
    expect(todos).toHaveLength(2)
    expect(todos[0].text).toBe('task one')
    expect(todos[1].text).toBe('task two')
  })

  it('ignores completed [x] todos', () => {
    const p = note('A', '- [x] done\n- [ ] open\n')
    const todos = parseTodosFromNote(p, 'A.md')
    expect(todos).toHaveLength(1)
    expect(todos[0].text).toBe('open')
  })

  it('records format as checkbox', () => {
    const p = note('A', '- [ ] task\n')
    expect(parseTodosFromNote(p, 'A.md')[0].format).toBe('checkbox')
  })

  it('records correct lineIndex', () => {
    const p = note('A', '# Title\n\n- [ ] task\n')
    expect(parseTodosFromNote(p, 'A.md')[0].lineIndex).toBe(2)
  })

  it('handles indented checkboxes', () => {
    const p = note('A', '  - [ ] indented task\n')
    const todos = parseTodosFromNote(p, 'A.md')
    expect(todos).toHaveLength(1)
  })

  it('skips checkboxes inside code fences', () => {
    const p = note('A', '```\n- [ ] not a todo\n```\n- [ ] real todo\n')
    const todos = parseTodosFromNote(p, 'A.md')
    expect(todos).toHaveLength(1)
    expect(todos[0].text).toBe('real todo')
  })

  it('extracts metadata from checkbox text', () => {
    const p = note('A', '- [ ] fix bug 📅 2026-04-21 #urgent\n')
    const t = parseTodosFromNote(p, 'A.md')[0]
    expect(t.dueDate).toBe('2026-04-21')
    expect(t.tags).toContain('urgent')
  })
})

// ── parseTodosFromNote — table format ──────────────────────────────────────

describe('parseTodosFromNote — table', () => {
  const tableNote = [
    '## Tasks',
    '',
    '| Task | Status |',
    '| ---- | ------ |',
    '| review PR | [ ] |',
    '| write docs | [x] |',
    '| fix linting | [ ] |',
    '',
    '## Other',
  ].join('\n')

  it('finds open table todos', () => {
    const p = note('B', tableNote)
    const todos = parseTodosFromNote(p, 'B.md')
    const tableTodos = todos.filter(t => t.format === 'table')
    expect(tableTodos).toHaveLength(2)
    expect(tableTodos.map(t => t.text)).toContain('review PR')
    expect(tableTodos.map(t => t.text)).toContain('fix linting')
  })

  it('ignores [x] rows in table', () => {
    const p = note('B', tableNote)
    const todos = parseTodosFromNote(p, 'B.md').filter(t => t.format === 'table')
    expect(todos.every(t => t.text !== 'write docs')).toBe(true)
  })

  it('records format as table', () => {
    const p = note('B', tableNote)
    const t = parseTodosFromNote(p, 'B.md').filter(t => t.format === 'table')[0]
    expect(t.format).toBe('table')
  })

  it('records statusColIndex', () => {
    const p = note('B', tableNote)
    const t = parseTodosFromNote(p, 'B.md').filter(t => t.format === 'table')[0]
    expect(t.statusColIndex).toBe(1)
  })

  it('handles reversed column order (Status | Task)', () => {
    const reversed = [
      '## Tasks',
      '| Status | Task |',
      '| ------ | ---- |',
      '| [ ] | reversed task |',
    ].join('\n')
    const p = note('C', reversed)
    const todos = parseTodosFromNote(p, 'C.md').filter(t => t.format === 'table')
    expect(todos).toHaveLength(1)
    expect(todos[0].text).toBe('reversed task')
    expect(todos[0].statusColIndex).toBe(0)
  })

  it('does not double-count table rows as checkboxes', () => {
    const p = note('B', tableNote)
    const todos = parseTodosFromNote(p, 'B.md')
    // only table-format todos, no checkbox duplication of the table rows
    const checkboxCount = todos.filter(t => t.format === 'checkbox').length
    expect(checkboxCount).toBe(0)
  })

  it('handles table with no open rows', () => {
    const allDone = '## Tasks\n| Task | Status |\n| ---- | ------ |\n| done | [x] |\n'
    const p = note('D', allDone)
    const todos = parseTodosFromNote(p, 'D.md')
    expect(todos).toHaveLength(0)
  })
})

// ── sortAndAssignIds ───────────────────────────────────────────────────────

describe('sortAndAssignIds', () => {
  const today = dayjs().format('YYYY-MM-DD')
  const yesterday = dayjs().subtract(1, 'day').format('YYYY-MM-DD')
  const tomorrow = dayjs().add(1, 'day').format('YYYY-MM-DD')

  function makeTodo(text, dueDate = null, relSource = 'note.md') {
    return { text, dueDate, relSource, source: '/vault/' + relSource,
             lineIndex: 0, format: 'checkbox', tags: [], mentions: [], projects: [], done: false }
  }

  it('assigns 1-based IDs', () => {
    const todos = sortAndAssignIds([makeTodo('a')])
    expect(todos[0].id).toBe(1)
  })

  it('overdue todos come first', () => {
    const todos = sortAndAssignIds([
      makeTodo('undated'),
      makeTodo('overdue', yesterday),
      makeTodo('future', tomorrow),
    ])
    expect(todos[0].text).toBe('overdue')
    expect(todos[0].id).toBe(1)
  })

  it('today due comes after overdue', () => {
    const todos = sortAndAssignIds([
      makeTodo('today', today),
      makeTodo('overdue', yesterday),
    ])
    expect(todos[0].text).toBe('overdue')
    expect(todos[1].text).toBe('today')
  })

  it('IDs are stable for the same input', () => {
    const input = [makeTodo('b'), makeTodo('a')]
    const first  = sortAndAssignIds(input)
    const second = sortAndAssignIds(input)
    expect(first.map(t => t.id)).toEqual(second.map(t => t.id))
    expect(first.map(t => t.text)).toEqual(second.map(t => t.text))
  })
})

// ── applyMultipleDone ──────────────────────────────────────────────────────

describe('applyMultipleDone — checkbox', () => {
  it('marks a checkbox todo done', () => {
    const p = note('A', '- [ ] task one\n- [ ] task two\n')
    const todos = parseTodosFromNote(p, 'A.md')
    const updated = applyMultipleDone(p, [todos[0]])
    expect(updated).toContain('[x] task one')
    expect(updated).toContain('[ ] task two')
  })

  it('marks multiple todos done in one pass', () => {
    const p = note('A', '- [ ] one\n- [ ] two\n- [ ] three\n')
    const todos = parseTodosFromNote(p, 'A.md')
    const updated = applyMultipleDone(p, todos)
    expect(updated).toContain('[x] one')
    expect(updated).toContain('[x] two')
    expect(updated).toContain('[x] three')
  })

  it('does not corrupt the rest of the file', () => {
    const p = note('A', '# Title\n\n- [ ] task\n\nsome prose\n')
    const todos = parseTodosFromNote(p, 'A.md')
    const updated = applyMultipleDone(p, todos)
    expect(updated).toContain('# Title')
    expect(updated).toContain('some prose')
  })
})

describe('applyMultipleDone — table', () => {
  it('marks a table todo done in the Status cell', () => {
    const p = note('B', '## Tasks\n| Task | Status |\n| ---- | ------ |\n| fix bug | [ ] |\n')
    const todos = parseTodosFromNote(p, 'B.md').filter(t => t.format === 'table')
    expect(todos).toHaveLength(1)
    const updated = applyMultipleDone(p, todos)
    expect(updated).toContain('| fix bug | [x] |')
  })

  it('does not corrupt Task column text containing [ ]', () => {
    const p = note('B', '## Tasks\n| Task | Status |\n| ---- | ------ |\n| check [ ] box | [ ] |\n')
    const todos = parseTodosFromNote(p, 'B.md').filter(t => t.format === 'table')
    const updated = applyMultipleDone(p, todos)
    // Only the Status cell should change; task text preserved
    expect(updated).toContain('check [ ] box')
    // The status cell should now be [x]
    const line = updated.split('\n').find(l => l.includes('check [ ] box'))
    expect(line).toContain('[x]')
    // Make sure the task text wasn't changed
    const cells = line.split('|').slice(1, -1).map(c => c.trim())
    expect(cells[0]).toBe('check [ ] box')
    expect(cells[1]).toBe('[x]')
  })
})
