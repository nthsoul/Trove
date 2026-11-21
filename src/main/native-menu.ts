import { app } from 'electron'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import koffi from 'koffi'
import type { OperationResult } from '../shared/types'

let allowForeground: ((processId: number) => boolean) | null = null
let foregroundInitialized = false

function grantForegroundPermission(): void {
  if (process.platform !== 'win32' || foregroundInitialized) return
  foregroundInitialized = true
  try {
    const user32 = koffi.load('user32.dll')
    allowForeground = user32.func('bool __stdcall AllowSetForegroundWindow(int dwProcessId)')
  } catch (error) {
    console.error('[trove] could not prepare native menu foreground', error)
  }
}

function helperPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'ShellContextMenu.exe')
    : join(app.getAppPath(), 'build', 'ShellContextMenu.exe')
}

export function showNativeContextMenu(paths: string[]): OperationResult {
  if (process.platform !== 'win32') {
    return { ok: false, error: '原生右键菜单仅在 Windows 上可用。' }
  }
  const helper = helperPath()
  if (!existsSync(helper)) {
    return { ok: false, error: '原生右键菜单组件缺失。' }
  }
  const valid = paths.filter((path) => path && existsSync(path))
  if (valid.length === 0) {
    return { ok: false, error: '项目不存在或无法访问。' }
  }
  grantForegroundPermission()
  try {
    try {
      allowForeground?.(-1)
    } catch {
      // Some Windows builds restrict this call; the helper still tries.
    }
    const child = spawn(helper, valid, {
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
