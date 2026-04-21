import chalk from 'chalk'
import { readFileSync, existsSync } from 'fs'
import { join, relative } from 'path'
import { confirm } from '@inquirer/prompts'
import { loadConfig } from '../core/config.js'
import { validateVaultPath, getStateDir } from '../core/vault.js'
import { getIndex, buildIndex, saveIndex } from '../core/index.js'
import { pushToTrash } from '../core/trash.js'
import { writeFileSync, unlinkSync } from 'fs'

const teal  = chalk.hex('#0D9488')
const brand = chalk.hex('#7C3AED')
const verbose = () => process.argv.includes('--verbose')

// ── registration ───────────────────────────────────────────────────────────

export function registerAuditCommands(program) {
  program
    .command('audit')
    .description('report broken links, orphans, empty notes, and duplicate titles')
    .option('--fix', 'interactively fix issues')
    .option('--yes', 'skip confirmation prompts (with --fix)')
    .action(cmdAudit)
}

// ── command ────────────────────────────────────────────────────────────────

async function cmdAudit(opts) {
  const { vaultPath, stateDir } = loadEnv()
  const idx = getIndex(vaultPath, stateDir, { verbose: verbose() })

  const brokenLinks  = detectBrokenLinks(idx)
  const orphans      = detectOrphans(idx)
  const emptyNotes   = detectEmptyNotes(idx, vaultPath)
  const duplicates   = detectDuplicateTitles(idx)

  const totalIssues = brokenLinks.length + orphans.length + emptyNotes.length + duplicates.length

  console.log('\n' + brand('ObsFlow') + chalk.bold(' audit') + '\n')

  if (!totalIssues) {
    console.log(teal('✓') + '  Vault is clean — no issues found.\n')
    return
  }

  // ── broken links ──────────────────────────────────────────────────────
  if (brokenLinks.length) {
    console.log(chalk.bold(`  Broken links  `) + chalk.dim(`(${brokenLinks.length})`))
    for (const { source, target } of brokenLinks) {
      console.log(`    ${chalk.dim(source)}  →  ${chalk.red('[[' + target + ']]')}`)
    }
    console.log()
  }

  // ── orphans ───────────────────────────────────────────────────────────
  if (orphans.length) {
    console.log(chalk.bold(`  Orphaned notes  `) + chalk.dim(`(${orphans.length}) — no incoming links`))
    for (const p of orphans) console.log('    ' + chalk.dim(p))
    console.log()
  }

  // ── empty notes ───────────────────────────────────────────────────────
  if (emptyNotes.length) {
    console.log(chalk.bold(`  Empty notes  `) + chalk.dim(`(${emptyNotes.length})`))
    for (const p of emptyNotes) console.log('    ' + chalk.dim(p))
    console.log()
  }

  // ── duplicate titles ──────────────────────────────────────────────────
  if (duplicates.length) {
    console.log(chalk.bold(`  Duplicate titles  `) + chalk.dim(`(${duplicates.length} groups)`))
    for (const { title, paths } of duplicates) {
      console.log(`    ${chalk.yellow('"' + title + '"')}`)
      for (const p of paths) console.log('      ' + chalk.dim(p))
    }
    console.log()
  }

  if (!opts.fix) {
    console.log(chalk.dim(`  Run with --fix to interactively resolve issues.\n`))
    return
  }

  // ── interactive fix ───────────────────────────────────────────────────
  let rebuilt = false

  // Fix: delete empty notes
  if (emptyNotes.length) {
    console.log(chalk.bold('\n  Fix empty notes'))
    for (const relPath of emptyNotes) {
      const absPath = join(vaultPath, relPath)
      let ok = opts.yes
      if (!ok) {
        try { ok = await confirm({ message: `  Delete empty note "${relPath}"?`, default: false }) }
        catch { continue }
      }
      if (ok) {
        pushToTrash(stateDir, absPath)
        unlinkSync(absPath)
        console.log(teal('✓') + chalk.dim(`  Deleted ${relPath}`))
        rebuilt = true
      }
    }
  }

  if (rebuilt) {
    const newIdx = buildIndex(vaultPath)
    saveIndex(stateDir, newIdx)
  }

  console.log()
}

// ── detection functions (exported for tests) ───────────────────────────────

export function detectBrokenLinks(idx) {
  const titles = new Set(Object.values(idx.notes).map(r => r.title))
  const aliases = new Set(
    Object.values(idx.notes).flatMap(r => r.aliases || [])
  )
  const known = new Set([...titles, ...aliases])

  const broken = []
  for (const rec of Object.values(idx.notes)) {
    for (const link of rec.outgoingLinks || []) {
      if (!known.has(link)) {
        broken.push({ source: rec.path, target: link })
      }
    }
  }
  return broken
}

export function detectOrphans(idx) {
  return Object.values(idx.notes)
    .filter(r => (r.incomingLinks || []).length === 0)
    .map(r => r.path)
}

export function detectEmptyNotes(idx, vaultPath) {
  const empty = []
  for (const rec of Object.values(idx.notes)) {
    const absPath = join(vaultPath, rec.path)
    if (!existsSync(absPath)) continue
    const content = readFileSync(absPath, 'utf8').trim()
    // Strip frontmatter
    const body = content.replace(/^---[\s\S]*?---\n?/, '').trim()
    if (!body) empty.push(rec.path)
  }
  return empty
}

export function detectDuplicateTitles(idx) {
  const byTitle = new Map()
  for (const rec of Object.values(idx.notes)) {
    if (!byTitle.has(rec.title)) byTitle.set(rec.title, [])
    byTitle.get(rec.title).push(rec.path)
  }
  return [...byTitle.entries()]
    .filter(([, paths]) => paths.length > 1)
    .map(([title, paths]) => ({ title, paths }))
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
