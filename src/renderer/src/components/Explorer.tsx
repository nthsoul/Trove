import { useEffect, useMemo, useRef, useState } from 'react'
import type {
  CSSProperties,
  DragEvent as ReactDragEvent,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode
} from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  ChevronDown,
  ChevronUp,
  FolderX,
  Plus,
  Search,
  ShieldAlert
} from 'lucide-react'
import type { DirListing, FsEntry, FolderSizeInfo, SortState, ViewMode } from '../../../shared/types'
import {
  ROW_HEIGHT,
  fileType,
  formatBytes,
  formatDate,
  sizeOf
} from '../lib/format'
import { FileIcon } from './FileIcon'

type ColumnKey = 'name' | 'date' | 'type' | 'size'

interface ColumnWidths {
  name: number
  date: number
  type: number
  size: number
}

const COLUMN_STORAGE_KEY = 'trove.columnWidths.v1'
const COLUMN_ACTION_WIDTH = 28
const COLUMN_GAP = 8
const DEFAULT_COLUMN_WIDTHS: Omit<ColumnWidths, 'name'> = {
  date: 150,
  type: 92,
  size: 108
}
const COLUMN_LIMITS: Record<ColumnKey, { min: number; max: number }> = {
  name: { min: 130, max: 2000 },
  date: { min: 82, max: 420 },
  type: { min: 62, max: 360 },
  size: { min: 70, max: 360 }
}

function clampColumnWidth(key: ColumnKey, value: number): number {
  return Math.min(COLUMN_LIMITS[key].max, Math.max(COLUMN_LIMITS[key].min, value))
}

function loadColumnWidths(storageKey: string): ColumnWidths | null {
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<ColumnWidths>
    if (
      typeof parsed.name !== 'number' ||
      typeof parsed.date !== 'number' ||
      typeof parsed.type !== 'number' ||
      typeof parsed.size !== 'number'
    ) {
      return null
    }
    return {
      name: clampColumnWidth('name', parsed.name),
      date: clampColumnWidth('date', parsed.date),
      type: clampColumnWidth('type', parsed.type),
      size: clampColumnWidth('size', parsed.size)
    }
  } catch {
    return null
  }
}

interface ExplorerProps {
  listing: DirListing | null
  entries: FsEntry[]
  totalEntries: number
  loading: boolean
  error: string | null
  errorPath: string | null
  query: string
  view: ViewMode
  selection: Set<string>
  anchorPath: string | null
  sort: SortState
  sizes: Record<string, FolderSizeInfo>
  onSelect: (entry: FsEntry, index: number, options: { toggle: boolean; range: boolean }) => void
  onKeyboardSelect: (index: number, extend: boolean) => void
  onSelectAll: () => void
  onClearSelection: () => void
  onOpen: (entry: FsEntry) => void
  onOpenSelected: () => void
  onOpenWith: (entry: FsEntry) => void
  onOpenWithMenu: (entry: FsEntry, event: ReactMouseEvent) => void
  onEntryDragStart: (entry: FsEntry, event: ReactDragEvent<HTMLElement>) => void
  openWithLabel: string
  OpenWithIcon: LucideIcon
  onContextMenu: (event: ReactMouseEvent, entry: FsEntry | null) => void
  onRequestSize: (path: string) => void
  onSort: (key: SortState['key']) => void
  onRetry: () => void
  onOpenPath: (path: string) => void
  onGoHome: () => void
  onGoUp: () => void
  onClearSearch: () => void
  onNewFolder: () => void
  onRename: () => void
  onRenameEntry: (entry: FsEntry, newName: string) => Promise<boolean>
  onDelete: () => void
  onCopyPath: () => void
  columnStorageKey?: string
  onDropPaths?: (destination: string, paths: string[], copy: boolean) => void
  showPath?: boolean
}

