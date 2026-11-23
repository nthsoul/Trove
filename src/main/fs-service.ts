import { app, nativeImage } from 'electron'
import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { basename, dirname, extname, isAbsolute, join, parse, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import koffi from 'koffi'
import type { DirListing, DriveInfo, FsEntry } from '../shared/types'
import { readWindowsAttributes } from './windows-attributes'

const execFileAsync = promisify(execFile)

let getDriveTypeFn: ((root: string) => number) | null = null
let driveTypeReady = false

function initializeDriveType(): void {
  if (driveTypeReady) return
  driveTypeReady = true
  if (process.platform !== 'win32') return
  try {
    const kernel32 = koffi.load('kernel32.dll')
    getDriveTypeFn = kernel32.func('uint32 __stdcall GetDriveTypeW(str16 root)')
  } catch (error) {
    console.error('[trove] could not initialize GetDriveTypeW', error)
  }
}

export function isNetworkPath(target: string): boolean {
  if (process.platform !== 'win32' || !target) return false
  if (/^[\\/]{2}/.test(target)) return true
  if (!/^[a-zA-Z]:[\\/]/.test(target)) return false
  initializeDriveType()
  if (!getDriveTypeFn) return false
  try {
    return getDriveTypeFn(`${target.slice(0, 1).toUpperCase()}:\\`) === 4
  } catch {
    return false
  }
}

const ICON_EXTENSIONS = new Set([
  '.exe',
  '.lnk',
  '.ico',
  '.url',
  '.msi',
  '.appx',
  '.bat',
  '.cmd',
  '.ps1'
])

const EMBEDDED_ICON_EXTENSIONS = new Set(['.exe', '.lnk', '.ico'])

const THUMBNAIL_EXTENSIONS = new Set([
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
  '.mp4',
  '.mov',
  '.m4v',
  '.webm',
  '.avi',
  '.mkv'
])

export function friendlyFsError(error: unknown, target: string): Error {
  const code = (error as NodeJS.ErrnoException | undefined)?.code
  const label = basename(target) || target
  const driveRoot = isRootPath(target)
  switch (code) {
    case 'ENOENT':
      return new Error(
        driveRoot
          ? `找不到“${label}”盘。它可能已断开或盘符发生了变化。`
          : `找不到“${label}”。它可能已被移动或删除。`
      )
    case 'EACCES':
    case 'EPERM':
      return new Error(
        driveRoot
          ? `没有权限访问“${label}”。请确认 BitLocker 已解锁，或尝试以管理员身份运行 Trove。`
          : `没有权限访问“${label}”。`
      )
    case 'EIO':
    case 'ENODEV':
    case 'ENXIO':
      return new Error(
        `“${label}”暂时不可用。可能是光驱没有介质、BitLocker 未解锁，或网络驱动器已断开。`
      )
    case 'ENOTDIR':
      return new Error(`“${label}”不是文件夹。`)
    case 'EBUSY':
      return new Error(`“${label}”正在被其他程序使用。`)
    case 'ENAMETOOLONG':
      return new Error('路径太长，无法打开。')
    case 'EINVAL':
      return new Error('路径格式不正确。')
    default:
      return new Error((error as Error | undefined)?.message || '无法完成此操作。')
  }
}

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

export function normalizeInputPath(input: string): string {
  let value = String(input ?? '').trim()
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1)
  }
  value = value.replace(/%([^%]+)%/g, (match, name: string) => {
    const found = Object.entries(process.env).find(
      ([key]) => key.toLowerCase() === name.toLowerCase()
    )
    return found?.[1] ?? match
  })
  if (value === '~' || value.startsWith('~/') || value.startsWith('~\\')) {
    const home = process.env.USERPROFILE || process.env.HOME || ''
    value = join(home, value.slice(1))
  }
  if (!value) value = process.env.USERPROFILE || process.cwd()
  return resolve(value)
}

export function isRootPath(target: string): boolean {
  const parsed = parse(target)
  return parsed.root === target || (parsed.root + sep).toLowerCase() === target.toLowerCase()
}

