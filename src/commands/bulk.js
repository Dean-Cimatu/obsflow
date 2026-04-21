import chalk from 'chalk'
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync } from 'fs'
import { join, dirname, basename, relative } from 'path'
import { confirm, input } from '@inquirer/prompts'
import matter from 'gray-matter'
import { loadConfig } from '../core/config.js'
import { validateVaultPath, getStateDir } from '../core/vault.js'
import { getIndex, buildIndex, saveIndex, buildTitleMap } from '../core/index.js'
import { pushToTrash } from '../core/trash.js'

const teal  = chalk.hex('#0D9488')
const brand = chalk.hex('#7C3AED')
const verbose = () => process.argv.includes('--verbose')

// ── registration ───────────────────────────────────────────────────────────

export function registerBulkCommands(program) {
  program
    .command('rename <old> <new>')
    .description('rename a note and update all wikilinks across the vault')
    .option('--yes', 'skip confirmation prompt')
    .option('--aliases', 'also update occurrences in frontmatter aliases')
    .action(cmdRename)

  program
    .command('move <note> <folder>')
    .description('move a note to a different folder (wikilinks resolve by title)')
    .option('--yes', 'skip confirmation prompt')
    .action(cmdMove)

  program
    .command('retag <old-tag> <new-tag>')
    .description('rename a tag in frontmatter and inline across the vault')
    .option('--yes', 'skip confirmation prompt')
    .action(cmdRetag)

  program
    .command('rewrite-note <note>')
    .description('replace entire note content from stdin (backs up to trash first)')
    .action(cmdRewriteNote)
}

// ── rename ─────────────────────────────────────────────────────────────────

async function cmdRename(oldName, newName, opts) {
  const { vaultPath, stateDir } = loadEnv()
  const idx = getIndex(vaultPath, stateDir, { verbose: verbose() })

  // Find the note to rename
  const titleMap = buildTitleMap(idx.notes)
  const relPath = titleMap.get(oldName)
  if (!relPath) {
    console.error(chalk.red(`✗ No note named "${oldName}" found in index.`))
    console.error(chalk.dim('  Run obs index rebuild if you just added it.'))
    process.exit(1)
  }

  const rec = idx.notes[relPath]
  const oldAbsPath = join(vaultPath, relPath)
  const newRelPath = dirname(relPath) === '.'
    ? newName + '.md'
    : join(dirname(relPath), newName + '.md')
  const newAbsPath = join(vaultPath, newRelPath)

  if (existsSync(newAbsPath)) {
    console.error(chalk.red(`✗ A note named "${newName}" already exists at ${newRelPath}`))
    process.exit(1)
  }

  // Find all notes with incoming links to this note
  const affected = rec.incomingLinks.map(p => join(vaultPath, p))
  const allChanges = [oldAbsPath, ...affected.filter(p => p !== oldAbsPath)]

  // Dry-run display
  console.log('\n' + brand('ObsFlow') + chalk.bold(' rename') + '\n')
  console.log(`  ${chalk.dim(relPath)} → ${chalk.bold(newRelPath)}`)
  if (affected.length) {
    console.log(`\n  ${affected.length} note${affected.length !== 1 ? 's' : ''} with incoming links will be updated:\n`)
    for (const p of affected) console.log('  ' + chalk.dim(relative(vaultPath, p)))
  } else {
    console.log(chalk.dim('\n  No notes link to this note.'))
  }
  console.log()

  if (!opts.yes) {
    let ok
    try { ok = await confirm({ message: 'Proceed?', default: false }) } catch { return }
    if (!ok) { console.log(chalk.dim('  Aborted.')); return }
  }

  // Apply — push every modified file to trash first
  for (const absPath of affected) {
    pushToTrash(stateDir, absPath)
    const content = readFileSync(absPath, 'utf8')
    const updated = replaceWikilinksInContent(content, oldName, newName, { updateAliases: opts.aliases })
    writeFileSync(absPath, updated, 'utf8')
  }

  // Rename the file itself (push to trash first)
  pushToTrash(stateDir, oldAbsPath)
  mkdirSync(dirname(newAbsPath), { recursive: true })
  renameSync(oldAbsPath, newAbsPath)

  // Rebuild index
  const newIdx = buildIndex(vaultPath)
  saveIndex(stateDir, newIdx)

  const total = affected.length + 1
  console.log(teal(`✓ Renamed`) + chalk.dim(`  "${oldName}" → "${newName}"  (${total} file${total !== 1 ? 's' : ''} changed)`))
}

