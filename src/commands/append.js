import chalk from 'chalk'
import { readFileSync, writeFileSync, readdirSync } from 'fs'
import { join } from 'path'
import { search } from 'fast-fuzzy'
import { loadConfig } from '../core/config.js'
import { validateVaultPath, getStateDir } from '../core/vault.js'
import { ensureDailyNote, appendToSection, SectionNotFoundError } from '../core/daily.js'
import { tryIncrementalUpdate, getIndex, getNoteRecords } from '../core/index.js'
import { resolveText } from './capture.js'

const teal = chalk.hex('#0D9488')
const verbose = () => process.argv.includes('--verbose')

export function registerAppendCommands(program) {
  program
    .command('append <section> [text]')
    .description("append a bullet to a section in today's daily note")
    .option('--quiet', 'suppress non-error output')
    .action(async (section, text, opts) => {
      text = await resolveText(text)
      if (!text) { die('No text provided.') }
      const { config, vaultPath, stateDir } = loadEnv()
      const notePath = ensureDailyNote(vaultPath, config)
      const raw = readFileSync(notePath, 'utf8')
      let updated
      try {
        updated = appendToSection(raw, section, `- ${text}`)
      } catch (err) {
        if (err.name === 'SectionNotFoundError') {
          console.error(chalk.red(`✗ ${err.message}`)); process.exit(1)
        }
        throw err
      }
      writeFileSync(notePath, updated, 'utf8')
      tryIncrementalUpdate(vaultPath, stateDir, notePath)
      if (!opts.quiet) {
        console.log(teal('✓') + ` Appended to ${chalk.bold(section)} → ${chalk.dim(notePath.split('/').pop())}`)
      }
    })

  program
    .command('append-to <note> [text]')
    .description('fuzzy-match a note by name and append to it')
    .option('--quiet', 'suppress non-error output')
    .option('--threshold <n>', 'fuzzy match threshold 0-1', parseFloat, 0.6)
    .action(async (note, text, opts) => {
      text = await resolveText(text)
      if (!text) { die('No text provided.') }
      const { vaultPath, stateDir } = loadEnv()
      const idx = getIndex(vaultPath, stateDir, { verbose: verbose() })
      const notePath = findNoteFromIndex(idx, vaultPath, note, opts.threshold)
        ?? findNoteFromDisk(vaultPath, note, opts.threshold)
      if (!notePath) {
        console.error(chalk.red(`✗ No note matching "${note}" found in vault.`))
        console.error(chalk.dim('  Fix: check the name or lower --threshold.')); process.exit(1)
      }
      const raw = readFileSync(notePath, 'utf8')
      const trailing = raw.endsWith('\n') ? '' : '\n'
      writeFileSync(notePath, raw + trailing + `- ${text}\n`, 'utf8')
      tryIncrementalUpdate(vaultPath, stateDir, notePath)
      if (!opts.quiet) {
        const fname = notePath.split('/').pop()
        console.log(teal('✓') + ` Appended to ${chalk.bold(fname.replace('.md', ''))} → ${chalk.dim(fname)}`)
      }
    })
}

// ── helpers ────────────────────────────────────────────────────────────────

function findNoteFromIndex(idx, vaultPath, query, threshold) {
  if (!idx) return null
  const pairs = getNoteRecords(idx, vaultPath)
  return fuzzyFind(pairs, query, threshold)
}

function findNoteFromDisk(vaultPath, query, threshold) {
  const pairs = []
  collectNotes(vaultPath, pairs)
  return fuzzyFind(pairs, query, threshold)
}

function fuzzyFind(pairs, query, threshold) {
  if (!pairs.length) return null
  const results = search(query, pairs.map(p => p.title), { returnMatchData: true })
  if (!results.length) return null
  const best = results[0]
  if (best.score < threshold) return null
  return pairs.find(p => p.title === best.item)?.path ?? null
}

function collectNotes(dir, out) {
  let entries
  try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    const fullPath = join(dir, entry.name)
    if (entry.isDirectory()) collectNotes(fullPath, out)
    else if (entry.name.endsWith('.md')) out.push({ title: entry.name.slice(0, -3), path: fullPath })
  }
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
