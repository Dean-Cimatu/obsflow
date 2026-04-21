import { marked } from 'marked'
import TerminalRenderer from 'marked-terminal'
import chalk from 'chalk'

const violet = chalk.hex('#7C3AED')
const teal = chalk.hex('#0D9488')

function makeRenderer() {
  return new TerminalRenderer({
    firstHeading: violet.bold.underline,
    heading: violet.bold,
    strong: chalk.bold,
    em: chalk.italic,
    codespan: chalk.dim,
    code: chalk.dim,
    hr: () => chalk.dim('─'.repeat(60)) + '\n',
    tab: 2,
    emoji: false
  })
}

// Strip YAML frontmatter before rendering
function stripFrontmatter(content) {
  return content.replace(/^---\n[\s\S]*?\n---\n?/, '')
}

export function renderMarkdown(content) {
  const body = stripFrontmatter(content)
  return marked(body, { renderer: makeRenderer() })
}
