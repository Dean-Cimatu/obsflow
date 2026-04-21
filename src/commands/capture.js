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

const teal = chalk.hex('#0D9488')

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
      text = await applyProjectContext(text, vaultPath, opts)
      const noteTitles = getVaultNoteTitles(vaultPath)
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
      text = await applyProjectContext(text, vaultPath, opts)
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
      // append to subsection (e.g. Learning Log → Key insights)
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

  if (!opts.quiet) {
    const target = result.subsection
      ? `${result.section} → ${result.subsection}`
      : result.section
    console.log(teal('✓') + ` Appended to ${chalk.bold(target)} → ${chalk.dim(require_daily_name(notePath))}`)
  }
}

function require_daily_name(notePath) {
  return notePath.split('/').slice(-1)[0]
}

async function applyProjectContext(text, vaultPath, opts) {
  if (opts.context === false) return text
  try {
    const project = detectProject(vaultPath)
    if (project) return text + ` [[${project}]]`
  } catch {
    // best-effort; never block capture
  }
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
  try {
    config = loadConfig()
  } catch (err) {
    console.error(chalk.red('✗ ' + err.message))
    process.exit(1)
  }
  if (!config || !config.vaultPath) {
    console.error(chalk.red('✗ Vault not configured.'))
    console.error(chalk.dim('  Fix: run obs init first.'))
    process.exit(1)
  }
  try {
    validateVaultPath(config.vaultPath)
  } catch (err) {
    console.error(chalk.red('✗ ' + err.message))
    process.exit(1)
  }
  const vaultPath = config.vaultPath
  const stateDir = getStateDir(vaultPath)
  return { config, vaultPath, stateDir }
}

function die(msg) {
  console.error(chalk.red('✗ ' + msg))
  process.exit(1)
}
