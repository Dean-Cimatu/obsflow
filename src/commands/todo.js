import chalk from 'chalk'
import { readFileSync, writeFileSync, existsSync } from 'fs'
import { join, relative } from 'path'
import dayjs from 'dayjs'
import { loadConfig } from '../core/config.js'
import { validateVaultPath, getStateDir } from '../core/vault.js'
import { getDailyNotePath, ensureDailyNote, appendToTasksTable } from '../core/daily.js'
import { getIndex, tryIncrementalUpdate } from '../core/index.js'
import { pushToTrash } from '../core/trash.js'
import { parseTodosFromNote, sortAndAssignIds, applyMultipleDone } from '../core/todos.js'
import { resolveText } from './capture.js'
import { search } from 'fast-fuzzy'

const brand = chalk.hex('#7C3AED')
const teal  = chalk.hex('#0D9488')
const verbose = () => process.argv.includes('--verbose')

// ── registration ───────────────────────────────────────────────────────────

export function registerTodoCommands(program) {
  const todo = program
    .command('todo')
    .description('manage todos — or: obs todo "text" to capture a new task')

  todo.command('list')
    .description('list all open todos across the vault')
    .action(() => cmdList(collectAllTodos()))

  todo.command('today')
    .description("list today's daily-note todos")
    .action(cmdToday)

  todo.command('overdue')
    .description('list todos with a due date before today')
    .action(() => {
      const today = dayjs().format('YYYY-MM-DD')
      const todos = collectAllTodos().filter(t => t.dueDate && t.dueDate < today)
      cmdList(todos)
    })

  todo.command('project <name>')
    .description('list todos mentioning [[Project]]')
    .action((name) => {
      const todos = collectAllTodos().filter(t =>
        t.projects.some(p => p.toLowerCase().includes(name.toLowerCase()))
      )
      if (!todos.length) { console.log(chalk.dim(`  No todos for project matching "${name}".`)); return }
      cmdList(todos)
    })

  todo.command('done <ids...>')
    .description('mark todos complete by ID (list first to see IDs)')
    .action(cmdDone)

  // Default action: obs todo "text" captures to today's Tasks table
  todo
    .argument('[text]')
    .option('--no-context', 'skip project context auto-detection')
    .option('--quiet', 'suppress non-error output')
    .action(async (text, opts) => {
      text = await resolveText(text)
      if (!text) { todo.help(); return }
      const { config, vaultPath, stateDir } = loadEnv()
      const notePath = ensureDailyNote(vaultPath, config)
      const raw = readFileSync(notePath, 'utf8')
      let updated
      try {
        updated = appendToTasksTable(raw, text)
      } catch (err) {
        console.error(chalk.red(`✗ ${err.message}`)); process.exit(1)
      }
      writeFileSync(notePath, updated, 'utf8')
      tryIncrementalUpdate(vaultPath, stateDir, notePath)
      if (!opts.quiet) {
        console.log(teal('✓') + ` Task added → ${chalk.dim(notePath.split('/').pop())}`)
      }
    })
}

// ── command implementations ────────────────────────────────────────────────

function cmdList(rawTodos) {
  const todos = sortAndAssignIds(rawTodos)

  if (!todos.length) {
    console.log(chalk.dim('  No open todos found.'))
    return
  }

  const today = dayjs().format('YYYY-MM-DD')

  // Group by source for display, preserving ID sort order
  const bySource = new Map()
  for (const t of todos) {
    if (!bySource.has(t.relSource)) bySource.set(t.relSource, [])
    bySource.get(t.relSource).push(t)
  }

  const totalLabel = chalk.dim(`${todos.length} open`)
  console.log('\n' + brand('ObsFlow') + ' todos  ' + totalLabel + '\n')

  for (const [relPath, items] of bySource) {
    console.log('  ' + chalk.bold(relPath))
    for (const t of items) {
      const idTag = chalk.dim(`[${t.id}]`)
      const cleanText = stripMetaMarkers(t.text)
      const date = t.dueDate
        ? (t.dueDate < today ? chalk.red(`📅 ${t.dueDate}`) : chalk.yellow(`📅 ${t.dueDate}`))
        : ''
      const tags = t.tags.map(tag => chalk.cyan('#' + tag)).join(' ')
      const projects = t.projects.map(p => chalk.hex('#7C3AED')(`[[${p}]]`)).join(' ')
      const meta = [date, tags, projects].filter(Boolean).join(' ')
      const line = `  ${idTag} ${cleanText}` + (meta ? '  ' + meta : '')
      console.log(line)
    }
    console.log()
  }
}

