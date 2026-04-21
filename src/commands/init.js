import chalk from 'chalk'
import boxen from 'boxen'
import { input, select, confirm } from '@inquirer/prompts'
import { existsSync } from 'fs'
import { loadConfig, saveConfig, DEFAULT_CONFIG, CONFIG_PATH } from '../core/config.js'
import { scanForVaults, validateVaultPath, ensureStateDir } from '../core/vault.js'
import { checkForUpdate } from '../core/update-check.js'

const brand = chalk.hex('#7C3AED')
const teal = chalk.hex('#0D9488')
const yellow = chalk.yellow

export default async function init() {
  const existingConfig = tryLoadConfig()

  if (existingConfig && existingConfig.vaultPath) {
    console.log(yellow('⚠  ObsFlow is already configured.'))
    const redo = await confirm({
      message: `Reconfigure? Current vault: ${chalk.dim(existingConfig.vaultPath)}`,
      default: false
    })
    if (!redo) {
      console.log(chalk.dim('  No changes made.'))
      return
    }
  }

  console.log(boxen(
    brand('ObsFlow') + ' setup wizard\n' + chalk.dim('Let\'s point ObsFlow at your Obsidian vault.'),
    { padding: 1, margin: 1, borderColor: '#7C3AED', borderStyle: 'round' }
  ))

  const vaultPath = await resolveVaultPath(existingConfig)

  // validate
  try {
    validateVaultPath(vaultPath)
  } catch (err) {
    console.error(chalk.red('✗ ' + err.message))
    process.exit(1)
  }

  const editor = await input({
    message: 'Default editor command:',
    default: existingConfig?.editor ?? (process.env.EDITOR || 'vim')
  })

  const gitEnabled = await confirm({
    message: 'Enable git sync for the vault?',
    default: existingConfig?.git?.enabled ?? false
  })

  let autoCommit = false
  if (gitEnabled) {
    autoCommit = await confirm({
      message: 'Auto-commit on every write?',
      default: existingConfig?.git?.autoCommit ?? false
    })
  }

  const config = {
    ...DEFAULT_CONFIG,
    vaultPath,
    editor,
    git: { enabled: gitEnabled, autoCommit }
  }

  saveConfig(config)
  ensureStateDir(vaultPath)

  console.log(boxen(
    teal('✓ ObsFlow initialised\n') +
    `  Vault   ${chalk.dim(vaultPath)}\n` +
    `  Editor  ${chalk.dim(editor)}\n` +
    `  Git     ${chalk.dim(gitEnabled ? (autoCommit ? 'enabled, auto-commit on' : 'enabled') : 'disabled')}\n` +
    `  Config  ${chalk.dim(CONFIG_PATH)}`,
    { padding: 1, margin: 1, borderColor: '#0D9488', borderStyle: 'round' }
  ))

  checkForUpdate().then(hint => {
    if (hint) console.log('\n' + chalk.dim('  💡 ' + hint))
  }).catch(() => {})
}

async function resolveVaultPath(existingConfig) {
  const vaults = scanForVaults()

  if (vaults.length === 1) {
    const confirmed = await confirm({
      message: `Found vault at ${chalk.cyan(vaults[0])} — use it?`,
      default: true
    })
    if (confirmed) return vaults[0]
  }

  if (vaults.length > 1) {
    const choices = vaults.map(v => ({ name: v, value: v }))
    choices.push({ name: 'Enter path manually…', value: '__manual__' })
    const picked = await select({
      message: 'Multiple vaults found — pick one:',
      choices
    })
    if (picked !== '__manual__') return picked
  }

  return await input({
    message: 'Path to your Obsidian vault:',
    default: existingConfig?.vaultPath ?? '',
    validate: v => {
      if (!v) return 'Path is required'
      if (!existsSync(v)) return `Directory not found: ${v}`
      return true
    }
  })
}

function tryLoadConfig() {
  try {
    return loadConfig()
  } catch {
    return null
  }
}
