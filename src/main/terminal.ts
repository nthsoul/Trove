import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { ipcMain, type WebContents } from 'electron'
import type { IPty } from 'node-pty'
import * as pty from 'node-pty'

interface TerminalSession {
  process: IPty
  sender: WebContents
}

const sessions = new Map<string, TerminalSession>()

function powershellPath(): string {
  const systemRoot = process.env.SystemRoot ?? 'C:\\Windows'
  const path = join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  return existsSync(path) ? path : 'powershell.exe'
}

function disposeSession(id: string): void {
  const session = sessions.get(id)
  if (!session) return
  sessions.delete(id)
  try {
    session.process.kill()
  } catch {
    // Process may have already exited.
  }
}

export function disposeAllTerminals(): void {
  for (const id of [...sessions.keys()]) disposeSession(id)
}

export function registerTerminalIpc(): void {
  ipcMain.handle('terminal:create', (event, cwd: string, cols: number, rows: number) => {
    const id = randomUUID()
    const shell = powershellPath()
    const directory = typeof cwd === 'string' && existsSync(cwd) ? cwd : process.cwd()
    const terminal = pty.spawn(shell, ['-NoLogo', '-NoProfile'], {
      name: 'xterm-256color',
      cols: Math.max(20, Math.min(400, Number(cols) || 100)),
      rows: Math.max(5, Math.min(200, Number(rows) || 30)),
      cwd: directory,
      env: {
        ...process.env,
        TERM: 'xterm-256color',
        COLORTERM: 'truecolor'
      }
    })

    const session: TerminalSession = { process: terminal, sender: event.sender }
    sessions.set(id, session)

    terminal.onData((data) => {
      if (!session.sender.isDestroyed()) {
        session.sender.send('terminal:data', { id, data })
      }
    })
    terminal.onExit(({ exitCode }) => {
      sessions.delete(id)
      if (!session.sender.isDestroyed()) {
        session.sender.send('terminal:exit', { id, exitCode })
      }
    })
    event.sender.once('destroyed', () => disposeSession(id))

    return id
  })

  ipcMain.on('terminal:write', (_event, id: string, data: string) => {
    const session = sessions.get(id)
    if (!session) return
    try {
      session.process.write(String(data ?? ''))
    } catch {
      disposeSession(id)
    }
  })

  ipcMain.on('terminal:resize', (_event, id: string, cols: number, rows: number) => {
    const session = sessions.get(id)
    if (!session) return
    try {
      session.process.resize(
        Math.max(20, Math.min(400, Number(cols) || 100)),
        Math.max(5, Math.min(200, Number(rows) || 30))
      )
    } catch {
      // The shell may have exited while the renderer was resizing.
    }
  })

  ipcMain.on('terminal:dispose', (_event, id: string) => {
    disposeSession(id)
  })
}
