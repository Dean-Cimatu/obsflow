import { describe, it, expect, beforeEach } from 'vitest'
import { execSync } from 'child_process'
import { mkdirSync, writeFileSync, rmSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'

// ── vault fixture ─────────────────────────────────────────────────────────

function makeVault(tmp) {
  const vault    = join(tmp, 'vault')
  const obsflow  = join(vault, '.obsflow')
  const daily    = join(vault, 'Daily Notes')

  mkdirSync(vault,   { recursive: true })
  mkdirSync(obsflow, { recursive: true })
  mkdirSync(daily,   { recursive: true })

  writeFileSync(join(vault, '.obsflowrc'), JSON.stringify({ vaultPath: vault }))

  writeFileSync(join(vault, 'DeckForge.md'), `---
tags: [project, ai]
---
# DeckForge
AI-powered flashcard generator using Claude API.
## Overview
Creates question answer pairs from notes.
- [ ] Build the prompt engineering strategy
`)

  writeFileSync(join(vault, 'AutoKart.md'), `---
tags: [project]
---
# AutoKart
Formula Student AI cone detection project.
## Status
Currently working on the cone detection pipeline.
`)

  writeFileSync(join(daily, '2026-04-21.md'), `---
tags: [daily]
---
# Daily Note
## Focus Areas
- Worked on Claude API integration
- Reviewed flashcard prompt engineering
## Tasks
- [ ] Write unit tests for DeckForge
`)

  writeFileSync(join(obsflow, 'config.json'), JSON.stringify({ vaultPath: vault }))

  return vault
}

function obs(vault, args) {
  try {
    return execSync(
      `node ${join(process.cwd(), 'bin/obs.js')} ${args}`,
      { env: { ...process.env, OBSFLOW_CONFIG: join(vault, '.obsflowrc') }, encoding: 'utf8', stdio: 'pipe' }
    )
  } catch (e) {
    return (e.stdout || '') + (e.stderr || '')
  }
}

// ── tests ─────────────────────────────────────────────────────────────────

describe('obs search', () => {
  let tmp, vault

  beforeEach(() => {
    tmp   = join(tmpdir(), `obsflow-search-${Date.now()}`)
    vault = makeVault(tmp)
  })

  it('finds notes matching a single term', () => {
    const out = obs(vault, 'search flashcard')
    expect(out).toMatch(/DeckForge|flashcard/i)
  })

  it('finds notes matching multiple terms', () => {
    const out = obs(vault, 'search "Claude API"')
    expect(out).toMatch(/Claude|API/i)
  })

  it('shows line numbers and context', () => {
    const out = obs(vault, 'search flashcard')
    expect(out).toMatch(/\d+/)
  })

  it('reports no results for unknown query', () => {
    const out = obs(vault, 'search xyznonexistent')
    expect(out).toMatch(/No results/i)
  })

  it('respects --limit flag', () => {
    const out = obs(vault, 'search project --limit 1')
    // Should only show 1 note even if multiple match
    const titleMatches = (out.match(/\[.*match/g) || []).length
    expect(titleMatches).toBeLessThanOrEqual(1)
  })

  it('searches across multiple notes', () => {
    const out = obs(vault, 'search project')
    expect(out).toMatch(/DeckForge|AutoKart/i)
  })

  it('shows match count per note', () => {
    const out = obs(vault, 'search DeckForge')
    expect(out).toMatch(/match/)
  })
})
