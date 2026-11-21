import { execFile } from 'node:child_process'
import { existsSync, promises as fs } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { promisify } from 'node:util'
import type {
  ArchiveEntry,
  ArchiveListing,
  DiskUsageNode,
  DiskUsageResult,
  OperationResult,
  TerminalResult
} from '../shared/types'

const execFileAsync = promisify(execFile)
const MAX_USAGE_NODES = 60000

function sevenZipPath(): string | null {
  const candidates = [
    join(process.env.ProgramFiles ?? 'C:\\Program Files', '7-Zip', '7z.exe'),
    join(process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)', '7-Zip', '7z.exe'),
    'D:\\00_InstallPath\\7-Zip\\7z.exe',
    'C:\\Program Files\\7-Zip\\7z.exe'
  ]
  return candidates.find((candidate) => existsSync(candidate)) ?? null
}

export async function scanDiskUsage(rootPath: string): Promise<DiskUsageResult> {
  let totalFiles = 0
  let totalFolders = 0
  let visited = 0
  let truncated = false

  async function visit(path: string, name: string, depth: number): Promise<DiskUsageNode> {
    visited += 1
    if (visited > MAX_USAGE_NODES) truncated = true
    const node: DiskUsageNode = {
      name,
      path,
      size: 0,
      isDirectory: true,
      children: depth <= 2 ? [] : undefined
    }
    if (visited > MAX_USAGE_NODES) return node

    let entries
    try {
      entries = await fs.readdir(path, { withFileTypes: true })
    } catch {
      node.error = true
      return node
    }

    for (const entry of entries) {
      if (visited > MAX_USAGE_NODES) {
        truncated = true
        break
      }
      const childPath = join(path, entry.name)
      if (entry.isSymbolicLink()) continue
      if (entry.isDirectory()) {
        totalFolders += 1
        const child = await visit(childPath, entry.name, depth + 1)
        node.size += child.size
        if (node.children) node.children.push(child)
      } else if (entry.isFile()) {
        try {
          const stats = await fs.lstat(childPath)
          totalFiles += 1
          node.size += stats.size
          if (node.children && depth <= 1) {
            node.children.push({
              name: entry.name,
              path: childPath,
              size: stats.size,
              isDirectory: false
            })
          }
        } catch {
          node.error = true
        }
      }
    }

    if (node.children) {
      node.children.sort((a, b) => b.size - a.size)
      node.children = node.children.slice(0, 80)
    }
    return node
  }

  const root = await visit(rootPath, basename(rootPath) || rootPath, 0)
  return {
    root,
    totalBytes: root.size,
    totalFiles,
    totalFolders,
    truncated
  }
}

function parse7zListing(path: string, stdout: string): ArchiveListing {
  const entries: ArchiveEntry[] = []
  let current: Record<string, string> = {}

  const flush = (): void => {
    const entryPath = current.Path
    if (entryPath) {
      const isDirectory = current.Folder === '+'
      const size = Number.parseInt(current.Size ?? '0', 10) || 0
      if (!(entryPath === path && isDirectory)) {
        entries.push({
          path: entryPath,
          name: entryPath.replace(/\\/g, '/').split('/').filter(Boolean).pop() ?? entryPath,
          isDirectory,
          size,
          mtimeMs: current.Modified ? Date.parse(current.Modified) || 0 : 0
        })
      }
    }
    current = {}
  }

  for (const line of stdout.split(/\r?\n/)) {
    if (!line.trim()) {
      flush()
      continue
    }
    const separator = line.indexOf(' = ')
    if (separator > 0) {
      current[line.slice(0, separator)] = line.slice(separator + 3)
    }
  }
  flush()

  return {
    path,
    format: extname(path).replace('.', '').toUpperCase() || 'ARCHIVE',
    entries,
    totalBytes: entries.reduce((sum, entry) => sum + (entry.isDirectory ? 0 : entry.size), 0)
  }
}

export async function listArchive(path: string): Promise<ArchiveListing> {
  const sevenZip = sevenZipPath()
  if (!sevenZip) {
    throw new Error('没有找到 7-Zip，无法浏览压缩包。')
  }
  const { stdout } = await execFileAsync(sevenZip, ['l', '-slt', '-sccUTF-8', '-ba', '--', path], {
    windowsHide: true,
    timeout: 30000,
    maxBuffer: 20 * 1024 * 1024
  })
  return parse7zListing(path, stdout)
}

export async function extractArchive(
  path: string,
  destination: string
): Promise<OperationResult> {
  const sevenZip = sevenZipPath()
  if (!sevenZip) return { ok: false, error: '没有找到 7-Zip，无法解压。' }
  try {
    await fs.mkdir(destination, { recursive: true })
    await execFileAsync(sevenZip, ['x', '-y', '-sccUTF-8', `-o${destination}`, '--', path], {
      windowsHide: true,
      timeout: 120000,
      maxBuffer: 20 * 1024 * 1024
    })
    return { ok: true, path: destination }
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  }
}

export async function runTerminalCommand(
  cwd: string,
  command: string
): Promise<TerminalResult> {
  const escapedCwd = cwd.replace(/'/g, "''")
  const script = [
    '$ProgressPreference = "SilentlyContinue"',
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
    `Set-Location -LiteralPath '${escapedCwd}'`,
    command
  ].join('\r\n')
  const encoded = Buffer.from(script, 'utf16le').toString('base64')

  try {
    const { stdout, stderr } = await execFileAsync(
      join(
        process.env.SystemRoot ?? 'C:\\Windows',
        'System32',
        'WindowsPowerShell',
        'v1.0',
        'powershell.exe'
      ),
      [
        '-NoLogo',
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-EncodedCommand',
        encoded
      ],
      {
        cwd,
        windowsHide: true,
        timeout: 30000,
        maxBuffer: 10 * 1024 * 1024
      }
    )
    return { output: `${stdout}${stderr}`.trimEnd(), cwd, code: 0 }
  } catch (error) {
    const value = error as { stdout?: string; stderr?: string; code?: number; message?: string }
    return {
      output: `${value.stdout ?? ''}${value.stderr ?? value.message ?? ''}`.trimEnd(),
      cwd,
      code: value.code ?? 1
    }
  }
}
