import { app, BrowserWindow, nativeTheme, screen } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { WindowStateInfo } from '../shared/types'
import type { SettingsStore } from './settings'

export const LIGHT_TITLEBAR = '#f7f6f2'
export const DARK_TITLEBAR = '#191b17'
export const LIGHT_SYMBOL = '#1d1e1a'
export const DARK_SYMBOL = '#edece4'

interface ManagedWindow {
  window: BrowserWindow
  pinned: boolean
  isDark: boolean
  initialPath: string | null
}

let windowSequence = 0
const UI_ZOOM_FACTOR = 1.08

function appIconPath(): string | undefined {
  const candidate = app.isPackaged
    ? join(process.resourcesPath, 'icon.ico')
    : join(app.getAppPath(), 'build', 'icon.ico')
  return existsSync(candidate) ? candidate : undefined
}

export class WindowManager {
  private readonly windows = new Map<number, ManagedWindow>()
  private readonly settings: SettingsStore
  private quitting = false

  constructor(settings: SettingsStore) {
    this.settings = settings
  }

  allowClose(): void {
    this.quitting = true
  }

  show(): void {
    const existing = this.getAll()[0]
    if (!existing) return
    if (existing.isMinimized()) existing.restore()
    existing.show()
    existing.focus()
  }

  get count(): number {
    return this.windows.size
  }

  create(initialPath?: string | null, hiddenStart = false): BrowserWindow {
    const existing = this.getAll()[0]
    if (existing) {
      if (existing.isMinimized()) existing.restore()
      existing.show()
      existing.focus()
      return existing
    }
    const settings = this.settings.get()
    const isDark =
      settings.theme === 'dark' ||
      (settings.theme === 'system' && nativeTheme.shouldUseDarkColors)
    const workArea = screen.getPrimaryDisplay().workArea
    const saved = settings.windowBounds
    const width = Math.min(saved?.width ?? 1380, Math.max(1080, workArea.width - 80))
    const height = Math.min(saved?.height ?? 860, Math.max(620, workArea.height - 80))
    const offset = (windowSequence++ % 6) * 26

    const window = new BrowserWindow({
      width,
      height,
      x: Math.round(workArea.x + (workArea.width - width) / 2) + offset,
      y: Math.round(workArea.y + (workArea.height - height) / 2) + offset,
      minWidth: 1080,
      minHeight: 620,
      show: false,
      icon: appIconPath(),
      titleBarStyle: 'hidden',
      titleBarOverlay: {
        color: isDark ? DARK_TITLEBAR : LIGHT_TITLEBAR,
        symbolColor: isDark ? DARK_SYMBOL : LIGHT_SYMBOL,
        height: 46
      },
      backgroundColor: isDark ? DARK_TITLEBAR : LIGHT_TITLEBAR,
      title: 'Trove',
      autoHideMenuBar: true,
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        webSecurity: true
      }
    })

    const managed: ManagedWindow = {
      window,
      pinned: false,
      isDark,
      initialPath: initialPath ?? null
    }
    this.windows.set(window.id, managed)
    window.webContents.setZoomFactor(UI_ZOOM_FACTOR)
    window.webContents.on('did-finish-load', () => {
      window.webContents.setZoomFactor(UI_ZOOM_FACTOR)
    })

    window.on('ready-to-show', () => {
      if (hiddenStart) return
      window.show()
      window.focus()
    })

    window.on('maximize', () => this.sendState(window))
    window.on('unmaximize', () => this.sendState(window))
    window.on('enter-full-screen', () => this.sendState(window))
    window.on('leave-full-screen', () => this.sendState(window))
    window.on('focus', () => this.sendState(window))

    window.on('close', (event) => {
      if (!window.isDestroyed() && !window.isMinimized() && !window.isMaximized()) {
        const bounds = window.getNormalBounds()
        if (bounds.width >= 1080 && bounds.height >= 620) {
          this.settings.update({ windowBounds: { width: bounds.width, height: bounds.height } })
        }
      }
      if (!this.quitting) {
        event.preventDefault()
        window.hide()
      }
    })

    window.on('closed', () => {
      this.windows.delete(window.id)
    })

    window.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) {
        void import('electron').then(({ shell }) => shell.openExternal(url))
      }
      return { action: 'deny' }
    })

    window.webContents.on('will-navigate', (event, url) => {
      const current = window.webContents.getURL()
      if (url !== current) event.preventDefault()
    })

    window.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return
      if (input.key === 'F12' && input.control && input.shift) {
        window.webContents.toggleDevTools()
        event.preventDefault()
      }
    })

    if (process.env['ELECTRON_RENDERER_URL'] && !app.isPackaged) {
      void window.loadURL(process.env['ELECTRON_RENDERER_URL'])
    } else {
      void window.loadFile(join(__dirname, '../renderer/index.html'))
    }

    if (process.env.TROVE_DEVTOOLS === '1') {
      window.webContents.openDevTools({ mode: 'detach' })
    }

    return window
  }

  getAll(): BrowserWindow[] {
    return [...this.windows.values()]
      .map((item) => item.window)
      .filter((window) => !window.isDestroyed())
  }

  getForWindow(window: BrowserWindow | null): ManagedWindow | null {
    if (!window) return null
    return this.windows.get(window.id) ?? null
  }

  getInitialPath(window: BrowserWindow): string | null {
    return this.windows.get(window.id)?.initialPath ?? null
  }

  state(window: BrowserWindow): WindowStateInfo {
    const managed = this.windows.get(window.id)
    return {
      isPinned: managed?.pinned ?? false,
      isMaximized: window.isMaximized(),
      isFullScreen: window.isFullScreen()
    }
  }

  setPinned(window: BrowserWindow, pinned: boolean): WindowStateInfo {
    const managed = this.windows.get(window.id)
    if (managed) managed.pinned = pinned
    window.setAlwaysOnTop(pinned, 'floating')
    this.sendState(window)
    return this.state(window)
  }

  applyTheme(window: BrowserWindow, isDark: boolean): void {
    const managed = this.windows.get(window.id)
    if (managed) managed.isDark = isDark
    try {
      window.setTitleBarOverlay({
        color: isDark ? DARK_TITLEBAR : LIGHT_TITLEBAR,
        symbolColor: isDark ? DARK_SYMBOL : LIGHT_SYMBOL,
        height: 46
      })
      window.setBackgroundColor(isDark ? DARK_TITLEBAR : LIGHT_TITLEBAR)
    } catch {
      // Older Windows versions may not support overlay colors; the app still works.
    }
  }

  broadcast(channel: string, payload: unknown): void {
    for (const window of this.getAll()) {
      if (!window.webContents.isDestroyed()) window.webContents.send(channel, payload)
    }
  }

  sendTo(window: BrowserWindow, channel: string, payload: unknown): void {
    if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
      window.webContents.send(channel, payload)
    }
  }

  private sendState(window: BrowserWindow): void {
    this.sendTo(window, 'window:state', this.state(window))
  }
}

export function resolveExistingPath(candidate: string | null | undefined): string | null {
  if (!candidate) return null
  try {
    if (existsSync(candidate)) return candidate
  } catch {
    return null
  }
  return null
}
