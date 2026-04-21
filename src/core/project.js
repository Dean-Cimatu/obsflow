import { existsSync, readdirSync } from 'fs'
import { join, dirname, basename } from 'path'
import { search } from 'fast-fuzzy'

export function findGitRoot(cwd = process.cwd()) {
  let dir = cwd
  while (true) {
    if (existsSync(join(dir, '.git'))) return dir
    const parent = dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

export function getVaultNoteTitles(vaultPath) {
  const titles = []
  collectTitles(vaultPath, titles)
  return titles
}

function collectTitles(dir, titles) {
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    const fullPath = join(dir, entry.name)
    if (entry.isDirectory()) {
      collectTitles(fullPath, titles)
    } else if (entry.name.endsWith('.md')) {
      titles.push(entry.name.slice(0, -3))
    }
  }
}

// Returns the best-matching vault note title for the git project name, or null.
export function detectProject(vaultPath, cwd = process.cwd(), threshold = 0.8) {
  const gitRoot = findGitRoot(cwd)
  if (!gitRoot) return null

  const projectName = basename(gitRoot)
  const titles = getVaultNoteTitles(vaultPath)
  if (titles.length === 0) return null

  const results = search(projectName, titles, { returnMatchData: true })
  if (!results.length) return null

  const best = results[0]
  if (best.score < threshold) return null
  return best.item
}
