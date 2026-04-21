import { existsSync, readdirSync } from 'fs'
import { join, dirname, basename } from 'path'
import { search } from 'fast-fuzzy'
import { loadIndex, getTitlesFromIndex } from './index.js'

export function findGitRoot(cwd = process.cwd()) {
  let dir = cwd
  while (true) {
    if (existsSync(join(dir, '.git'))) return dir
    const parent = dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

// Returns all known titles (+aliases) — uses index when available, falls back to disk walk.
export function getVaultNoteTitles(vaultPath, stateDir = null) {
  if (stateDir) {
    const idx = loadIndex(stateDir)
    if (idx) return getTitlesFromIndex(idx)
  }
  const titles = []
  collectTitles(vaultPath, titles)
  return titles
}

function collectTitles(dir, titles) {
  let entries
  try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    const fullPath = join(dir, entry.name)
    if (entry.isDirectory()) collectTitles(fullPath, titles)
    else if (entry.name.endsWith('.md')) titles.push(entry.name.slice(0, -3))
  }
}

// Returns the best-matching vault note title for the git project name, or null.
export function detectProject(vaultPath, cwd = process.cwd(), threshold = 0.8, stateDir = null) {
  const gitRoot = findGitRoot(cwd)
  if (!gitRoot) return null

  const projectName = basename(gitRoot)
  const titles = getVaultNoteTitles(vaultPath, stateDir)
  if (titles.length === 0) return null

  const results = search(projectName, titles, { returnMatchData: true })
  if (!results.length) return null

  const best = results[0]
  if (best.score < threshold) return null
  return best.item
}
