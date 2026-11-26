import { watch } from 'node:fs'
import type { FSWatcher } from 'node:fs'
import { normalize } from 'node:path'
import { BrowserWindow } from 'electron'

interface WatchedDirectory {
  watcher: FSWatcher
  references: number
  timer: NodeJS.Timeout | null
}

const watched = new Map<string, WatchedDirectory>()

function keyFor(path: string): string {
  return normalize(path).replace(/[\\/]+$/, '').toLowerCase()
}

function notify(path: string): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      window.webContents.send('fs:directory-changed', path)
    }
  }
}

export function watchDirectory(path: string): void {
  if (!path) return
  const key = keyFor(path)
  const existing = watched.get(key)
  if (existing) {
    existing.references += 1
    return
  }
  try {
    const watcher = watch(path, { persistent: false }, () => {
      const item = watched.get(key)
      if (!item) return
      if (item.timer) clearTimeout(item.timer)
      item.timer = setTimeout(() => {
        item.timer = null
        notify(path)
      }, 180)
    })
    watcher.on('error', () => {
      unwatchDirectory(path)
    })
    watched.set(key, { watcher, references: 1, timer: null })
  } catch (error) {
    console.error('[trove] could not watch directory', path, error)
  }
}

export function unwatchDirectory(path: string): void {
  if (!path) return
  const key = keyFor(path)
  const item = watched.get(key)
  if (!item) return
  item.references -= 1
  if (item.references > 0) return
  if (item.timer) clearTimeout(item.timer)
  item.watcher.close()
  watched.delete(key)
}
