import { readFileSync } from 'fs'
import dayjs from 'dayjs'

const CHECKBOX_RE = /^(\s*)-\s*\[ \]\s+(.+)$/
const DATE_RE = /📅\s*(\d{4}-\d{2}-\d{2})/
const TAG_RE = /#([\w-]+)/g
const MENTION_RE = /@([\w.]+)/g
const PROJECT_RE = /\[\[([^\]]+)\]\]/g

// ── public API ─────────────────────────────────────────────────────────────

// Parse all open todos from a single note file.
// Returns raw records (no id yet).
export function parseTodosFromNote(notePath, relPath) {
  let raw
  try { raw = readFileSync(notePath, 'utf8') } catch { return [] }

  const lines = raw.split('\n')
  const todos = []
  let inCodeFence = false

  // Track which line ranges belong to the ## Tasks table to avoid double-counting
  const taskTableLines = getTaskTableLineRange(lines)

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line.trimStart().startsWith('```')) { inCodeFence = !inCodeFence; continue }
    if (inCodeFence) continue
    if (taskTableLines && i >= taskTableLines.start && i <= taskTableLines.end) continue

    const m = line.match(CHECKBOX_RE)
    if (m) {
      const text = m[2].trim()
      todos.push({ text, done: false, source: notePath, relSource: relPath,
        lineIndex: i, format: 'checkbox', statusColIndex: null, ...extractMetadata(text) })
    }
  }

  // Parse table todos in ## Tasks section
  const tableTodos = parseTasksTable(lines, notePath, relPath)
  todos.push(...tableTodos)

  return todos
}

// Sort todos and assign 1-based IDs.
// Order: overdue (asc date) → due today → undated/future (asc relSource).
export function sortAndAssignIds(todos) {
  const today = dayjs().format('YYYY-MM-DD')
  const overdue = todos.filter(t => t.dueDate && t.dueDate < today)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.relSource.localeCompare(b.relSource))
  const dueToday = todos.filter(t => t.dueDate === today)
    .sort((a, b) => a.relSource.localeCompare(b.relSource))
  const other = todos.filter(t => !t.dueDate || t.dueDate > today)
    .sort((a, b) => a.relSource.localeCompare(b.relSource))

  return [...overdue, ...dueToday, ...other].map((t, i) => ({ ...t, id: i + 1 }))
}

// Return updated file content with the todo's checkbox/cell flipped to [x].
// Does NOT write to disk — caller handles I/O and trash.
export function applyDone(notePath, todo) {
  const raw = readFileSync(notePath, 'utf8')
  const lines = raw.split('\n')

  if (todo.format === 'checkbox') {
    // Replace only the leading [ ] on that line
    lines[todo.lineIndex] = lines[todo.lineIndex].replace(/\[ \]/, '[x]')
  } else {
    // Replace [ ] in the exact Status column cell
    const parts = lines[todo.lineIndex].split('|')
    const cellIdx = todo.statusColIndex + 1 // +1 because line starts with |→ empty leading element
    if (parts[cellIdx] !== undefined) {
      parts[cellIdx] = parts[cellIdx].replace('[ ]', '[x]')
      lines[todo.lineIndex] = parts.join('|')
    }
  }

  return lines.join('\n')
}

// Apply multiple done-marks to a single file in one pass (reverse line order for safety).
export function applyMultipleDone(notePath, todosInFile) {
  const raw = readFileSync(notePath, 'utf8')
  const lines = raw.split('\n')

  // sort descending so line numbers stay valid as we mutate
  const sorted = [...todosInFile].sort((a, b) => b.lineIndex - a.lineIndex)

  for (const todo of sorted) {
    if (todo.format === 'checkbox') {
      lines[todo.lineIndex] = lines[todo.lineIndex].replace(/\[ \]/, '[x]')
    } else {
      const parts = lines[todo.lineIndex].split('|')
      const cellIdx = todo.statusColIndex + 1
      if (parts[cellIdx] !== undefined) {
        parts[cellIdx] = parts[cellIdx].replace('[ ]', '[x]')
        lines[todo.lineIndex] = parts.join('|')
      }
    }
  }

  return lines.join('\n')
}

// ── metadata ───────────────────────────────────────────────────────────────

export function extractMetadata(text) {
  const dateMatch = text.match(DATE_RE)
  const dueDate = dateMatch ? dateMatch[1] : null
  const tags = [...text.matchAll(TAG_RE)].map(m => m[1])
  const mentions = [...text.matchAll(MENTION_RE)].map(m => m[1])
  const projects = [...text.matchAll(PROJECT_RE)].map(m => m[1])
  return { dueDate, tags, mentions, projects }
}

// ── internal helpers ───────────────────────────────────────────────────────

function parseTasksTable(lines, notePath, relPath) {
  const todos = []
  let inTasksSection = false
  let taskCol = 0
  let statusCol = 1
  let headerParsed = false
  let pastSeparator = false

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]

    if (/^##\s+Tasks\s*$/.test(line)) { inTasksSection = true; continue }
    if (inTasksSection && /^#{1,6}\s/.test(line)) break

    if (!inTasksSection) continue

    if (!headerParsed && line.trim().startsWith('|')) {
      const cols = splitCells(line)
      const ti = cols.findIndex(c => c.toLowerCase() === 'task')
      const si = cols.findIndex(c => c.toLowerCase() === 'status')
      if (ti !== -1) taskCol = ti
      if (si !== -1) statusCol = si
      headerParsed = true
      continue
    }

    if (headerParsed && !pastSeparator) {
      if (line.includes('---')) { pastSeparator = true }
      continue
    }

    if (pastSeparator && line.trim().startsWith('|')) {
      const cells = splitCells(line)
      const taskText = cells[taskCol] ?? ''
      const statusText = (cells[statusCol] ?? '').trim()
      if (statusText !== '[ ]') continue
      todos.push({
        text: taskText.trim(),
        done: false,
        source: notePath,
        relSource: relPath,
        lineIndex: i,
        format: 'table',
        statusColIndex: statusCol,
        ...extractMetadata(taskText.trim())
      })
    }
  }

  return todos
}

function getTaskTableLineRange(lines) {
  let start = -1
  let end = -1
  let inSection = false

  for (let i = 0; i < lines.length; i++) {
    if (/^##\s+Tasks\s*$/.test(lines[i])) { inSection = true; start = i; continue }
    if (inSection && /^#{1,6}\s/.test(lines[i])) { end = i - 1; break }
  }
  if (inSection && end === -1) end = lines.length - 1
  if (start === -1) return null
  return { start, end }
}

function splitCells(line) {
  // '| A | B |' → split → ['', ' A ', ' B ', ''] → slice(1,-1) → ['A', 'B']
  return line.split('|').slice(1, -1).map(c => c.trim())
}
