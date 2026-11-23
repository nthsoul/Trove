import { promises as fs } from 'node:fs'
import { basename, dirname, extname, join, relative, resolve } from 'node:path'
import type {
  DiskUsageNode,
  DiskUsageResult,
  FsEntry,
  IndexProgress,
  IndexSearchResult,
  IndexStatus,
  SearchFilters
} from '../shared/types'
import { fuzzyScore, matchesFilters } from './search'
import { isNetworkPath } from './fs-service'

interface IndexState {
  root: string
  entries: FsEntry[]
  scanning: boolean
  scanned: number
  truncated: boolean
  listeners: Set<(progress: IndexProgress) => void>
  startedAt: number
  finishedAt: number
  dirBytes: Map<string, number>
  dirEntries: Map<string, FsEntry>
}

const indexes = new Map<string, IndexState>()
const globalRoots = new Set<string>()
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
        if (dirent.isDirectory()) {
          state.dirEntries.set(fullPath, state.entries[state.entries.length - 1])
        }
        if (!dirent.isDirectory()) {
          const fileSize = stats.size
          let parent = directory
          while (parent.toLowerCase().startsWith(state.root.toLowerCase())) {
            const nextBytes = (state.dirBytes.get(parent) ?? 0) + fileSize
            state.dirBytes.set(parent, nextBytes)
            const directoryEntry = state.dirEntries.get(parent)
            if (directoryEntry) directoryEntry.size = nextBytes
            const next = dirname(parent)
            if (next === parent) break
            parent = next
          }
        }
        if (dirent.isDirectory()) queue.push(fullPath)
        if (Date.now() - lastEmit > 180) {
          lastEmit = Date.now()
          emit(state, false)
        }
      }
    }
  } finally {
    for (const entry of state.entries) {
      if (entry.isDirectory) entry.size = state.dirBytes.get(entry.path) ?? 0
    }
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
  if (isNetworkPath(normalized)) {
    return { root: normalized, scanned: 0, indexed: 0, done: true, truncated: false }
  }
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
    finishedAt: 0,
    dirBytes: new Map(),
    dirEntries: new Map()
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
  if (isNetworkPath(root)) return { entries: [], ready: true }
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

export function getIndexedUsage(rootPath: string): DiskUsageResult | null {
  const normalized = resolve(rootPath)
  const lower = normalized.toLowerCase()
  let selected: IndexState | null = null
  for (const state of indexes.values()) {
    if (!lower.startsWith(state.root.toLowerCase())) continue
    if (!selected || state.root.length > selected.root.length) selected = state
  }
  if (!selected || selected.entries.length === 0) return null

  const rootNode: DiskUsageNode = {
    name: basename(normalized) || normalized,
    path: normalized,
    size: selected.dirBytes.get(normalized) ?? 0,
    isDirectory: true,
    children: []
  }
  const nodes = new Map<string, DiskUsageNode>([[normalized, rootNode]])
  let totalFiles = 0
  let totalFolders = 0
  let matchedEntries = 0

  for (const entry of selected.entries) {
    if (!entry.path.toLowerCase().startsWith(lower)) continue
    const rel = relative(normalized, entry.path)
    if (!rel || rel.startsWith('..')) continue
    matchedEntries += 1
    const parts = rel.split(/[\\/]/).filter(Boolean)
    if (entry.isDirectory) totalFolders += 1
    else totalFiles += 1
    if (parts.length > 2) continue
    let parent = rootNode
    let currentPath = normalized
    for (let index = 0; index < parts.length; index += 1) {
      currentPath = join(currentPath, parts[index])
      let node = nodes.get(currentPath)
      if (!node) {
        node = {
          name: parts[index],
          path: currentPath,
          size: 0,
          isDirectory: index < parts.length - 1 || entry.isDirectory,
          children: index < parts.length - 1 || entry.isDirectory ? [] : undefined
        }
        nodes.set(currentPath, node)
        parent.children?.push(node)
      }
      if (index === parts.length - 1) {
        node.size = entry.size
        if (entry.isDirectory) {
          node.isDirectory = true
          node.children = node.children ?? []
        }
      }
      parent = node
    }
  }

  rootNode.children?.sort((a, b) => b.size - a.size)
  for (const node of nodes.values()) node.children?.sort((a, b) => b.size - a.size)
  if (matchedEntries === 0 && selected.scanning) return null
  return {
    root: rootNode,
    totalBytes: rootNode.size || (selected.dirBytes.get(normalized) ?? 0),
    totalFiles,
    totalFolders,
    truncated: selected.truncated
  }
}

export function ensureGlobalIndex(
  roots: string[],
  listener: (progress: IndexProgress) => void
): IndexProgress[] {
  return roots
    .filter(Boolean)
    .filter((root) => !isNetworkPath(resolve(root)))
    .map((root) => {
      globalRoots.add(resolve(root).toLowerCase())
      return ensureIndex(root, listener)
    })
}

export function startGlobalScan(roots: string[]): void {
  ensureGlobalIndex(roots, () => undefined)
}

export function searchGlobalIndex(
  filters: SearchFilters,
  limit = 2000
): IndexSearchResult {
  const matched: Array<{ entry: FsEntry; score: number }> = []
  let ready = true
  for (const root of globalRoots) {
    const state = indexes.get(root)
    if (!state) continue
    if (state.scanning) ready = false
    for (const entry of state.entries) {
      if (!matchesFilters(entry, filters)) continue
      const score =
        filters.terms.length === 0
          ? 0
          : filters.terms.reduce((sum, term) => sum + (fuzzyScore(entry.name, term) ?? 0), 0)
      matched.push({ entry, score })
    }
  }
  matched.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    return a.entry.name.localeCompare(b.entry.name)
  })
  return {
    entries: matched.slice(0, limit).map((item) => item.entry),
    ready
  }
}

export function getIndexStatus(): IndexStatus {
  const states = [...indexes.values()]
  return {
    scanning: states.some((state) => state.scanning),
    scanned: states.reduce((sum, state) => sum + state.scanned, 0),
    indexed: states.reduce((sum, state) => sum + state.entries.length, 0),
    roots: states.length
  }
}

export function invalidateIndexes(): void {
  indexes.clear()
}
