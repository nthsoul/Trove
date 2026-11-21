import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { basename, join } from 'node:path'
import { promisify } from 'node:util'
import type {
  DiskUsageNode,
  DiskUsageResult,
  TerminalResult
} from '../shared/types'

const execFileAsync = promisify(execFile)
const MAX_USAGE_NODES = 60000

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
