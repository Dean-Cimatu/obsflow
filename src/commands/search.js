import chalk from 'chalk'
import { readFileSync } from 'fs'
import { join, basename } from 'path'
import { loadConfig } from '../core/config.js'
import { validateVaultPath, getStateDir } from '../core/vault.js'
import { getIndex } from '../core/index.js'

const teal    = chalk.hex('#0D9488')
const brand   = chalk.hex('#7C3AED')
const verbose = () => process.argv.includes('--verbose')

export function registerSearchCommands(program) {
  program
    .command('search <query>')
    .description('full-text search across all vault notes')
    .option('-l, --limit <n>', 'max notes to show', '10')
    .option('-c, --context <n>', 'lines of context around each match', '1')
    .option('--no-colour', 'disable match highlighting')
    .action(cmdSearch)
}

async function cmdSearch(query, opts) {
  const { vaultPath, stateDir } = loadEnv()
  const limit   = parseInt(opts.limit, 10)   || 10
  const context = parseInt(opts.context, 10) || 1
  const colour  = opts.colour !== false

  // Build terms from query — split on whitespace, strip punctuation
  const raw = query.trim()
  if (!raw) {
    console.error(chalk.red('✗ Query cannot be empty.'))
    process.exit(1)
  }

  const terms = raw.toLowerCase().split(/\s+/).filter(t => t.length > 1)
  const pattern = new RegExp(terms.map(escapeRe).join('|'), 'gi')

  const idx = getIndex(vaultPath, stateDir, { verbose: verbose() })
  const notes = Object.values(idx.notes)

  const results = []

  for (const note of notes) {
    let raw = ''
    try {
      raw = readFileSync(join(vaultPath, note.path), 'utf8')
    } catch {
      continue
    }

    const lines = raw.split('\n')
    const hits  = []

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (pattern.test(line)) {
        pattern.lastIndex = 0
        const start = Math.max(0, i - context)
        const end   = Math.min(lines.length - 1, i + context)
        hits.push({ lineNo: i + 1, start, end })
      }
      pattern.lastIndex = 0
    }

    if (hits.length > 0) {
      results.push({ note, lines, hits })
    }
  }

  if (results.length === 0) {
    console.log(chalk.yellow('⚠  No results for') + chalk.bold(` "${query}"`))
    return
  }

  // Sort by hit count descending
  results.sort((a, b) => b.hits.length - a.hits.length)

  const shown = results.slice(0, limit)

  console.log(
    '\n' + brand('ObsFlow') + ' search ' +
    chalk.bold(`"${query}"`) +
    chalk.dim(`  ${results.length} note${results.length === 1 ? '' : 's'} matched`) +
    (results.length > limit ? chalk.dim(`  (showing top ${limit})`) : '') +
    '\n'
  )

  for (const { note, lines, hits } of shown) {
    const title   = note.title || basename(note.path, '.md')
    const hitWord = hits.length === 1 ? '1 match' : `${hits.length} matches`

    console.log(
      teal('  ' + title) +
      chalk.dim(`  ${note.path}`) +
      chalk.dim(`  [${hitWord}]`)
    )

    // Deduplicate context ranges
    const ranges = mergeRanges(hits.map(h => [h.start, h.end]))

    for (const [start, end] of ranges) {
      console.log()
      for (let i = start; i <= end; i++) {
        const lineNo = String(i + 1).padStart(4)
        const raw    = lines[i]
        const display = colour ? highlight(raw, pattern) : raw
        const isHit  = hits.some(h => h.lineNo === i + 1)
        const prefix = isHit ? chalk.green('  ›') : chalk.dim('   ')
        console.log(`${prefix} ${chalk.dim(lineNo)}  ${display}`)
        pattern.lastIndex = 0
      }
    }

    console.log()
  }

  console.log(chalk.dim(`  ${results.length} note${results.length === 1 ? '' : 's'} matched "${query}"`))
  if (results.length > limit) {
    console.log(chalk.dim(`  Use --limit ${results.length} to see all results.\n`))
  } else {
    console.log()
  }
}

// ── helpers ────────────────────────────────────────────────────────────────

function highlight(line, pattern) {
  pattern.lastIndex = 0
  return line.replace(pattern, m => chalk.bgYellow.black(m))
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function mergeRanges(ranges) {
  if (!ranges.length) return []
  const sorted = [...ranges].sort((a, b) => a[0] - b[0])
  const merged = [sorted[0]]
  for (let i = 1; i < sorted.length; i++) {
    const last = merged[merged.length - 1]
    if (sorted[i][0] <= last[1] + 1) {
      last[1] = Math.max(last[1], sorted[i][1])
    } else {
      merged.push(sorted[i])
    }
  }
  return merged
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
