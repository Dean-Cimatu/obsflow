import { existsSync, readFileSync, writeFileSync, copyFileSync, readdirSync, rmSync, mkdirSync } from 'fs'
import { join, basename } from 'path'
import dayjs from 'dayjs'

const STATE_FILE = 'state.json'
const UNDO_STACK_MAX = 20

export function getStatePath(stateDir) {
  return join(stateDir, STATE_FILE)
}

function loadState(stateDir) {
  const statePath = getStatePath(stateDir)
  if (!existsSync(statePath)) return { undoStack: [] }
  try {
    return JSON.parse(readFileSync(statePath, 'utf8'))
  } catch {
    return { undoStack: [] }
  }
}

function saveState(stateDir, state) {
  mkdirSync(stateDir, { recursive: true })
  writeFileSync(getStatePath(stateDir), JSON.stringify(state, null, 2) + '\n', 'utf8')
}

function slugify(filePath) {
  return filePath.replace(/^\//, '').replace(/\//g, '__')
}

export function pushToTrash(stateDir, originalPath) {
  if (!existsSync(originalPath)) {
    throw new Error(`File not found: ${originalPath}\nFix: check the path and try again.`)
  }

  const trashDir = join(stateDir, 'trash')
  mkdirSync(trashDir, { recursive: true })

  const timestamp = dayjs().format('YYYY-MM-DD-HH-mm-ss')
  const slug = slugify(originalPath)
  const trashName = `${timestamp}-${slug}`
  const trashPath = join(trashDir, trashName)

  copyFileSync(originalPath, trashPath)

  const state = loadState(stateDir)
  state.undoStack = state.undoStack ?? []
  state.undoStack.push({ originalPath, trashPath, timestamp })
  if (state.undoStack.length > UNDO_STACK_MAX) {
    state.undoStack = state.undoStack.slice(state.undoStack.length - UNDO_STACK_MAX)
  }
  saveState(stateDir, state)

  return trashPath
}

export function popUndo(stateDir) {
  const state = loadState(stateDir)
  if (!state.undoStack || state.undoStack.length === 0) return null

  const entry = state.undoStack.pop()
  saveState(stateDir, state)
  return entry
}

export function peekUndo(stateDir) {
  const state = loadState(stateDir)
  if (!state.undoStack || state.undoStack.length === 0) return null
  return state.undoStack[state.undoStack.length - 1]
}

export function listTrash(stateDir) {
  const trashDir = join(stateDir, 'trash')
  if (!existsSync(trashDir)) return []
  return readdirSync(trashDir).map(name => join(trashDir, name))
}

export function clearTrash(stateDir) {
  const trashDir = join(stateDir, 'trash')
  if (!existsSync(trashDir)) return 0
  const files = readdirSync(trashDir)
  for (const f of files) rmSync(join(trashDir, f), { force: true })
  const state = loadState(stateDir)
  state.undoStack = []
  saveState(stateDir, state)
  return files.length
}
