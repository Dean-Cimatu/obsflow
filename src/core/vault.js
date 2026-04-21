import { existsSync, readdirSync, mkdirSync } from 'fs'
import { homedir } from 'os'
import { join } from 'path'

const SCAN_ROOTS = [
  join(homedir(), 'Documents'),
  join(homedir(), 'Desktop'),
  homedir()
]

const STATE_DIR = '.obsflow'

export function validateVaultPath(vaultPath) {
  if (!vaultPath) {
    throw new Error('No vault path set.\nFix: run obs init to configure your vault.')
  }
  if (!existsSync(vaultPath)) {
    throw new Error(`Vault path does not exist: ${vaultPath}\nFix: update vaultPath in ~/.obsflowrc or run obs init.`)
  }
  if (!existsSync(join(vaultPath, '.obsidian'))) {
    throw new Error(`Directory ${vaultPath} does not look like an Obsidian vault (no .obsidian folder).\nFix: point vaultPath at the root of your Obsidian vault.`)
  }
  return true
}

export function scanForVaults(roots = SCAN_ROOTS) {
  const found = []
  for (const root of roots) {
    if (!existsSync(root)) continue
    let entries
    try {
      entries = readdirSync(root, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const candidate = join(root, entry.name)
      if (existsSync(join(candidate, '.obsidian'))) {
        found.push(candidate)
      }
    }
  }
  // deduplicate
  return [...new Set(found)]
}

export function getStateDir(vaultPath) {
  return join(vaultPath, STATE_DIR)
}

export function ensureStateDir(vaultPath) {
  const stateDir = getStateDir(vaultPath)
  const trashDir = join(stateDir, 'trash')
  mkdirSync(stateDir, { recursive: true })
  mkdirSync(trashDir, { recursive: true })
  return stateDir
}
