import { promises as fs } from 'node:fs'
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type {
  FileConflict,
  FileOperationProgress,
  FileOperationResult,
  FileUndo,
  OperationResult
} from '../shared/types'
import { restoreTrashPaths } from './trash'

export type ConflictPolicy = 'replace' | 'skip' | 'rename'

interface OperationContext {
  id: string
  kind: 'copy' | 'move'
  cancelled: boolean
  totalBytes: number
  totalFiles: number
  doneBytes: number
  doneFiles: number
  report: (progress: FileOperationProgress) => void
}

const operations = new Map<string, { cancelled: boolean }>()

function isSubPath(parent: string, child: string): boolean {
  const from = resolve(parent)
  const to = resolve(child)
  if (from.toLowerCase() === to.toLowerCase()) return true
  const rel = relative(from, to)
  // On Windows, relative() returns an absolute path for different drives.
  // Treat that as "not inside" rather than as a descendant.
  if (!rel || isAbsolute(rel)) return false
  return rel !== '..' && !rel.startsWith(`..${sep}`)
}

async function exists(path: string): Promise<boolean> {
  try {
    await fs.access(path)
    return true
  } catch {
    return false
  }
}

async function uniqueTarget(target: string): Promise<string> {
  const parsed = { dir: dirname(target), name: basename(target), ext: extname(target) }
  const stem = parsed.ext ? parsed.name.slice(0, -parsed.ext.length) : parsed.name
  for (let index = 2; index < 10000; index += 1) {
    const candidate = join(parsed.dir, `${stem} (${index})${parsed.ext}`)
    if (!(await exists(candidate))) return candidate
  }
  return target
}

async function summarize(
  source: string,
  state: { bytes: number; files: number }
): Promise<void> {
  let stats
  try {
    stats = await fs.lstat(source)
  } catch {
    return
  }
  if (stats.isDirectory()) {
    const entries = await fs.readdir(source, { withFileTypes: true }).catch(() => [])
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue
      await summarize(join(source, entry.name), state)
    }
  } else if (stats.isFile()) {
    state.bytes += stats.size
    state.files += 1
  }
}

function isCancelled(context: OperationContext): boolean {
  context.cancelled = operations.get(context.id)?.cancelled ?? false
  return context.cancelled
}

async function copyFileWithProgress(
  source: string,
  target: string,
  context: OperationContext
): Promise<void> {
  if (isCancelled(context)) return
  const stats = await fs.stat(source)
  await fs.copyFile(source, target)
  context.doneBytes += stats.size
  context.doneFiles += 1
  context.report({
    id: context.id,
    kind: context.kind,
    phase: 'copying',
    current: target,
    doneBytes: context.doneBytes,
    totalBytes: context.totalBytes,
    doneFiles: context.doneFiles,
    totalFiles: context.totalFiles
  })
}

async function copyRecursive(
  source: string,
  target: string,
  policy: ConflictPolicy,
  context: OperationContext
): Promise<void> {
  if (isCancelled(context)) return
  const stats = await fs.lstat(source)
  if (stats.isDirectory()) {
    await fs.mkdir(target, { recursive: true })
    const entries = await fs.readdir(source, { withFileTypes: true })
    for (const entry of entries) {
      if (isCancelled(context)) return
      if (entry.isSymbolicLink()) continue
      const childSource = join(source, entry.name)
      let childTarget = join(target, entry.name)
      if (await exists(childTarget)) {
        if (policy === 'skip') continue
        if (policy === 'rename') childTarget = await uniqueTarget(childTarget)
      }
      await copyRecursive(childSource, childTarget, policy, context)
    }
    return
  }
  if (!stats.isFile()) return
  if (await exists(target)) {
    if (policy === 'skip') return
    if (policy === 'rename') target = await uniqueTarget(target)
  }
  await copyFileWithProgress(source, target, context)
}

async function moveEntry(
  source: string,
  target: string,
  policy: ConflictPolicy,
  context: OperationContext
): Promise<void> {
  let finalTarget = target
  if (await exists(finalTarget)) {
    if (policy === 'skip') return
    if (policy === 'rename') finalTarget = await uniqueTarget(finalTarget)
  }
  try {
    await fs.rename(source, finalTarget)
    context.doneFiles += 1
    context.report({
      id: context.id,
      kind: 'move',
      phase: 'moving',
      current: finalTarget,
      doneBytes: context.doneBytes,
      totalBytes: context.totalBytes,
      doneFiles: context.doneFiles,
      totalFiles: context.totalFiles
    })
  } catch {
    // Cross-volume or a locked rename: fall back to copy + delete.
    await copyRecursive(source, finalTarget, policy, context)
    await fs.rm(source, { recursive: true, force: true })
  }
}

export async function collectConflicts(
  sources: string[],
  destination: string,
  skipSources?: Set<string>
): Promise<FileConflict[]> {
  const conflicts: FileConflict[] = []
  for (const source of sources) {
    if (skipSources?.has(source)) continue
    const target = join(destination, basename(source))
    if (await exists(target)) {
      conflicts.push({ source, target, name: basename(source) })
    }
  }
  return conflicts
}

function progressBase(
  id: string,
  kind: 'copy' | 'move',
  phase: FileOperationProgress['phase']
): FileOperationProgress {
  return {
    id,
    kind,
    phase,
    current: '',
    doneBytes: 0,
    totalBytes: 0,
    doneFiles: 0,
    totalFiles: 0
  }
}

