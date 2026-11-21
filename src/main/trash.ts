import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { shell } from 'electron'
import type { OperationResult } from '../shared/types'

const execFileAsync = promisify(execFile)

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

export async function recyclePath(target: string): Promise<OperationResult> {
  try {
    const stats = await fs.lstat(target)
    if (!stats.isDirectory()) {
      try {
        await shell.trashItem(target)
      } catch {
        await recycleWithPowerShell(target)
      }
      return { ok: true }
    }
    // shell.trashItem can fail for directories on some Recycle Bin setups.
    // Microsoft.VisualBasic uses the same Shell recycle operation but is more
    // tolerant of those configurations.
    try {
      await recycleWithPowerShell(target)
    } catch {
      await shell.trashItem(target)
    }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  }
}
