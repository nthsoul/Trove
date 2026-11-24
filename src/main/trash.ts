import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { OperationResult } from '../shared/types'

const execFileAsync = promisify(execFile)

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
