import chalk from 'chalk'
import { execSync, spawnSync } from 'child_process'
import { join } from 'path'
import { existsSync } from 'fs'
import { loadConfig } from '../core/config.js'
import { validateVaultPath, getStateDir } from '../core/vault.js'

const teal  = chalk.hex('#0D9488')
const brand = chalk.hex('#7C3AED')

// ── registration ───────────────────────────────────────────────────────────

export function registerSyncCommands(program) {
  program
    .command('sync')
    .description('git pull + add + commit + push the vault (requires git repo)')
    .option('-m, --message <msg>', 'commit message', 'vault sync')
    .option('--push', 'push after commit (default: push always)', true)
    .option('--no-push', 'commit but skip push')
    .option('--pull-only', 'only pull, do not commit or push')
    .action(cmdSync)
}

// ── command ────────────────────────────────────────────────────────────────

async function cmdSync(opts) {
  const { vaultPath } = loadEnv()

  if (!existsSync(join(vaultPath, '.git'))) {
    console.error(chalk.red('✗ Vault is not a git repository.'))
    console.error(chalk.dim('  Run: git init && git remote add origin <url>'))
    process.exit(1)
  }

  console.log('\n' + brand('ObsFlow') + chalk.bold(' sync') + '\n')

  const run = (cmd, label) => {
    process.stdout.write('  ' + chalk.dim(label + '…'))
    const result = spawnSync(cmd, { shell: true, cwd: vaultPath, encoding: 'utf8' })
    if (result.status !== 0) {
      process.stdout.write('\n')
      console.error(chalk.red(`  ✗ ${label} failed`))
      if (result.stderr?.trim()) console.error(chalk.dim('    ' + result.stderr.trim().split('\n').join('\n    ')))
      process.exit(1)
    }
    process.stdout.write(' ' + teal('✓') + '\n')
    return result.stdout?.trim()
  }

  // Pull
  run('git pull --rebase --autostash', 'pull')

  if (opts.pullOnly) {
    console.log()
    return
  }

  // Stage all
  const statusOut = spawnSync('git status --porcelain', { shell: true, cwd: vaultPath, encoding: 'utf8' })
  const hasChanges = statusOut.stdout?.trim().length > 0

  if (!hasChanges) {
    console.log(chalk.dim('  Nothing to commit — vault is up to date.\n'))
    return
  }

  run('git add -A', 'stage')

  const msg = opts.message || 'vault sync'
  run(`git commit -m ${JSON.stringify(msg)}`, 'commit')

  if (opts.push) {
    run('git push', 'push')
  }

  console.log()
  console.log(teal('✓') + chalk.dim('  Vault synced.'))
  console.log()
}

// ── internal ───────────────────────────────────────────────────────────────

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
