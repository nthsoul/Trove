import { promises as fs } from 'node:fs'
import { extname, join } from 'node:path'
import type { FsEntry, SearchFilters, SearchProgress, SearchResult } from '../shared/types'

interface SearchState {
  cancelled: boolean
}

const searches = new Map<string, SearchState>()

const IMAGE_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.bmp',
  '.svg',
  '.ico',
  '.heic',
  '.avif'
])
const DOC_EXTENSIONS = new Set([
  '.md',
  '.txt',
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.csv',
  '.json',
  '.xml',
  '.yaml',
  '.yml'
])
const VIDEO_EXTENSIONS = new Set(['.mp4', '.mkv', '.avi', '.mov', '.wmv', '.webm', '.flv'])
const AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.flac', '.aac', '.ogg', '.m4a'])
const ARCHIVE_EXTENSIONS = new Set(['.zip', '.7z', '.rar', '.tar', '.gz', '.bz2', '.xz', '.iso'])
const CODE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.cs',
  '.c',
  '.h',
  '.cpp',
  '.hpp',
  '.py',
  '.java',
  '.go',
  '.rs',
  '.html',
  '.css',
  '.scss',
  '.vue',
  '.svelte',
  '.sql',
  '.sh',
  '.ps1',
  '.bat'
])

export function fuzzyScore(text: string, pattern: string): number | null {
  if (!pattern) return 0
  const haystack = text.toLowerCase()
  if (haystack === pattern) return 1000
  const direct = haystack.indexOf(pattern)
  if (direct >= 0) return 700 - Math.min(direct, 300)
  let cursor = 0
  let score = 300
  let lastMatch = -1
  for (const character of pattern) {
    const found = haystack.indexOf(character, cursor)
    if (found < 0) return null
    score -= Math.min(found - lastMatch, 20)
    lastMatch = found
    cursor = found + 1
  }
  return score
}

function typeMatches(entry: FsEntry, type: string): boolean {
  switch (type) {
    case 'folder':
    case 'dir':
    case 'directory':
      return entry.isDirectory
    case 'file':
      return !entry.isDirectory
    case 'image':
      return IMAGE_EXTENSIONS.has(entry.ext)
    case 'doc':
    case 'document':
      return DOC_EXTENSIONS.has(entry.ext)
    case 'video':
      return VIDEO_EXTENSIONS.has(entry.ext)
    case 'audio':
      return AUDIO_EXTENSIONS.has(entry.ext)
    case 'archive':
    case 'zip':
      return ARCHIVE_EXTENSIONS.has(entry.ext)
    case 'code':
      return CODE_EXTENSIONS.has(entry.ext)
    default:
      return false
  }
}

export function matchesFilters(entry: FsEntry, filters: SearchFilters): boolean {
  if (filters.types.length > 0 && !filters.types.some((type) => typeMatches(entry, type))) {
    return false
  }
  if (filters.extensions.length > 0 && !filters.extensions.includes(entry.ext)) return false
  if (filters.minSize !== null && entry.size < filters.minSize) return false
  if (filters.maxSize !== null && entry.size > filters.maxSize) return false
  if (filters.modifiedAfter !== null && entry.mtimeMs < filters.modifiedAfter) return false
  if (filters.modifiedBefore !== null && entry.mtimeMs >= filters.modifiedBefore) return false
  for (const term of filters.exclude) {
    if (fuzzyScore(entry.name, term) !== null) return false
  }
  return filters.terms.every((term) => fuzzyScore(entry.name, term) !== null)
}

export async function searchFiles(
  root: string,
  filters: SearchFilters,
  recursive: boolean,
  id: string,
  report: (progress: SearchProgress) => void
): Promise<SearchResult> {
  const state: SearchState = { cancelled: false }
  searches.set(id, state)
  const results: FsEntry[] = []
  const queue: string[] = [root]
  let scanned = 0
  let truncated = false
  const maxResults = 2000
  const started = Date.now()

  const emit = (done: boolean, current = ''): void => {
    report({ id, scanned, found: results.length, done, current })
  }
  emit(false, root)

  try {
    while (queue.length > 0 && !state.cancelled) {
      const directory = queue.shift() as string
      let entries
      try {
        entries = await fs.readdir(directory, { withFileTypes: true })
      } catch {
        continue
      }
      for (const dirent of entries) {
        if (state.cancelled) break
        const fullPath = join(directory, dirent.name)
        scanned += 1
        if (dirent.isSymbolicLink()) continue
        const stats = await fs.lstat(fullPath).catch(() => null)
        if (!stats) continue
        const entry: FsEntry = {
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
        }
        if (matchesFilters(entry, filters)) {
          results.push(entry)
          if (results.length >= maxResults) {
            truncated = true
            state.cancelled = true
            break
          }
        }
        if (recursive && dirent.isDirectory()) queue.push(fullPath)
        if (scanned % 150 === 0 || Date.now() - started > 250) {
          emit(false, fullPath)
        }
      }
      if (truncated) break
    }
    emit(true)
    return { entries: results, truncated }
  } finally {
    searches.delete(id)
  }
}

export function cancelSearch(id: string): void {
  const state = searches.get(id)
  if (state) state.cancelled = true
}

