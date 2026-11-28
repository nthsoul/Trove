import { app, BrowserWindow } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { UpdateStatus } from '../shared/types'

let current: UpdateStatus = { state: 'idle' }
let started = false
let checking: Promise<UpdateStatus> | null = null

function publish(): void {
  current = { ...current }
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send('update:status', current)
  }
}

function setStatus(next: UpdateStatus): void {
  current = next
  publish()
}

export function getUpdateStatus(): UpdateStatus {
  return current
}

export function initUpdater(): void {
  if (started) return
  started = true
  if (!app.isPackaged) return

  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.allowDowngrade = false

  autoUpdater.on('checking-for-update', () => {
    setStatus({ state: 'checking' })
  })
  autoUpdater.on('update-available', (info) => {
    setStatus({ state: 'available', version: info.version })
  })
  autoUpdater.on('update-not-available', (info) => {
    setStatus({ state: 'not-available', version: info.version })
  })
  autoUpdater.on('download-progress', (progress) => {
    setStatus({
      state: 'downloading',
      version: current.version,
      percent: progress.percent
    })
  })
  autoUpdater.on('update-downloaded', (info) => {
    setStatus({ state: 'downloaded', version: info.version })
  })
  autoUpdater.on('error', (error) => {
    setStatus({
      state: 'error',
      version: current.version,
      message: error?.message ?? '检查更新失败。'
    })
  })

  const timer = setTimeout(() => {
    void checkForUpdates()
  }, 6000)
  timer.unref?.()
  const interval = setInterval(() => {
    void checkForUpdates()
  }, 4 * 60 * 60 * 1000)
  interval.unref?.()
}

export async function checkForUpdates(): Promise<UpdateStatus> {
  if (!app.isPackaged) {
    setStatus({ state: 'not-available', message: '开发环境不检查更新。' })
    return current
  }
  if (checking) return checking
  checking = (async () => {
    try {
      setStatus({ state: 'checking' })
      await autoUpdater.checkForUpdates()
    } catch (error) {
      setStatus({
        state: 'error',
        message: (error as Error).message || '检查更新失败。'
      })
    } finally {
      checking = null
    }
    return current
  })()
  return checking
}

export async function downloadUpdate(): Promise<void> {
  if (!app.isPackaged || current.state !== 'available') return
  setStatus({ state: 'downloading', version: current.version, percent: 0 })
  try {
    await autoUpdater.downloadUpdate()
  } catch (error) {
    setStatus({
      state: 'error',
      version: current.version,
      message: (error as Error).message || '下载更新失败。'
    })
  }
}

export function installUpdate(): void {
  if (!app.isPackaged || current.state !== 'downloaded') return
  autoUpdater.quitAndInstall(false, true)
}
