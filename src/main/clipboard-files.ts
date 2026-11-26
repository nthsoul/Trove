import koffi from 'koffi'
import { existsSync } from 'node:fs'
import type { FileClipboardResult, OperationResult } from '../shared/types'

const CF_HDROP = 15
const GMEM_MOVEABLE = 0x0002
const GMEM_ZEROINIT = 0x0040
const DROPEFFECT_COPY = 1
const DROPEFFECT_MOVE = 2
const PREFERRED_DROP_EFFECT = 'Preferred DropEffect'

let initialized = false
let openClipboard: ((owner: unknown) => boolean) | null = null
let closeClipboard: (() => boolean) | null = null
let emptyClipboard: (() => boolean) | null = null
let getClipboardData: ((format: number) => unknown) | null = null
let setClipboardData: ((format: number, memory: unknown) => unknown) | null = null
let registerClipboardFormat: ((name: string) => number) | null = null
let globalAlloc: ((flags: number, bytes: number) => unknown) | null = null
let globalFree: ((memory: unknown) => unknown) | null = null
let globalLock: ((memory: unknown) => unknown) | null = null
let globalUnlock: ((memory: unknown) => boolean) | null = null
let dragQueryFile: ((drop: unknown, index: number, file: unknown, length: number) => number) | null =
  null
let preferredDropEffectFormat = 0
let lastMode: 'copy' | 'cut' = 'copy'

function initialize(): void {
  if (initialized) return
  initialized = true
  if (process.platform !== 'win32') return
  try {
    const user32 = koffi.load('user32.dll')
    const kernel32 = koffi.load('kernel32.dll')
    const shell32 = koffi.load('shell32.dll')
    openClipboard = user32.func('bool __stdcall OpenClipboard(void *hWndNewOwner)')
    closeClipboard = user32.func('bool __stdcall CloseClipboard()')
    emptyClipboard = user32.func('bool __stdcall EmptyClipboard()')
    getClipboardData = user32.func('void * __stdcall GetClipboardData(uint32 uFormat)')
    setClipboardData = user32.func(
      'void * __stdcall SetClipboardData(uint32 uFormat, void *hMem)'
    )
    registerClipboardFormat = user32.func(
      'uint32 __stdcall RegisterClipboardFormatW(str16 lpszFormat)'
    )
    globalAlloc = kernel32.func('void * __stdcall GlobalAlloc(uint32 uFlags, size_t dwBytes)')
    globalFree = kernel32.func('void * __stdcall GlobalFree(void *hMem)')
    globalLock = kernel32.func('void * __stdcall GlobalLock(void *hMem)')
    globalUnlock = kernel32.func('bool __stdcall GlobalUnlock(void *hMem)')
    dragQueryFile = shell32.func(
      'uint32 __stdcall DragQueryFileW(void *hDrop, uint32 iFile, void *lpszFile, uint32 cch)'
    )
    preferredDropEffectFormat = registerClipboardFormat(PREFERRED_DROP_EFFECT)
  } catch (error) {
    console.error('[trove] could not initialize native clipboard', error)
  }
}

function retryOpenClipboard(): boolean {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    if (openClipboard?.(null)) return true
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15)
  }
  return false
}

function allocateBytes(bytes: Uint8Array): unknown {
  if (!globalAlloc || !globalLock || !globalUnlock) return null
  const memory = globalAlloc(GMEM_MOVEABLE | GMEM_ZEROINIT, bytes.byteLength)
  if (!memory) return null
  const pointer = globalLock(memory)
  if (!pointer) {
    globalFree?.(memory)
    return null
  }
  koffi.encode(pointer, 'uint8_t', Array.from(bytes), bytes.byteLength)
  globalUnlock(memory)
  return memory
}

function dropFilesPayload(paths: string[]): Uint8Array {
  const names = Buffer.from(`${paths.join('\0')}\0\0`, 'utf16le')
  const payload = Buffer.alloc(20 + names.length)
  payload.writeUInt32LE(20, 0)
  payload.writeInt32LE(0, 4)
  payload.writeInt32LE(0, 8)
  payload.writeInt32LE(0, 12)
  payload.writeInt32LE(1, 16)
  names.copy(payload, 20)
  return payload
}

export async function writeFileClipboard(
  paths: string[],
  mode: 'copy' | 'cut'
): Promise<OperationResult> {
  if (process.platform !== 'win32') return { ok: false, error: '仅支持 Windows。' }
  if (!Array.isArray(paths) || paths.length === 0) {
    return { ok: false, error: '没有要复制的项目。' }
  }
  initialize()
  if (
    !openClipboard ||
    !closeClipboard ||
    !emptyClipboard ||
    !setClipboardData ||
    !globalFree ||
    preferredDropEffectFormat === 0
  ) {
    return { ok: false, error: 'Windows 剪贴板组件不可用。' }
  }
  const valid = paths.filter((path) => path && existsSync(path))
  if (valid.length === 0) return { ok: false, error: '项目不存在或无法访问。' }

  if (!retryOpenClipboard()) return { ok: false, error: '无法打开 Windows 剪贴板。' }
  let dropMemory: unknown = null
  let effectMemory: unknown = null
  try {
    emptyClipboard()
    dropMemory = allocateBytes(dropFilesPayload(valid))
    if (!dropMemory) return { ok: false, error: '无法分配剪贴板内存。' }
    if (!setClipboardData(CF_HDROP, dropMemory)) {
      return { ok: false, error: '无法写入文件剪贴板。' }
    }
    dropMemory = null

    const effect = Buffer.alloc(4)
    effect.writeUInt32LE(mode === 'cut' ? DROPEFFECT_MOVE : DROPEFFECT_COPY, 0)
    effectMemory = allocateBytes(effect)
    if (effectMemory && setClipboardData(preferredDropEffectFormat, effectMemory)) {
      effectMemory = null
    }
    lastMode = mode
    return { ok: true }
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  } finally {
    if (dropMemory) globalFree(dropMemory)
    if (effectMemory) globalFree(effectMemory)
    closeClipboard()
  }
}

export async function readFileClipboard(): Promise<FileClipboardResult> {
  if (process.platform !== 'win32') return { paths: [], mode: 'copy' }
  initialize()
  if (!openClipboard || !closeClipboard || !getClipboardData || !dragQueryFile) {
    return { paths: [], mode: 'copy' }
  }
  if (!retryOpenClipboard()) return { paths: [], mode: 'copy' }
  try {
    const drop = getClipboardData(CF_HDROP)
    if (!drop) return { paths: [], mode: lastMode }

    const count = dragQueryFile(drop, 0xffffffff, null, 0)
    const paths: string[] = []
    for (let index = 0; index < count; index += 1) {
      const length = dragQueryFile(drop, index, null, 0)
      if (!length) continue
      const buffer = Buffer.alloc((length + 1) * 2)
      const copied = dragQueryFile(drop, index, buffer, length + 1)
      if (!copied) continue
      paths.push(buffer.toString('utf16le', 0, copied * 2))
    }

    let mode: 'copy' | 'cut' = 'copy'
    if (preferredDropEffectFormat !== 0) {
      const effectMemory = getClipboardData(preferredDropEffectFormat)
      if (effectMemory) {
        const effect = koffi.decode(effectMemory, 'uint32') as number
        mode = effect === DROPEFFECT_MOVE ? 'cut' : 'copy'
      }
    }

    return { paths, mode }
  } catch (error) {
    console.error('[trove] could not read native clipboard', error)
    return { paths: [], mode: 'copy' }
  } finally {
    closeClipboard()
  }
}
