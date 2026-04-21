import chalk from 'chalk'
import { loadConfig, saveConfig, validateConfig, setConfigKey, CONFIG_PATH } from '../core/config.js'
import { checkForUpdate } from '../core/update-check.js'

const brand = chalk.hex('#7C3AED')
const teal = chalk.hex('#0D9488')

export function registerConfigCommands(program) {
  const cfg = program
    .command('config')
    .description('view and update ObsFlow configuration')

  cfg
    .command('show')
    .description('print all config values')
    .action(cmdConfigShow)

  cfg
    .command('set <key> <value>')
    .description('set a config value (supports dot notation: git.enabled)')
    .action(cmdConfigSet)
}

function cmdConfigShow() {
  let config
  try {
    config = loadConfig()
  } catch (err) {
    console.error(chalk.red('✗ ' + err.message))
    process.exit(1)
  }

  if (!config) {
    console.error(chalk.red('✗ No config found at ' + CONFIG_PATH))
    console.error(chalk.dim('  Fix: run obs init to create it.'))
    process.exit(1)
  }

  const errors = validateConfig(config)
  if (errors.length) {
    console.error(chalk.red('✗ Config has issues:'))
    for (const e of errors) console.error(chalk.red('  · ' + e))
    console.error(chalk.dim('  Fix: run obs init to regenerate, or edit ' + CONFIG_PATH))
  }

  console.log('\n' + brand('ObsFlow') + ' config  ' + chalk.dim(CONFIG_PATH) + '\n')

  printRow('vaultPath', config.vaultPath || chalk.dim('(not set)'))
  printRow('editor', config.editor)
  printRow('dailyNotesFolder', config.dailyNotesFolder || chalk.dim('Daily Notes'))
  printRow('git.enabled', String(config.git.enabled))
  printRow('git.autoCommit', String(config.git.autoCommit))
  printRow('templates.daily', config.templates.daily || chalk.dim('(default)'))
  console.log()

  checkForUpdate().then(hint => {
    if (hint) console.log(chalk.dim('  💡 ' + hint) + '\n')
  }).catch(() => {})
}

function cmdConfigSet(key, value) {
  let config
  try {
    config = loadConfig()
  } catch (err) {
    console.error(chalk.red('✗ ' + err.message))
    process.exit(1)
  }

  if (!config) {
    console.error(chalk.red('✗ No config found.'))
    console.error(chalk.dim('  Fix: run obs init first.'))
    process.exit(1)
  }

  const ALLOWED_KEYS = [
    'vaultPath', 'editor', 'dailyNotesFolder',
    'git.enabled', 'git.autoCommit',
    'templates.daily'
  ]

  if (!ALLOWED_KEYS.includes(key)) {
    console.error(chalk.red(`✗ Unknown config key: ${key}`))
    console.error(chalk.dim('  Valid keys: ' + ALLOWED_KEYS.join(', ')))
    process.exit(1)
  }

  setConfigKey(config, key, value)
  saveConfig(config)
  console.log(teal(`✓ Config updated`) + `  ${chalk.bold(key)} = ${value}`)
}

function printRow(key, value) {
  console.log(`  ${chalk.bold(key.padEnd(20))} ${value}`)
}
