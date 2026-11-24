import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { FileClipboardResult, OperationResult } from '../shared/types'

const execFileAsync = promisify(execFile)
const POWERSHELL = join(
  process.env.SystemRoot ?? 'C:\\Windows',
  'System32',
  'WindowsPowerShell',
  'v1.0',
  'powershell.exe'
)

let clipboardMode: 'copy' | 'cut' = 'copy'
let ownsClipboard = false

export async function writeFileClipboard(
  paths: string[],
  mode: 'copy' | 'cut'
): Promise<OperationResult> {
  if (process.platform !== 'win32') return { ok: false, error: '仅支持 Windows。' }
  if (!Array.isArray(paths) || paths.length === 0) {
    return { ok: false, error: '没有要复制的项目。' }
  }
  const encoded = Buffer.from(paths.join('\n'), 'utf8').toString('base64')
  const script = [
    '$ErrorActionPreference = "Stop"',
    `$raw = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}'))`,
    '$paths = [string[]]($raw -split "`n" | Where-Object { $_ })',
    'Set-Clipboard -Path $paths'
  ].join('\r\n')
  const command = Buffer.from(script, 'utf16le').toString('base64')
  try {
    await execFileAsync(POWERSHELL, ['-NoProfile', '-NonInteractive', '-EncodedCommand', command], {
      windowsHide: true,
      timeout: 15000,
      maxBuffer: 1024 * 1024
    })
    clipboardMode = mode
    ownsClipboard = true
    return { ok: true }
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  }
}

export async function readFileClipboard(): Promise<FileClipboardResult> {
  if (process.platform !== 'win32') return { paths: [], mode: 'copy' }
  const script = [
    '$ErrorActionPreference = "Stop"',
    '$files = @(Get-Clipboard -Format FileDropList | ForEach-Object { $_.FullName })',
    'ConvertTo-Json -Compress @($files)'
  ].join('\r\n')
  const command = Buffer.from(script, 'utf16le').toString('base64')
  try {
    const { stdout } = await execFileAsync(
      POWERSHELL,
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', command],
      { windowsHide: true, timeout: 15000, maxBuffer: 4 * 1024 * 1024 }
    )
    const text = stdout.trim()
    const start = text.indexOf('[')
    const parsed = start >= 0 ? (JSON.parse(text.slice(start)) as unknown) : []
    const paths = Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && item.length > 0)
      : []
    return {
      paths,
      mode: ownsClipboard ? clipboardMode : 'copy'
    }
  } catch {
    return { paths: [], mode: 'copy' }
  }
}
