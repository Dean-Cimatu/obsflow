import { readFileSync, writeFileSync, existsSync } from 'fs'
import { homedir } from 'os'
import { join } from 'path'

export const CONFIG_PATH = join(homedir(), '.obsflowrc')

export const DEFAULT_CONFIG = {
  vaultPath: '',
  editor: process.env.EDITOR || 'vim',
  dailyNotesFolder: 'Daily Notes',
  git: {
    enabled: false,
    autoCommit: false
  },
  templates: {
    daily: ''
  }
}

const REQUIRED_KEYS = ['vaultPath', 'editor', 'git', 'templates']

export function loadConfig(configPath = CONFIG_PATH) {
  if (!existsSync(configPath)) return null

  let raw
  try {
    raw = readFileSync(configPath, 'utf8')
  } catch (err) {
    throw new Error(`Cannot read config at ${configPath}: ${err.message}\nFix: check file permissions with ls -la ${configPath}`)
  }

  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error(
      `Config file at ${configPath} contains invalid JSON.\nFix: run obs init to regenerate it, or manually edit and validate the JSON.`
    )
  }

  return mergeWithDefaults(parsed)
}

export function saveConfig(config, configPath = CONFIG_PATH) {
  try {
    writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n', 'utf8')
  } catch (err) {
    throw new Error(`Cannot write config to ${configPath}: ${err.message}\nFix: check directory permissions for ${configPath}`)
  }
}

export function validateConfig(config) {
  const errors = []
  for (const key of REQUIRED_KEYS) {
    if (!(key in config)) errors.push(`missing key: ${key}`)
  }
  if (config.vaultPath && typeof config.vaultPath !== 'string') {
    errors.push('vaultPath must be a string')
  }
  if (typeof config.editor !== 'string' || !config.editor) {
    errors.push('editor must be a non-empty string')
  }
  if (!config.git || typeof config.git !== 'object') {
    errors.push('git must be an object with enabled and autoCommit booleans')
  }
  if (!config.templates || typeof config.templates !== 'object') {
    errors.push('templates must be an object')
  }
  return errors
}

export function setConfigKey(config, keyPath, value) {
  const parts = keyPath.split('.')
  let obj = config
  for (let i = 0; i < parts.length - 1; i++) {
    if (!(parts[i] in obj) || typeof obj[parts[i]] !== 'object') {
      obj[parts[i]] = {}
    }
    obj = obj[parts[i]]
  }
  const leaf = parts[parts.length - 1]
  // coerce booleans
  if (value === 'true') value = true
  else if (value === 'false') value = false
  obj[leaf] = value
  return config
}

function mergeWithDefaults(parsed) {
  return {
    vaultPath: parsed.vaultPath ?? DEFAULT_CONFIG.vaultPath,
    editor: parsed.editor ?? DEFAULT_CONFIG.editor,
    dailyNotesFolder: parsed.dailyNotesFolder ?? DEFAULT_CONFIG.dailyNotesFolder,
    git: {
      enabled: parsed.git?.enabled ?? DEFAULT_CONFIG.git.enabled,
      autoCommit: parsed.git?.autoCommit ?? DEFAULT_CONFIG.git.autoCommit
    },
    templates: {
      daily: parsed.templates?.daily ?? DEFAULT_CONFIG.templates.daily
    }
  }
}
