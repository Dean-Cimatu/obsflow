import chalk from 'chalk'
import { copyFileSync, existsSync } from 'fs'
import { basename } from 'path'
import { loadConfig } from '../core/config.js'
import { validateVaultPath, getStateDir } from '../core/vault.js'
import { popUndo, peekUndo, listTrash, clearTrash } from '../core/trash.js'

const teal = chalk.hex('#0D9488')

export function registerUndoCommands(program) {
  program
    .command('undo')
    .description('restore the last trashed file to its original location')
    .action(cmdUndo)

  const trash = program
    .command('trash')
    .description('inspect and manage the trash folder')

  trash
    .command('list')
    .description('list files in trash')
    .action(cmdTrashList)

  trash
    .command('clear')
    .description('permanently delete all files in trash')
    .action(cmdTrashClear)
}

async function cmdUndo() {
  const { config, stateDir } = loadEnv()
  const entry = peekUndo(stateDir)

  if (!entry) {
    console.log(chalk.yellow('⚠  Nothing to undo — trash stack is empty.'))
    return
  }

  if (!existsSync(entry.trashPath)) {
    console.error(chalk.red(`✗ Trash file missing: ${entry.trashPath}`))
    console.error(chalk.dim('  The stack entry exists but the file was deleted. Popping anyway.'))
    popUndo(stateDir)
    return
  }

  copyFileSync(entry.trashPath, entry.originalPath)
  popUndo(stateDir)

  console.log(teal('✓ Restored') + `  ${chalk.dim(entry.originalPath)}`)
}

function cmdTrashList() {
  const { stateDir } = loadEnv()
  const files = listTrash(stateDir)

  if (files.length === 0) {
    console.log(chalk.dim('  Trash is empty.'))
    return
  }

  console.log(chalk.bold('\n  Trash (' + files.length + ' file' + (files.length !== 1 ? 's' : '') + ')\n'))
  for (const f of files) {
    console.log('  ' + chalk.dim(basename(f)))
  }
  console.log()
}

function cmdTrashClear() {
  const { stateDir } = loadEnv()
  const count = clearTrash(stateDir)
  console.log(teal(`✓ Cleared trash`) + `  ${count} file${count !== 1 ? 's' : ''} removed`)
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

  const stateDir = getStateDir(config.vaultPath)
  return { config, stateDir }
}
