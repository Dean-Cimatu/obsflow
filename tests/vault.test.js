import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, rmSync, existsSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { validateVaultPath, scanForVaults, ensureStateDir } from '../src/core/vault.js'

let tmpDir

beforeEach(() => {
  tmpDir = join(tmpdir(), `obsflow-test-vault-${Date.now()}`)
  mkdirSync(tmpDir, { recursive: true })
})

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true })
})

function makeVault(base, name) {
  const vaultPath = join(base, name)
  mkdirSync(join(vaultPath, '.obsidian'), { recursive: true })
  return vaultPath
}

describe('validateVaultPath', () => {
  it('passes for a valid vault', () => {
    const v = makeVault(tmpDir, 'myvault')
    expect(() => validateVaultPath(v)).not.toThrow()
  })

  it('throws when path is empty', () => {
    expect(() => validateVaultPath('')).toThrow(/No vault path/)
  })

  it('throws when path does not exist', () => {
    expect(() => validateVaultPath('/no/such/path')).toThrow(/does not exist/)
  })

  it('throws when directory lacks .obsidian', () => {
    const plain = join(tmpDir, 'notavault')
    mkdirSync(plain)
    expect(() => validateVaultPath(plain)).toThrow(/\.obsidian/)
  })
})

describe('scanForVaults', () => {
  it('finds vault directories', () => {
    const v1 = makeVault(tmpDir, 'vault1')
    const v2 = makeVault(tmpDir, 'vault2')
    const results = scanForVaults([tmpDir])
    expect(results).toContain(v1)
    expect(results).toContain(v2)
  })

  it('ignores directories without .obsidian', () => {
    mkdirSync(join(tmpDir, 'notvault'))
    const results = scanForVaults([tmpDir])
    expect(results).toHaveLength(0)
  })

  it('handles non-existent scan roots gracefully', () => {
    expect(() => scanForVaults(['/no/such/dir'])).not.toThrow()
  })
})

describe('ensureStateDir', () => {
  it('creates .obsflow and .obsflow/trash inside the vault', () => {
    const v = makeVault(tmpDir, 'myvault')
    const stateDir = ensureStateDir(v)
    expect(existsSync(stateDir)).toBe(true)
    expect(existsSync(join(stateDir, 'trash'))).toBe(true)
  })
})