interface RowProps {
  entry: FsEntry
  index: number
  selected: boolean
  anchor: boolean
  sizeInfo: FolderSizeInfo | undefined
  onSelect: ExplorerProps['onSelect']
  onOpen: ExplorerProps['onOpen']
  onContextMenu: ExplorerProps['onContextMenu']
  onRequestSize: ExplorerProps['onRequestSize']
  onOpenWith: ExplorerProps['onOpenWith']
  onOpenWithMenu: ExplorerProps['onOpenWithMenu']
  onEntryDragStart: ExplorerProps['onEntryDragStart']
  onRenameEntry: ExplorerProps['onRenameEntry']
  openWithLabel: string
  OpenWithIcon: LucideIcon
  showPath: boolean
}

function DetailsRow({
  entry,
  index,
  selected,
  anchor,
  sizeInfo,
  onSelect,
  onOpen,
  onContextMenu,
  onRequestSize,
  onOpenWith,
  onOpenWithMenu,
  onEntryDragStart,
  onRenameEntry,
  openWithLabel,
  OpenWithIcon,
  showPath
}: RowProps) {
  useEffect(() => {
    if (entry.isDirectory) onRequestSize(entry.path)
  }, [entry.isDirectory, entry.path, onRequestSize])

  const size = sizeOf(entry, sizeInfo ? { [entry.path]: sizeInfo } : {})
  const pending = sizeInfo?.status === 'pending'
  const failed = sizeInfo?.status === 'error'
  const [editingName, setEditingName] = useState(false)
  const [nameDraft, setNameDraft] = useState(entry.name)
  const renameTimer = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (renameTimer.current !== null) window.clearTimeout(renameTimer.current)
    }
  }, [])

  const commitName = async (): Promise<void> => {
    const next = nameDraft.trim()
    if (!next || next === entry.name) {
      setEditingName(false)
      return
    }
    const ok = await onRenameEntry(entry, next)
    if (ok) setEditingName(false)
  }

  const beginNameEdit = (): void => {
    setNameDraft(entry.name)
    setEditingName(true)
  }

  return (
    <div
      className={`file-row ${selected ? 'selected' : ''} ${anchor ? 'anchor' : ''} ${
        entry.isHidden || entry.isSystem ? 'is-hidden-entry' : ''
      }`}
      role="option"
      aria-selected={selected}
      title={entry.path}
      data-path={entry.path}
      data-directory={entry.isDirectory ? 'true' : 'false'}
      draggable={!editingName}
      onDragStart={(event) => onEntryDragStart(entry, event)}
      onMouseDown={(event) => {
        if (event.button !== 0) return
        if (event.target instanceof HTMLElement && event.target.closest('.row-rename-input')) {
          return
        }
        event.currentTarget
          .closest<HTMLElement>('.rows-scroll, .grid-scroll')
          ?.focus()
      }}
      onClick={(event) => {
        event.stopPropagation()
        const wasSelected = selected
        onSelect(entry, index, {
          toggle: event.ctrlKey || event.metaKey,
          range: event.shiftKey
        })
        if (
          wasSelected &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.shiftKey &&
          !editingName
        ) {
          if (renameTimer.current !== null) window.clearTimeout(renameTimer.current)
          renameTimer.current = window.setTimeout(() => {
            renameTimer.current = null
            beginNameEdit()
          }, 240)
        }
      }}
      onDoubleClick={(event) => {
        event.stopPropagation()
        if (renameTimer.current !== null) {
          window.clearTimeout(renameTimer.current)
          renameTimer.current = null
        }
        onOpen(entry)
      }}
      onContextMenu={(event) => {
        event.stopPropagation()
        onContextMenu(event, entry)
      }}
    >
      <div className="cell-open">
        {entry.isDirectory ? (
          <button
            className="row-open"
            onClick={(event) => {
              event.stopPropagation()
              onOpenWith(entry)
            }}
            onContextMenu={(event) => {
              event.stopPropagation()
              onOpenWithMenu(entry, event)
            }}
            data-tip={`用 ${openWithLabel} 打开（右键选择其他方式）`}
            aria-label={`用 ${openWithLabel} 打开 ${entry.name}`}
          >
            <OpenWithIcon size={14} strokeWidth={1.6} />
          </button>
        ) : null}
      </div>
      <div className="cell-name">
        <span className="row-glyph">
          <FileIcon entry={entry} />
        </span>
        <span className="row-name-wrap">
          {editingName ? (
            <input
              className="row-rename-input"
              autoFocus
              value={nameDraft}
              onChange={(event) => setNameDraft(event.target.value)}
              onMouseDown={(event) => event.stopPropagation()}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
              onDoubleClick={(event) => event.stopPropagation()}
              onFocus={(event) => {
                const dot = entry.name.lastIndexOf('.')
                event.currentTarget.setSelectionRange(0, dot > 0 ? dot : entry.name.length)
              }}
              onBlur={() => void commitName()}
              onKeyDown={(event) => {
                event.stopPropagation()
                if (event.key === 'Enter') {
                  event.preventDefault()
                  void commitName()
                } else if (event.key === 'Escape') {
                  event.preventDefault()
                  setNameDraft(entry.name)
                  setEditingName(false)
                }
              }}
              aria-label="重命名"
            />
          ) : (
            <span className="row-name">{entry.name}</span>
          )}
          {showPath ? (
            <span className="row-path">
              {entry.path.slice(0, Math.max(0, entry.path.length - entry.name.length - 1))}
            </span>
          ) : null}
        </span>
        {entry.isSymlink ? <span className="link-mark">↗</span> : null}
      </div>
      <div className="cell-date">{formatDate(entry.mtimeMs)}</div>
      <div className="cell-type">{fileType(entry)}</div>
      <div className={`cell-size ${pending ? 'is-pending' : ''}`}>
        <span className="size-text">
          {pending
            ? sizeInfo && sizeInfo.bytes > 0
              ? `${formatBytes(sizeInfo.bytes)}…`
              : '计算中'
            : failed
              ? '—'
              : size !== null
                ? formatBytes(size)
                : '—'}
        </span>
      </div>
    </div>
  )
}

