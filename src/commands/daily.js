import chalk from 'chalk'
import { existsSync, readFileSync } from 'fs'
import dayjs from 'dayjs'
import { confirm } from '@inquirer/prompts'
import { loadConfig } from '../core/config.js'
import { validateVaultPath, getStateDir } from '../core/vault.js'
import { getDailyNotePath, ensureDailyNote } from '../core/daily.js'
import { renderMarkdown } from '../core/render.js'
import { openInEditor, openInObsidian } from '../core/editor.js'

const teal = chalk.hex('#0D9488')
const violet = chalk.hex('#7C3AED')

export function registerDailyCommands(program) {
  program
    .command('daily')
    .description("create today's daily note from template if it doesn't exist")
    .action(async () => {
      const { config, vaultPath } = loadEnv()
      const folder = config.dailyNotesFolder || 'Daily Notes'
      const notePath = getDailyNotePath(vaultPath, folder)

      if (existsSync(notePath)) {
        console.log(chalk.dim(`Today's note already exists: ${notePath.split('/').pop()}`))
        return
      }

      ensureDailyNote(vaultPath, config)
      console.log(teal('✓ Created') + chalk.dim(` ${notePath.split('/').pop()}`))
    })

  program
    .command('today')
    .description("print today's daily note to the terminal")
    .action(async () => {
      const { config, vaultPath } = loadEnv()
      const folder = config.dailyNotesFolder || 'Daily Notes'
      const notePath = getDailyNotePath(vaultPath, folder)

      if (!existsSync(notePath)) {
        console.log(chalk.yellow("⚠  No daily note for today."))
        let create
        try {
          create = await confirm({ message: 'Create from template now?', default: true })
        } catch {
          return
        }
        if (!create) return
        ensureDailyNote(vaultPath, config)
        console.log(teal('✓ Created') + chalk.dim(` ${notePath.split('/').pop()}\n`))
      }

      const content = readFileSync(notePath, 'utf8')
      process.stdout.write(renderMarkdown(content))
    })

  program
    .command('yesterday')
    .description("print yesterday's daily note to the terminal")
    .option('--days <n>', 'look back N days instead of 1', (v) => parseInt(v, 10), 1)
    .action(async (opts) => {
      const { config, vaultPath } = loadEnv()
      const folder = config.dailyNotesFolder || 'Daily Notes'
      const date = dayjs().subtract(opts.days, 'day')
      const notePath = getDailyNotePath(vaultPath, folder, date)

      if (!existsSync(notePath)) {
        const dateStr = date.format('dddd YYYY-MM-DD')
        console.log(chalk.yellow(`⚠  No daily note for ${dateStr}.`))
        if (opts.days === 1) {
          console.log(chalk.dim('  Hint: use --days 2 to look further back (useful on Mondays).'))
        }
        return
      }

      const content = readFileSync(notePath, 'utf8')
      process.stdout.write(renderMarkdown(content))
    })

  program
    .command('edit <target>')
    .description("open a note in \\$EDITOR — target: 'today' or a note name")
    .action(async (target) => {
      const { config, vaultPath } = loadEnv()
      const notePath = resolveTarget(target, config, vaultPath)
      openInEditor(notePath, config.editor)
    })

  program
    .command('open <target>')
    .description("open a note in Obsidian — target: 'today' or a note name")
    .action(async (target) => {
      const { config, vaultPath } = loadEnv()
      const notePath = resolveTarget(target, config, vaultPath)
      openInObsidian(vaultPath, notePath)
      const fname = notePath.split('/').pop()
      console.log(teal('✓ Opened in Obsidian') + chalk.dim(` ${fname}`))
    })
}

// ── helpers ────────────────────────────────────────────────────────────────

function resolveTarget(target, config, vaultPath) {
  if (target === 'today') {
    const folder = config.dailyNotesFolder || 'Daily Notes'
    return ensureDailyNote(vaultPath, config)
  }
  // placeholder for Stage 4 fuzzy-note resolution
  console.error(chalk.red(`✗ Unknown target: "${target}". Full note search arrives in a later stage.`))
  process.exit(1)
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
  return { config, vaultPath: config.vaultPath, stateDir: getStateDir(config.vaultPath) }
}
