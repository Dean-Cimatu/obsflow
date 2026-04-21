import chalk from 'chalk'
import { readFileSync, writeFileSync } from 'fs'
import dayjs from 'dayjs'
import { loadConfig } from '../core/config.js'
import { validateVaultPath, getStateDir } from '../core/vault.js'
import {
  ensureDailyNote,
  appendToSection,
  appendToTasksTable,
  SectionNotFoundError
} from '../core/daily.js'
import { classify } from '../core/classifier.js'
import { detectProject, getVaultNoteTitles } from '../core/project.js'
import { tryIncrementalUpdate, getIndex, getTitlesFromIndex } from '../core/index.js'

const teal = chalk.hex('#0D9488')
const verbose = () => process.argv.includes('--verbose')

export function registerCaptureCommands(program) {
  // Default: obs "text" — classifier routing
  program
    .argument('[text]')
    .option('--no-context', 'skip project context auto-detection')
    .option('--quiet', 'suppress non-error output')
    .action(async (text, opts) => {
      text = await resolveText(text)
      if (!text) { program.help(); return }
      const { config, vaultPath, stateDir } = loadEnv()
      const idx = getIndex(vaultPath, stateDir, { verbose: verbose() })
      text = await applyProjectContext(text, vaultPath, stateDir, opts)
      const noteTitles = getTitlesFromIndex(idx)
      const result = classify(text, { knownProjects: noteTitles })
      await writeCapture(config, vaultPath, stateDir, result, opts)
    })

  program
    .command('todo [text]')
    .description("add a task to today's Tasks table")
    .option('--no-context', 'skip project context auto-detection')
    .option('--quiet', 'suppress non-error output')
    .action(async (text, opts) => {
      text = await resolveText(text)
      if (!text) { die('No text provided.') }
      const { config, vaultPath, stateDir } = loadEnv()
      text = await applyProjectContext(text, vaultPath, stateDir, opts)
      await writeCapture(config, vaultPath, stateDir, { section: 'Tasks', text, mode: 'table' }, opts)
    })

  program
    .command('log [text]')
    .description("add a timestamped log entry to today's daily note")
    .option('--quiet', 'suppress non-error output')
    .action(async (text, opts) => {
      text = await resolveText(text)
      if (!text) { die('No text provided.') }
      const { config, vaultPath, stateDir } = loadEnv()
      const hhmm = dayjs().format('HH:mm')
      const formatted = `- ${hhmm} — ${text}`
      await writeCapture(config, vaultPath, stateDir, { section: 'Quick Capture', text: formatted, mode: 'bullet' }, opts)
    })

  program
    .command('note [text]')
    .description('capture a note to Quick Capture')
    .option('--no-context', 'skip project context auto-detection')
    .option('--quiet', 'suppress non-error output')
    .action(async (text, opts) => {
      text = await resolveText(text)
      if (!text) { die('No text provided.') }
      const { config, vaultPath, stateDir } = loadEnv()
      text = await applyProjectContext(text, vaultPath, opts)
      await writeCapture(config, vaultPath, stateDir, { section: 'Quick Capture', text: `- ${text}`, mode: 'bullet' }, opts)
    })

  program
    .command('idea [text]')
    .description('capture an idea to Quick Capture')
    .option('--no-context', 'skip project context auto-detection')
    .option('--quiet', 'suppress non-error output')
    .action(async (text, opts) => {
      text = await resolveText(text)
      if (!text) { die('No text provided.') }
      const { config, vaultPath, stateDir } = loadEnv()
      text = await applyProjectContext(text, vaultPath, opts)
      await writeCapture(config, vaultPath, stateDir, { section: 'Quick Capture', text: `- idea: ${text}`, mode: 'bullet' }, opts)
    })
}

// ── helpers ────────────────────────────────────────────────────────────────

async function writeCapture(config, vaultPath, stateDir, result, opts) {
  const notePath = ensureDailyNote(vaultPath, config)
  const raw = readFileSync(notePath, 'utf8')

  let updated
  try {
    if (result.mode === 'table') {
      updated = appendToTasksTable(raw, result.text)
    } else if (result.subsection) {
      updated = appendToSection(raw, result.subsection, result.text)
    } else {
      updated = appendToSection(raw, result.section, result.text)
    }
  } catch (err) {
    if (err.name === 'SectionNotFoundError') {
      console.error(chalk.red(`✗ ${err.message}`))
      process.exit(1)
    }
    throw err
  }

  writeFileSync(notePath, updated, 'utf8')
  tryIncrementalUpdate(vaultPath, stateDir, notePath)

  if (!opts.quiet) {
    const target = result.subsection
      ? `${result.section} → ${result.subsection}`
      : result.section
    console.log(teal('✓') + ` Appended to ${chalk.bold(target)} → ${chalk.dim(notePath.split('/').pop())}`)
  }
}

async function applyProjectContext(text, vaultPath, stateDir, opts) {
  if (opts.context === false) return text
  try {
    const project = detectProject(vaultPath, process.cwd(), 0.8, stateDir)
    if (project) return text + ` [[${project}]]`
  } catch { /* best-effort */ }
  return text
}

export async function resolveText(arg) {
  if (arg) return arg.trim()
  if (!process.stdin.isTTY) {
    return new Promise((resolve, reject) => {
      let data = ''
      process.stdin.setEncoding('utf8')
      process.stdin.on('data', chunk => { data += chunk })
      process.stdin.on('end', () => resolve(data.trim()))
      process.stdin.on('error', reject)
    })
  }
  return null
}

function loadEnv() {
  let config
  try { config = loadConfig() } catch (err) {
    console.error(chalk.red('✗ ' + err.message)); process.exit(1)
  }
  if (!config?.vaultPath) {
    console.error(chalk.red('✗ Vault not configured.'))
    console.error(chalk.dim('  Fix: run obs init first.')); process.exit(1)
  }
  try { validateVaultPath(config.vaultPath) } catch (err) {
    console.error(chalk.red('✗ ' + err.message)); process.exit(1)
  }
  return { config, vaultPath: config.vaultPath, stateDir: getStateDir(config.vaultPath) }
}

function die(msg) {
  console.error(chalk.red('✗ ' + msg)); process.exit(1)
}
