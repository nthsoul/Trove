import type { FsEntry } from '../../../shared/types'

export interface ParsedSearch {
  terms: string[]
  exclude: string[]
  extensions: string[]
  types: string[]
  minSize: number | null
  maxSize: number | null
  modifiedAfter: number | null
  modifiedBefore: number | null
}

const IMAGE_EXTENSIONS = [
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
]
const DOC_EXTENSIONS = [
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
]
const VIDEO_EXTENSIONS = ['.mp4', '.mkv', '.avi', '.mov', '.wmv', '.webm', '.flv']
const AUDIO_EXTENSIONS = ['.mp3', '.wav', '.flac', '.aac', '.ogg', '.m4a']
const ARCHIVE_EXTENSIONS = ['.zip', '.7z', '.rar', '.tar', '.gz', '.bz2', '.xz', '.iso']
const CODE_EXTENSIONS = [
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
]

function parseSize(value: string): number | null {
  const match = value
    .trim()
    .toLowerCase()
    .match(/^(\d+(?:\.\d+)?)\s*(b|kb|mb|gb|tb)?$/)
  if (!match) return null
  const amount = Number.parseFloat(match[1])
  const unit = match[2] ?? 'b'
  const multiplier =
    unit === 'tb'
      ? 1024 ** 4
      : unit === 'gb'
        ? 1024 ** 3
        : unit === 'mb'
          ? 1024 ** 2
          : unit === 'kb'
            ? 1024
            : 1
  return Math.round(amount * multiplier)
}

function startOfDay(date: Date): number {
  const next = new Date(date)
  next.setHours(0, 0, 0, 0)
  return next.getTime()
}

function parseDate(value: string): { after: number | null; before: number | null } {
  const now = new Date()
  const lower = value.toLowerCase()
  if (lower === 'today') return { after: startOfDay(now), before: null }
  if (lower === 'yesterday') {
    const start = startOfDay(now) - 86_400_000
    return { after: start, before: start + 86_400_000 }
  }
  if (lower === 'week') return { after: now.getTime() - 7 * 86_400_000, before: null }
  if (lower === 'month') return { after: now.getTime() - 30 * 86_400_000, before: null }
  if (lower === 'year') return { after: new Date(now.getFullYear(), 0, 1).getTime(), before: null }
  if (/^\d{4}$/.test(lower)) {
    const year = Number.parseInt(lower, 10)
    return { after: new Date(year, 0, 1).getTime(), before: new Date(year + 1, 0, 1).getTime() }
  }
  const timestamp = Date.parse(value)
  if (Number.isNaN(timestamp)) return { after: null, before: null }
  return { after: timestamp, before: null }
}

function tokenize(input: string): string[] {
  const tokens: string[] = []
  const pattern = /"([^"]+)"|(\S+)/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(input)) !== null) {
    tokens.push(match[1] ?? match[2])
  }
  return tokens
}

export function parseSearch(input: string): ParsedSearch {
  const parsed: ParsedSearch = {
    terms: [],
    exclude: [],
    extensions: [],
    types: [],
    minSize: null,
    maxSize: null,
    modifiedAfter: null,
    modifiedBefore: null
  }
  for (const raw of tokenize(input)) {
    const token = raw.trim()
    if (!token) continue
    if (token.startsWith('-') && token.length > 1) {
      parsed.exclude.push(token.slice(1).toLowerCase())
      continue
    }
    const separator = token.indexOf(':')
    if (separator <= 0) {
      parsed.terms.push(token.toLowerCase())
      continue
    }
    const key = token.slice(0, separator).toLowerCase()
    const value = token.slice(separator + 1).trim()
    if (!value) continue
    switch (key) {
      case 'ext':
      case 'extension':
        parsed.extensions.push(
          ...value
            .split(',')
            .map((item) => (item.startsWith('.') ? item : `.${item}`))
            .map((item) => item.toLowerCase())
        )
        break
      case 'type':
        parsed.types.push(value.toLowerCase())
        break
      case 'size': {
        const range = value.split('..')
        if (range.length === 2) {
          parsed.minSize = parseSize(range[0]) ?? parsed.minSize
          parsed.maxSize = parseSize(range[1]) ?? parsed.maxSize
        } else if (value.startsWith('>=')) {
          parsed.minSize = parseSize(value.slice(2))
        } else if (value.startsWith('>')) {
          parsed.minSize = parseSize(value.slice(1))
        } else if (value.startsWith('<=')) {
          parsed.maxSize = parseSize(value.slice(2))
        } else if (value.startsWith('<')) {
          parsed.maxSize = parseSize(value.slice(1))
        } else {
          const exact = parseSize(value)
          if (exact !== null) {
            parsed.minSize = exact
            parsed.maxSize = exact
          }
        }
        break
      }
      case 'modified':
      case 'date': {
        const dates = parseDate(value)
        parsed.modifiedAfter = dates.after
        parsed.modifiedBefore = dates.before
        break
      }
      case 'after': {
        parsed.modifiedAfter = parseDate(value).after
        break
      }
      case 'before': {
        const dates = parseDate(value)
        parsed.modifiedBefore = dates.before ?? dates.after
        break
      }
      default:
        parsed.terms.push(token.toLowerCase())
    }
  }
  return parsed
}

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
      return IMAGE_EXTENSIONS.includes(entry.ext)
    case 'doc':
    case 'document':
      return DOC_EXTENSIONS.includes(entry.ext)
    case 'video':
      return VIDEO_EXTENSIONS.includes(entry.ext)
    case 'audio':
      return AUDIO_EXTENSIONS.includes(entry.ext)
    case 'archive':
    case 'zip':
      return ARCHIVE_EXTENSIONS.includes(entry.ext)
    case 'code':
      return CODE_EXTENSIONS.includes(entry.ext)
    default:
      return false
  }
}

export function matchesSearch(entry: FsEntry, parsed: ParsedSearch): boolean {
  if (parsed.types.length > 0 && !parsed.types.some((type) => typeMatches(entry, type))) {
    return false
  }
  if (parsed.extensions.length > 0 && !parsed.extensions.includes(entry.ext)) {
    return false
  }
  if (parsed.minSize !== null && entry.size < parsed.minSize) return false
  if (parsed.maxSize !== null && entry.size > parsed.maxSize) return false
  if (parsed.modifiedAfter !== null && entry.mtimeMs < parsed.modifiedAfter) return false
  if (parsed.modifiedBefore !== null && entry.mtimeMs >= parsed.modifiedBefore) return false

  for (const term of parsed.exclude) {
    if (fuzzyScore(entry.name, term) !== null) return false
  }
  if (parsed.terms.length === 0) return true
  return parsed.terms.every((term) => fuzzyScore(entry.name, term) !== null)
}

export function filterEntries(entries: FsEntry[], query: string): FsEntry[] {
  const trimmed = query.trim()
  if (!trimmed) return entries
  const parsed = parseSearch(trimmed)
  const matched = entries.filter((entry) => matchesSearch(entry, parsed))
  if (parsed.terms.length === 0) return matched
  return matched.sort((a, b) => {
    const aScore = parsed.terms.reduce((sum, term) => sum + (fuzzyScore(a.name, term) ?? 0), 0)
    const bScore = parsed.terms.reduce((sum, term) => sum + (fuzzyScore(b.name, term) ?? 0), 0)
    if (aScore !== bScore) return bScore - aScore
    return a.name.localeCompare(b.name)
  })
}
