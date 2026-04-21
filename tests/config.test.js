import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, rmSync, writeFileSync, existsSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import {
  loadConfig,
  saveConfig,
  validateConfig,
  setConfigKey,
  DEFAULT_CONFIG
} from '../src/core/config.js'

let tmpDir

beforeEach(() => {
  tmpDir = join(tmpdir(), `obsflow-test-config-${Date.now()}`)
  mkdirSync(tmpDir, { recursive: true })
})

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true })
})

const cfgPath = () => join(tmpDir, '.obsflowrc')

describe('loadConfig', () => {
  it('returns null when config file does not exist', () => {
    expect(loadConfig(cfgPath())).toBeNull()
  })

  it('parses valid config and merges with defaults', () => {
    writeFileSync(cfgPath(), JSON.stringify({ vaultPath: '/my/vault', editor: 'code' }))
    const cfg = loadConfig(cfgPath())
    expect(cfg.vaultPath).toBe('/my/vault')
    expect(cfg.editor).toBe('code')
    expect(cfg.git.enabled).toBe(false)
    expect(cfg.templates.daily).toBe('')
  })

  it('throws a friendly error on invalid JSON', () => {
    writeFileSync(cfgPath(), '{ this is not json }')
    expect(() => loadConfig(cfgPath())).toThrow(/invalid JSON/)
  })

  it('uses defaults for missing keys', () => {
    writeFileSync(cfgPath(), JSON.stringify({}))
    const cfg = loadConfig(cfgPath())
    expect(cfg.git.enabled).toBe(false)
    expect(cfg.git.autoCommit).toBe(false)
  })
})

describe('saveConfig', () => {
  it('writes config and reloads correctly', () => {
    const config = { ...DEFAULT_CONFIG, vaultPath: '/test/vault', editor: 'nano' }
    saveConfig(config, cfgPath())
    const loaded = loadConfig(cfgPath())
    expect(loaded.vaultPath).toBe('/test/vault')
    expect(loaded.editor).toBe('nano')
  })
})

describe('validateConfig', () => {
  it('returns no errors for valid config', () => {
    const cfg = { ...DEFAULT_CONFIG, vaultPath: '/vault', editor: 'vim' }
    expect(validateConfig(cfg)).toHaveLength(0)
  })

  it('reports missing keys', () => {
    const errors = validateConfig({})
    expect(errors.length).toBeGreaterThan(0)
    expect(errors.some(e => e.includes('missing key'))).toBe(true)
  })

  it('reports empty editor', () => {
    const cfg = { ...DEFAULT_CONFIG, editor: '' }
    const errors = validateConfig(cfg)
    expect(errors.some(e => e.includes('editor'))).toBe(true)
  })
})

describe('setConfigKey', () => {
  it('sets a top-level key', () => {
    const cfg = { ...DEFAULT_CONFIG }
    setConfigKey(cfg, 'editor', 'emacs')
    expect(cfg.editor).toBe('emacs')
  })

  it('sets a nested key with dot notation', () => {
    const cfg = { ...DEFAULT_CONFIG }
    setConfigKey(cfg, 'git.enabled', 'true')
    expect(cfg.git.enabled).toBe(true)
  })

  it('coerces boolean strings', () => {
    const cfg = { ...DEFAULT_CONFIG }
    setConfigKey(cfg, 'git.autoCommit', 'false')
    expect(cfg.git.autoCommit).toBe(false)
  })
})
