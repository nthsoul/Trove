import { app, BrowserWindow, Menu, clipboard, shell } from 'electron'
import type { MenuItemConstructorOptions } from 'electron'
import { spawn } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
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

function powershellPath(): string {
  return join(
    process.env.SystemRoot ?? 'C:\\Windows',
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe'
  )
}

function runPowerShell(script: string): void {
  const encoded = Buffer.from(script, 'utf16le').toString('base64')
  const child = spawn(
    powershellPath(),
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
    { windowsHide: true, detached: false, stdio: 'ignore' }
  )
  child.on('error', (error) => {
    console.error('[trove] shell action failed', error)
  })
}

function openProperties(path: string): void {
  const encodedPath = Buffer.from(path, 'utf8').toString('base64')
  runPowerShell(`
$path = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encodedPath}'))
Start-Process -FilePath $path -Verb Properties
`)
}

function openWithDialog(path: string): void {
  try {
    const child = spawn('rundll32.exe', ['shell32.dll,OpenAs_RunDLL', path], {
      detached: false,
      stdio: 'ignore',
      windowsHide: false
    })
    child.on('error', (error) => {
      console.error('[trove] open-with dialog failed', error)
    })
  } catch (error) {
    console.error('[trove] open-with dialog failed', error)
  }
}

async function showFolderMenu(
  path: string,
  window: BrowserWindow | null
): Promise<OperationResult> {
  try {
    const template: MenuItemConstructorOptions[] = [
      {
        label: '打开',
        click: () => {
          void shell.openPath(path)
        }
      },
      {
        label: '在新窗口中打开',
        click: () => {
          void shell.openPath(path)
        }
      },
      { type: 'separator' },
      {
        label: '复制路径',
        click: () => {
          clipboard.writeText(path)
        }
      },
      {
        label: '在资源管理器中显示',
        click: () => {
          shell.showItemInFolder(path)
        }
      },
      {
        label: '打开方式…',
        click: () => openWithDialog(path)
      },
      { type: 'separator' },
      {
        label: '属性',
        click: () => openProperties(path)
      }
    ]

    const menu = Menu.buildFromTemplate(template)
    menu.popup({ window: window ?? undefined })
    return { ok: true }
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  }
}

export function showNativeContextMenu(
  path: string,
  window: BrowserWindow | null = null
): OperationResult | Promise<OperationResult> {
  if (process.platform !== 'win32') {
    return { ok: false, error: '原生右键菜单仅在 Windows 上可用。' }
  }
  if (!path || !existsSync(path)) {
    return { ok: false, error: '项目不存在或无法访问。' }
  }

  try {
    if (statSync(path).isDirectory()) {
      return showFolderMenu(path, window)
    }
  } catch {
    return { ok: false, error: '项目不存在或无法访问。' }
  }

  const helper = helperPath()
  if (!existsSync(helper)) {
    return { ok: false, error: '原生右键菜单组件缺失。' }
  }
  grantForegroundPermission()
  try {
    try {
      allowForeground?.(-1)
    } catch {
      // Some Windows builds restrict this call; the helper still tries.
    }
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
