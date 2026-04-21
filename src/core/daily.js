import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import dayjs from 'dayjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
export const DEFAULT_TEMPLATE_PATH = join(__dirname, '..', 'templates', 'daily.md')

export function getDailyNotePath(vaultPath, dailyNotesFolder = 'Daily Notes', date = dayjs()) {
  return join(vaultPath, dailyNotesFolder, dayjs(date).format('YYYY-MM-DD') + '.md')
}

export function ensureDailyNote(vaultPath, config, date = dayjs()) {
  const folder = config.dailyNotesFolder || 'Daily Notes'
  const notePath = getDailyNotePath(vaultPath, folder, date)
  if (existsSync(notePath)) return notePath

  const templatePath = config.templates?.daily || DEFAULT_TEMPLATE_PATH
  let template
  try {
    template = readFileSync(templatePath, 'utf8')
  } catch {
    template = readFileSync(DEFAULT_TEMPLATE_PATH, 'utf8')
  }

  const content = renderTemplate(template, date)
  mkdirSync(dirname(notePath), { recursive: true })
  writeFileSync(notePath, content, 'utf8')
  return notePath
}

function ordinalSuffix(n) {
  const v = n % 100
  if (v >= 11 && v <= 13) return 'th'
  switch (v % 10) {
    case 1: return 'st'
    case 2: return 'nd'
    case 3: return 'rd'
    default: return 'th'
  }
}

export function renderTemplate(template, date) {
  const d = dayjs(date)
  const dayNum = parseInt(d.format('D'))
  const longDate = d.format('dddd') + ' ' + dayNum + ordinalSuffix(dayNum) + ' ' + d.format('MMMM YYYY')
  return template
    .replace(/\{\{date\}\}/g, d.format('YYYY-MM-DD'))
    .replace(/\{\{day\}\}/g, d.format('dddd'))
    .replace(/\{\{longDate\}\}/g, longDate)
}

// Returns array of { name, level, startLine, endLine } for every heading
export function parseSections(content) {
  const lines = content.split('\n')
  const sections = []
  let current = null

  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(#{1,6}) (.+)/)
    if (m) {
      if (current) {
        current.endLine = i
        sections.push(current)
      }
      current = { level: m[1].length, name: m[2].trim(), startLine: i, endLine: lines.length }
    }
  }
  if (current) {
    current.endLine = lines.length
    sections.push(current)
  }
  return sections
}

// Returns { startLine, endLine } where startLine is the heading line and endLine is
// the line index of the next same-or-higher-level heading (exclusive), or EOF.
export function findSection(content, sectionName) {
  const lines = content.split('\n')
  let startLine = -1
  let level = 2

  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(#{1,6}) (.+)/)
    if (m && m[2].trim() === sectionName) {
      startLine = i
      level = m[1].length
      break
    }
  }
  if (startLine === -1) return null

  let endLine = lines.length
  for (let i = startLine + 1; i < lines.length; i++) {
    const m = lines[i].match(/^(#{1,6}) /)
    if (m && m[1].length <= level) {
      endLine = i
      break
    }
  }
  return { startLine, endLine, level }
}

// Inserts text as a new line inside the named section, before trailing blank lines.
export function appendToSection(content, sectionName, text) {
  const section = findSection(content, sectionName)
  if (!section) throw new SectionNotFoundError(sectionName)

  const lines = content.split('\n')
  let insertAt = section.endLine

  // back up past trailing blank lines (but never past the heading line itself)
  while (insertAt > section.startLine + 1 && lines[insertAt - 1].trim() === '') {
    insertAt--
  }

  const newLines = [...lines]
  newLines.splice(insertAt, 0, text)
  return newLines.join('\n')
}

// Appends a new row to the markdown table under ## Tasks.
export function appendToTasksTable(content, taskText) {
  const section = findSection(content, 'Tasks')
  if (!section) throw new SectionNotFoundError('Tasks')

  const lines = content.split('\n')
  let lastTableLine = -1

  for (let i = section.startLine; i < section.endLine; i++) {
    if (lines[i].trim().startsWith('|')) lastTableLine = i
  }

  if (lastTableLine === -1) {
    throw new Error(
      'No table found under ## Tasks in daily note.\nFix: run obs daily to regenerate from template (original will be backed up to trash).'
    )
  }

  const newLines = [...lines]
  newLines.splice(lastTableLine + 1, 0, `| ${taskText} | [ ] |`)
  return newLines.join('\n')
}

export class SectionNotFoundError extends Error {
  constructor(sectionName) {
    super(
      `Section "## ${sectionName}" not found in daily note.\nFix: run obs daily to regenerate from template (original will be backed up to trash).`
    )
    this.name = 'SectionNotFoundError'
    this.sectionName = sectionName
  }
}
