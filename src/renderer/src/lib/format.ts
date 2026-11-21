import type { DirListing, FsEntry, FolderSizeInfo, SortState } from '../../../shared/types'

export const ROW_HEIGHT = 38

const collator = new Intl.Collator('zh-Hans-CN', {
  numeric: true,
  sensitivity: 'base'
})

const countFormatter = new Intl.NumberFormat('zh-CN')

export function formatCount(value: number): string {
  return countFormatter.format(Number.isFinite(value) ? value : 0)
}

export function formatBytes(bytes: number, forceUnit = false): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024 && !forceUnit) return `${Math.round(bytes)} B`
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2
  const rendered = Number(value.toFixed(digits)).toString()
  return `${rendered} ${units[unit]}`
}

export function formatCompactBytes(bytes: number): { value: string; unit: string } {
  if (!Number.isFinite(bytes) || bytes <= 0) return { value: '0', unit: 'B' }
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2
  return { value: Number(value.toFixed(digits)).toString(), unit: units[unit] }
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

export function formatDate(ms: number): string {
  if (!ms || !Number.isFinite(ms)) return '—'
  const date = new Date(ms)
  const now = new Date()
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate()
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  if (sameDay) return `今天 ${time}`
  if (isYesterday) return `昨天 ${time}`
  if (date.getFullYear() === now.getFullYear()) {
    return `${date.getMonth() + 1}月${date.getDate()}日 ${time}`
  }
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())}`
}

export function formatFullDate(ms: number): string {
  if (!ms || !Number.isFinite(ms)) return '—'
  const date = new Date(ms)
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

const TYPE_MAP: Record<string, string> = {
  '.txt': '文本文档',
  '.md': 'Markdown 文档',
  '.log': '日志文件',
  '.ini': '配置文件',
  '.json': 'JSON 文件',
  '.yaml': 'YAML 文件',
  '.yml': 'YAML 文件',
  '.toml': 'TOML 文件',
  '.xml': 'XML 文件',
  '.csv': 'CSV 表格',
  '.pdf': 'PDF 文档',
  '.doc': 'Word 文档',
  '.docx': 'Word 文档',
  '.xls': 'Excel 工作表',
  '.xlsx': 'Excel 工作表',
  '.ppt': 'PowerPoint 演示文稿',
  '.pptx': 'PowerPoint 演示文稿',
  '.jpg': 'JPEG 图片',
  '.jpeg': 'JPEG 图片',
  '.png': 'PNG 图片',
  '.gif': 'GIF 图片',
  '.webp': 'WebP 图片',
  '.bmp': '位图图片',
  '.svg': 'SVG 图片',
  '.ico': '图标文件',
  '.heic': 'HEIC 图片',
  '.avif': 'AVIF 图片',
  '.mp4': 'MP4 视频',
  '.mov': 'QuickTime 视频',
  '.mkv': 'Matroska 视频',
  '.avi': 'AVI 视频',
  '.webm': 'WebM 视频',
  '.mp3': 'MP3 音频',
  '.wav': 'WAV 音频',
  '.flac': 'FLAC 音频',
  '.m4a': 'M4A 音频',
  '.zip': 'ZIP 压缩文件',
  '.rar': 'RAR 压缩文件',
  '.7z': '7Z 压缩文件',
  '.tar': 'TAR 归档',
  '.gz': 'GZ 压缩文件',
  '.exe': '应用程序',
  '.msi': 'Windows 安装程序',
  '.lnk': '快捷方式',
  '.bat': '批处理文件',
  '.cmd': '命令脚本',
  '.ps1': 'PowerShell 脚本',
  '.js': 'JavaScript 文件',
  '.mjs': 'JavaScript 文件',
  '.cjs': 'JavaScript 文件',
  '.ts': 'TypeScript 文件',
  '.tsx': 'TypeScript 文件',
  '.jsx': 'JavaScript 文件',
  '.py': 'Python 文件',
  '.rs': 'Rust 文件',
  '.go': 'Go 文件',
  '.java': 'Java 文件',
  '.c': 'C 源文件',
  '.cpp': 'C++ 源文件',
  '.h': '头文件',
  '.css': '样式表',
  '.scss': '样式表',
  '.html': 'HTML 文档',
  '.htm': 'HTML 文档',
  '.dll': '应用程序扩展',
  '.sys': '系统文件',
  '.iso': '光盘映像',
  '.ttf': '字体文件',
  '.otf': '字体文件',
  '.woff': '字体文件',
  '.woff2': '字体文件',
  '.db': '数据库文件',
  '.sqlite': '数据库文件'
}

export function fileType(entry: Pick<FsEntry, 'isDirectory' | 'ext' | 'name'>): string {
  if (entry.isDirectory) return '文件夹'
  if (TYPE_MAP[entry.ext]) return TYPE_MAP[entry.ext]
  if (entry.ext) return `${entry.ext.slice(1).toUpperCase()} 文件`
  return '文件'
}

export function extensionLabel(entry: Pick<FsEntry, 'isDirectory' | 'ext'>): string {
  if (entry.isDirectory) return '文件夹'
  return entry.ext ? entry.ext.slice(1).toUpperCase() : '—'
}

const IMAGE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.bmp',
  '.tif',
  '.tiff',
  '.heic',
  '.avif',
  '.svg'
])

const VIDEO_EXTENSIONS = new Set([
  '.mp4',
  '.mov',
  '.m4v',
  '.webm',
  '.avi',
  '.mkv'
])

export function isImage(entry: Pick<FsEntry, 'ext' | 'isDirectory'>): boolean {
  return !entry.isDirectory && IMAGE_EXTENSIONS.has(entry.ext)
}

export function isVideo(entry: Pick<FsEntry, 'ext' | 'isDirectory'>): boolean {
  return !entry.isDirectory && VIDEO_EXTENSIONS.has(entry.ext)
}

export function canThumbnail(entry: Pick<FsEntry, 'ext' | 'isDirectory'>): boolean {
  return isImage(entry) || isVideo(entry)
}

export function sizeOf(entry: FsEntry, sizes: Record<string, FolderSizeInfo>): number | null {
  if (!entry.isDirectory) return entry.size
  const info = sizes[entry.path]
  if (!info) return null
  if (info.status === 'pending') return info.bytes > 0 ? info.bytes : null
  if (info.status === 'error') return null
  return info.bytes
}

export function sortEntries(
  entries: FsEntry[],
  sort: SortState,
  sizes: Record<string, FolderSizeInfo>
): FsEntry[] {
  // Only reorder directories once their size is settled; live progress would
  // otherwise make rows jump around while a large folder is being scanned.
  const sortableSize = (entry: FsEntry): number | null => {
    if (!entry.isDirectory) return entry.size
    const info = sizes[entry.path]
    if (!info) return null
    if (info.status === 'pending' || info.status === 'error') return null
    return info.bytes
  }
  const direction = sort.direction === 'asc' ? 1 : -1
  const sorted = [...entries].sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1
    let comparison = 0
    switch (sort.key) {
      case 'mtime':
        comparison = a.mtimeMs - b.mtimeMs
        break
      case 'type':
        comparison = collator.compare(fileType(a), fileType(b))
        break
      case 'size': {
        const aSize = sortableSize(a)
        const bSize = sortableSize(b)
        if (aSize === null && bSize === null) comparison = collator.compare(a.name, b.name)
        else if (aSize === null) return 1
        else if (bSize === null) return -1
        else comparison = aSize - bSize
        break
      }
      case 'name':
      default:
        comparison = collator.compare(a.name, b.name)
        break
    }
    if (comparison === 0) comparison = collator.compare(a.name, b.name)
    return comparison * direction
  })
  return sorted
}

export function nextSort(current: SortState, key: SortState['key']): SortState {
  if (current.key === key) {
    return { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
  }
  const direction = key === 'mtime' || key === 'size' ? 'desc' : 'asc'
  return { key, direction }
}

export interface Crumb {
  label: string
  path: string
}

export function buildBreadcrumbs(path: string): Crumb[] {
  const normalized = path.replace(/\//g, '\\').replace(/\\+$/, '')
  const unc = normalized.match(/^\\\\([^\\]+)\\([^\\]+)(.*)$/)
  if (unc) {
    const root = `\\\\${unc[1]}\\${unc[2]}`
    const crumbs: Crumb[] = [{ label: root, path: root }]
    const rest = unc[3].split('\\').filter(Boolean)
    let accumulated = root
    for (const part of rest) {
      accumulated += `\\${part}`
      crumbs.push({ label: part, path: accumulated })
    }
    return crumbs
  }

  const drive = normalized.match(/^([A-Za-z]:)(.*)$/)
  if (drive) {
    const root = `${drive[1].toUpperCase()}\\`
    const crumbs: Crumb[] = [{ label: drive[1].toUpperCase(), path: root }]
    let accumulated = root
    for (const part of drive[2].split('\\').filter(Boolean)) {
      accumulated = accumulated.endsWith('\\') ? `${accumulated}${part}` : `${accumulated}\\${part}`
      crumbs.push({ label: part, path: accumulated })
    }
    return crumbs
  }

  return [{ label: normalized || path, path }]
}

export function basenamePath(path: string): string {
  const normalized = path.replace(/[\\/]+$/, '')
  const index = Math.max(normalized.lastIndexOf('\\'), normalized.lastIndexOf('/'))
  return index >= 0 ? normalized.slice(index + 1) : normalized
}

export function dirnamePath(path: string): string | null {
  const normalized = path.replace(/[\\/]+$/, '')
  if (/^[A-Za-z]:$/.test(normalized)) return null
  const index = Math.max(normalized.lastIndexOf('\\'), normalized.lastIndexOf('/'))
  if (index < 0) return null
  if (/^[A-Za-z]:$/.test(normalized.slice(0, index))) return `${normalized.slice(0, index)}\\`
  if (index === 0) return normalized.slice(0, 1)
  return normalized.slice(0, index)
}

export function samePath(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false
  return a.replace(/[\\/]+$/, '').toLowerCase() === b.replace(/[\\/]+$/, '').toLowerCase()
}

export function isInside(path: string, parent: string): boolean {
  const cleanPath = path.toLowerCase()
  const cleanParent = parent.replace(/[\\/]+$/, '').toLowerCase()
  return cleanPath === cleanParent || cleanPath.startsWith(`${cleanParent}\\`)
}

export function selectedTotals(
  entries: FsEntry[],
  selection: Set<string>,
  sizes: Record<string, FolderSizeInfo>
): { count: number; bytes: number; unknown: number } {
  let bytes = 0
  let unknown = 0
  let count = 0
  for (const entry of entries) {
    if (!selection.has(entry.path)) continue
    count += 1
    const size = sizeOf(entry, sizes)
    if (size === null) unknown += 1
    else bytes += size
  }
  return { count, bytes, unknown }
}

export function knownTotal(
  entries: FsEntry[],
  sizes: Record<string, FolderSizeInfo>
): { bytes: number; unknownFolders: number; pendingFolders: number } {
  let bytes = 0
  let unknownFolders = 0
  let pendingFolders = 0
  for (const entry of entries) {
    if (!entry.isDirectory) {
      bytes += entry.size
      continue
    }
    const info = sizes[entry.path]
    if (!info) {
      unknownFolders += 1
      continue
    }
    if (info.status === 'pending') {
      pendingFolders += 1
      bytes += info.bytes
      continue
    }
    if (info.status === 'error') {
      unknownFolders += 1
      continue
    }
    bytes += info.bytes
  }
  return { bytes, unknownFolders, pendingFolders }
}

export function cleanError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '')
  const marker = raw.lastIndexOf('Error: ')
  const withoutPrefix = marker >= 0 ? raw.slice(marker + 7) : raw
  return withoutPrefix
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^Error:\s*/i, '')
    .trim() || '无法完成此操作。'
}

export function clampMenu(
  x: number,
  y: number,
  width: number,
  height: number
): { x: number; y: number } {
  const margin = 8
  const maxX = window.innerWidth - width - margin
  const maxY = window.innerHeight - height - margin
  return {
    x: Math.max(margin, Math.min(x, maxX)),
    y: Math.max(margin, Math.min(y, maxY))
  }
}

export function driveUsage(drive: { total: number; free: number }): number {
  if (!drive.total || drive.total <= 0) return 0
  return Math.max(0, Math.min(1, (drive.total - drive.free) / drive.total))
}

export type ListingSummary = {
  name: string
  itemCount: number
}

export function summarizeListing(listing: DirListing | null): ListingSummary {
  if (!listing) return { name: '此电脑', itemCount: 0 }
  return { name: listing.name || listing.path, itemCount: listing.entries.length }
}
