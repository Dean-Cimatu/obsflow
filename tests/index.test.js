import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, rmSync, writeFileSync, existsSync, readFileSync } from 'fs'
import { join, dirname } from 'path'
import { tmpdir } from 'os'
import {
  buildIndex,
  loadIndex,
  saveIndex,
  incrementalUpdate,
  countMdFiles,
  getIndex,
  buildTitleMap
} from '../src/core/index.js'

let tmpDir, vaultPath, stateDir

beforeEach(() => {
  tmpDir = join(tmpdir(), `obsflow-idx-${Date.now()}`)
  vaultPath = join(tmpDir, 'vault')
  stateDir = join(vaultPath, '.obsflow')
  mkdirSync(join(vaultPath, '.obsidian'), { recursive: true })
  mkdirSync(join(stateDir, 'trash'), { recursive: true })
})

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true })
})

// Helper: write a note to the vault — name may include subdirectory segments
function note(name, content) {
  const p = join(vaultPath, name + '.md')
  mkdirSync(dirname(p), { recursive: true })
  writeFileSync(p, content, 'utf8')
  return p
}

// ── buildIndex ────────────────────────────────────────────────────────────

describe('buildIndex — basic', () => {
  it('indexes a single note', () => {
    note('Alpha', '# Alpha\nsome content')
    const idx = buildIndex(vaultPath)
    const keys = Object.keys(idx.notes)
    expect(keys).toHaveLength(1)
    expect(keys[0]).toBe('Alpha.md')
  })

  it('records title from H1', () => {
    note('myfile', '# My Custom Title\ncontent')
    const idx = buildIndex(vaultPath)
    expect(idx.notes['myfile.md'].title).toBe('My Custom Title')
  })

  it('falls back to filename when no H1 or frontmatter title', () => {
    note('justfile', 'plain content, no heading')
    const idx = buildIndex(vaultPath)
    expect(idx.notes['justfile.md'].title).toBe('justfile')
  })

  it('extracts tags from frontmatter', () => {
    note('tagged', '---\ntags: [alpha, beta]\n---\ncontent')
    const idx = buildIndex(vaultPath)
    expect(idx.notes['tagged.md'].tags).toEqual(['alpha', 'beta'])
  })

  it('extracts aliases from frontmatter', () => {
    note('aliased', '---\naliases: [Foo, Bar]\n---\n# Aliased')
    const idx = buildIndex(vaultPath)
    expect(idx.notes['aliased.md'].aliases).toEqual(['Foo', 'Bar'])
  })

  it('records word count', () => {
    note('wordcount', '# Title\n\nfive words total here yes')
    const idx = buildIndex(vaultPath)
    expect(idx.notes['wordcount.md'].wordCount).toBeGreaterThan(0)
  })

  it('records modified timestamp', () => {
    note('timestamped', '# TS\ncontent')
    const idx = buildIndex(vaultPath)
    expect(idx.notes['timestamped.md'].modified).toBeGreaterThan(0)
  })

  it('stores version and builtAt', () => {
    const idx = buildIndex(vaultPath)
    expect(idx.version).toBe(1)
    expect(idx.builtAt).toMatch(/^\d{4}-/)
  })

  it('walks subdirectories', () => {
    note('Sub/deep', '# Deep Note')
    const idx = buildIndex(vaultPath)
    const keys = Object.keys(idx.notes)
    expect(keys.some(k => k.includes('Deep') || k.includes('Sub'))).toBe(true)
  })

  it('skips .obsflow and .obsidian', () => {
    writeFileSync(join(stateDir, 'internal.md'), 'should be ignored')
    note('visible', '# Visible')
    const idx = buildIndex(vaultPath)
    expect(Object.values(idx.notes).every(r => !r.path.includes('.obsflow'))).toBe(true)
  })
})

// ── wikilink extraction ───────────────────────────────────────────────────

