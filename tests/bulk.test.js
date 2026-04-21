import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, rmSync, writeFileSync, readFileSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { replaceWikilinksInContent, retagContent } from '../src/commands/bulk.js'

let tmpDir

beforeEach(() => {
  tmpDir = join(tmpdir(), `obsflow-bulk-${Date.now()}`)
  mkdirSync(tmpDir, { recursive: true })
})

afterEach(() => { rmSync(tmpDir, { recursive: true, force: true }) })

// ── replaceWikilinksInContent ──────────────────────────────────────────────

describe('replaceWikilinksInContent', () => {
  it('replaces a bare wikilink', () => {
    const out = replaceWikilinksInContent('See [[OldNote]] here.', 'OldNote', 'NewNote')
    expect(out).toBe('See [[NewNote]] here.')
  })

  it('preserves section after rename', () => {
    const out = replaceWikilinksInContent('[[OldNote#intro]]', 'OldNote', 'NewNote')
    expect(out).toBe('[[NewNote#intro]]')
  })

  it('preserves display text after rename', () => {
    const out = replaceWikilinksInContent('[[OldNote|click here]]', 'OldNote', 'NewNote')
    expect(out).toBe('[[NewNote|click here]]')
  })

  it('preserves section and display text', () => {
    const out = replaceWikilinksInContent('[[OldNote#sec|label]]', 'OldNote', 'NewNote')
    expect(out).toBe('[[NewNote#sec|label]]')
  })

  it('replaces multiple occurrences on same line', () => {
    const out = replaceWikilinksInContent('[[OldNote]] and [[OldNote#x]]', 'OldNote', 'NewNote')
    expect(out).toBe('[[NewNote]] and [[NewNote#x]]')
  })

  it('replaces occurrences across multiple lines', () => {
    const content = 'line1 [[OldNote]]\nline2\nline3 [[OldNote|d]]\n'
    const out = replaceWikilinksInContent(content, 'OldNote', 'NewNote')
    expect(out).toBe('line1 [[NewNote]]\nline2\nline3 [[NewNote|d]]\n')
  })

  it('does not replace inside code fences', () => {
    const content = '```\n[[OldNote]]\n```\n[[OldNote]]\n'
    const out = replaceWikilinksInContent(content, 'OldNote', 'NewNote')
    expect(out).toBe('```\n[[OldNote]]\n```\n[[NewNote]]\n')
  })

  it('does not affect other wikilinks', () => {
    const out = replaceWikilinksInContent('[[OtherNote]] [[OldNote]]', 'OldNote', 'NewNote')
    expect(out).toBe('[[OtherNote]] [[NewNote]]')
  })

  it('does not match partial name inside longer link', () => {
    const out = replaceWikilinksInContent('[[OldNoteExtra]]', 'OldNote', 'NewNote')
    expect(out).toBe('[[OldNoteExtra]]')
  })

  it('handles names with special regex characters', () => {
    const out = replaceWikilinksInContent('[[C++ Notes]]', 'C++ Notes', 'Cpp Notes')
    expect(out).toBe('[[Cpp Notes]]')
  })

  it('preserves frontmatter unchanged when updateAliases is false', () => {
    const content = '---\ntitle: OldNote\naliases:\n  - OldNote\n---\n[[OldNote]]\n'
    const out = replaceWikilinksInContent(content, 'OldNote', 'NewNote')
    expect(out).toContain('aliases:\n  - OldNote')
    expect(out).toContain('[[NewNote]]')
  })

  it('updates block-style alias when --aliases flag set', () => {
    const content = '---\naliases:\n  - OldNote\n---\n[[OldNote]]\n'
    const out = replaceWikilinksInContent(content, 'OldNote', 'NewNote', { updateAliases: true })
    expect(out).toContain('  - NewNote')
    expect(out).toContain('[[NewNote]]')
  })

  it('updates flow-style alias when --aliases flag set', () => {
    const content = '---\naliases: [OldNote, other]\n---\nbody\n'
    const out = replaceWikilinksInContent(content, 'OldNote', 'NewNote', { updateAliases: true })
    expect(out).toContain('[NewNote, other]')
  })

  it('returns identical string when no matches', () => {
    const content = 'no links here\n'
    expect(replaceWikilinksInContent(content, 'OldNote', 'NewNote')).toBe(content)
  })
})

// ── retagContent ───────────────────────────────────────────────────────────

describe('retagContent', () => {
  it('renames tag in frontmatter array', () => {
    const content = '---\ntags:\n  - old\n  - keep\n---\nbody\n'
    const out = retagContent(content, 'old', 'new')
    expect(out).not.toBeNull()
    expect(out).toContain('new')
    expect(out).toContain('keep')
    expect(out).not.toContain('- old')
  })

  it('renames inline #tag in body', () => {
    const content = '---\n---\nSee #old and #older\n'
    const out = retagContent(content, 'old', 'new')
    expect(out).not.toBeNull()
    // #old → #new, but #older must not change (word boundary)
    expect(out).toContain('#new')
    expect(out).toContain('#older')
    expect(out).not.toContain('#old ')
  })

  it('returns null when tag not found', () => {
    const content = '---\ntags: [other]\n---\nbody with #other\n'
    expect(retagContent(content, 'missing', 'new')).toBeNull()
  })

  it('handles note with no frontmatter', () => {
    const content = 'Just #old inline\n'
    const out = retagContent(content, 'old', 'new')
    expect(out).not.toBeNull()
    expect(out).toContain('#new')
  })

  it('preserves frontmatter when only body changed', () => {
    const content = '---\ntitle: My Note\n---\nSee #old here\n'
    const out = retagContent(content, 'old', 'new')
    expect(out).toContain('title: My Note')
    expect(out).toContain('#new')
  })

  it('handles hyphenated tags', () => {
    const content = '---\n---\n#my-tag and #my-tag-extended\n'
    const out = retagContent(content, 'my-tag', 'renamed-tag')
    expect(out).toContain('#renamed-tag')
    expect(out).toContain('#my-tag-extended')
  })
})
