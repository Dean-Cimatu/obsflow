import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs'
import { join } from 'path'
import { homedir } from 'os'
import { createRequire } from 'module'
import { fileURLToPath } from 'url'
import { dirname } from 'path'

const CACHE_PATH = join(homedir(), '.obsflow-update-cache.json')
const CACHE_TTL_MS = 24 * 60 * 60 * 1000 // 24h

function currentVersion() {
  try {
    const __dir = dirname(fileURLToPath(import.meta.url))
    const pkg = JSON.parse(readFileSync(join(__dir, '..', '..', 'package.json'), 'utf8'))
    return pkg.version
  } catch {
    return null
  }
}

function loadCache() {
  try {
    if (!existsSync(CACHE_PATH)) return null
    return JSON.parse(readFileSync(CACHE_PATH, 'utf8'))
  } catch {
    return null
  }
}

function saveCache(data) {
  try {
    writeFileSync(CACHE_PATH, JSON.stringify(data), 'utf8')
  } catch { /* best-effort */ }
}

async function fetchLatestVersion(pkgName) {
  try {
    const res = await fetch(`https://registry.npmjs.org/${encodeURIComponent(pkgName)}/latest`, {
      signal: AbortSignal.timeout(3000),
    })
    if (!res.ok) return null
    const data = await res.json()
    return data.version ?? null
  } catch {
    return null
  }
}

function semverGt(a, b) {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) > (pb[i] ?? 0)) return true
    if ((pa[i] ?? 0) < (pb[i] ?? 0)) return false
  }
  return false
}

/**
 * Checks for a newer version on npm. Returns a hint string if behind, null otherwise.
 * Non-blocking: resolves quickly from cache most of the time.
 */
export async function checkForUpdate(pkgName = 'obsflow') {
  const current = currentVersion()
  if (!current) return null

  const cache = loadCache()
  const now = Date.now()

  let latest
  if (cache && cache.pkg === pkgName && (now - cache.checkedAt) < CACHE_TTL_MS) {
    latest = cache.latest
  } else {
    latest = await fetchLatestVersion(pkgName)
    if (latest) saveCache({ pkg: pkgName, latest, checkedAt: now })
  }

  if (!latest) return null
  if (!semverGt(latest, current)) return null

  return `Update available: ${current} → ${latest}  Run: npm install -g obsflow`
}
