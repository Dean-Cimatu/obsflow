import chalk from 'chalk'
import { loadConfig } from '../core/config.js'
import { validateVaultPath, getStateDir } from '../core/vault.js'
import { buildIndex, loadIndex, saveIndex } from '../core/index.js'
import { checkForUpdate } from '../core/update-check.js'

const brand = chalk.hex('#7C3AED')
const teal = chalk.hex('#0D9488')

export function registerIndexCommands(program) {
  const idx = program
    .command('index')
    .description('manage the vault search index')

  idx
    .command('rebuild')
    .description('full rebuild of the vault index')
    .action(cmdRebuild)

  idx
    .command('stats')
    .description('print index statistics')
    .action(cmdStats)
}

function cmdRebuild() {
  const { vaultPath, stateDir } = loadEnv()
  process.stdout.write(chalk.dim('Building index…\n'))
  const index = buildIndex(vaultPath)
  saveIndex(stateDir, index)
  const n = Object.keys(index.notes).length
  const linkCount = Object.values(index.notes).reduce((s, r) => s + r.outgoingLinks.length, 0)
  console.log(
    teal('✓ Index built') +
    chalk.dim(`  ${n} notes  ${linkCount} links  ${index.elapsed}ms`)
  )
}

function cmdStats() {
  const { stateDir } = loadEnv()
  const index = loadIndex(stateDir)

  if (!index) {
    console.log(chalk.yellow('⚠  No index found.') + chalk.dim('  Run obs index rebuild first.'))
    return
  }

  const notes = Object.values(index.notes)
  const noteCount = notes.length
  const linkCount = notes.reduce((s, r) => s + r.outgoingLinks.length, 0)
  const backlinkCount = notes.reduce((s, r) => s + r.incomingLinks.length, 0)
  const tagCount = new Set(notes.flatMap(r => r.tags)).size
  const wordCount = notes.reduce((s, r) => s + r.wordCount, 0)
  const builtAt = new Date(index.builtAt).toLocaleString()

  console.log('\n' + brand('ObsFlow') + ' index\n')
  row('Notes', noteCount)
  row('Outgoing links', linkCount)
  row('Backlinks', backlinkCount)
  row('Tags', tagCount)
  row('Total words', wordCount.toLocaleString())
  row('Built', builtAt)
  row('Build time', index.elapsed + 'ms')
  console.log()

  checkForUpdate().then(hint => {
    if (hint) console.log(chalk.dim('  💡 ' + hint) + '\n')
  }).catch(() => {})
}

function row(label, value) {
  console.log('  ' + chalk.bold(label.padEnd(18)) + value)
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
