import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { shell } from 'electron'
import koffi from 'koffi'
import type { OperationResult } from '../shared/types'

const execFileAsync = promisify(execFile)
const FOF_ALLOWUNDO = 0x40
const FOF_NOCONFIRMATION = 0x10
const FOF_SILENT = 0x4
const FOF_NOERRORUI = 0x400

interface ShellFileOp {
  hwnd: unknown
  wFunc: number
  pFrom: string
  pTo: string | null
  fFlags: number
  fAnyOperationsAborted: boolean
  hNameMappings: unknown
  lpszProgressTitle: string | null
}

let shellFileOperation: ((operation: ShellFileOp) => number) | null = null
let nativeReady = false

function initializeNative(): void {
  if (nativeReady) return
  nativeReady = true
  if (process.platform !== 'win32') return
  try {
    const shell32 = koffi.load('shell32.dll')
    koffi.struct('TroveSHFILEOPSTRUCTW', {
      hwnd: 'void *',
      wFunc: 'uint32',
      pFrom: 'str16',
      pTo: 'str16',
      fFlags: 'uint16',
      fAnyOperationsAborted: 'bool',
      hNameMappings: 'void *',
      lpszProgressTitle: 'str16'
    })
    shellFileOperation = shell32.func(
      'int __stdcall SHFileOperationW(TroveSHFILEOPSTRUCTW *operation)'
    )
  } catch (error) {
    console.error('[trove] could not initialize native recycle API', error)
  }
}

function recycleNative(target: string): void {
  initializeNative()
  if (!shellFileOperation) throw new Error('native recycle API unavailable')
  const operation: ShellFileOp = {
    hwnd: null,
    wFunc: 3,
    pFrom: `${target}\0`,
    pTo: null,
    fFlags: FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_SILENT | FOF_NOERRORUI,
    fAnyOperationsAborted: false,
    hNameMappings: null,
    lpszProgressTitle: null
  }
  const result = shellFileOperation(operation)
  if (result !== 0) throw new Error(`SHFileOperationW failed with code ${result}`)
  if (operation.fAnyOperationsAborted) throw new Error('delete was aborted')
}

async function recycleWithPowerShell(target: string): Promise<void> {
  const encodedPath = Buffer.from(target, 'utf8').toString('base64')
  const script = [
    'Add-Type -AssemblyName Microsoft.VisualBasic',
    `$path = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encodedPath}'))`,
    'if ([IO.Directory]::Exists($path)) {',
    "  [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($path, 'OnlyErrorDialogs', 'SendToRecycleBin')",
    '} else {',
    "  [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($path, 'OnlyErrorDialogs', 'SendToRecycleBin')",
    '}'
  ].join('\r\n')
  const encoded = Buffer.from(script, 'utf16le').toString('base64')
  await execFileAsync(
    join(
      process.env.SystemRoot ?? 'C:\\Windows',
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe'
    ),
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
    { windowsHide: true, timeout: 20000, maxBuffer: 4 * 1024 * 1024 }
  )
}

export async function restoreTrashPaths(paths: string[]): Promise<OperationResult> {
  if (process.platform !== 'win32') {
    return { ok: false, error: '回收站还原仅支持 Windows。' }
  }
  if (!Array.isArray(paths) || paths.length === 0) {
    return { ok: false, error: '没有可还原的项目。' }
  }

  const encoded = Buffer.from(JSON.stringify(paths), 'utf8').toString('base64')
  const script = [
    '$ErrorActionPreference = "Stop"',
    `$targets = @(ConvertFrom-Json ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}'))))`,
    '$restored = 0',
    '$errors = New-Object System.Collections.Generic.List[string]',
    'foreach ($target in $targets) {',
    '  $target = [IO.Path]::GetFullPath([string]$target)',
    '  $root = [IO.Path]::GetPathRoot($target)',
    "  $bin = Join-Path $root '$Recycle.Bin'",
    '  $sidDirs = @(Get-ChildItem $bin -Force -Directory -ErrorAction SilentlyContinue)',
    '  $found = $false',
    '  foreach ($sid in $sidDirs) {',
    '    if ($found) { break }',
    "    $metas = @(Get-ChildItem $sid.FullName -Force -File -Filter '$I*' -ErrorAction SilentlyContinue)",
    '    foreach ($meta in $metas) {',
    '      try {',
    '        $bytes = [IO.File]::ReadAllBytes($meta.FullName)',
    '        if ($bytes.Length -lt 28) { continue }',
    '        $length = [BitConverter]::ToUInt32($bytes, 24)',
    '        if ($length -le 0 -or $length -gt ($bytes.Length - 28)) { continue }',
    '        $original = [Text.Encoding]::Unicode.GetString($bytes, 28, $length).TrimEnd([char]0)',
    '        if (-not [string]::Equals($original, $target, [StringComparison]::OrdinalIgnoreCase)) { continue }',
    "        $data = Join-Path $sid.FullName ('$R' + $meta.Name.Substring(2))",
    '        if (-not (Test-Path -LiteralPath $data)) { continue }',
    '        if (Test-Path -LiteralPath $target) {',
    '          $errors.Add("原位置已有同名项目: $target")',
    '          $found = $true',
    '          break',
    '        }',
    '        Move-Item -LiteralPath $data -Destination $target -Force',
    '        Remove-Item -LiteralPath $meta.FullName -Force -ErrorAction SilentlyContinue',
    '        $restored += 1',
    '        $found = $true',
    '        break',
    '      } catch {',
    '        $errors.Add("还原失败: $target ($($_.Exception.Message))")',
    '      }',
    '    }',
    '  }',
    '  if (-not $found) { $errors.Add("在回收站中找不到: $target") }',
    '}',
    'ConvertTo-Json -Compress @{ restored = $restored; errors = @($errors) }'
  ].join('\r\n')

  const command = Buffer.from(script, 'utf16le').toString('base64')
  try {
    const { stdout } = await execFileAsync(
      join(
        process.env.SystemRoot ?? 'C:\\Windows',
        'System32',
        'WindowsPowerShell',
        'v1.0',
        'powershell.exe'
      ),
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', command],
      { windowsHide: true, timeout: 60000, maxBuffer: 4 * 1024 * 1024 }
    )
    const text = stdout.trim()
    const start = text.indexOf('{')
    if (start < 0) return { ok: false, error: '回收站还原没有返回结果。' }
    const result = JSON.parse(text.slice(start)) as { restored?: number; errors?: string[] }
    if ((result.restored ?? 0) === 0) {
      return { ok: false, error: result.errors?.[0] ?? '回收站中找不到要还原的项目。' }
    }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  }
}