describe('buildIndex — wikilinks', () => {
  it('extracts simple wikilinks', () => {
    note('A', '# A\nlinks to [[B]] and [[C]]')
    note('B', '# B')
    note('C', '# C')
    const idx = buildIndex(vaultPath)
    expect(idx.notes['A.md'].outgoingLinks).toContain('B')
    expect(idx.notes['A.md'].outgoingLinks).toContain('C')
  })

  it('extracts aliased wikilinks (ignores display text)', () => {
    note('A', '# A\n[[B|display text]]')
    note('B', '# B')
    const idx = buildIndex(vaultPath)
    expect(idx.notes['A.md'].outgoingLinks).toContain('B')
  })

  it('ignores wikilinks inside code fences', () => {
    note('A', '# A\n```\n[[NotALink]]\n```')
    const idx = buildIndex(vaultPath)
    expect(idx.notes['A.md'].outgoingLinks).not.toContain('NotALink')
  })

  it('extracts section-anchored links (keeps only note name)', () => {
    note('A', '# A\n[[B#section]]')
    note('B', '# B')
    const idx = buildIndex(vaultPath)
    expect(idx.notes['A.md'].outgoingLinks).toContain('B')
  })
})

// ── backlink invariant ────────────────────────────────────────────────────

describe('buildIndex — backlink invariant', () => {
  it('A → B means B has A in incomingLinks', () => {
    note('A', '# A\n[[B]]')
    note('B', '# B')
    const idx = buildIndex(vaultPath)
    expect(idx.notes['B.md'].incomingLinks).toContain('A.md')
  })

  it('unlinked note has empty incomingLinks', () => {
    note('Lone', '# Lone')
    const idx = buildIndex(vaultPath)
    expect(idx.notes['Lone.md'].incomingLinks).toHaveLength(0)
  })

  it('invariant holds across multiple notes', () => {
    note('Hub', '# Hub\n[[Spoke1]] [[Spoke2]]')
    note('Spoke1', '# Spoke1')
    note('Spoke2', '# Spoke2\n[[Hub]]')
    const idx = buildIndex(vaultPath)

    // Hub → Spoke1, Spoke2
    expect(idx.notes['Spoke1.md'].incomingLinks).toContain('Hub.md')
    expect(idx.notes['Spoke2.md'].incomingLinks).toContain('Hub.md')
    // Spoke2 → Hub
    expect(idx.notes['Hub.md'].incomingLinks).toContain('Spoke2.md')
    // Spoke1 has no outgoing links to Hub
    expect(idx.notes['Hub.md'].incomingLinks).not.toContain('Spoke1.md')
  })

  it('all outgoing links satisfy the invariant (property test)', () => {
    note('P', '# P\n[[Q]] [[R]]')
    note('Q', '# Q\n[[R]]')
    note('R', '# R')
    const idx = buildIndex(vaultPath)

    for (const [srcPath, rec] of Object.entries(idx.notes)) {
      for (const target of rec.outgoingLinks) {
        const destEntry = Object.entries(idx.notes).find(([, r]) =>
          r.title === target || r.aliases.includes(target) || r.path.replace('.md', '') === target
        )
        if (!destEntry) continue // unresolvable link
        const [destPath] = destEntry
        expect(idx.notes[destPath].incomingLinks).toContain(srcPath)
      }
    }
  })
})

// ── persistence ───────────────────────────────────────────────────────────

describe('loadIndex / saveIndex', () => {
  it('round-trips correctly', () => {
    note('X', '# X')
    const idx = buildIndex(vaultPath)
    saveIndex(stateDir, idx)
    const loaded = loadIndex(stateDir)
    expect(loaded.notes['X.md'].title).toBe('X')
  })

  it('returns null for missing index', () => {
    expect(loadIndex(stateDir)).toBeNull()
  })

  it('returns null for wrong version', () => {
    writeFileSync(join(stateDir, 'index.json'), JSON.stringify({ version: 99, notes: {} }))
    expect(loadIndex(stateDir)).toBeNull()
  })
})

