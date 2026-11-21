import { promises as fs } from 'node:fs'
import { basename, join } from 'node:path'
import type { FolderSizeInfo, SizeRequestResult } from '../shared/types'

interface CacheEntry {
  info: FolderSizeInfo
  at: number
}

interface ScanJob {
  path: string
  key: string
}

const CACHE_TTL = 1000 * 60 * 5
const MAX_CACHE = 600
const CONCURRENCY = 2
const PROGRESS_INTERVAL = 180

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let cursor = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++
      results[index] = await worker(items[index])
    }
  })
  await Promise.all(runners)
  return results
}

export class FolderSizeService {
  private readonly cache = new Map<string, CacheEntry>()
  private readonly queue: ScanJob[] = []
  private readonly jobs = new Map<string, ScanJob>()
  private active = 0
  private readonly onUpdate: (info: FolderSizeInfo) => void
  private pendingFlush = new Map<string, FolderSizeInfo>()
  private flushTimer: NodeJS.Timeout | null = null

  constructor(onUpdate: (info: FolderSizeInfo) => void) {
    this.onUpdate = onUpdate
  }

  request(path: string): SizeRequestResult {
    const key = path.toLowerCase()
    const cached = this.cache.get(key)
    if (cached && Date.now() - cached.at < CACHE_TTL) {
      return { status: 'cached', info: cached.info }
    }
    const existing = this.jobs.get(key)
    if (existing) {
      return { status: 'queued' }
    }
    const job: ScanJob = { path, key }
    this.jobs.set(key, job)
    this.queue.push(job)
    this.pump()
    return { status: 'queued' }
  }

  clear(): void {
    this.cache.clear()
  }

  private pump(): void {
    while (this.active < CONCURRENCY) {
      const job = this.queue.shift()
      if (!job) return
      this.active += 1
      void this.run(job).finally(() => {
        this.active -= 1
        this.jobs.delete(job.key)
        this.pump()
      })
    }
  }

  private queueProgress(info: FolderSizeInfo): void {
    this.pendingFlush.set(info.path.toLowerCase(), info)
    if (this.flushTimer) return
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null
      for (const item of this.pendingFlush.values()) this.onUpdate(item)
      this.pendingFlush.clear()
    }, PROGRESS_INTERVAL)
  }

  private emit(info: FolderSizeInfo): void {
    this.onUpdate(info)
  }

  private async run(job: ScanJob): Promise<void> {
    const rootInfo: FolderSizeInfo = {
      path: job.path,
      status: 'pending',
      bytes: 0,
      files: 0,
      folders: 0
    }
    this.emit(rootInfo)

    let bytes = 0
    let files = 0
    let folders = 0
    let errors = 0
    let rootReadable = false
    const stack: string[] = [job.path]

    try {
      const rootStats = await fs.stat(job.path)
      if (!rootStats.isDirectory()) {
        const info: FolderSizeInfo = {
          path: job.path,
          status: 'error',
          bytes: 0,
          files: 0,
          folders: 0,
          error: '不是文件夹'
        }
        this.emit(info)
        this.cache.set(job.key, { info, at: Date.now() })
        return
      }
    } catch (error) {
      const info: FolderSizeInfo = {
        path: job.path,
        status: 'error',
        bytes: 0,
        files: 0,
        folders: 0,
        error: (error as Error).message
      }
      this.emit(info)
      this.cache.set(job.key, { info, at: Date.now() })
      return
    }

    while (stack.length > 0) {
      const current = stack.pop() as string
      let dirents
      try {
        dirents = await fs.readdir(current, { withFileTypes: true })
        rootReadable = true
      } catch {
        errors += 1
        continue
      }

      const fileNames: string[] = []
      for (const dirent of dirents) {
        if (dirent.isSymbolicLink()) continue
        const fullPath = join(current, dirent.name)
        if (dirent.isDirectory()) {
          folders += 1
          stack.push(fullPath)
        } else if (dirent.isFile()) {
          fileNames.push(fullPath)
        }
      }

      if (fileNames.length > 0) {
        const sizes = await mapLimit(fileNames, 24, async (filePath) => {
          try {
            const stats = await fs.stat(filePath, { bigint: false })
            return stats.size
          } catch {
            errors += 1
            return 0
          }
        })
        for (const size of sizes) {
          bytes += size
          files += 1
        }
      }

      this.queueProgress({
        path: job.path,
        status: 'pending',
        bytes,
        files,
        folders
      })
    }

    let status: FolderSizeInfo['status'] = 'done'
    if (!rootReadable) status = 'error'
    else if (errors > 0) status = 'partial'

    const info: FolderSizeInfo = {
      path: job.path,
      status,
      bytes,
      files,
      folders,
      ...(status === 'error'
        ? { error: `无法读取“${basename(job.path)}”` }
        : status === 'partial'
          ? { error: '部分内容无法读取' }
          : {})
    }
    this.emit(info)
    this.cache.set(job.key, { info, at: Date.now() })
    this.trimCache()
  }

  private trimCache(): void {
    if (this.cache.size <= MAX_CACHE) return
    const entries = [...this.cache.entries()].sort((a, b) => a[1].at - b[1].at)
    for (const [key] of entries.slice(0, this.cache.size - MAX_CACHE)) {
      this.cache.delete(key)
    }
  }
}