export async function copyOrMove(
  kind: 'copy' | 'move',
  sources: string[],
  destination: string,
  policy: ConflictPolicy | undefined,
  id: string,
  report: (progress: FileOperationProgress) => void
): Promise<FileOperationResult> {
  if (!id) id = `op-${Date.now()}`
  const destinationPath = resolve(destination)
  const stat = await fs.stat(destinationPath).catch(() => null)
  if (!stat?.isDirectory()) return { ok: false, error: '目标不是文件夹。' }
  const valid = sources.filter(Boolean).map((source) => resolve(source))
  if (valid.length === 0) return { ok: false, error: '没有要操作的项目。' }
  if (valid.some((source) => isSubPath(source, destinationPath))) {
    return { ok: false, error: '不能把文件夹复制或移动到它自己里面。' }
  }

  const inPlaceSources = new Set(
    kind === 'copy'
      ? valid.filter(
          (source) =>
            dirname(source).toLowerCase() === destinationPath.toLowerCase()
        )
      : []
  )
  const conflicts = await collectConflicts(valid, destinationPath, inPlaceSources)
  if (conflicts.length > 0 && !policy) {
    return { ok: false, conflicts, error: '目标位置存在同名项目。' }
  }
  const resolvedPolicy: ConflictPolicy = policy ?? 'replace'
  const state = { cancelled: false }
  operations.set(id, state)

  const context: OperationContext = {
    id,
    kind,
    cancelled: false,
    totalBytes: 0,
    totalFiles: 0,
    doneBytes: 0,
    doneFiles: 0,
    report
  }
  const initial = progressBase(id, kind, 'scanning')
  report(initial)

  const summary = { bytes: 0, files: 0 }
  for (const source of valid) await summarize(source, summary)
  context.totalBytes = summary.bytes
  context.totalFiles = summary.files
  report({
    ...initial,
    phase: kind === 'copy' ? 'copying' : 'moving',
    totalBytes: summary.bytes,
    totalFiles: summary.files
  })

  const created: string[] = []
  const moves: Array<{ from: string; to: string }> = []
  let overwritten = false
  try {
    for (const source of valid) {
      if (isCancelled(context)) break
      let target = join(destinationPath, basename(source))
      const inPlace = inPlaceSources.has(source)
      const targetExisted = await exists(target)
      if (inPlace) {
        if (targetExisted) {
          target = await uniqueTarget(target)
        }
        created.push(target)
      } else if (targetExisted) {
        if (resolvedPolicy === 'skip') continue
        if (resolvedPolicy === 'rename') {
          target = await uniqueTarget(target)
          created.push(target)
        } else {
          overwritten = true
          await fs.rm(target, { recursive: true, force: true })
        }
      } else {
        created.push(target)
      }
      if (kind === 'copy') {
        await copyRecursive(source, target, resolvedPolicy, context)
      } else {
        await moveEntry(source, target, resolvedPolicy, context)
        moves.push({ from: source, to: target })
      }
    }

    const cancelled = isCancelled(context)
    const undo: FileUndo | undefined = cancelled || overwritten
      ? undefined
      : kind === 'copy'
        ? { kind: 'copy', created }
        : { kind: 'move', moves }
    report({
      id,
      kind,
      phase: cancelled ? 'cancelled' : 'done',
      current: '',
      doneBytes: context.doneBytes,
      totalBytes: context.totalBytes,
      doneFiles: context.doneFiles,
      totalFiles: context.totalFiles
    })
    return {
      ok: !cancelled,
      cancelled,
      path: destinationPath,
      undo,
      error: cancelled ? '操作已取消。' : undefined
    }
  } catch (error) {
    report({
      ...initial,
      phase: 'error',
      doneBytes: context.doneBytes,
      totalBytes: context.totalBytes,
      doneFiles: context.doneFiles,
      totalFiles: context.totalFiles
    })
    return { ok: false, error: (error as Error).message }
  } finally {
    operations.delete(id)
    context.cancelled = state.cancelled
  }
}

export function cancelFileOperation(id: string): void {
  const state = operations.get(id)
  if (state) state.cancelled = true
}

export async function undoFileOperation(record: FileUndo): Promise<OperationResult> {
  try {
    if (record.kind === 'copy') {
      for (const target of record.created ?? []) {
        await fs.rm(target, { recursive: true, force: true })
      }
    } else if (record.kind === 'move') {
      for (const move of [...(record.moves ?? [])].reverse()) {
        if (await exists(move.to)) {
          await fs.mkdir(dirname(move.from), { recursive: true })
          await fs.rename(move.to, move.from)
        }
      }
    } else if (record.kind === 'mkdir') {
      if (record.path) await fs.rmdir(record.path).catch(() => undefined)
    } else if (record.kind === 'rename' && record.from && record.to) {
      if (await exists(record.to)) await fs.rename(record.to, record.from)
    } else if (record.kind === 'trash') {
      const result = await restoreTrashPaths(record.paths ?? [])
      if (!result.ok) return { ok: false, error: result.error }
    }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  }
}

export async function createFile(parent: string, name: string): Promise<OperationResult> {
  const cleanName = name.trim()
  if (!cleanName || /[\\/:*?"<>|]/.test(cleanName)) {
    return { ok: false, error: '文件名无效。' }
  }
  const target = join(parent, cleanName)
  try {
    await fs.writeFile(target, '', { flag: 'wx' })
    return { ok: true, path: target }
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  }
}