export async function listDirectory(input: string): Promise<DirListing> {
  const target = normalizeInputPath(input)
  let dirents
  try {
    dirents = await fs.readdir(target, { withFileTypes: true })
  } catch (error) {
    throw friendlyFsError(error, target)
  }

  let statErrors = 0
  const entries = await mapLimit(dirents, 40, async (dirent): Promise<FsEntry | null> => {
    const fullPath = join(target, dirent.name)
    try {
      let stats = await fs.stat(fullPath)
      let isSymlink = dirent.isSymbolicLink()
      if (!stats.isDirectory() && !stats.isFile() && isSymlink) {
        const linkStats = await fs.lstat(fullPath)
        stats = linkStats
      }
      const isDirectory = stats.isDirectory()
      const attributes = readWindowsAttributes(fullPath)
      return {
        name: dirent.name,
        path: fullPath,
        isDirectory,
        isSymlink,
        isHidden: attributes.hidden,
        isSystem: attributes.system,
        size: isDirectory ? 0 : stats.size,
        mtimeMs: stats.mtimeMs,
        ctimeMs: stats.ctimeMs,
        birthtimeMs: stats.birthtimeMs,
        ext: isDirectory ? '' : extname(dirent.name).toLowerCase()
      }
    } catch {
      statErrors += 1
      try {
        const linkStats = await fs.lstat(fullPath)
        const attributes = readWindowsAttributes(fullPath)
        return {
          name: dirent.name,
          path: fullPath,
          isDirectory: dirent.isDirectory(),
          isSymlink: linkStats.isSymbolicLink(),
          isHidden: attributes.hidden,
          isSystem: attributes.system,
          size: dirent.isDirectory() ? 0 : linkStats.size,
          mtimeMs: linkStats.mtimeMs,
          ctimeMs: linkStats.ctimeMs,
          birthtimeMs: linkStats.birthtimeMs,
          ext: dirent.isDirectory() ? '' : extname(dirent.name).toLowerCase()
        }
      } catch {
        return null
      }
    }
  })

  const cleanEntries = entries.filter((entry): entry is FsEntry => entry !== null)
  const fileEntries = cleanEntries.filter((entry) => !entry.isDirectory)
  const folderCount = cleanEntries.length - fileEntries.length
  const parentPath = dirname(target)
  const parent = parentPath === target ? null : parentPath
  const parsed = parse(target)
  const root = parsed.root

  return {
    path: target,
    parent,
    name: parsed.base || root.replace(/[\\/]+$/, '') || target,
    entries: cleanEntries,
    fileCount: fileEntries.length,
    folderCount,
    fileBytes: fileEntries.reduce((total, entry) => total + entry.size, 0),
    errors: statErrors,
    drive: isAbsolute(target) ? root.replace(/[\\/]+$/, '') : null
  }
}

interface RawDrive {
  DeviceID?: string
  VolumeName?: string
  DriveType?: number
  Size?: number
  FreeSpace?: number
}

function driveLabel(letter: string, volumeName: string | undefined, type: number | undefined): string {
  if (letter === 'C:') return '系统盘'
  const volume = volumeName?.trim()
  if (volume && !['新加卷', '本地磁盘', 'Windows', 'OS'].includes(volume)) return volume
  if (type === 2) return '可移动磁盘'
  if (type === 3) return '本地磁盘'
  if (type === 4) return '网络驱动器'
  if (type === 5) return '光盘驱动器'
  return '本地磁盘'
}

async function readDriveLabels(): Promise<Map<string, { label: string; type?: number }>> {
  const labels = new Map<string, { label: string; type?: number }>()
  if (process.platform !== 'win32') return labels
  try {
    const { execFile } = await import('node:child_process')
    const script =
      '$OutputEncoding = [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Get-CimInstance Win32_LogicalDisk | Select-Object DeviceID,VolumeName,DriveType | ConvertTo-Json -Compress'
    const output = await new Promise<string>((resolvePromise, reject) => {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', script],
        { windowsHide: true, timeout: 4500, maxBuffer: 1024 * 1024 },
        (error, stdout) => {
          if (error) reject(error)
          else resolvePromise(stdout)
        }
      )
    })
    const parsed = JSON.parse(output) as RawDrive | RawDrive[]
    for (const item of Array.isArray(parsed) ? parsed : [parsed]) {
      if (!item.DeviceID) continue
      const letter = item.DeviceID.toUpperCase()
      labels.set(letter, {
        label: driveLabel(letter, item.VolumeName, item.DriveType),
        type: item.DriveType
      })
    }
  } catch {
    // Volume labels are a nicety; drive letters still work without PowerShell.
  }
  return labels
}

let driveLabelCache: Map<string, { label: string; type?: number }> | null = null
let driveLabelPromise: Promise<Map<string, { label: string; type?: number }>> | null = null

export function primeDriveLabels(
  onLoaded: (drives: DriveInfo[]) => void
): void {
  if (process.platform !== 'win32' || driveLabelPromise) return
  driveLabelPromise = readDriveLabels().then(async (labels) => {
    driveLabelCache = labels
    const drives = await enumerateDrives()
    onLoaded(drives)
    return labels
  })
}

export async function enumerateDrives(): Promise<DriveInfo[]> {
  if (process.platform !== 'win32') {
    return [
      {
        path: '/',
        letter: '/',
        label: '文件系统',
        total: 0,
        free: 0,
        isSystem: true,
        isNetwork: false
      }
    ]
  }

  const labels = driveLabelCache

  const letters: string[] = []
  for (let code = 65; code <= 90; code += 1) {
    letters.push(`${String.fromCharCode(code)}:`)
  }

  const driveResults = await Promise.all(
    letters.map(async (letter): Promise<DriveInfo | null> => {
      const root = `${letter}\\`
      try {
        await fs.access(root, fs.constants.R_OK)
        const stats = await Promise.race([
          fs.statfs(root),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('timeout')), 900)
          )
        ])
        const total = Number(stats.bsize) * Number(stats.blocks)
        const free = Number(stats.bsize) * Number(stats.bavail)
        const meta = labels?.get(letter)
        return {
          path: root,
          letter,
          label: meta?.label ?? driveLabel(letter, undefined, undefined),
          total: Number.isFinite(total) ? total : 0,
          free: Number.isFinite(free) ? Math.max(0, free) : 0,
          isSystem: letter === 'C:',
          isNetwork: isNetworkPath(root)
        }
      } catch {
        return null
      }
    })
  )

  return driveResults
    .filter((drive): drive is DriveInfo => drive !== null)
    .sort((a, b) => a.letter.localeCompare(b.letter))
}

