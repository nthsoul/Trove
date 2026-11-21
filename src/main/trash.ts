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

export async function recyclePath(target: string): Promise<OperationResult> {
  try {
    if (process.platform === 'win32') {
      try {
        recycleNative(target)
        return { ok: true }
      } catch {
        // Fall through to the Shell/PowerShell implementations.
      }
    }
    try {
      await shell.trashItem(target)
      return { ok: true }
    } catch {
      await recycleWithPowerShell(target)
      return { ok: true }
    }
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  }
}
