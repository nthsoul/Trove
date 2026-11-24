import koffi from 'koffi'
import { dirname, resolve } from 'node:path'
import type { OperationResult } from '../shared/types'

const FOF_ALLOWUNDO = 0x40
const FOF_RENAMEONCOLLISION = 0x8
const FOF_NOCONFIRMMKDIR = 0x200
const FOF_NOCONFIRMATION = 0x10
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
let ready = false

function initialize(): void {
  if (ready) return
  ready = true
  if (process.platform !== 'win32') return
  try {
    const shell32 = koffi.load('shell32.dll')
    koffi.struct('TroveNativeFileOp', {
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
      'int __stdcall SHFileOperationW(TroveNativeFileOp *operation)'
    )
  } catch (error) {
    console.error('[trove] could not initialize native file operations', error)
  }
}

function multiString(paths: string[]): string {
  return `${paths.join('\0')}\0\0`
}

function run(
  wFunc: number,
  paths: string[],
  destination: string | null,
  flags: number
): OperationResult {
  initialize()
  if (!shellFileOperation) {
    return { ok: false, error: 'Windows 原生文件操作不可用。' }
  }
  const operation: ShellFileOp = {
    hwnd: null,
    wFunc,
    pFrom: multiString(paths),
    pTo: destination ? `${destination}\0\0` : null,
    fFlags: flags,
    fAnyOperationsAborted: false,
    hNameMappings: null,
    lpszProgressTitle: null
  }
  const code = shellFileOperation(operation)
  if (operation.fAnyOperationsAborted) return { ok: false, error: '操作已取消。' }
  if (code !== 0) return { ok: false, error: `Windows 文件操作失败（代码 ${code}）。` }
  return { ok: true }
}

export function nativeCopyMove(
  kind: 'copy' | 'move',
  paths: string[],
  destination: string
): OperationResult {
  if (paths.length === 0) return { ok: false, error: '没有要操作的项目。' }
  const sameFolder =
    kind === 'copy' &&
    paths.every(
      (path) =>
        resolve(dirname(resolve(path))).toLowerCase() ===
        resolve(destination).toLowerCase()
    )
  return run(
    kind === 'copy' ? 2 : 1,
    paths,
    destination,
    FOF_ALLOWUNDO |
      FOF_NOCONFIRMMKDIR |
      (sameFolder ? FOF_RENAMEONCOLLISION : 0)
  )
}

export function nativeDelete(paths: string[], recycle: boolean): OperationResult {
  if (paths.length === 0) return { ok: false, error: '没有要删除的项目。' }
  return run(
    3,
    paths,
    null,
    FOF_NOCONFIRMATION | FOF_NOERRORUI | (recycle ? FOF_ALLOWUNDO : 0)
  )
}
