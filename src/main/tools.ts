import { promises as fs } from 'node:fs'
import { basename, join } from 'node:path'
import type { DiskUsageNode, DiskUsageResult } from '../shared/types'
import { getIndexedUsage } from './index-service'
import { isNetworkPath } from './fs-service'

const MAX_USAGE_NODES = 60000
const usageSnapshots = new Map<string, DiskUsageResult>()

function usageKey(rootPath: string): string {
  return rootPath.replace(/[\\/]+$/, '').toLowerCase()
}

export async function scanDiskUsage(
  rootPath: string,
  forceLive = false
): Promise<DiskUsageResult> {
  if (isNetworkPath(rootPath)) {
    throw new Error('网络磁盘不参与扫描。')
  }
  const key = usageKey(rootPath)
  if (!forceLive) {
    const indexed = getIndexedUsage(rootPath)
    if (indexed) {
      usageSnapshots.set(key, indexed)
      return indexed
    }
    const cached = usageSnapshots.get(key)
    if (cached) return cached
  }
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
  const result = {
    root,
    totalBytes: root.size,
    totalFiles,
    totalFolders,
    truncated
  }
  usageSnapshots.set(key, result)
  return result
}