// ── move ───────────────────────────────────────────────────────────────────

async function cmdMove(noteName, folder, opts) {
  const { vaultPath, stateDir } = loadEnv()
  const idx = getIndex(vaultPath, stateDir, { verbose: verbose() })
  const titleMap = buildTitleMap(idx.notes)

  const relPath = titleMap.get(noteName)
  if (!relPath) {
    console.error(chalk.red(`✗ No note named "${noteName}" found.`)); process.exit(1)
  }

  const absPath = join(vaultPath, relPath)
  const destFolder = join(vaultPath, folder)
  const destPath   = join(destFolder, basename(relPath))

  if (existsSync(destPath)) {
    console.error(chalk.red(`✗ A note already exists at ${relative(vaultPath, destPath)}`)); process.exit(1)
  }

  console.log(`  ${chalk.dim(relPath)} → ${chalk.bold(join(folder, basename(relPath)))}\n`)

  if (!opts.yes) {
    let ok
    try { ok = await confirm({ message: 'Proceed?', default: false }) } catch { return }
    if (!ok) { console.log(chalk.dim('  Aborted.')); return }
  }

  pushToTrash(stateDir, absPath)
  mkdirSync(destFolder, { recursive: true })
  renameSync(absPath, destPath)

  const newIdx = buildIndex(vaultPath)
  saveIndex(stateDir, newIdx)

  console.log(teal('✓ Moved') + chalk.dim(`  → ${relative(vaultPath, destPath)}`))
}

// ── retag ──────────────────────────────────────────────────────────────────

async function cmdRetag(oldTag, newTag, opts) {
  const { vaultPath, stateDir } = loadEnv()
  const idx = getIndex(vaultPath, stateDir, { verbose: verbose() })

  const hits = []
  for (const rec of Object.values(idx.notes)) {
    const absPath = join(vaultPath, rec.path)
    const content = readFileSync(absPath, 'utf8')
    const updated = retagContent(content, oldTag, newTag)
    if (updated !== null) hits.push({ absPath, updated })
  }

  if (!hits.length) {
    console.log(chalk.dim(`  No notes with tag "${oldTag}" found.`)); return
  }

  console.log(`\n  ${hits.length} note${hits.length !== 1 ? 's' : ''} contain #${oldTag}\n`)
  for (const { absPath } of hits) console.log('  ' + chalk.dim(relative(vaultPath, absPath)))
  console.log()

  if (!opts.yes) {
    let ok
    try { ok = await confirm({ message: 'Proceed?', default: false }) } catch { return }
    if (!ok) { console.log(chalk.dim('  Aborted.')); return }
  }

  for (const { absPath, updated } of hits) {
    pushToTrash(stateDir, absPath)
    writeFileSync(absPath, updated, 'utf8')
  }

  const newIdx = buildIndex(vaultPath)
  saveIndex(stateDir, newIdx)

  console.log(teal(`✓ Retagged`) + chalk.dim(`  #${oldTag} → #${newTag}  (${hits.length} file${hits.length !== 1 ? 's' : ''})`))
}

// ── rewrite-note ───────────────────────────────────────────────────────────

async function cmdRewriteNote(noteName) {
  const { vaultPath, stateDir } = loadEnv()
  const idx = getIndex(vaultPath, stateDir, { verbose: verbose() })
  const titleMap = buildTitleMap(idx.notes)

  const relPath = titleMap.get(noteName)
  if (!relPath) {
    console.error(chalk.red(`✗ No note named "${noteName}" found.`))
    console.error(chalk.dim('  Run obs index rebuild if you just added it.'))
    process.exit(1)
  }

  if (process.stdin.isTTY) {
    console.error(chalk.red('✗ No content on stdin.'))
    console.error(chalk.dim('  Usage: echo "new content" | obs rewrite-note "Note Name"'))
    process.exit(1)
  }

  const newContent = await readStdin()
  if (!newContent.trim()) {
    console.error(chalk.red('✗ Stdin was empty — aborting to prevent data loss.'))
    process.exit(1)
  }

  const absPath = join(vaultPath, relPath)
  pushToTrash(stateDir, absPath)
  writeFileSync(absPath, newContent, 'utf8')

  const newIdx = buildIndex(vaultPath)
  saveIndex(stateDir, newIdx)

  console.log(teal('✓ Rewritten') + chalk.dim(`  ${relPath}`))
}