function cmdToday() {
  const { config, vaultPath } = loadEnv()
  const folder = config.dailyNotesFolder || 'Daily Notes'
  const notePath = getDailyNotePath(vaultPath, folder)

  if (!existsSync(notePath)) {
    console.log(chalk.yellow('⚠  No daily note for today.') + chalk.dim("  Run obs daily to create it."))
    return
  }

  const relPath = relative(vaultPath, notePath)
  const todos = parseTodosFromNote(notePath, relPath)
  cmdList(todos)
}

function cmdDone(ids) {
  const { vaultPath, stateDir } = loadEnv()
  const numericIds = ids.map(n => parseInt(n, 10)).filter(n => !isNaN(n))
  if (!numericIds.length) { console.error(chalk.red('✗ No valid IDs given.')); process.exit(1) }

  const allTodos = sortAndAssignIds(collectAllTodos())
  const targets = allTodos.filter(t => numericIds.includes(t.id))

  if (!targets.length) {
    console.error(chalk.red(`✗ No todos found for ID(s): ${numericIds.join(', ')}`))
    process.exit(1)
  }

  // Check for IDs not found
  const foundIds = new Set(targets.map(t => t.id))
  for (const id of numericIds) {
    if (!foundIds.has(id)) console.warn(chalk.yellow(`⚠  ID ${id} not found, skipping.`))
  }

  // Group by source file — one trash backup + one write per file
  const byFile = new Map()
  for (const t of targets) {
    if (!byFile.has(t.source)) byFile.set(t.source, [])
    byFile.get(t.source).push(t)
  }

  for (const [filePath, fileTodos] of byFile) {
    pushToTrash(stateDir, filePath)
    const updated = applyMultipleDone(filePath, fileTodos)
    writeFileSync(filePath, updated, 'utf8')
    tryIncrementalUpdate(vaultPath, stateDir, filePath)
  }

  for (const t of targets) {
    console.log(teal('✓') + chalk.dim(` [${t.id}] `) + t.text)
  }
}

// ── helpers ────────────────────────────────────────────────────────────────

function collectAllTodos() {
  const { vaultPath, stateDir } = loadEnv()
  const idx = getIndex(vaultPath, stateDir, { verbose: verbose() })
  const todos = []

  for (const rec of Object.values(idx.notes)) {
    const absPath = join(vaultPath, rec.path)
    const noteTodos = parseTodosFromNote(absPath, rec.path)
    todos.push(...noteTodos)
  }

  return todos
}

function stripMetaMarkers(text) {
  return text
    .replace(/📅\s*\d{4}-\d{2}-\d{2}/g, '')
    .replace(/#[\w-]+/g, '')
    .replace(/@[\w.]+/g, '')
    .replace(/\[\[[^\]]+\]\]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

function loadEnv() {
  let config
  try { config = loadConfig() } catch (err) {
    console.error(chalk.red('✗ ' + err.message)); process.exit(1)
  }
  if (!config?.vaultPath) {
    console.error(chalk.red('✗ Vault not configured. Run obs init first.')); process.exit(1)
  }
  try { validateVaultPath(config.vaultPath) } catch (err) {
    console.error(chalk.red('✗ ' + err.message)); process.exit(1)
  }
  return { config, vaultPath: config.vaultPath, stateDir: getStateDir(config.vaultPath) }
}