interface TileProps {
  entry: FsEntry
  index: number
  selected: boolean
  sizeInfo: FolderSizeInfo | undefined
  onSelect: ExplorerProps['onSelect']
  onOpen: ExplorerProps['onOpen']
  onContextMenu: ExplorerProps['onContextMenu']
  onRequestSize: ExplorerProps['onRequestSize']
  onOpenWith: ExplorerProps['onOpenWith']
  onOpenWithMenu: ExplorerProps['onOpenWithMenu']
  onEntryDragStart: ExplorerProps['onEntryDragStart']
  openWithLabel: string
  OpenWithIcon: LucideIcon
  scrollRoot: HTMLElement | null
}

function GridTile({
  entry,
  index,
  selected,
  sizeInfo,
  onSelect,
  onOpen,
  onContextMenu,
  onRequestSize,
  onOpenWith,
  onOpenWithMenu,
  onEntryDragStart,
  openWithLabel,
  OpenWithIcon,
  scrollRoot
}: TileProps) {
  const tileRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!entry.isDirectory) return
    const element = tileRef.current
    if (!element) return
    const observer = new IntersectionObserver(
      (observed) => {
        if (observed.some((item) => item.isIntersecting)) onRequestSize(entry.path)
      },
      { root: scrollRoot, rootMargin: '180px' }
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [entry.isDirectory, entry.path, onRequestSize, scrollRoot])

  const size = sizeOf(entry, sizeInfo ? { [entry.path]: sizeInfo } : {})
  const pending = sizeInfo?.status === 'pending'
  const failed = sizeInfo?.status === 'error'

  return (
    <div
      ref={tileRef}
      className={`file-tile ${selected ? 'selected' : ''} ${
        entry.isHidden || entry.isSystem ? 'is-hidden-entry' : ''
      }`}
      role="option"
      aria-selected={selected}
      title={entry.path}
      draggable
      onDragStart={(event) => onEntryDragStart(entry, event)}
      onMouseDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget
          .closest<HTMLElement>('.rows-scroll, .grid-scroll')
          ?.focus()
      }}
      onClick={(event) => {
        event.stopPropagation()
        onSelect(entry, index, {
          toggle: event.ctrlKey || event.metaKey,
          range: event.shiftKey
        })
      }}
      onDoubleClick={(event) => {
        event.stopPropagation()
        onOpen(entry)
      }}
      onContextMenu={(event) => {
        event.stopPropagation()
        onContextMenu(event, entry)
      }}
    >
      <div className="tile-art">
        <FileIcon entry={entry} large preferThumbnail />
      </div>
      {entry.isDirectory ? (
        <button
          className="tile-open"
          onClick={(event) => {
            event.stopPropagation()
            onOpenWith(entry)
          }}
          onContextMenu={(event) => {
            event.stopPropagation()
            onOpenWithMenu(entry, event)
          }}
          data-tip={`用 ${openWithLabel} 打开`}
          aria-label={`用 ${openWithLabel} 打开 ${entry.name}`}
        >
          <OpenWithIcon size={13} strokeWidth={1.7} />
        </button>
      ) : null}
      <div className="tile-name">{entry.name}</div>
      <div className={`tile-meta ${pending ? 'is-pending' : ''}`}>
        {pending
          ? sizeInfo && sizeInfo.bytes > 0
            ? `${formatBytes(sizeInfo.bytes)}…`
            : '计算中…'
          : failed
            ? '无法读取'
            : size !== null
              ? formatBytes(size)
              : entry.isDirectory
                ? '文件夹'
                : '—'}
      </div>
    </div>
  )
}