interface IconCacheEntry {
  key: string
  url: string | null
  at: number
}

const iconCache = new Map<string, IconCacheEntry>()
const ICON_TTL = 1000 * 60 * 10

async function extractEmbeddedIcon(target: string): Promise<string | null> {
  if (process.platform !== 'win32') return null
  const encodedPath = Buffer.from(target, 'utf8').toString('base64')
  const script = [
    'Add-Type -AssemblyName System.Drawing',
    `$path = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encodedPath}'))`,
    '$icon = [System.Drawing.Icon]::ExtractAssociatedIcon($path)',
    'if ($null -eq $icon) { exit 2 }',
    '$stream = New-Object System.IO.MemoryStream',
    '$icon.ToBitmap().Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)',
    '[Console]::Out.Write([Convert]::ToBase64String($stream.ToArray()))',
    '$icon.Dispose()',
    '$stream.Dispose()'
  ].join('\r\n')
  const encoded = Buffer.from(script, 'utf16le').toString('base64')
  try {
    const { stdout } = await execFileAsync(
      join(
        process.env.SystemRoot ?? 'C:\\Windows',
        'System32',
        'WindowsPowerShell',
        'v1.0',
        'powershell.exe'
      ),
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { windowsHide: true, timeout: 12000, maxBuffer: 4 * 1024 * 1024 }
    )
    const base64 = stdout.trim()
    return base64 ? `data:image/png;base64,${base64}` : null
  } catch {
    return null
  }
}

export async function getFileIcon(target: string, large: boolean): Promise<string | null> {
  const ext = extname(target).toLowerCase()
  const usePathKey = ICON_EXTENSIONS.has(ext)
  const key = usePathKey ? `${target}|${large ? 'l' : 's'}` : `${ext || 'none'}|${large ? 'l' : 's'}`
  const cached = iconCache.get(key)
  if (cached && Date.now() - cached.at < ICON_TTL) return cached.url
  try {
    const embedded = EMBEDDED_ICON_EXTENSIONS.has(ext)
      ? await extractEmbeddedIcon(target)
      : null
    let url = embedded
    if (!url) {
      const image = await app.getFileIcon(target, { size: large ? 'large' : 'normal' })
      url = image && !image.isEmpty() ? image.toDataURL() : null
    }
    iconCache.set(key, { key, url, at: Date.now() })
    if (iconCache.size > 500) {
      const oldest = [...iconCache.entries()].sort((a, b) => a[1].at - b[1].at)[0]
      if (oldest) iconCache.delete(oldest[0])
    }
    return url
  } catch {
    iconCache.set(key, { key, url: null, at: Date.now() })
    return null
  }
}

interface ThumbCacheEntry {
  url: string | null
  mtimeMs: number
  at: number
}

const thumbnailCache = new Map<string, ThumbCacheEntry>()
const thumbnailQueue: Array<() => void> = []
let thumbnailActive = 0
const THUMBNAIL_CONCURRENCY = 2

function scheduleThumbnail<T>(job: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolvePromise, reject) => {
    const run = (): void => {
      thumbnailActive += 1
      job()
        .then(resolvePromise, reject)
        .finally(() => {
          thumbnailActive -= 1
          const next = thumbnailQueue.shift()
          if (next) next()
        })
    }
    if (thumbnailActive < THUMBNAIL_CONCURRENCY) run()
    else thumbnailQueue.push(run)
  })
}

export async function getThumbnail(target: string): Promise<string | null> {
  const ext = extname(target).toLowerCase()
  if (!THUMBNAIL_EXTENSIONS.has(ext)) return null
  try {
    const stats = await fs.stat(target)
    if (stats.size > 1024 * 1024 * 220) return null
    const cached = thumbnailCache.get(target.toLowerCase())
    if (cached && cached.mtimeMs === stats.mtimeMs && Date.now() - cached.at < 1000 * 60 * 10) {
      return cached.url
    }
    const url = await scheduleThumbnail(async () => {
      try {
        const image = await nativeImage.createThumbnailFromPath(target, {
          width: 320,
          height: 320
        })
        if (!image || image.isEmpty()) return null
        return image.toDataURL()
      } catch {
        return null
      }
    })
    thumbnailCache.set(target.toLowerCase(), {
      url,
      mtimeMs: stats.mtimeMs,
      at: Date.now()
    })
    return url
  } catch {
    return null
  }
}

export function clearFileCaches(): void {
  iconCache.clear()
  thumbnailCache.clear()
}

export async function validateFolder(target: string): Promise<void> {
  const stats = await fs.stat(target)
  if (!stats.isDirectory()) throw new Error(`“${basename(target)}”不是文件夹。`)
}