async function readStdin() {
  return new Promise((resolve, reject) => {
    let data = ''
    process.stdin.setEncoding('utf8')
    process.stdin.on('data', chunk => { data += chunk })
    process.stdin.on('end', () => resolve(data))
    process.stdin.on('error', reject)
  })
}

// ── link replacement core (exported for tests) ─────────────────────────────

export function replaceWikilinksInContent(content, oldName, newName, { updateAliases = false } = {}) {
  const fmMatch = content.match(/^---\n[\s\S]*?\n---\n?/)
  const frontmatter = fmMatch ? fmMatch[0] : ''
  const body = content.slice(frontmatter.length)

  const re = buildWikilinkRe(oldName)
  const bodyLines = body.split('\n')
  let inCodeFence = false

  for (let i = 0; i < bodyLines.length; i++) {
    if (/^`{3,}/.test(bodyLines[i].trimStart())) { inCodeFence = !inCodeFence; continue }
    if (inCodeFence) continue
    bodyLines[i] = bodyLines[i].replace(re, (_, section, display) =>
      `[[${newName}${section || ''}${display || ''}]]`
    )
  }

  let fm = frontmatter
  if (updateAliases && fm) {
    // Block-style alias line: "  - Old Name"
    fm = fm.replace(new RegExp(`^(\\s*-\\s+)${escapeRegex(oldName)}\\s*$`, 'gm'), `$1${newName}`)
    // Flow-style in a quoted or unquoted list
    fm = fm.replace(new RegExp(`([\\[,]\\s*)${escapeRegex(oldName)}(\\s*[,\\]])`, 'g'), `$1${newName}$2`)
  }

  return fm + bodyLines.join('\n')
}

// ── retag core (exported for tests) ────────────────────────────────────────

export function retagContent(content, oldTag, newTag) {
  const fm = matter(content)
  let fmChanged = false

  if (Array.isArray(fm.data.tags)) {
    const i = fm.data.tags.indexOf(oldTag)
    if (i !== -1) { fm.data.tags[i] = newTag; fmChanged = true }
  }

  const esc = escapeRegex(oldTag)
  const inlineRe = new RegExp(`#${esc}(?![\\w-])`, 'g')
  const newBody = fm.content.replace(inlineRe, `#${newTag}`)
  const bodyChanged = newBody !== fm.content

  if (!fmChanged && !bodyChanged) return null

  if (!fmChanged) {
    // Only body changed — preserve original frontmatter exactly
    return frontmatter(content) + newBody
  }
  return matter.stringify(newBody, fm.data)
}

// ── internal helpers ───────────────────────────────────────────────────────

function buildWikilinkRe(oldName) {
  const esc = escapeRegex(oldName)
  // [[OldName]] [[OldName#section]] [[OldName|display]] [[OldName#section|display]]
  return new RegExp(`\\[\\[${esc}(#[^\\]|\\n]*)?(\\|[^\\]\\n]*)?\\]\\]`, 'g')
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function frontmatter(content) {
  const m = content.match(/^---\n[\s\S]*?\n---\n?/)
  return m ? m[0] : ''
}

function loadEnv() {
  let config
  try { config = loadConfig() } catch (err) {
    console.error(chalk.red('✗ ' + err.message)); process.exit(1)
  }
  if (!config?.vaultPath) {
    console.error(chalk.red('✗ Vault not configured. Run obs init first.')); process.exit(1)
  }
  try { validateVaultPath(config.vaultPath) } catch (err) {
    console.error(chalk.red('✗ ' + err.message)); process.exit(1)
  }
  return { config, vaultPath: config.vaultPath, stateDir: getStateDir(config.vaultPath) }
}
