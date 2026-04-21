const PLACEMENT_LINKS = [
  '[[placement]]', '[[job]]', '[[internship]]', '[[graduate]]',
  '[[career]]', '[[application]]', '[[interview]]', '[[cv]]', '[[resume]]'
]
const PLACEMENT_VERBS = [
  'applied to', 'application for', 'interviewed at', 'got an offer',
  'placement year', 'year in industry', 'graduate scheme'
]

// Returns { section, text, mode, subsection? }
// mode: 'table' | 'bullet'
// First match wins.
export function classify(text, { knownProjects = [] } = {}) {
  const lower = text.toLowerCase().trim()

  // 1. Task
  if (lower.startsWith('todo:') || lower.startsWith('- [ ]')) {
    const clean = lower.startsWith('todo:') ? text.slice(text.toLowerCase().indexOf('todo:') + 5).trim() : text
    return { section: 'Tasks', text: clean, mode: 'table' }
  }

  // 2. Idea / thought → Quick Capture (preserve full text as bullet)
  if (lower.startsWith('idea:') || lower.startsWith('thought:')) {
    return { section: 'Quick Capture', text: `- ${text}`, mode: 'bullet' }
  }

  // 3. Learned / TIL → Learning Log subsection
  if (lower.startsWith('learned:') || lower.startsWith('til:')) {
    const clean = text.replace(/^(learned:|til:)\s*/i, '')
    return { section: 'Learning Log', subsection: 'Key insights', text: `- ${clean}`, mode: 'bullet' }
  }

  // 4. Log → Quick Capture with HH:MM prefix
  if (lower.startsWith('log:')) {
    const clean = text.slice(text.indexOf(':') + 1).trim()
    const now = new Date()
    const hhmm = now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0')
    return { section: 'Quick Capture', text: `- ${hhmm} — ${clean}`, mode: 'bullet' }
  }

  // 5. Known project wikilink
  for (const project of knownProjects) {
    if (text.includes(`[[${project}]]`)) {
      return { section: 'Projects', text: `- ${text}`, mode: 'bullet' }
    }
  }

  // 6. University module code [[CST2xxx]] / [[CST3xxx]] etc
  if (/\[\[CST\d/i.test(text)) {
    return { section: 'University & Studies', text: `- ${text}`, mode: 'bullet' }
  }

  // 7. Formula Student
  if (text.includes('[[Formula Student]]')) {
    return { section: 'Formula Student AI', text: `- ${text}`, mode: 'bullet' }
  }

  // 8. Placement
  const hasPlacementLink = PLACEMENT_LINKS.some(l => lower.includes(l))
  const hasPlacementVerb = PLACEMENT_VERBS.some(v => lower.includes(v))
  if (hasPlacementLink || hasPlacementVerb) {
    return { section: 'Placement Search', text: `- ${text}`, mode: 'bullet' }
  }

  // 9. CS Academic Society
  if (text.includes('[[CS Academic Society]]')) {
    return { section: 'CS Academic Society', text: `- ${text}`, mode: 'bullet' }
  }

  // 10. Default → Quick Capture
  return { section: 'Quick Capture', text: `- ${text}`, mode: 'bullet' }
}
