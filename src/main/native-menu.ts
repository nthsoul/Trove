import { app } from 'electron'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { OperationResult } from '../shared/types'

function helperPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'ShellContextMenu.exe')
    : join(app.getAppPath(), 'build', 'ShellContextMenu.exe')
}

export function showNativeContextMenu(path: string): OperationResult {
  if (process.platform !== 'win32') {
    return { ok: false, error: '原生右键菜单仅在 Windows 上可用。' }
  }
  const helper = helperPath()
  if (!existsSync(helper)) {
    return { ok: false, error: '原生右键菜单组件缺失。' }
  }
  if (!path || !existsSync(path)) {
    return { ok: false, error: '项目不存在或无法访问。' }
  }
  try {
    const child = spawn(helper, [path], {
      detached: false,
      stdio: 'ignore',
      windowsHide: false
    })
    child.on('error', (error) => {
      console.error('[trove] native context menu failed', error)
    })
    return { ok: true }
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  }
}
