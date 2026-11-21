import { shell } from 'electron'
import { spawn } from 'node:child_process'
import { existsSync, promises as fs } from 'node:fs'
import { delimiter, dirname, join } from 'node:path'
import type { FolderOpener, OperationResult } from '../shared/types'

interface ResolvedOpener {
  descriptor: FolderOpener
  executable: string | null
  mode: 'spawn' | 'explorer'
}

let cache: ResolvedOpener[] | null = null

function findInPath(names: string[]): string | null {
  const entries = (process.env.PATH ?? '').split(delimiter).filter(Boolean)
  for (const directory of entries) {
    for (const name of names) {
      const candidate = join(directory.replace(/^"|"$/g, ''), name)
      if (existsSync(candidate)) return candidate
    }
  }
  return null
}

function findVisualStudioCode(): string | null {
  const command = findInPath(['code.cmd', 'code.exe'])
  if (command) {
    if (command.toLowerCase().endsWith('.cmd')) {
      const sibling = join(dirname(command), '..', 'Code.exe')
      if (existsSync(sibling)) return sibling
    }
    return command
  }
  const local = process.env.LOCALAPPDATA
  const programFiles = process.env.ProgramFiles
  const programFilesX86 = process.env['ProgramFiles(x86)']
  const candidates = [
    local && join(local, 'Programs', 'Microsoft VS Code', 'Code.exe'),
    programFiles && join(programFiles, 'Microsoft VS Code', 'Code.exe'),
    programFilesX86 && join(programFilesX86, 'Microsoft VS Code', 'Code.exe')
  ].filter((value): value is string => Boolean(value))
  return candidates.find((candidate) => existsSync(candidate)) ?? null
}

function findWindowsTerminal(): string | null {
  const local = process.env.LOCALAPPDATA
  const alias = local && join(local, 'Microsoft', 'WindowsApps', 'wt.exe')
  if (alias && existsSync(alias)) return alias
  return findInPath(['wt.exe'])
}

function resolveOpeners(): ResolvedOpener[] {
  if (cache) return cache
  const list: ResolvedOpener[] = []
  const vscode = findVisualStudioCode()
  if (vscode) {
    list.push({
      descriptor: { id: 'vscode', label: 'VS Code', kind: 'code' },
      executable: vscode,
      mode: 'spawn'
    })
  }
  const terminal = findWindowsTerminal()
  if (terminal) {
    list.push({
      descriptor: { id: 'terminal', label: 'Windows Terminal', kind: 'terminal' },
      executable: terminal,
      mode: 'spawn'
    })
  }
  list.push(
    {
      descriptor: { id: 'powershell', label: 'PowerShell', kind: 'powershell' },
      executable: join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      mode: 'spawn'
    },
    {
      descriptor: { id: 'cmd', label: '命令提示符', kind: 'cmd' },
      executable: join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'cmd.exe'),
      mode: 'spawn'
    },
    {
      descriptor: { id: 'explorer', label: '资源管理器', kind: 'folder' },
      executable: null,
      mode: 'explorer'
    }
  )
  cache = list
  return list
}

export function listFolderOpeners(): FolderOpener[] {
  return resolveOpeners().map((item) => item.descriptor)
}

function launchConsole(
  executable: string,
  args: string[],
  cwd: string
): OperationResult {
  try {
    const commandShell = process.env.ComSpec ?? join(
      process.env.SystemRoot ?? 'C:\\Windows',
      'System32',
      'cmd.exe'
    )
    // A GUI Electron process has no console. `start` gives the console app a
    // visible console window; spawning powershell.exe/cmd.exe directly with
    // stdio: 'ignore' only creates a hidden, short-lived process.
    const child = spawn(commandShell, ['/c', 'start', '/MAX', '', executable, ...args], {
      cwd,
      detached: true,
      stdio: 'ignore',
      windowsHide: false
    })
    child.on('error', (error) => {
      console.error('[trove] failed to launch console opener', error)
    })
    child.unref()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  }
}

export async function openFolderWith(
  path: string,
  openerId: string
): Promise<OperationResult> {
  try {
    const stats = await fs.stat(path)
    if (!stats.isDirectory()) return { ok: false, error: '只能对文件夹使用快捷打开方式。' }
  } catch {
    return { ok: false, error: '文件夹不存在或无法访问。' }
  }

  const opener = resolveOpeners().find((item) => item.descriptor.id === openerId)
  if (!opener) return { ok: false, error: '未找到这个打开方式。' }

  if (opener.mode === 'explorer') {
    const error = await shell.openPath(path)
    return error ? { ok: false, error } : { ok: true }
  }

  if (opener.descriptor.id === 'powershell') {
    return launchConsole(
      join(
        process.env.SystemRoot ?? 'C:\\Windows',
        'System32',
        'WindowsPowerShell',
        'v1.0',
        'powershell.exe'
      ),
      ['-NoExit'],
      path
    )
  }

  if (opener.descriptor.id === 'cmd') {
    return launchConsole(
      join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'cmd.exe'),
      [],
      path
    )
  }

  try {
    let args: string[]
    switch (opener.descriptor.id) {
      case 'vscode':
        args = [path]
        break
      case 'terminal':
        args = ['-d', path]
        break
      default:
        args = [path]
        break
    }
    const child = spawn(opener.executable as string, args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: false
    })
    child.on('error', (error) => {
      console.error('[trove] failed to launch opener', error)
    })
    child.unref()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  }
}
