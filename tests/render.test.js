import { describe, it, expect, beforeAll } from 'vitest'
import chalk from 'chalk'
import { renderMarkdown } from '../src/core/render.js'

// Disable chalk colors in tests so we can assert on plain text
beforeAll(() => { chalk.level = 0 })

// Strip any remaining ANSI codes just in case
function strip(s) { return s.replace(/\x1B\[[0-9;]*m/g, '') }

const SAMPLE_NOTE = `---
tags:
  - daily
date: 2026-04-21
day: Tuesday
---

# Daily Note — Tuesday 21st April 2026

## Quick Capture

- idea: add dark mode

## Tasks

| Task | Status |
| ---- | ------ |
| review PR | [ ] |

## Learning Log

### Key insights

- learned async generators

## Reflection

Some reflection text.
`

describe('renderMarkdown', () => {
  it('strips frontmatter', () => {
    const out = strip(renderMarkdown(SAMPLE_NOTE))
    expect(out).not.toContain('tags:')
    expect(out).not.toContain('date: 2026')
  })

  it('renders h1 heading', () => {
    const out = strip(renderMarkdown(SAMPLE_NOTE))
    expect(out).toContain('Daily Note')
    expect(out).toContain('Tuesday 21st April 2026')
  })

  it('renders h2 headings', () => {
    const out = strip(renderMarkdown(SAMPLE_NOTE))
    expect(out).toContain('Quick Capture')
    expect(out).toContain('Tasks')
  })

  it('renders h3 headings', () => {
    const out = strip(renderMarkdown(SAMPLE_NOTE))
    expect(out).toContain('Key insights')
  })

  it('renders bullet items', () => {
    const out = strip(renderMarkdown(SAMPLE_NOTE))
    expect(out).toContain('idea: add dark mode')
  })

  it('renders table content', () => {
    const out = strip(renderMarkdown(SAMPLE_NOTE))
    expect(out).toContain('review PR')
  })

  it('renders paragraph text', () => {
    const out = strip(renderMarkdown(SAMPLE_NOTE))
    expect(out).toContain('Some reflection text')
  })

  it('handles note with no frontmatter', () => {
    const out = strip(renderMarkdown('# Hello\n\n- item\n'))
    expect(out).toContain('Hello')
    expect(out).toContain('item')
  })

  it('handles empty content without throwing', () => {
    expect(() => renderMarkdown('')).not.toThrow()
    expect(() => renderMarkdown('---\ntags: []\n---\n')).not.toThrow()
  })
})
