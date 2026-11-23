import { app } from 'electron'
import { promises as fs } from 'node:fs'
import { dirname, join } from 'node:path'
import type { AppSettings } from '../shared/types'
import { defaultSettings, normalizeSettings } from './settings-schema'

export class SettingsStore {
  private readonly filePath: string
  private data: AppSettings = { ...defaultSettings }
  private writeTimer: NodeJS.Timeout | null = null
  private writeChain: Promise<void> = Promise.resolve()

  constructor() {
    this.filePath = join(app.getPath('userData'), 'settings.json')
  }

  async load(): Promise<AppSettings> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf8')
      this.data = normalizeSettings(JSON.parse(raw))
    } catch {
      this.data = { ...defaultSettings }
    }
    return this.get()
  }

  get(): AppSettings {
    return {
      ...this.data,
      sort: { ...this.data.sort },
      pinnedFolders: [...this.data.pinnedFolders],
      recentFolders: [...this.data.recentFolders],
      hiddenDrives: [...this.data.hiddenDrives],
      windowBounds: this.data.windowBounds ? { ...this.data.windowBounds } : null
    }
  }

  update(patch: Partial<AppSettings>): AppSettings {
    this.data = normalizeSettings({ ...this.data, ...patch })
    this.scheduleWrite()
    return this.get()
  }

  private scheduleWrite(): void {
    if (this.writeTimer) clearTimeout(this.writeTimer)
    this.writeTimer = setTimeout(() => {
      this.writeTimer = null
      void this.flush()
    }, 180)
  }

  async flush(): Promise<void> {
    if (this.writeTimer) {
      clearTimeout(this.writeTimer)
      this.writeTimer = null
    }
    const payload = JSON.stringify(this.data, null, 2)
    const tempPath = `${this.filePath}.tmp`
    this.writeChain = this.writeChain.then(async () => {
      try {
        await fs.mkdir(dirname(this.filePath), { recursive: true })
        await fs.writeFile(tempPath, payload, 'utf8')
        await fs.rename(tempPath, this.filePath)
      } catch (error) {
        console.error('[trove] failed to persist settings', error)
      }
    })
    await this.writeChain
  }
}