// ── countMdFiles ──────────────────────────────────────────────────────────

describe('countMdFiles', () => {
  it('counts md files, skipping hidden dirs', () => {
    note('a', '')
    note('b', '')
    note('Sub/c', '')
    expect(countMdFiles(vaultPath)).toBe(3)
  })

  it('excludes .obsflow files', () => {
    note('visible', '')
    writeFileSync(join(stateDir, 'hidden.md'), '')
    expect(countMdFiles(vaultPath)).toBe(1)
  })
})

// ── getIndex (validity check) ─────────────────────────────────────────────

describe('getIndex', () => {
  it('builds index on first call', () => {
    note('First', '# First')
    const idx = getIndex(vaultPath, stateDir)
    expect(Object.keys(idx.notes)).toHaveLength(1)
  })

  it('auto-rebuilds when file count changes', () => {
    note('One', '# One')
    let idx = getIndex(vaultPath, stateDir)
    expect(Object.keys(idx.notes)).toHaveLength(1)

    note('Two', '# Two') // add a second note
    idx = getIndex(vaultPath, stateDir)
    expect(Object.keys(idx.notes)).toHaveLength(2)
  })

  it('returns cached index when count matches', () => {
    note('Stable', '# Stable')
    getIndex(vaultPath, stateDir) // build and cache
    // Mutate on disk without changing count — should NOT re-read (count still 1)
    // so the title in memory may differ from disk if we change it externally
    const idx1 = getIndex(vaultPath, stateDir)
    const idx2 = getIndex(vaultPath, stateDir)
    expect(idx1.builtAt).toBe(idx2.builtAt)
  })
})

// ── incrementalUpdate ─────────────────────────────────────────────────────

describe('incrementalUpdate', () => {
  it('adds new outgoing link and updates target incomingLinks', () => {
    const aPath = note('A', '# A\nno links')
    note('B', '# B')
    let idx = buildIndex(vaultPath)
    saveIndex(stateDir, idx)

    // edit A to link to B
    writeFileSync(aPath, '# A\nnow links to [[B]]')
    incrementalUpdate(vaultPath, stateDir, aPath)

    idx = loadIndex(stateDir)
    expect(idx.notes['A.md'].outgoingLinks).toContain('B')
    expect(idx.notes['B.md'].incomingLinks).toContain('A.md')
  })

  it('removes stale outgoing link from target incomingLinks', () => {
    const aPath = note('A', '# A\n[[B]]')
    note('B', '# B')
    let idx = buildIndex(vaultPath)
    saveIndex(stateDir, idx)

    // edit A to remove the link
    writeFileSync(aPath, '# A\nno more links')
    incrementalUpdate(vaultPath, stateDir, aPath)

    idx = loadIndex(stateDir)
    expect(idx.notes['A.md'].outgoingLinks).not.toContain('B')
    expect(idx.notes['B.md'].incomingLinks).not.toContain('A.md')
  })

  it('preserves incomingLinks from other notes', () => {
    note('A', '# A\n[[C]]')
    note('B', '# B\n[[C]]')
    const cPath = note('C', '# C')
    let idx = buildIndex(vaultPath)
    saveIndex(stateDir, idx)

    // edit C (not A or B) — A and B still link to C
    writeFileSync(cPath, '# C updated')
    incrementalUpdate(vaultPath, stateDir, cPath)

    idx = loadIndex(stateDir)
    expect(idx.notes['C.md'].incomingLinks).toContain('A.md')
    expect(idx.notes['C.md'].incomingLinks).toContain('B.md')
  })

  it('is a no-op when no index exists', () => {
    const aPath = note('A', '# A')
    // no index built — should not throw
    expect(() => incrementalUpdate(vaultPath, stateDir, aPath)).not.toThrow()
  })
})
