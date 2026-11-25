import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useState } from 'react'
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent
} from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ClipboardPaste,
  Copy,
  FilePlus2,
  FolderOpen,
  Pencil,
  RefreshCw,
  Scissors,
  Trash2
} from 'lucide-react'
import type {
  DirListing,
  FolderOpener,
  FolderSizeInfo,
  FsEntry,
  SortState,
  ViewMode
} from '../../../shared/types'
import { sortEntries } from '../lib/format'
import { filterEntries } from '../lib/search'
import { ContextMenu, type MenuEntry } from './ContextMenu'
import { Explorer } from './Explorer'
import { Modal } from './Modal'

interface SecondaryPaneProps {
  initialPath: string
  view: ViewMode
  showHidden: boolean
  opener: FolderOpener
  openers?: FolderOpener[]
  query: string
  active: boolean
  onQueryChange: (query: string) => void
  onActivate: () => void
  onViewChange: (view: ViewMode) => void

  onClose: () => void
  onDropPaths?: (destination: string, paths: string[], copy: boolean) => void
  style?: CSSProperties
}

export interface SecondaryPaneHandle {
  refresh: () => void
  focus: () => void
}

interface MenuState {
  x: number
  y: number
  entry: FsEntry | null
}

export const SecondaryPane = forwardRef<SecondaryPaneHandle, SecondaryPaneProps>(
  function SecondaryPane(
    {
      initialPath,
      view,
      showHidden,
      opener,
      openers = [],
      query,
      active,
      onQueryChange,
      onActivate,
      onDropPaths,
      style
    }: SecondaryPaneProps,
    ref
  ) {
  const [history, setHistory] = useState<string[]>([initialPath])
  const [index, setIndex] = useState(0)
  const path = history[index]
  const [listing, setListing] = useState<DirListing | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selection, setSelection] = useState<Set<string>>(new Set())
  const [anchorPath, setAnchorPath] = useState<string | null>(null)
  const [sort, setSort] = useState<SortState>({ key: 'name', direction: 'asc' })
  const [sizes, setSizes] = useState<Record<string, FolderSizeInfo>>({})
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [clipboard, setClipboard] = useState<{
    mode: 'copy' | 'cut'
    paths: string[]
  } | null>(null)
  const [preferredOpener, setPreferredOpener] = useState(opener)
  const [openWithMenu, setOpenWithMenu] = useState<MenuState | null>(null)
  const [prompt, setPrompt] = useState<{
    kind: 'folder' | 'file' | 'rename'
    value: string
    entry?: FsEntry
  } | null>(null)
  const [editingPath, setEditingPath] = useState(false)
  const [pathValue, setPathValue] = useState(path)

  useEffect(() => {
    setPreferredOpener(opener)
  }, [opener])

  useEffect(() => {
    return window.trove.onFolderSize((info) => {
      setSizes((previous) => ({ ...previous, [info.path]: info }))
    })
  }, [])

  const load = useCallback(async (target: string): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      const next = await window.trove.listDirectory(target)
      setListing(next)
      setSelection(new Set())
      setAnchorPath(null)
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useImperativeHandle(
    ref,
    () => ({
      refresh: () => void load(path),
      focus: () => {
        document.querySelector<HTMLElement>('.secondary-pane .rows-scroll')?.focus()
      }
    }),
    [load, path]
  )

  const requestSize = useCallback((target: string): void => {
    setSizes((previous) =>
      previous[target]
        ? previous
        : {
            ...previous,
            [target]: { path: target, status: 'pending', bytes: 0, files: 0, folders: 0 }
          }
    )
    void window.trove
      .requestFolderSize(target)
      .then((result) => {
        if (result.info) {
          const info = result.info
          setSizes((previous) => ({ ...previous, [info.path]: info }))
        }
      })
      .catch(() => {
        setSizes((previous) => ({
          ...previous,
          [target]: { path: target, status: 'error', bytes: 0, files: 0, folders: 0 }
        }))
      })
  }, [])

  useEffect(() => {
    void load(path)
  }, [path, load])

  useEffect(() => {
    for (const entry of listing?.entries ?? []) {
      if (entry.isDirectory) requestSize(entry.path)
    }
  }, [listing, requestSize])

  const navigate = (target: string): void => {
    setHistory((previous) => {
      const next = previous.slice(0, index + 1)
      next.push(target)
      return next
    })
    setIndex((previous) => previous + 1)
  }
  const goHistory = (next: number): void => {
    if (next >= 0 && next < history.length) setIndex(next)
  }
  const goUp = (): void => {
    if (listing?.parent) navigate(listing.parent)
  }

  const entries = useMemo(() => {
    const visible = (listing?.entries ?? []).filter(
      (entry) => showHidden || (!entry.isHidden && !entry.isSystem)
    )
    const filtered = query.trim()
      ? filterEntries(visible, query)
      : sortEntries(visible, sort, sizes)
    return filtered
  }, [listing, query, showHidden, sort, sizes])

  const selectedEntries = useMemo(
    () => entries.filter((entry) => selection.has(entry.path)),
    [entries, selection]
  )

  const selectEntry = useCallback(
    (entry: FsEntry, entryIndex: number, options: { toggle: boolean; range: boolean }): void => {
      if (options.range && anchorPath) {
        const anchorIndex = entries.findIndex((item) => item.path === anchorPath)
        if (anchorIndex >= 0) {
          const start = Math.min(anchorIndex, entryIndex)
          const end = Math.max(anchorIndex, entryIndex)
          setSelection(new Set(entries.slice(start, end + 1).map((item) => item.path)))
          return
        }
      }
      if (options.toggle) {
        setSelection((previous) => {
          const next = new Set(previous)
          if (next.has(entry.path)) next.delete(entry.path)
          else next.add(entry.path)
          return next
        })
        setAnchorPath(entry.path)
        return
      }
      setSelection(new Set([entry.path]))
      setAnchorPath(entry.path)
    },
    [anchorPath, entries]
  )

  const keyboardSelect = (entryIndex: number, extend: boolean): void => {
    const entry = entries[entryIndex]
    if (!entry) return
    if (extend && anchorPath) {
      const anchorIndex = entries.findIndex((item) => item.path === anchorPath)
      if (anchorIndex >= 0) {
        const start = Math.min(anchorIndex, entryIndex)
        const end = Math.max(anchorIndex, entryIndex)
        setSelection(new Set(entries.slice(start, end + 1).map((item) => item.path)))
        return
      }
    }
    setSelection(new Set([entry.path]))
    setAnchorPath(entry.path)
  }

  const openEntry = (entry: FsEntry): void => {
    if (entry.isDirectory) navigate(entry.path)
    else void window.trove.openPath(entry.path)
  }

  const copyPath = (): void => {
    const text = (selectedEntries.length ? selectedEntries : entries.slice(0, 1))
      .map((entry) => entry.path)
      .join('\r\n')
    if (text) void window.trove.copyText(text)
  }

  const copySelection = (mode: 'copy' | 'cut'): void => {
    if (selectedEntries.length === 0) return
    const paths = selectedEntries.map((entry) => entry.path)
    setClipboard({ mode, paths })
    void window.trove.setFileClipboard(paths, mode)
  }

  const pasteInto = (): void => {
    void window.trove.getFileClipboard().then((fromSystem) => {
      const source = fromSystem.paths.length > 0 ? fromSystem : clipboard
      if (!source || source.paths.length === 0) return
      const operation =
        source.mode === 'cut'
          ? window.trove.moveEntries(source.paths, path, undefined, `secondary-${Date.now()}`)
          : window.trove.copyEntries(source.paths, path, undefined, `secondary-${Date.now()}`)
      void operation.then((result) => {
        if (result.ok) void load(path)
      })
    })
  }

  const makeFile = async (): Promise<void> => {
    setPrompt({ kind: 'file', value: '新建文本文档.txt' })
  }

  const removeSelected = async (): Promise<void> => {
    const targets = selectedEntries.length ? selectedEntries : []
    if (targets.length === 0) return
    if (!window.confirm(`将 ${targets.length} 个项目移到回收站？`)) return
    await window.trove.trashPaths(targets.map((entry) => entry.path))
    await load(path)
  }

  const renameSelected = async (): Promise<void> => {
    const target = selectedEntries[0]
    if (!target) return
    setPrompt({ kind: 'rename', value: target.name, entry: target })
  }

  const makeFolder = async (): Promise<void> => {
    setPrompt({ kind: 'folder', value: '新建文件夹' })
  }

  const submitPrompt = async (): Promise<void> => {
    if (!prompt) return
    const value = prompt.value.trim()
    if (!value) return
    if (prompt.kind === 'rename' && prompt.entry) {
      await window.trove.renameEntry({ path: prompt.entry.path, newName: value })
    } else if (prompt.kind === 'folder') {
      await window.trove.makeFolder({ parent: path, name: value })
    } else {
      await window.trove.createFile({ parent: path, name: value })
    }
    setPrompt(null)
    await load(path)
  }

  const menuTargets = selectedEntries.length
    ? selectedEntries
    : menu?.entry
      ? [menu.entry]
      : []
  const menuSingle = menuTargets.length === 1 ? menuTargets[0] : null
  const contextItems: MenuEntry[] = menu
    ? [
        {
          id: 'secondary-open',
          label: menu.entry?.isDirectory ? '打开文件夹' : '打开',
          icon: FolderOpen,
          onSelect: () => menu.entry && openEntry(menu.entry)
        },
        ...(menuSingle?.isDirectory
          ? [
              {
                id: 'secondary-open-with-default',
                label: `用 ${preferredOpener.label} 打开`,
                icon: FolderOpen,
                onSelect: () =>
                  void window.trove.openFolderWith(menuSingle.path, preferredOpener.id)
              }
            ]
          : []),
        { id: 'secondary-sep-1', separator: true },
        {
          id: 'secondary-copy',
          label: '复制',
          icon: Copy,
          shortcut: 'Ctrl C',
          onSelect: () => copySelection('copy')
        },
        {
          id: 'secondary-cut',
          label: '剪切',
          icon: Scissors,
          shortcut: 'Ctrl X',
          onSelect: () => copySelection('cut')
        },
        {
          id: 'secondary-paste',
          label: '粘贴',
          icon: ClipboardPaste,
          shortcut: 'Ctrl V',
          disabled: !clipboard,
          onSelect: pasteInto
        },
        {
          id: 'secondary-copy-path',
          label: '复制路径',
          icon: Copy,
          onSelect: copyPath
        },
        { id: 'secondary-sep-2', separator: true },
        {
          id: 'secondary-rename',
          label: '重命名',
          icon: Pencil,
          shortcut: 'F2',
          disabled: !menuSingle,
          onSelect: () => void renameSelected()
        },
        {
          id: 'secondary-delete',
          label: '移至回收站',
          icon: Trash2,
          shortcut: 'Delete',
          danger: true,
          onSelect: () => void removeSelected()
        },
        { id: 'secondary-sep-3', separator: true },
        {
          id: 'secondary-new-folder',
          label: '新建文件夹',
          icon: FolderOpen,
          onSelect: () => void makeFolder()
        },
        {
          id: 'secondary-new-file',
          label: '新建文件',
          icon: FilePlus2,
          onSelect: () => void makeFile()
        },
        {
          id: 'secondary-refresh',
          label: '刷新',
          icon: RefreshCw,
          shortcut: 'F5',
          onSelect: () => void load(path)
        }
      ]
    : []

  const openWithItems: MenuEntry[] = openWithMenu
    ? openers.map((item) => ({
        id: `secondary-opener-${item.id}`,
        label: `用 ${item.label} 打开`,
        icon: FolderOpen,
        onSelect: () => {
          setPreferredOpener(item)
          if (openWithMenu.entry) {
            void window.trove.openFolderWith(openWithMenu.entry.path, item.id)
          }
          setOpenWithMenu(null)
        }
      }))
    : []

  const handlePaneKeyDown = (event: ReactKeyboardEvent<HTMLElement>): void => {
    const target = event.target
    if (
      target instanceof HTMLElement &&
      (target.matches('input, textarea, select') || target.isContentEditable)
    ) {
      return
    }
    const mod = event.ctrlKey || event.metaKey
    const key = event.key.toLowerCase()
    if (mod && key === 'c') {
      event.preventDefault()
      copySelection('copy')
    } else if (mod && key === 'x') {
      event.preventDefault()
      copySelection('cut')
    } else if (mod && key === 'v') {
      event.preventDefault()
      pasteInto()
    } else if (event.key === 'F5') {
      event.preventDefault()
      void load(path)
    }
  }

  return (
    <section
      className={`split-pane secondary-pane ${active ? 'is-active' : ''}`}
      aria-label="第二窗格"
      style={style}
      onPointerDown={onActivate}
      onKeyDown={handlePaneKeyDown}
    >
      <div className="secondary-toolbar">
        <div className="secondary-row secondary-row-main">
        <button
          className="icon-action"
          onClick={() => goHistory(index - 1)}
          disabled={index === 0}
          aria-label="后退"
          data-tip="后退"
        >
          <ArrowLeft size={15} strokeWidth={1.7} />
        </button>
        <button
          className="icon-action"
          onClick={() => goHistory(index + 1)}
          disabled={index >= history.length - 1}
          aria-label="前进"
          data-tip="前进"
        >
          <ArrowRight size={15} strokeWidth={1.7} />
        </button>
        <button
          className="icon-action"
          onClick={goUp}
          disabled={!listing?.parent}
          aria-label="上一级"
          data-tip="上一级"
        >
          <ArrowUp size={15} strokeWidth={1.7} />
        </button>
        {editingPath ? (
          <input
            className="secondary-path-input"
            autoFocus
            value={pathValue}
            onChange={(event) => setPathValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void window.trove
                  .resolvePath(pathValue)
                  .then((target) => navigate(target))
                  .catch(() => undefined)
                setEditingPath(false)
              } else if (event.key === 'Escape') {
                setEditingPath(false)
              }
            }}
            aria-label="第二窗格路径"
          />
        ) : (
          <div className="secondary-path" title={path}>
            {path}
          </div>
        )}
        <button
          className="icon-action"
          onClick={() => {
            setPathValue(path)
            setEditingPath(true)
          }}
          aria-label="编辑路径"
          data-tip="编辑路径"
        >
          <Pencil size={14} strokeWidth={1.7} />
        </button>
        </div>
      </div>

      <div className="secondary-body">
        <Explorer
          listing={listing}
          entries={entries}
          totalEntries={listing?.entries.length ?? 0}
          loading={loading}
          error={error}
          errorPath={path}
          query={query}
          view={view}
          selection={selection}
          anchorPath={anchorPath}
          sort={sort}
          sizes={sizes}
          onSelect={selectEntry}
          onKeyboardSelect={keyboardSelect}
          onSelectAll={() => setSelection(new Set(entries.map((entry) => entry.path)))}
          onClearSelection={() => {
            setSelection(new Set())
            setAnchorPath(null)
          }}
          onOpen={openEntry}
          onOpenSelected={() => selectedEntries[0] && openEntry(selectedEntries[0])}
          onOpenWith={(entry) =>
            void window.trove.openFolderWith(entry.path, preferredOpener.id)
          }
          onOpenWithMenu={(entry, event) =>
            setOpenWithMenu({ x: event.clientX, y: event.clientY, entry })
          }
          onEntryDragStart={(entry, event) => {
            event.dataTransfer.effectAllowed = 'copyMove'
            event.dataTransfer.setData('application/x-trove-paths', JSON.stringify([entry.path]))
          }}
          openWithLabel={preferredOpener.label}
          OpenWithIcon={FolderOpen}
          onContextMenu={(event: ReactMouseEvent, entry) => {
            if (entry) selectEntry(entry, entries.indexOf(entry), { toggle: false, range: false })
            setMenu({ x: event.clientX, y: event.clientY, entry })
          }}
          onRequestSize={requestSize}
          onSort={(key) =>
            setSort((previous) =>
              previous.key === key
                ? { key, direction: previous.direction === 'asc' ? 'desc' : 'asc' }
                : { key, direction: 'asc' }
            )
          }
          onRetry={() => void load(path)}
          onOpenPath={(target) => void window.trove.openPath(target)}
          onGoHome={() => navigate(initialPath)}
          onGoUp={goUp}
          onClearSearch={() => {
            onQueryChange('')
          }}
          onNewFolder={() => void makeFolder()}
          onRename={() => void renameSelected()}
          onDelete={() => void removeSelected()}
          onCopyPath={copyPath}
          columnStorageKey="trove.columnWidths.secondary.v1"
          onDropPaths={onDropPaths}
        />
      </div>

      <div className="secondary-foot">
        <span>{entries.length} 个项目</span>
        {selectedEntries.length > 0 ? (
          <span>已选择 {selectedEntries.length} 项</span>
        ) : (
          <span>{loading ? '读取中…' : ''}</span>
        )}
      </div>

      {menu ? (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={contextItems}
          onClose={() => setMenu(null)}
        />
      ) : null}

      {openWithMenu ? (
        <ContextMenu
          x={openWithMenu.x}
          y={openWithMenu.y}
          items={openWithItems}
          onClose={() => setOpenWithMenu(null)}
        />
      ) : null}

      {prompt ? (
        <Modal
          title={
            prompt.kind === 'rename'
              ? '重命名'
              : prompt.kind === 'folder'
                ? '新建文件夹'
                : '新建文件'
          }
          width={390}
          onClose={() => setPrompt(null)}
          footer={
            <>
              <button className="btn" onClick={() => setPrompt(null)}>
                取消
              </button>
              <button className="btn primary" onClick={() => void submitPrompt()}>
                确定
              </button>
            </>
          }
        >
          <input
            className="address-input"
            data-autofocus
            value={prompt.value}
            onChange={(event) =>
              setPrompt((previous) =>
                previous ? { ...previous, value: event.target.value } : previous
              )
            }
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void submitPrompt()
              }
            }}
            aria-label="名称"
          />
        </Modal>
      ) : null}
    </section>
  )
})
