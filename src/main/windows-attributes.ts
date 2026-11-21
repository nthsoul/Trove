import koffi from 'koffi'

interface WindowsAttributes {
  hidden: boolean
  system: boolean
}

const EMPTY: WindowsAttributes = { hidden: false, system: false }
const INVALID_FILE_ATTRIBUTES = 0xffffffff

let getFileAttributes: ((path: string) => number) | null = null
let initialized = false

function initialize(): void {
  if (initialized) return
  initialized = true
  if (process.platform !== 'win32') return
  try {
    const kernel32 = koffi.load('kernel32.dll')
    getFileAttributes = kernel32.func('uint32 __stdcall GetFileAttributesW(str16 lpFileName)')
  } catch (error) {
    console.error('[trove] could not load GetFileAttributesW', error)
  }
}

export function readWindowsAttributes(path: string): WindowsAttributes {
  initialize()
  if (!getFileAttributes) return EMPTY
  try {
    const value = getFileAttributes(path)
    if (!Number.isFinite(value) || value === INVALID_FILE_ATTRIBUTES) return EMPTY
    return {
      hidden: (value & 0x2) !== 0,
      system: (value & 0x4) !== 0
    }
  } catch {
    return EMPTY
  }
}
