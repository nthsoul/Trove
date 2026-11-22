import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ExternalLink, FolderOpen, HardDrive, X } from 'lucide-react'
import type { DiskUsageNode, DiskUsageResult } from '../../../shared/types'
import { dirnamePath, formatBytes } from '../lib/format'
import { ContextMenu, type MenuEntry } from './ContextMenu'

interface UsagePanelProps {
  rootPath: string
  refreshToken: number
  onOpenLocation: (path: string) => void
  onClose: () => void
}

const BAR_COLORS = ['#2f6b58', '#7d8f6a', '#b08d57', '#8c6f5a', '#5f7f8f', '#9b6b6b']

export function UsagePanel({
  rootPath,
  refreshToken,
  onOpenLocation,
  onClose
}: UsagePanelProps) {
  const [result, setResult] = useState<DiskUsageResult | null>(null)
  const [node, setNode] = useState<DiskUsageNode | null>(null)
  const [stack, setStack] = useState<
    Array<{ node: DiskUsageNode; result: DiskUsageResult }>
  >([])
  const [loading, setLoading] = useState(true)
  const [drilling, setDrilling] = useState(false)
  const [drillDirection, setDrillDirection] = useState<'forward' | 'back'>('forward')
  const [error, setError] = useState<string | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; child: DiskUsageNode } | null>(
    null
  )
  const nodeRef = useRef<DiskUsageNode | null>(null)
  const seenRefreshToken = useRef(refreshToken)

  useEffect(() => {
    nodeRef.current = node
  }, [node])

  const refreshCurrent = useCallback(async (): Promise<void> => {
    const target = nodeRef.current?.path ?? rootPath
    setDrilling(true)
    setError(null)
    try {
      const next = await window.trove.scanDiskUsage(target, true)
      setResult(next)
      setNode(next.root)
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setDrilling(false)
    }
  }, [rootPath])

  useEffect(() => {
    let alive = true
    setLoading(true)
    setDrillDirection('forward')
    setError(null)
    setNode(null)
    setStack([])
    nodeRef.current = null
    void window.trove
      .scanDiskUsage(rootPath, true)
      .then((next) => {
        if (!alive) return
        setResult(next)
        setNode(next.root)
      })
      .catch((reason: Error) => {
        if (alive) setError(reason.message)
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [rootPath])

  useEffect(() => {
    if (refreshToken === seenRefreshToken.current) return
    seenRefreshToken.current = refreshToken
    void refreshCurrent()
  }, [refreshToken, refreshCurrent])

  useEffect(() => {
    const onFocus = (): void => {
      void refreshCurrent()
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [refreshCurrent])

  const drill = (child: DiskUsageNode): void => {
    if (!child.isDirectory || !result || !node || drilling) return
    setStack((previous) => [...previous, { node, result }])
    setDrillDirection('forward')
    setDrilling(true)
    setError(null)
    void window.trove
      .scanDiskUsage(child.path)
      .then((next) => {
        setResult(next)
        setNode(next.root)
      })
      .catch((reason: Error) => {
        setError(reason.message)
      })
      .finally(() => {
        setDrilling(false)
      })
  }

  const back = (): void => {
    if (stack.length === 0 || drilling) return
    const previous = stack[stack.length - 1]
    setStack((items) => items.slice(0, -1))
    setResult(previous.result)
    setNode(previous.node)
    setDrillDirection('back')
    setError(null)
  }

  const total = node?.size ?? result?.totalBytes ?? 0
  const children = (node?.children ?? []).filter((child) => child.size > 0).slice(0, 18)
  const menuItems: MenuEntry[] = menu
    ? [
        {
          id: 'open-location',
          label: '在 Trove 中打开所在位置',
          icon: FolderOpen,
          onSelect: () => {
            const parent = dirnamePath(menu.child.path)
            if (parent) onOpenLocation(parent)
            setMenu(null)
          }
        },
        {
          id: 'reveal',
          label: '在资源管理器中显示',
          icon: ExternalLink,
          onSelect: () => {
            const target = menu.child.path
            setMenu(null)
            void window.trove.revealPath(target).then((reveal) => {
              if (!reveal.ok) {
                const parent = dirnamePath(target)
                if (parent) void window.trove.openPath(parent)
                setError(reveal.error ?? '无法在资源管理器中显示该项目。')
              }
            })
          }
        }
      ]
    : []

  return (
    <div className="usage-overlay" onClick={onClose}>
      <div
        className={`usage-panel ${drilling ? 'is-drilling' : ''}`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="usage-head">
          <div className="usage-heading">
            <span className="usage-icon">
              <HardDrive size={16} strokeWidth={1.7} />
            </span>
            <div>
              <div className="usage-title">磁盘占用分析</div>
              <div className="usage-path" title={node?.path ?? rootPath}>
                {node?.path ?? rootPath}
              </div>
            </div>
          </div>
          <div className="usage-actions">
            {drilling ? (
              <span className="usage-drilling" aria-label="正在读取">
                <span className="mini-spinner" aria-hidden="true" />
              </span>
            ) : null}
            <button
              className="icon-action"
              onClick={back}
              disabled={stack.length === 0}
              aria-label="返回上一级"
              data-tip="返回"
            >
              <ChevronLeft size={15} strokeWidth={1.8} />
            </button>
            <button className="icon-action" onClick={onClose} aria-label="关闭">
              <X size={15} strokeWidth={1.8} />
            </button>
          </div>
        </div>

        {loading ? <div className="usage-state">正在扫描…大文件夹可能需要几秒</div> : null}
        {error ? <div className="usage-state error">{error}</div> : null}
        {!loading && !error && node ? (
          <div
            className={`usage-content ${drillDirection}`}
            key={node.path}
          >
            <div className="usage-summary">
              <div>
                <span className="usage-number">{formatBytes(total)}</span>
                <span className="usage-label">当前目录</span>
              </div>
              <div className="usage-facts">
                {result?.totalFiles.toLocaleString()} 个文件 · {result?.totalFolders.toLocaleString()}{' '}
                个文件夹
                {result?.truncated ? ' · 已截断超大目录' : ''}
              </div>
            </div>

            <div className="usage-bars">
              {children.length === 0 ? <div className="usage-state">没有可分析的内容</div> : null}
              {children.map((child, index) => {
                const percent = total > 0 ? (child.size / total) * 100 : 0
                return (
                  <button
                    key={child.path}
                    className={`usage-row ${child.isDirectory ? 'is-dir' : ''}`}
                    onClick={() => {
                      if (child.isDirectory) drill(child)
                    }}
                    onContextMenu={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      setMenu({ x: event.clientX, y: event.clientY, child })
                    }}
                    aria-disabled={!child.isDirectory}
                    title={`${child.path}\n右键：打开所在位置`}
                  >
                    <span
                      className="usage-dot"
                      style={{ background: BAR_COLORS[index % BAR_COLORS.length] }}
                    />
                    <span className="usage-row-name">{child.name}</span>
                    <span className="usage-bar">
                      <span
                        className="usage-bar-fill"
                        style={{
                          width: `${Math.max(percent, 0.5)}%`,
                          background: BAR_COLORS[index % BAR_COLORS.length]
                        }}
                      />
                    </span>
                    <span className="usage-row-size">{formatBytes(child.size)}</span>
                    <span className="usage-percent">{percent.toFixed(1)}%</span>
                  </button>
                )
              })}
            </div>
          </div>
        ) : null}
      </div>

      {menu ? (
        <ContextMenu x={menu.x} y={menu.y} items={menuItems} onClose={() => setMenu(null)} />
      ) : null}
    </div>
  )
}
