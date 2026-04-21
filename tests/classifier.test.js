import { describe, it, expect } from 'vitest'
import { classify } from '../src/core/classifier.js'

describe('classify — Tasks', () => {
  it('routes todo: prefix to Tasks table', () => {
    const r = classify('todo: review PR')
    expect(r.section).toBe('Tasks')
    expect(r.mode).toBe('table')
    expect(r.text).toBe('review PR')
  })

  it('routes - [ ] prefix to Tasks table', () => {
    const r = classify('- [ ] finish docs')
    expect(r.section).toBe('Tasks')
    expect(r.mode).toBe('table')
  })

  it('strips the todo: prefix from text', () => {
    const r = classify('todo: write tests')
    expect(r.text).toBe('write tests')
  })
})

describe('classify — Quick Capture (idea / thought)', () => {
  it('routes idea: to Quick Capture', () => {
    const r = classify('idea: add dark mode')
    expect(r.section).toBe('Quick Capture')
    expect(r.text).toBe('- idea: add dark mode')
  })

  it('routes thought: to Quick Capture', () => {
    const r = classify('thought: better UX with drag-drop')
    expect(r.section).toBe('Quick Capture')
  })
})

describe('classify — Learning Log', () => {
  it('routes learned: to Learning Log', () => {
    const r = classify('learned: async generators')
    expect(r.section).toBe('Learning Log')
    expect(r.subsection).toBe('Key insights')
    expect(r.text).toBe('- async generators')
  })

  it('routes til: to Learning Log', () => {
    const r = classify('til: git rebase --onto')
    expect(r.section).toBe('Learning Log')
  })

  it('strips learned: prefix from text', () => {
    const r = classify('learned: something new')
    expect(r.text).toBe('- something new')
  })
})

describe('classify — log:', () => {
  it('routes log: to Quick Capture with HH:MM prefix', () => {
    const r = classify('log: finished stage 1')
    expect(r.section).toBe('Quick Capture')
    expect(r.text).toMatch(/^- \d{2}:\d{2} — finished stage 1$/)
  })
})

describe('classify — known project wikilinks', () => {
  it('routes [[KnownProject]] to Projects', () => {
    const r = classify('working on routes [[obsflow]]', { knownProjects: ['obsflow'] })
    expect(r.section).toBe('Projects')
    expect(r.text).toBe('- working on routes [[obsflow]]')
  })

  it('does not route unknown project wikilinks to Projects', () => {
    const r = classify('working on [[unknown]]', { knownProjects: ['obsflow'] })
    expect(r.section).toBe('Quick Capture')
  })
})

describe('classify — University & Studies', () => {
  it('routes [[CST2xxx]] pattern to University & Studies', () => {
    const r = classify('reviewed [[CST2550]] lecture notes')
    expect(r.section).toBe('University & Studies')
  })

  it('routes mixed-case CST module codes', () => {
    const r = classify('finished [[cst3000]] assignment')
    expect(r.section).toBe('University & Studies')
  })
})

describe('classify — Formula Student AI', () => {
  it('routes [[Formula Student]] to Formula Student AI', () => {
    const r = classify('meeting notes [[Formula Student]]')
    expect(r.section).toBe('Formula Student AI')
  })
})

describe('classify — Placement Search', () => {
  it('routes placement wikilinks to Placement Search', () => {
    const r = classify('update [[cv]] with new project')
    expect(r.section).toBe('Placement Search')
  })

  it('routes placement verbs to Placement Search', () => {
    const r = classify('applied to Google for placement year')
    expect(r.section).toBe('Placement Search')
  })

  it('routes graduate scheme mentions', () => {
    const r = classify('KPMG graduate scheme deadline is Friday')
    expect(r.section).toBe('Placement Search')
  })
})

describe('classify — CS Academic Society', () => {
  it('routes [[CS Academic Society]] correctly', () => {
    const r = classify('planning event for [[CS Academic Society]]')
    expect(r.section).toBe('CS Academic Society')
  })
})

describe('classify — default fallthrough', () => {
  it('sends untagged text to Quick Capture', () => {
    const r = classify('random thought with no prefix')
    expect(r.section).toBe('Quick Capture')
    expect(r.text).toBe('- random thought with no prefix')
    expect(r.mode).toBe('bullet')
  })
})

describe('classify — priority ordering', () => {
  it('todo: beats idea: (first match wins)', () => {
    // text starts with todo: and also mentions idea
    const r = classify('todo: review the idea: proposal')
    expect(r.section).toBe('Tasks')
  })
})
