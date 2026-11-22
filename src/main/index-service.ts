import { promises as fs } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import type {
  FsEntry,
  IndexProgress,
  IndexSearchResult,
  SearchFilters
} from '../shared/types'
import { fuzzyScore, matchesFilters } from './search'

interface IndexState {
  root: string
  entries: FsEntry[]
  scanning: boolean
  scanned: number
  truncated: boolean
  listeners: Set<(progress: IndexProgress) => void>
  startedAt: number
  finishedAt: number
}

const indexes = new Map<string, IndexState>()
const MAX_ENTRIES = 300000
const CACHE_TTL = 1000 * 60 * 10

function keyFor(root: string): string {
  return resolve(root).toLowerCase()
}

function emit(state: IndexState, done: boolean): void {
  const progress: IndexProgress = {
    root: state.root,
    scanned: state.scanned,
    indexed: state.entries.length,
    done,
    truncated: state.truncated
  }
  for (const listener of state.listeners) listener(progress)
}

async function scan(root: string, state: IndexState): Promise<void> {
  const queue: string[] = [root]
  let lastEmit = 0
  try {
    while (queue.length > 0) {
      if (state.entries.length >= MAX_ENTRIES) {
        state.truncated = true
        break
      }
      const directory = queue.shift() as string
      let directoryEntries
      try {
        directoryEntries = await fs.readdir(directory, { withFileTypes: true })
      } catch {
        continue
      }
      for (const dirent of directoryEntries) {
        if (state.entries.length >= MAX_ENTRIES) {
          state.truncated = true
          break
        }
        if (dirent.isSymbolicLink()) continue
        const fullPath = join(directory, dirent.name)
        const stats = await fs.lstat(fullPath).catch(() => null)
        if (!stats) continue
        state.scanned += 1
        state.entries.push({
          name: dirent.name,
          path: fullPath,
          isDirectory: dirent.isDirectory(),
          isSymlink: false,
          isHidden: dirent.name.startsWith('.'),
          isSystem: false,
          size: dirent.isDirectory() ? 0 : stats.size,
          mtimeMs: stats.mtimeMs,
          ctimeMs: stats.ctimeMs,
          birthtimeMs: stats.birthtimeMs,
          ext: dirent.isDirectory() ? '' : extname(dirent.name).toLowerCase()
        })
        if (dirent.isDirectory()) queue.push(fullPath)
        if (Date.now() - lastEmit > 180) {
          lastEmit = Date.now()
          emit(state, false)
        }
      }
    }
  } finally {
    state.scanning = false
    state.finishedAt = Date.now()
    emit(state, true)
  }
}

export function ensureIndex(
  root: string,
  listener: (progress: IndexProgress) => void
): IndexProgress {
  const normalized = resolve(root)
  const key = keyFor(normalized)
  const existing = indexes.get(key)
  if (existing) {
    existing.listeners.add(listener)
    if (existing.scanning) {
      return {
        root: existing.root,
        scanned: existing.scanned,
        indexed: existing.entries.length,
        done: false,
        truncated: existing.truncated
      }
    }
    if (Date.now() - existing.finishedAt < CACHE_TTL) {
      const progress: IndexProgress = {
        root: existing.root,
        scanned: existing.scanned,
        indexed: existing.entries.length,
        done: true,
        truncated: existing.truncated
      }
      queueMicrotask(() => listener(progress))
      return progress
    }
    indexes.delete(key)
  }

  const state: IndexState = {
    root: normalized,
    entries: [],
    scanning: true,
    scanned: 0,
    truncated: false,
    listeners: new Set([listener]),
    startedAt: Date.now(),
    finishedAt: 0
  }
  indexes.set(key, state)
  const progress: IndexProgress = {
    root: normalized,
    scanned: 0,
    indexed: 0,
    done: false,
    truncated: false
  }
  void scan(normalized, state)
  return progress
}

export function searchIndex(
  root: string,
  filters: SearchFilters,
  limit = 2000
): IndexSearchResult {
  const state = indexes.get(keyFor(root))
  if (!state) return { entries: [], ready: false }
  const matched: Array<{ entry: FsEntry; score: number }> = []
  for (const entry of state.entries) {
    if (!matchesFilters(entry, filters)) continue
    const score =
      filters.terms.length === 0
        ? 0
        : filters.terms.reduce((sum, term) => sum + (fuzzyScore(entry.name, term) ?? 0), 0)
    matched.push({ entry, score })
  }
  matched.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    return a.entry.name.localeCompare(b.entry.name)
  })
  return {
    entries: matched.slice(0, limit).map((item) => item.entry),
    ready: !state.scanning
  }
}

export function invalidateIndexes(): void {
  indexes.clear()
}
