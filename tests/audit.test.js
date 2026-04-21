import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { buildIndex } from '../src/core/index.js'
import {
  detectBrokenLinks,
  detectOrphans,
  detectEmptyNotes,
  detectDuplicateTitles,
} from '../src/commands/audit.js'

let tmpDir, vaultPath

beforeEach(() => {
  tmpDir = join(tmpdir(), `obsflow-audit-${Date.now()}`)
  vaultPath = join(tmpDir, 'vault')
  mkdirSync(join(vaultPath, '.obsidian'), { recursive: true })
})

afterEach(() => { rmSync(tmpDir, { recursive: true, force: true }) })

function note(relPath, content) {
  const abs = join(vaultPath, relPath)
  mkdirSync(join(abs, '..'), { recursive: true })
  writeFileSync(abs, content, 'utf8')
  return abs
}

function idx() {
  return buildIndex(vaultPath)
}

// ── detectBrokenLinks ──────────────────────────────────────────────────────

describe('detectBrokenLinks', () => {
  it('returns empty when all links resolve', () => {
    note('A.md', '# A\n[[B]]\n')
    note('B.md', '# B\n')
    expect(detectBrokenLinks(idx())).toHaveLength(0)
  })

  it('detects a link to a non-existent note', () => {
    note('A.md', '# A\n[[Ghost]]\n')
    const broken = detectBrokenLinks(idx())
    expect(broken).toHaveLength(1)
    expect(broken[0].target).toBe('Ghost')
    expect(broken[0].source).toBe('A.md')
  })

  it('resolves links via aliases', () => {
    note('A.md', '# A\n[[Nickname]]\n')
    note('B.md', '---\naliases:\n  - Nickname\n---\n# B\n')
    expect(detectBrokenLinks(idx())).toHaveLength(0)
  })

  it('can detect multiple broken links across files', () => {
    note('A.md', '# A\n[[Ghost1]] [[Ghost2]]\n')
    const broken = detectBrokenLinks(idx())
    expect(broken.map(b => b.target)).toContain('Ghost1')
    expect(broken.map(b => b.target)).toContain('Ghost2')
  })

  it('returns empty when vault has no links', () => {
    note('A.md', '# A\nno links here\n')
    expect(detectBrokenLinks(idx())).toHaveLength(0)
  })
})

// ── detectOrphans ──────────────────────────────────────────────────────────

describe('detectOrphans', () => {
  it('flags a note with no incoming links', () => {
    note('Lone.md', '# Lone\nno links\n')
    const orphans = detectOrphans(idx())
    expect(orphans).toContain('Lone.md')
  })

  it('does not flag a note that is linked to', () => {
    note('A.md', '# A\n[[B]]\n')
    note('B.md', '# B\n')
    const orphans = detectOrphans(idx())
    expect(orphans).not.toContain('B.md')
  })

  it('returns all notes when none link to each other', () => {
    note('X.md', '# X\n')
    note('Y.md', '# Y\n')
    const orphans = detectOrphans(idx())
    expect(orphans).toContain('X.md')
    expect(orphans).toContain('Y.md')
  })
})

// ── detectEmptyNotes ───────────────────────────────────────────────────────

describe('detectEmptyNotes', () => {
  it('flags a completely empty file', () => {
    note('Empty.md', '')
    const empty = detectEmptyNotes(idx(), vaultPath)
    expect(empty).toContain('Empty.md')
  })

  it('flags a file with only frontmatter', () => {
    note('FmOnly.md', '---\ntitle: x\n---\n')
    const empty = detectEmptyNotes(idx(), vaultPath)
    expect(empty).toContain('FmOnly.md')
  })

  it('does not flag a note with body content', () => {
    note('HasContent.md', '# Title\nsome text\n')
    const empty = detectEmptyNotes(idx(), vaultPath)
    expect(empty).not.toContain('HasContent.md')
  })

  it('does not flag a note with only frontmatter + heading', () => {
    note('WithHeading.md', '---\n---\n# My Note\n')
    const empty = detectEmptyNotes(idx(), vaultPath)
    expect(empty).not.toContain('WithHeading.md')
  })
})

// ── detectDuplicateTitles ──────────────────────────────────────────────────

describe('detectDuplicateTitles', () => {
  it('returns empty when all titles are unique', () => {
    note('A.md', '# Alpha\n')
    note('B.md', '# Beta\n')
    expect(detectDuplicateTitles(idx())).toHaveLength(0)
  })

  it('detects two notes with the same H1 title', () => {
    note('A.md', '# Same Title\n')
    note('sub/B.md', '# Same Title\n')
    const dups = detectDuplicateTitles(idx())
    expect(dups).toHaveLength(1)
    expect(dups[0].title).toBe('Same Title')
    expect(dups[0].paths).toHaveLength(2)
  })

  it('detects duplicates from filename when no H1', () => {
    note('dup.md', 'no heading\n')
    note('sub/dup.md', 'also no heading\n')
    const dups = detectDuplicateTitles(idx())
    const titles = dups.map(d => d.title)
    expect(titles).toContain('dup')
  })
})
