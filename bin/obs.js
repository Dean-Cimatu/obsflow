#!/usr/bin/env node

import { program } from 'commander'
import chalk from 'chalk'
import { createRequire } from 'module'
import { fileURLToPath } from 'url'
import { readFileSync } from 'fs'
import { join, dirname } from 'path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8'))

const brand = chalk.hex('#7C3AED')
const dim = chalk.dim

program
  .name('obs')
  .description(brand('ObsFlow') + dim(' — frictionless Obsidian vault CLI'))
  .version(pkg.version, '-v, --version', 'print version')
  .option('--verbose', 'enable verbose output')
  .addHelpText('beforeAll', brand('\n  ObsFlow') + ' v' + pkg.version + '\n')

// init
const { default: initCmd } = await import('../src/commands/init.js')
program
  .command('init')
  .description('first-run wizard — create config and vault state folder')
  .action(initCmd)

// config
const { registerConfigCommands } = await import('../src/commands/config.js')
registerConfigCommands(program)

// undo / trash
const { registerUndoCommands } = await import('../src/commands/undo.js')
registerUndoCommands(program)

// index rebuild / stats
const { registerIndexCommands } = await import('../src/commands/index.js')
registerIndexCommands(program)

// daily / today / yesterday / edit / open
const { registerDailyCommands } = await import('../src/commands/daily.js')
registerDailyCommands(program)

// todo list / today / overdue / project / done (+ default capture)
const { registerTodoCommands } = await import('../src/commands/todo.js')
registerTodoCommands(program)

// append / append-to
const { registerAppendCommands } = await import('../src/commands/append.js')
registerAppendCommands(program)

// bulk ops — rename / move / retag
const { registerBulkCommands } = await import('../src/commands/bulk.js')
registerBulkCommands(program)

// audit — broken links / orphans / empty / duplicates
const { registerAuditCommands } = await import('../src/commands/audit.js')
registerAuditCommands(program)

// search — full-text search across vault
const { registerSearchCommands } = await import('../src/commands/search.js')
registerSearchCommands(program)

// sync — git pull / commit / push
const { registerSyncCommands } = await import('../src/commands/sync.js')
registerSyncCommands(program)

// capture commands + default action (must be registered last so default action
// doesn't shadow the named subcommands above)
const { registerCaptureCommands } = await import('../src/commands/capture.js')
registerCaptureCommands(program)

program.parseAsync(process.argv).catch(err => {
  const verbose = process.argv.includes('--verbose')
  console.error(chalk.red('✗ ' + (err.message || 'Unexpected error')))
  if (verbose && err.stack) console.error(chalk.dim(err.stack))
  else if (!verbose) console.error(chalk.dim('  Run with --verbose for more detail.'))
  process.exit(1)
})
