import { readFileSync, writeFileSync, existsSync, statSync, readdirSync, mkdirSync } from 'fs'
import { join, relative, basename } from 'path'
import matter from 'gray-matter'

const INDEX_FILE = 'index.json'
const INDEX_VERSION = 1
const SKIP_DIRS = new Set(['.obsflow', '.obsidian', '.git', 'node_modules'])

// Wikilink: [[Note]], [[Note|alias]], [[Note#section]], [[Note#section|alias]]
const WIKILINK_RE = /\[\[([^\]|#\n]+)(?:#[^\]|]+)?(?:\|[^\]\n]+)?\]\]/g

// ── serialisation ─────────────────────────────────────────────────────────

export function getIndexPath(stateDir) {
  return join(stateDir, INDEX_FILE)
}

export function loadIndex(stateDir) {
  const p = getIndexPath(stateDir)
  if (!existsSync(p)) return null
  try {
    const data = JSON.parse(readFileSync(p, 'utf8'))
    if (data.version !== INDEX_VERSION) return null
    return data
  } catch {
    return null
  }
}

export function saveIndex(stateDir, index) {
  mkdirSync(stateDir, { recursive: true })
  writeFileSync(getIndexPath(stateDir), JSON.stringify(index), 'utf8')
}

// ── full rebuild ──────────────────────────────────────────────────────────

export function buildIndex(vaultPath) {
  const start = Date.now()
  const notes = {}

  collectRecords(vaultPath, vaultPath, notes)

  const titleMap = buildTitleMap(notes)
  computeIncomingLinks(notes, titleMap)

  return {
    version: INDEX_VERSION,
    builtAt: new Date().toISOString(),
    elapsed: Date.now() - start,
    notes
  }
}

function collectRecords(vaultPath, dir, notes) {
  let entries
  try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }

  for (const entry of entries) {
    if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue
    const fullPath = join(dir, entry.name)
    if (entry.isDirectory()) {
      collectRecords(vaultPath, fullPath, notes)
    } else if (entry.name.endsWith('.md')) {
      const relPath = relative(vaultPath, fullPath)
      notes[relPath] = parseNote(fullPath, relPath)
    }
  }
}

function parseNote(fullPath, relPath) {
  let raw = ''
  try { raw = readFileSync(fullPath, 'utf8') } catch { return emptyRecord(relPath) }

  let fm
  try { fm = matter(raw) } catch { fm = { data: {}, content: raw } }

  const data = fm.data || {}
  const body = fm.content || raw

  const title = (typeof data.title === 'string' && data.title) ||
    extractH1(body) ||
    basename(relPath, '.md')

  const aliases = normaliseList(data.aliases ?? data.alias)
  const tags = normaliseList(data.tags ?? data.tag)
  const outgoingLinks = extractWikilinks(body)

  let modified = 0
  try { modified = statSync(fullPath).mtimeMs } catch {}

  return {
    path: relPath,
    title,
    aliases,
    tags,
    outgoingLinks,
    incomingLinks: [],
    modified,
    wordCount: countWords(body)
  }
}

function emptyRecord(relPath) {
  return { path: relPath, title: basename(relPath, '.md'), aliases: [], tags: [],
           outgoingLinks: [], incomingLinks: [], modified: 0, wordCount: 0 }
}

function normaliseList(v) {
  if (!v) return []
  return Array.isArray(v) ? v.map(String) : [String(v)]
}

function extractH1(body) {
  const m = body.match(/^#\s+(.+)/m)
  return m ? m[1].trim() : null
}

function extractWikilinks(body) {
  const stripped = body
    .replace(/^```[\s\S]*?^```/gm, '')
    .replace(/`[^`\n]+`/g, '')
  const links = new Set()
  WIKILINK_RE.lastIndex = 0
  let m
  while ((m = WIKILINK_RE.exec(stripped)) !== null) links.add(m[1].trim())
  return [...links]
}

function countWords(body) {
  return body
    .replace(/```[\s\S]*?```/gm, '')
    .replace(/`[^`\n]+`/g, '')
    .replace(/[#*_\[\]!|]/g, ' ')
    .trim().split(/\s+/).filter(Boolean).length
}

// ── title / alias lookup ──────────────────────────────────────────────────

export function buildTitleMap(notes) {
  const map = new Map()
  for (const [relPath, rec] of Object.entries(notes)) {
    register(map, rec.title, relPath)
    register(map, basename(relPath, '.md'), relPath) // filename stem
    for (const alias of rec.aliases) register(map, alias, relPath)
  }
  return map
}

function register(map, key, relPath) {
  if (key && !map.has(key)) map.set(key, relPath)
}

function computeIncomingLinks(notes, titleMap) {
  for (const [srcPath, rec] of Object.entries(notes)) {
    for (const target of rec.outgoingLinks) {
      const dest = titleMap.get(target)
      if (dest && notes[dest] && !notes[dest].incomingLinks.includes(srcPath)) {
        notes[dest].incomingLinks.push(srcPath)
      }
    }
  }
}

// ── validity / auto-rebuild ───────────────────────────────────────────────

export function countMdFiles(dir) {
  let count = 0
  let entries
  try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return 0 }
  for (const entry of entries) {
    if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) count += countMdFiles(full)
    else if (entry.name.endsWith('.md')) count++
  }
  return count
}

export function getIndex(vaultPath, stateDir, { verbose = false } = {}) {
  let idx = loadIndex(stateDir)

  if (!idx) {
    if (verbose) process.stderr.write('ℹ  Building index for the first time…\n')
    idx = buildIndex(vaultPath)
    saveIndex(stateDir, idx)
    return idx
  }

  const actual = countMdFiles(vaultPath)
  const indexed = Object.keys(idx.notes).length

  if (actual !== indexed) {
    const diff = actual - indexed
    if (verbose) process.stderr.write(`ℹ  Rebuilding index (${diff > 0 ? '+' + diff : diff} files detected)…\n`)
    idx = buildIndex(vaultPath)
    saveIndex(stateDir, idx)
  }

  return idx
}

// ── incremental update (called after every ObsFlow write) ─────────────────

export function incrementalUpdate(vaultPath, stateDir, notePath) {
  const idx = loadIndex(stateDir)
  if (!idx) return

  const relPath = relative(vaultPath, notePath)
  const oldRec = idx.notes[relPath]
  const newRec = parseNote(notePath, relPath)

  const titleMap = buildTitleMap(idx.notes)

  // remove this note from incomingLinks of previously linked targets
  if (oldRec) {
    for (const target of oldRec.outgoingLinks) {
      const dest = titleMap.get(target)
      if (dest && idx.notes[dest]) {
        const inc = idx.notes[dest].incomingLinks
        const i = inc.indexOf(relPath)
        if (i !== -1) inc.splice(i, 1)
      }
    }
  }

  // add this note to incomingLinks of newly linked targets
  for (const target of newRec.outgoingLinks) {
    const dest = titleMap.get(target)
    if (dest && idx.notes[dest]) {
      const inc = idx.notes[dest].incomingLinks
      if (!inc.includes(relPath)) inc.push(relPath)
    }
  }

  // preserve incomingLinks FROM other notes (unchanged by this write)
  newRec.incomingLinks = oldRec ? oldRec.incomingLinks : []

  idx.notes[relPath] = newRec
  saveIndex(stateDir, idx)
}

export function tryIncrementalUpdate(vaultPath, stateDir, notePath) {
  try { incrementalUpdate(vaultPath, stateDir, notePath) } catch { /* best-effort */ }
}

// ── helpers for other modules ─────────────────────────────────────────────

// Returns all known titles + aliases (for fuzzy search / classifier)
export function getTitlesFromIndex(index) {
  return Object.values(index.notes).flatMap(r => [r.title, ...r.aliases])
}

// Returns { title, path (absolute) } pairs for append-to fuzzy search
export function getNoteRecords(index, vaultPath) {
  return Object.values(index.notes).map(r => ({
    title: r.title,
    path: join(vaultPath, r.path)
  }))
}
