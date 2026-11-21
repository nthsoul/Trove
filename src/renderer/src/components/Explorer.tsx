import { useEffect, useMemo, useRef, useState } from 'react'
import type {
  DragEvent as ReactDragEvent,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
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
  onFolderDragStart: (entry: FsEntry, event: ReactDragEvent<HTMLElement>) => void
  openWithLabel: string
  OpenWithIcon: LucideIcon
  onContextMenu: (event: ReactMouseEvent, entry: FsEntry | null) => void
  onRequestSize: (path: string) => void
  onSort: (key: SortState['key']) => void
  onRetry: () => void
  onGoHome: () => void
  onGoUp: () => void
  onClearSearch: () => void
  onNewFolder: () => void
  onRename: () => void
  onDelete: () => void
  onCopyPath: () => void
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
  onFolderDragStart: ExplorerProps['onFolderDragStart']
  openWithLabel: string
  OpenWithIcon: LucideIcon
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
  onFolderDragStart,
  openWithLabel,
  OpenWithIcon
}: RowProps) {
  useEffect(() => {
    if (entry.isDirectory) onRequestSize(entry.path)
  }, [entry.isDirectory, entry.path, onRequestSize])

  const size = sizeOf(entry, sizeInfo ? { [entry.path]: sizeInfo } : {})
  const pending = sizeInfo?.status === 'pending'
  const failed = sizeInfo?.status === 'error'

  return (
    <div
      className={`file-row ${selected ? 'selected' : ''} ${anchor ? 'anchor' : ''} ${
        entry.isHidden || entry.isSystem ? 'is-hidden-entry' : ''
      }`}
      role="option"
      aria-selected={selected}
      title={entry.path}
      draggable={entry.isDirectory}
      onDragStart={(event) => onFolderDragStart(entry, event)}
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
      <div className="cell-name">
        <span className="row-glyph">
          <FileIcon entry={entry} />
        </span>
        <span className="row-name">{entry.name}</span>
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
  onFolderDragStart: ExplorerProps['onFolderDragStart']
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
  onFolderDragStart,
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
      draggable={entry.isDirectory}
      onDragStart={(event) => onFolderDragStart(entry, event)}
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
    onFolderDragStart,
    openWithLabel,
    OpenWithIcon,
    onContextMenu,
    onRequestSize,
    onSort,
    onRetry,
    onGoHome,
    onGoUp,
    onClearSearch,
    onNewFolder,
    onRename,
    onDelete,
    onCopyPath
  } = props

  const rowsRef = useRef<HTMLDivElement>(null)
  const gridScrollRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(600)
  const [gridRoot, setGridRoot] = useState<HTMLElement | null>(null)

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
        <div className="content-state">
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
    <section className={`explorer view-${view}`} aria-label="文件列表">
      {loading ? <div className="load-line" aria-hidden="true" /> : null}
      {view === 'details' ? (
        <>
          <div className="list-head" role="row">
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
            </button>
            <span className="column-open" aria-hidden="true" />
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
            onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
            onKeyDown={handleKeyDown}
            onClick={() => {
              onClearSelection()
              listRef.current?.focus()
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
                        onFolderDragStart={onFolderDragStart}
                        openWithLabel={openWithLabel}
                        OpenWithIcon={OpenWithIcon}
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
                  onFolderDragStart={onFolderDragStart}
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
