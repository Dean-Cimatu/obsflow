import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, rmSync, writeFileSync, existsSync, readFileSync, copyFileSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { pushToTrash, popUndo, peekUndo, listTrash, clearTrash } from '../src/core/trash.js'

let tmpDir
let stateDir
let vaultDir

beforeEach(() => {
  tmpDir = join(tmpdir(), `obsflow-test-trash-${Date.now()}`)
  vaultDir = join(tmpDir, 'vault')
  stateDir = join(vaultDir, '.obsflow')
  mkdirSync(join(stateDir, 'trash'), { recursive: true })
})

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true })
})

function makeFile(name, content = 'hello') {
  const p = join(vaultDir, name)
  writeFileSync(p, content)
  return p
}

describe('pushToTrash', () => {
  it('copies file to trash and returns trash path', () => {
    const src = makeFile('note.md', '# Hello')
    const trashPath = pushToTrash(stateDir, src)
    expect(existsSync(trashPath)).toBe(true)
    expect(readFileSync(trashPath, 'utf8')).toBe('# Hello')
  })

  it('records entry in undo stack', () => {
    const src = makeFile('note.md')
    pushToTrash(stateDir, src)
    const entry = peekUndo(stateDir)
    expect(entry).not.toBeNull()
    expect(entry.originalPath).toBe(src)
  })

  it('throws when source file does not exist', () => {
    expect(() => pushToTrash(stateDir, '/no/such/file.md')).toThrow(/File not found/)
  })

  it('caps undo stack at 20 entries', () => {
    for (let i = 0; i < 25; i++) {
      const f = makeFile(`note${i}.md`, `content ${i}`)
      pushToTrash(stateDir, f)
    }
    const state = JSON.parse(readFileSync(join(stateDir, 'state.json'), 'utf8'))
    expect(state.undoStack.length).toBe(20)
  })
})

describe('popUndo', () => {
  it('returns and removes the last entry', () => {
    const src = makeFile('pop.md', 'pop content')
    pushToTrash(stateDir, src)
    const entry = popUndo(stateDir)
    expect(entry.originalPath).toBe(src)
    expect(peekUndo(stateDir)).toBeNull()
  })

  it('returns null on empty stack', () => {
    expect(popUndo(stateDir)).toBeNull()
  })
})

describe('listTrash', () => {
  it('lists trash files', () => {
    const f1 = makeFile('a.md')
    const f2 = makeFile('b.md')
    pushToTrash(stateDir, f1)
    pushToTrash(stateDir, f2)
    const files = listTrash(stateDir)
    expect(files.length).toBe(2)
  })

  it('returns empty array when trash is empty', () => {
    expect(listTrash(stateDir)).toHaveLength(0)
  })
})

describe('clearTrash', () => {
  it('removes all trash files and clears undo stack', () => {
    const f = makeFile('c.md')
    pushToTrash(stateDir, f)
    const count = clearTrash(stateDir)
    expect(count).toBe(1)
    expect(listTrash(stateDir)).toHaveLength(0)
    expect(peekUndo(stateDir)).toBeNull()
  })

  it('returns 0 when trash is already empty', () => {
    expect(clearTrash(stateDir)).toBe(0)
  })
})

describe('roundtrip', () => {
  it('push then restore via copy returns file content', () => {
    const src = makeFile('roundtrip.md', 'roundtrip content')
    const trashPath = pushToTrash(stateDir, src)
    const entry = popUndo(stateDir)
    copyFileSync(entry.trashPath, entry.originalPath)
    expect(readFileSync(entry.originalPath, 'utf8')).toBe('roundtrip content')
  })
})