function SkeletonRows() {
  return (
    <div className="skeleton-list" aria-hidden="true">
      {Array.from({ length: 8 }).map((_, index) => (
        <div className="skeleton-row" key={index} style={{ animationDelay: `${index * 45}ms` }}>
          <span className="sk-icon" />
          <span className="sk-name" style={{ width: `${16 + ((index * 11) % 30)}%` }} />
          <span className="sk-date" />
          <span className="sk-type" />
          <span className="sk-size" />
          <span className="sk-open" />
        </div>
      ))}
    </div>
  )
}

export function Explorer(props: ExplorerProps) {
  const {
    listing,
    entries,
    totalEntries,
    loading,
    error,
    errorPath,
    query,
    view,
    selection,
    anchorPath,
    sort,
    sizes,
    onSelect,
    onKeyboardSelect,
    onSelectAll,
    onClearSelection,
    onOpen,
    onOpenSelected,
    onOpenWith,
    onOpenWithMenu,
    onEntryDragStart,
    openWithLabel,
    OpenWithIcon,
    onContextMenu,
    onRequestSize,
    onSort,
    onRetry,
    onOpenPath,
    onGoHome,
    onGoUp,
    onClearSearch,
    onNewFolder,
    onRename,
    onRenameEntry,
    onDelete,
    onCopyPath,
    columnStorageKey = COLUMN_STORAGE_KEY,
    onDropPaths,
    showPath = false
  } = props

  const rowsRef = useRef<HTMLDivElement>(null)
  const gridScrollRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(600)
  const [gridRoot, setGridRoot] = useState<HTMLElement | null>(null)
  const [headerWidth, setHeaderWidth] = useState(0)
  const [columnWidths, setColumnWidths] = useState<ColumnWidths | null>(() =>
    loadColumnWidths(columnStorageKey)
  )

  const anchorIndex = useMemo(() => {
    if (!anchorPath) return -1
    return entries.findIndex((entry) => entry.path === anchorPath)
  }, [anchorPath, entries])

  useEffect(() => {
    setScrollTop(0)
    if (rowsRef.current) rowsRef.current.scrollTop = 0
    if (gridScrollRef.current) gridScrollRef.current.scrollTop = 0
  }, [listing?.path, query, sort.key, sort.direction, view])

  useEffect(() => {
    const element = rowsRef.current
    if (!element) return
    const update = (): void => setViewportHeight(element.clientHeight)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [view, error])

  useEffect(() => {
    if (view !== 'grid' || !gridScrollRef.current) {
      setGridRoot(null)
      return
    }
    setGridRoot(gridScrollRef.current)
  }, [view])

  useEffect(() => {
    if (view !== 'details') return
    const element = headerRef.current
    if (!element) return
    const update = (): void => {
      const style = window.getComputedStyle(element)
      const padding =
        (Number.parseFloat(style.paddingLeft) || 0) +
        (Number.parseFloat(style.paddingRight) || 0)
      setHeaderWidth(Math.max(0, element.clientWidth - padding))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [view])

  useEffect(() => {
    if (!columnWidths) return
    try {
      window.localStorage.setItem(columnStorageKey, JSON.stringify(columnWidths))
    } catch {
      // Column persistence is a convenience; ignore quota/privacy failures.
    }
  }, [columnWidths])

  const resolvedColumns = useMemo<ColumnWidths>(() => {
    if (columnWidths) return columnWidths
    const fixed =
      DEFAULT_COLUMN_WIDTHS.date +
      DEFAULT_COLUMN_WIDTHS.type +
      DEFAULT_COLUMN_WIDTHS.size +
      COLUMN_ACTION_WIDTH +
      COLUMN_GAP * 4
    return {
      name: Math.max(COLUMN_LIMITS.name.min, headerWidth - fixed),
      ...DEFAULT_COLUMN_WIDTHS
    }
  }, [columnWidths, headerWidth])

  useEffect(() => {
    if (columnWidths || headerWidth <= 0) return
    const fixed =
      DEFAULT_COLUMN_WIDTHS.date +
      DEFAULT_COLUMN_WIDTHS.type +
      DEFAULT_COLUMN_WIDTHS.size +
      COLUMN_ACTION_WIDTH +
      COLUMN_GAP * 4
    setColumnWidths({
      name: Math.max(COLUMN_LIMITS.name.min, headerWidth - fixed),
      ...DEFAULT_COLUMN_WIDTHS
    })
  }, [columnWidths, headerWidth])

  const beginColumnResize = (
    event: ReactPointerEvent<HTMLSpanElement>,
    key: ColumnKey
  ): void => {
    event.preventDefault()
    event.stopPropagation()
    const startX = event.clientX
    const startWidths = resolvedColumns
    const startWidth = startWidths[key]
    document.body.classList.add('resizing-columns')

    const move = (moveEvent: PointerEvent): void => {
      const delta = moveEvent.clientX - startX
      const nextWidth = clampColumnWidth(key, startWidth + delta)
      setColumnWidths({ ...startWidths, [key]: nextWidth })
    }
    const stop = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      document.body.classList.remove('resizing-columns')
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
  }

  const resetColumnWidths = (event: ReactMouseEvent<HTMLSpanElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    try {
      window.localStorage.removeItem(columnStorageKey)
    } catch {
      // Ignore storage failures.
    }
    setColumnWidths(null)
  }

  const columnStyle = {
    '--col-name': `${resolvedColumns.name}px`,
    '--col-date': `${resolvedColumns.date}px`,
    '--col-type': `${resolvedColumns.type}px`,
    '--col-size': `${resolvedColumns.size}px`
  } as CSSProperties

  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - 6)
  const endIndex = Math.min(
    entries.length,
    Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + 8
  )
  const visibleEntries = entries.slice(startIndex, endIndex)

  const reveal = (index: number): void => {
    if (view === 'grid') return
    const element = rowsRef.current
    if (!element) return
    const top = index * ROW_HEIGHT
    const bottom = top + ROW_HEIGHT
    if (top < element.scrollTop) {
      element.scrollTo({ top: Math.max(0, top - ROW_HEIGHT * 2) })
    } else if (bottom > element.scrollTop + element.clientHeight) {
      element.scrollTo({ top: bottom - element.clientHeight + ROW_HEIGHT * 2 })
    }
  }

  const move = (next: number, extend: boolean): void => {
    if (entries.length === 0) return
    const clamped = Math.max(0, Math.min(entries.length - 1, next))
    onKeyboardSelect(clamped, extend)
    reveal(clamped)
  }

  const gridColumns = (): number => {
    const element = gridRef.current
    if (!element) return 1
    const columns = getComputedStyle(element).gridTemplateColumns.split(' ').filter(Boolean).length
    return Math.max(1, columns)
  }

  const handleKeyDown = (event: ReactKeyboardEvent): void => {
    if (event.defaultPrevented) return
    if (
      event.target instanceof HTMLElement &&
      (event.target.matches('input, textarea, select') || event.target.isContentEditable)
    ) {
      return
    }
    const current = anchorIndex >= 0 ? anchorIndex : selection.size === 0 ? -1 : 0
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        move(current < 0 ? 0 : current + (view === 'grid' ? gridColumns() : 1), event.shiftKey)
        break
      case 'ArrowUp':
        event.preventDefault()
        move(current < 0 ? 0 : current - (view === 'grid' ? gridColumns() : 1), event.shiftKey)
        break
      case 'ArrowRight':
        if (view !== 'grid') return
        event.preventDefault()
        move(current + 1, event.shiftKey)
        break
      case 'ArrowLeft':
        if (view !== 'grid') return
        event.preventDefault()
        move(current - 1, event.shiftKey)
        break
      case 'Home':
        event.preventDefault()
        move(0, event.shiftKey)
        break
      case 'End':
        event.preventDefault()
        move(entries.length - 1, event.shiftKey)
        break
      case 'PageDown':
        event.preventDefault()
        move(current + Math.max(1, Math.floor(viewportHeight / ROW_HEIGHT)), event.shiftKey)
        break
      case 'PageUp':
        event.preventDefault()
        move(current - Math.max(1, Math.floor(viewportHeight / ROW_HEIGHT)), event.shiftKey)
        break
      case 'Enter':
        event.preventDefault()
        onOpenSelected()
        break
      case 'F2':
        event.preventDefault()
        onRename()
        break
      case 'Delete':
        event.preventDefault()
        onDelete()
        break
      case 'Backspace':
        event.preventDefault()
        onGoUp()
        break
      case 'a':
      case 'A':
        if (event.ctrlKey || event.metaKey) {
          event.preventDefault()
          onSelectAll()
        }
        break
      case 'Escape':
        onClearSelection()
        break
      case 'c':
      case 'C':
        if ((event.ctrlKey || event.metaKey) && event.shiftKey) {
          event.preventDefault()
          onCopyPath()
        }
        break
      default:
        break
    }
  }

  const renderState = (): ReactNode => {
    if (error) {
      return (
        <div className="content-state">
          <div className="state-icon error">
            <ShieldAlert size={30} strokeWidth={1.4} />
          </div>
          <h2>无法打开这个文件夹</h2>
          <p>{error}</p>
          {errorPath ? <code className="state-path">{errorPath}</code> : null}
          <div className="state-actions">
            <button className="btn" onClick={onGoHome}>
              返回主目录
            </button>
            {errorPath ? (
              <button className="btn" onClick={() => onOpenPath(errorPath)}>
                在资源管理器中打开
              </button>
            ) : null}
            <button className="btn primary" onClick={onRetry}>
              重试
            </button>
          </div>
        </div>
      )
    }
    if (loading && !listing) return <SkeletonRows />
    if (query && entries.length === 0) {
      return (
        <div className="content-state">
          <div className="state-icon">
            <Search size={26} strokeWidth={1.5} />
          </div>
          <h2>没有找到匹配的项目</h2>
          <p>这个文件夹里没有名称包含“{query}”的文件或文件夹。</p>
          <div className="state-actions">
            <button className="btn" onClick={onClearSearch}>
              清除搜索
            </button>
          </div>
        </div>
      )
    }
    if (entries.length === 0) {
      return (
        <div
          className="content-state"
          onContextMenu={(event) => onContextMenu(event, null)}
        >
          <div className="state-icon folder">
            <FolderX size={30} strokeWidth={1.35} />
          </div>
          <h2>这个文件夹是空的</h2>
          <p>把文件拖到这里，或先建一个文件夹开始整理。</p>
          <div className="state-actions">
            <button className="btn primary" onClick={onNewFolder}>
              <Plus size={14} strokeWidth={1.9} />
              新建文件夹
            </button>
          </div>
        </div>
      )
    }
    return null
  }

  const state = renderState()

  return (
    <section className={`explorer view-${view}`} aria-label="文件列表" style={columnStyle}>
      {loading ? <div className="load-line" aria-hidden="true" /> : null}
      {view === 'details' ? (
        <>
          <div className="list-head" role="row" ref={headerRef}
            onScroll={(event) => {
              if (rowsRef.current) rowsRef.current.scrollLeft = event.currentTarget.scrollLeft
            }}
          >
            <span className="column-open" aria-hidden="true" />
            <button
              className={`column-name ${sort.key === 'name' ? 'sorted' : ''}`}
              onClick={() => onSort('name')}
              aria-label="按名称排序"
            >
              名称
              {sort.key === 'name' ? (
                sort.direction === 'asc' ? (
                  <ChevronUp size={12} strokeWidth={2} />
                ) : (
                  <ChevronDown size={12} strokeWidth={2} />
                )
              ) : null}
              <span
                className="col-resizer"
                role="separator"
                aria-orientation="vertical"
                title="拖动调整列宽，双击恢复默认"
                onPointerDown={(event) => beginColumnResize(event, 'name')}
                onDoubleClick={resetColumnWidths}
                onClick={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                }}
              />
            </button>
            <button
              className={`column-date ${sort.key === 'mtime' ? 'sorted' : ''}`}
              onClick={() => onSort('mtime')}
              aria-label="按修改日期排序"
            >
              修改日期
              {sort.key === 'mtime' ? (
                sort.direction === 'asc' ? (
                  <ChevronUp size={12} strokeWidth={2} />
                ) : (
                  <ChevronDown size={12} strokeWidth={2} />
                )
              ) : null}
              <span
                className="col-resizer"
                role="separator"
                aria-orientation="vertical"
                title="拖动调整列宽，双击恢复默认"
                onPointerDown={(event) => beginColumnResize(event, 'date')}
                onDoubleClick={resetColumnWidths}
                onClick={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                }}
              />
            </button>
            <button
              className={`column-type ${sort.key === 'type' ? 'sorted' : ''}`}
              onClick={() => onSort('type')}
              aria-label="按类型排序"
            >
              类型
              {sort.key === 'type' ? (
                sort.direction === 'asc' ? (
                  <ChevronUp size={12} strokeWidth={2} />
                ) : (
                  <ChevronDown size={12} strokeWidth={2} />
                )
              ) : null}
              <span
                className="col-resizer"
                role="separator"
                aria-orientation="vertical"
                title="拖动调整列宽，双击恢复默认"
                onPointerDown={(event) => beginColumnResize(event, 'type')}
                onDoubleClick={resetColumnWidths}
                onClick={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                }}
              />
            </button>
            <button
              className={`column-size ${sort.key === 'size' ? 'sorted' : ''}`}
              onClick={() => onSort('size')}
              aria-label="按大小排序"
            >
              大小
              {sort.key === 'size' ? (
                sort.direction === 'asc' ? (
                  <ChevronUp size={12} strokeWidth={2} />
                ) : (
                  <ChevronDown size={12} strokeWidth={2} />
                )
              ) : null}
              <span
                className="col-resizer"
                role="separator"
                aria-orientation="vertical"
                title="拖动调整列宽，双击恢复默认"
                onPointerDown={(event) => beginColumnResize(event, 'size')}
                onDoubleClick={resetColumnWidths}
                onClick={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                }}
              />
            </button>
          </div>
          <div
            className="rows-scroll"
            ref={(node) => {
              rowsRef.current = node
              listRef.current = node
            }}
            role="listbox"
            aria-multiselectable="true"
            tabIndex={0}
            onDragOver={(event) => {
              if (!onDropPaths) return
              if (!Array.from(event.dataTransfer.types).includes('application/x-trove-paths')) return
              event.preventDefault()
              event.dataTransfer.dropEffect = event.ctrlKey ? 'copy' : 'move'
            }}
            onDrop={(event) => {
              if (!onDropPaths) return
              const raw = event.dataTransfer.getData('application/x-trove-paths')
              if (!raw) return
              event.preventDefault()
              let paths: string[] = []
              try {
                paths = JSON.parse(raw) as string[]
              } catch {
                return
              }
              const row = (event.target as HTMLElement).closest('.file-row') as HTMLElement | null
              const target = row?.dataset.path
              const destination = row?.dataset.directory === 'true' && target ? target : listing?.path
              if (destination) onDropPaths(destination, paths, event.ctrlKey)
            }}
            onScroll={(event) => {
              setScrollTop(event.currentTarget.scrollTop)
              if (headerRef.current) {
                headerRef.current.scrollLeft = event.currentTarget.scrollLeft
              }
            }}
            onKeyDown={handleKeyDown}
            onClick={() => {
              onClearSelection()
              listRef.current?.focus()
            }}
            onContextMenu={(event) => {
              if (event.target !== event.currentTarget) return
              event.preventDefault()
              onContextMenu(event, null)
            }}
          >
            {state ?? (
              <div
                className="rows-spacer"
                style={{ height: entries.length * ROW_HEIGHT + 8 }}
                onContextMenu={(event) => onContextMenu(event, null)}
              >
                {visibleEntries.map((entry, offset) => {
                  const index = startIndex + offset
                  return (
                    <div
                      key={entry.path}
                      className="row-slot"
                      style={{ transform: `translateY(${index * ROW_HEIGHT + 4}px)` }}
                    >
                      <DetailsRow
                        entry={entry}
                        index={index}
                        selected={selection.has(entry.path)}
                        anchor={entry.path === anchorPath}
                        sizeInfo={sizes[entry.path]}
                        onSelect={onSelect}
                        onOpen={onOpen}
                        onContextMenu={onContextMenu}
                        onRequestSize={onRequestSize}
                        onOpenWith={onOpenWith}
                        onOpenWithMenu={onOpenWithMenu}
                        onEntryDragStart={onEntryDragStart}
                        onRenameEntry={onRenameEntry}
                        openWithLabel={openWithLabel}
                        OpenWithIcon={OpenWithIcon}
                        showPath={showPath}
                      />
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </>
      ) : (
        <div
          className="grid-scroll"
          ref={gridScrollRef}
          role="listbox"
          aria-multiselectable="true"
          tabIndex={0}
          onKeyDown={handleKeyDown}
          onClick={() => {
            onClearSelection()
            gridScrollRef.current?.focus()
          }}
        >
          {state ?? (
            <div
              className="grid"
              ref={gridRef}
              onContextMenu={(event) => onContextMenu(event, null)}
            >
              {entries.map((entry, index) => (
                <GridTile
                  key={entry.path}
                  entry={entry}
                  index={index}
                  selected={selection.has(entry.path)}
                  sizeInfo={sizes[entry.path]}
                  onSelect={onSelect}
                  onOpen={onOpen}
                  onContextMenu={onContextMenu}
                  onRequestSize={onRequestSize}
                  onOpenWith={onOpenWith}
                  onOpenWithMenu={onOpenWithMenu}
                  onEntryDragStart={onEntryDragStart}
                  openWithLabel={openWithLabel}
                  OpenWithIcon={OpenWithIcon}
                  scrollRoot={gridRoot}
                />
              ))}
            </div>
          )}
        </div>
      )}
      <div className="explorer-footnote" aria-hidden="true">
        {totalEntries !== entries.length
          ? `显示 ${entries.length} / ${totalEntries} 个项目`
          : ''}
      </div>
    </section>
  )
}
