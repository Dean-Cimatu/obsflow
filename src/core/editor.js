import { spawnSync, execSync } from 'child_process'
import { platform } from 'os'
import { basename, relative } from 'path'

export function buildObsidianUrl(vaultPath, filePath) {
  const vaultName = basename(vaultPath)
  const rel = relative(vaultPath, filePath).replace(/\\/g, '/')
  return `obsidian://open?vault=${encodeURIComponent(vaultName)}&file=${encodeURIComponent(rel)}`
}

export function openInEditor(filePath, editor) {
  const cmd = editor || process.env.EDITOR || 'vim'
  const result = spawnSync(cmd, [filePath], { stdio: 'inherit' })
  if (result.error) {
    throw new Error(
      `Cannot launch editor "${cmd}": ${result.error.message}\n` +
      `Fix: run obs config set editor <command> to update your editor setting.`
    )
  }
  return result.status ?? 0
}

export function openInObsidian(vaultPath, filePath) {
  const url = buildObsidianUrl(vaultPath, filePath)
  const os = platform()
  const cmd = os === 'darwin' ? `open "${url}"`
    : os === 'linux' ? `xdg-open "${url}"`
    : `start "" "${url}"`
  try {
    execSync(cmd, { stdio: 'inherit' })
  } catch (err) {
    throw new Error(
      `Cannot open in Obsidian: ${err.message}\n` +
      `Fix: make sure Obsidian is installed and the obsidian:// scheme is registered.`
    )
  }
}
