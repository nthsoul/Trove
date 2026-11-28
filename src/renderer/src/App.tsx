import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  DragEvent as ReactDragEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent
} from 'react'
import {
  ClipboardPaste,
  Code2,
  Command,
  Copy,
  ExternalLink,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  Info,
  MoreHorizontal,
  PanelRight,
  Pencil,
  Pin,
  PinOff,
  RefreshCw,
  Scissors,
  SquarePlus,
  SquareTerminal,
  Terminal,
  Trash2,
  TriangleAlert,
  Undo2
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type {
  AppSettings,
  ConflictPolicy,
  DirListing,
  DriveInfo,
  FileConflict,
  FileOperationProgress,
  FileUndo,
  FolderOpener,
  FsEntry,
  FolderSizeInfo,
  IndexStatus,
  QuickAccessItem,
  WindowStateInfo
} from '../../shared/types'
import { CommandBar } from './components/CommandBar'
import { ConflictDialog } from './components/ConflictDialog'
import { ContextMenu, type MenuEntry } from './components/ContextMenu'
import { DetailsPane } from './components/DetailsPane'
import { Explorer } from './components/Explorer'
import { DeleteDialog, NewFolderDialog, RenameDialog } from './components/FileDialogs'
import { NewFileDialog } from './components/NewFileDialog'
import { OperationPanel } from './components/OperationPanel'
import { SettingsPanel } from './components/SettingsPanel'
import { SecondaryPane, type SecondaryPaneHandle } from './components/SecondaryPane'
import { Sidebar } from './components/Sidebar'
import { StatusBar } from './components/StatusBar'
import { TabBar } from './components/TabBar'
import { TerminalPanel } from './components/TerminalPanel'
import { TitleBar } from './components/TitleBar'
import { Toast, type ToastMessage } from './components/Toast'
import { UpdateNotice } from './components/UpdateNotice'
import { UsagePanel } from './components/UsagePanel'
import {
  basenamePath,
  cleanError,
  dirnamePath,
  knownTotal,
  nextSort,
  samePath,
  selectedTotals,
  sortEntries
} from './lib/format'
import { filterEntries, parseSearch } from './lib/search'

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  view: 'details',
  detailsPane: true,
  showHidden: false,
  autoLaunch: true,
  diskThresholds: {},
  hiddenDrives: [],
  sort: { key: 'name', direction: 'asc' },
  pinnedFolders: [],
  recentFolders: [],
  lastPath: null,
  windowBounds: null
}

interface ExplorerTab {
  id: string
  title: string
  path: string
  listing: DirListing | null
  pendingPath: string | null
  error: string | null
  errorPath: string | null
  loading: boolean
  history: string[]
  historyIndex: number
  selection: Set<string>
  anchorPath: string | null
  query: string
}

interface LoadOptions {
  historyMode?: 'init' | 'push' | 'replace' | 'none'
  historyIndex?: number
  selectPaths?: string[]
  keepQuery?: boolean
}

type TabPatch = Partial<ExplorerTab> | ((tab: ExplorerTab) => Partial<ExplorerTab>)

type DialogState =
  | { kind: 'rename'; entry: FsEntry; tabId: string }
  | { kind: 'mkdir'; tabId: string }
  | { kind: 'newfile'; tabId: string }
  | { kind: 'delete'; entries: FsEntry[]; tabId: string; permanent?: boolean }

interface ContextState {
  x: number
  y: number
  entry: FsEntry | null
}

const EMPTY_SELECTION = new Set<string>()
const LIGHT_BG = '#f7f6f2'
const DARK_BG = '#191b17'
const FALLBACK_OPENER: FolderOpener = {
  id: 'explorer',
  label: '资源管理器',
  kind: 'folder'
}

function openerIcon(kind: FolderOpener['kind']): LucideIcon {
  switch (kind) {
    case 'code':
      return Code2
    case 'terminal':
      return SquareTerminal
    case 'powershell':
      return Terminal
    case 'cmd':
      return Command
    default:
      return FolderOpen
  }
}

let tabCounter = 0

function createTab(path = ''): ExplorerTab {
  return {
    id: `tab-${Date.now().toString(36)}-${(tabCounter += 1)}`,
    title: path ? basenamePath(path) || path : '新标签页',
    path,
    listing: null,
    pendingPath: path || null,
    error: null,
    errorPath: null,
    loading: Boolean(path),
    history: path ? [path] : [],
    historyIndex: path ? 0 : -1,
    selection: new Set(),
    anchorPath: null,
    query: ''
  }
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [quickAccess, setQuickAccess] = useState<QuickAccessItem[]>([])
  const [drives, setDrives] = useState<DriveInfo[]>([])
  const visibleDrives = useMemo(
    () =>
      drives.filter(
        (drive) =>
          !settings.hiddenDrives.some(
            (letter) => letter.toUpperCase() === drive.letter.toUpperCase()
          )
      ),
    [drives, settings.hiddenDrives]
  )
  const [indexStatus, setIndexStatus] = useState<IndexStatus>({
    scanning: true,
    scanned: 0,
    indexed: 0,
    roots: 0
  })
  const [folderOpeners, setFolderOpeners] = useState<FolderOpener[]>([])
  const [pinnedKinds, setPinnedKinds] = useState<Record<string, boolean>>({})
  const [version, setVersion] = useState('1.0.0')
  const [tabs, setTabs] = useState<ExplorerTab[]>(() => [createTab()])
  const [activeTabId, setActiveTabId] = useState<string>(() => tabs[0].id)
  const [sizes, setSizes] = useState<Record<string, FolderSizeInfo>>({})
  const [windowState, setWindowState] = useState<WindowStateInfo>({
    isPinned: false,
    isMaximized: false,
    isFullScreen: false
  })
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches
  )
  const [contextMenu, setContextMenu] = useState<ContextState | null>(null)
  const [openWithMenu, setOpenWithMenu] = useState<ContextState | null>(null)
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [splitOpen, setSplitOpen] = useState(false)
  const [splitPath, setSplitPath] = useState('')
  const [splitRatio, setSplitRatio] = useState(0.5)
  const [terminalTabs, setTerminalTabs] = useState<Set<string>>(() => new Set())
  const [pinnedTabIds, setPinnedTabIds] = useState<Set<string>>(() => new Set())
  const terminalOpen = terminalTabs.has(activeTabId)
  const [usageOpen, setUsageOpen] = useState(false)
  const [recursiveResults, setRecursiveResults] = useState<FsEntry[] | null>(null)
  const [recursiveResultTab, setRecursiveResultTab] = useState<string | null>(null)
  const [recursiveSearching, setRecursiveSearching] = useState(false)
  const [searchRefresh, setSearchRefresh] = useState(0)
  const [searchScope, setSearchScope] = useState<'current' | 'global'>('current')
  const [activePane, setActivePane] = useState<'primary' | 'secondary'>('primary')
  const [secondaryQuery, setSecondaryQuery] = useState('')
  const [secondaryState, setSecondaryState] = useState({
    path: '',
    canGoBack: false,
    canGoForward: false,
    canGoUp: false
  })
  const secondaryPaneRef = useRef<SecondaryPaneHandle>(null)
  useEffect(() => {
    if (!splitOpen) {
      setActivePane('primary')
      setSecondaryQuery('')
      setSecondaryState({
        path: '',
        canGoBack: false,
        canGoForward: false,
        canGoUp: false
      })
    }
  }, [splitOpen])
  const [clipboardState, setClipboardState] = useState<{
    mode: 'copy' | 'cut'
    paths: string[]
  } | null>(null)
  const [undoStack, setUndoStack] = useState<FileUndo[]>([])
  const [operationProgress, setOperationProgress] = useState<FileOperationProgress | null>(null)
  const [conflictState, setConflictState] = useState<{
    kind: 'copy' | 'move'
    paths: string[]
    destination: string
    conflicts: FileConflict[]
  } | null>(null)
  const operationIdRef = useRef<string | null>(null)
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const [addressToken, setAddressToken] = useState(0)
  const workspaceRef = useRef<HTMLDivElement>(null)
  const diskWarnedRef = useRef<Set<string>>(new Set())
  const openNewTabRef = useRef<((target?: string) => void) | null>(null)

  const activeTabIdRef = useRef(activeTabId)
  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? tabs[0]
  activeTabIdRef.current = activeTab.id
  const firstTabIdRef = useRef(tabs[0].id)
  const sequenceRef = useRef<Map<string, number>>(new Map())
  const requestedSizes = useRef<Set<string>>(new Set())
  const recentRef = useRef<string[]>([])
  const searchRef = useRef<HTMLInputElement>(null)
  const toastCounter = useRef(0)

  const showToast = useCallback((message: string, tone: 'default' | 'error' = 'default') => {
    toastCounter.current += 1
    setToast({ id: toastCounter.current, message, tone })
  }, [])

  const dismissToast = useCallback(() => setToast(null), [])

  const patchTab = useCallback((tabId: string, patch: TabPatch): void => {
    setTabs((previous) =>
      previous.map((tab) => {
        if (tab.id !== tabId) return tab
        return { ...tab, ...(typeof patch === 'function' ? patch(tab) : patch) }
      })
    )
  }, [])

  const loadPath = useCallback(
    async (tabId: string, target: string, options: LoadOptions = {}): Promise<void> => {
      if (!tabId || !target) return
      const sequence = (sequenceRef.current.get(tabId) ?? 0) + 1
      sequenceRef.current.set(tabId, sequence)
      patchTab(tabId, {
        pendingPath: target,
        loading: true,
        error: null,
        errorPath: null,
        title: basenamePath(target) || '新标签页'
      })

      try {
        const result = await window.trove.listDirectory(target)
        if (sequenceRef.current.get(tabId) !== sequence) return

        let selected = new Set<string>()
        if (options.selectPaths && options.selectPaths.length > 0) {
          const wanted = new Set(options.selectPaths.map((path) => path.toLowerCase()))
          selected = new Set(
            result.entries
              .filter((entry) => wanted.has(entry.path.toLowerCase()))
              .map((entry) => entry.path)
          )
        }
        const anchor = [...selected][0] ?? null
        const mode = options.historyMode ?? 'push'

        setTabs((previous) =>
          previous.map((tab) => {
            if (tab.id !== tabId) return tab
            let nextHistory = tab.history
            let nextIndex = tab.historyIndex
            if (mode === 'init') {
              nextHistory = [result.path]
              nextIndex = 0
            } else if (mode === 'push') {
              const trimmed = nextHistory.slice(0, nextIndex + 1)
              if (trimmed[trimmed.length - 1] !== result.path) trimmed.push(result.path)
              nextHistory = trimmed
              nextIndex = trimmed.length - 1
            } else if (mode === 'replace') {
              const copy = [...nextHistory]
              if (nextIndex < 0) {
                copy.push(result.path)
                nextIndex = copy.length - 1
              } else {
                copy[nextIndex] = result.path
              }
              nextHistory = copy
            } else if (typeof options.historyIndex === 'number') {
              nextIndex = options.historyIndex
            }

            return {
              ...tab,
              listing: result,
              path: result.path,
              pendingPath: null,
              error: null,
              errorPath: null,
              loading: false,
              selection: selected,
              anchorPath: anchor,
              query: options.keepQuery ? tab.query : '',
              history: nextHistory,
              historyIndex: nextIndex,
              title: result.name || result.path
            }
          })
        )

        const recent = [
          result.path,
          ...recentRef.current.filter((path) => !samePath(path, result.path))
        ].slice(0, 10)
        recentRef.current = recent
        void window.trove.updateSettings({ lastPath: result.path, recentFolders: recent })
      } catch (loadError) {
        if (sequenceRef.current.get(tabId) !== sequence) return
        setTabs((previous) =>
          previous.map((tab) => {
            if (tab.id !== tabId) return tab
            return {
              ...tab,
              listing: null,
              path: target,
              pendingPath: null,
              loading: false,
              error: cleanError(loadError),
              errorPath: target,
              selection: new Set(),
              anchorPath: null,
              title: basenamePath(target) || target
            }
          })
        )
      }
    },
    [patchTab]
  )

  useEffect(() => {
    let alive = true
    void window.trove
      .bootstrap()
      .then((boot) => {
        if (!alive) return
        setSettings(boot.settings)
        recentRef.current = boot.settings.recentFolders
        setQuickAccess(boot.quickAccess)
        setDrives(boot.drives)
        setFolderOpeners(boot.folderOpeners)
        setVersion(boot.version)
        setWindowState(boot.window)
        setTabs((previous) =>
          previous.map((tab) =>
            tab.id === firstTabIdRef.current
              ? {
                  ...tab,
                  path: boot.startPath,
                  pendingPath: boot.startPath,
                  loading: true,
                  title: basenamePath(boot.startPath) || boot.startPath
                }
              : tab
          )
        )
        void loadPath(firstTabIdRef.current, boot.startPath, { historyMode: 'init' })
      })
      .catch((bootError) => {
        if (!alive) return
        setTabs((previous) =>
          previous.map((tab) =>
            tab.id === firstTabIdRef.current
              ? {
                  ...tab,
                  loading: false,
                  error: cleanError(bootError),
                  errorPath: ''
                }
              : tab
          )
        )
      })
    return () => {
      alive = false
    }
  }, [loadPath])

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (): void => setSystemDark(media.matches)
    media.addEventListener('change', onChange)
    const offSystem = window.trove.onSystemTheme(setSystemDark)
    return () => {
      media.removeEventListener('change', onChange)
      offSystem()
    }
  }, [])

  useEffect(() => window.trove.onWindowState(setWindowState), [])

  useEffect(() => {
    return window.trove.onSettingsChanged((next) => {
      setSettings(next)
      recentRef.current = next.recentFolders
    })
  }, [])

  useEffect(() => {
    return window.trove.onDrivesChanged((next) => setDrives(next))
  }, [])

  useEffect(() => {
    return window.trove.onFolderSize((info) => {
      setSizes((previous) => {
        if (previous[info.path]?.status === 'done' && info.status === 'pending') return previous
        return { ...previous, [info.path]: info }
      })
    })
  }, [])

  useEffect(() => {
    let alive = true
    const paths = settings.pinnedFolders
    if (paths.length === 0) {
      setPinnedKinds({})
      return
    }
    void Promise.all(
      paths.map(async (path) => {
        try {
          return [path.toLowerCase(), await window.trove.isDirectory(path)] as const
        } catch {
          return [path.toLowerCase(), false] as const
        }
      })
    ).then((entries) => {
      if (alive) setPinnedKinds(Object.fromEntries(entries))
    })
    return () => {
      alive = false
    }
  }, [settings.pinnedFolders])

  const effectiveDark =
    settings.theme === 'dark' || (settings.theme === 'system' && systemDark)

  useEffect(() => {
    document.documentElement.dataset.theme = effectiveDark ? 'dark' : 'light'
    document.documentElement.style.colorScheme = effectiveDark ? 'dark' : 'light'
    void window.trove.setThemeColors({
      isDark: effectiveDark,
      backgroundColor: effectiveDark ? DARK_BG : LIGHT_BG,
      symbolColor: effectiveDark ? '#edece4' : '#1d1e1a'
    })
  }, [effectiveDark])

  useEffect(() => {
    const title = `Trove — ${activeTab.title || '新标签页'}`
    document.title = title
    void window.trove.setWindowTitle(title)
  }, [activeTab.id, activeTab.title])

  useEffect(() => {
    if (activeTab.path) void window.trove.updateSettings({ lastPath: activeTab.path })
  }, [activeTab.id])

  const listing = activeTab.listing
  const pendingPath = activeTab.pendingPath
  const error = activeTab.error
  const errorPath = activeTab.errorPath
  const loading = activeTab.loading
  const selection = activeTab.selection ?? EMPTY_SELECTION
  const anchorPath = activeTab.anchorPath
  const query = activeTab.query
  const history = activeTab.history
  const historyIndex = activeTab.historyIndex
  const displayPath = pendingPath ?? listing?.path ?? errorPath ?? ''
  const currentPath = displayPath || activeTab.path

  const homePath =
    quickAccess.find((item) => item.id === 'home')?.path ??
    quickAccess[0]?.path ??
    visibleDrives[0]?.path ??
    'C:\\'

  const preferredOpener = folderOpeners[0] ?? FALLBACK_OPENER
  const hiddenCount = (listing?.entries ?? []).filter(
    (entry) => entry.isHidden || entry.isSystem
  ).length

  const lowDisks = useMemo(
    () =>
      visibleDrives.filter((drive) => {
        const threshold = settings.diskThresholds[drive.letter] ?? 10
        return threshold > 0 && drive.free < threshold * 1024 ** 3
      }),
    [visibleDrives, settings.diskThresholds]
  )

  useEffect(() => {
    const low = new Set(lowDisks.map((drive) => drive.letter))
    const newlyLow = lowDisks.filter((drive) => !diskWarnedRef.current.has(drive.letter))
    if (newlyLow.length > 0) {
      const message = newlyLow
        .map((drive) => {
          const threshold = settings.diskThresholds[drive.letter] ?? 10
          return `${drive.letter} 剩余 ${Math.round(drive.free / 1024 ** 3)} GB，低于 ${threshold} GB`
        })
        .join('；')
      showToast(`磁盘空间不足：${message}`, 'error')
    }
    diskWarnedRef.current = low
  }, [lowDisks, settings.diskThresholds, showToast])

  useEffect(() => {
    let alive = true
    let timer = 0
    const poll = async (): Promise<void> => {
      try {
        const status = await window.trove.getIndexStatus()
        if (!alive) return
        setIndexStatus(status)
        timer = window.setTimeout(poll, status.scanning ? 800 : 5000)
      } catch {
        if (alive) timer = window.setTimeout(poll, 5000)
      }
    }
    void poll()
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [])

  const recursiveActive =
    Boolean(query.trim()) &&
    recursiveResultTab === activeTab.id &&
    (recursiveResults?.length ?? 0) > 0

  const searchRoot = useMemo(() => {
    if (searchScope === 'current') return displayPath
    const match = displayPath.match(/^([A-Za-z]:)[\\/]/)
    return match ? `${match[1]}\\` : displayPath
  }, [displayPath, searchScope])

  const displayEntries = useMemo(() => {
    const source = listing?.entries ?? []
    const visible = settings.showHidden
      ? source
      : source.filter((entry) => !entry.isHidden && !entry.isSystem)
    if (recursiveActive && recursiveResults) {
      const filtered = settings.showHidden
        ? recursiveResults
        : recursiveResults.filter((entry) => !entry.isHidden && !entry.isSystem)
      return sortEntries(filtered, settings.sort, sizes)
    }
    const needle = query.trim()
    if (needle) return filterEntries(visible, query)
    return sortEntries(visible, settings.sort, sizes)
  }, [
    listing,
    query,
    recursiveActive,
    recursiveResults,
    settings.showHidden,
    settings.sort,
    sizes
  ])

  useEffect(() => {
    const timer = window.setInterval(() => {
      void window.trove.refreshDrives().then(setDrives)
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const trimmed = query.trim()
    if (!trimmed) {
      setRecursiveResults(null)
      setRecursiveResultTab(null)
      setRecursiveSearching(false)
      return
    }
    let cancelled = false
    let inFlight = false
    let pending = false
    const filters = parseSearch(trimmed)
    setRecursiveResults(null)
    setRecursiveResultTab(null)
    setRecursiveSearching(true)

    const run = async (): Promise<void> => {
      if (inFlight) {
        pending = true
        return
      }
      inFlight = true
      try {
        const result =
          searchScope === 'global'
            ? await window.trove.searchGlobalIndex(filters)
            : await window.trove.searchIndex(searchRoot, filters)
        if (cancelled) return
        setRecursiveResults(result.entries)
        setRecursiveResultTab(activeTab.id)
        setRecursiveSearching(!result.ready)
      } catch (reason) {
        if (!cancelled) {
          showToast((reason as Error).message || '搜索失败。', 'error')
          setRecursiveSearching(false)
        }
      } finally {
        inFlight = false
        if (pending && !cancelled) {
          pending = false
          void run()
        }
      }
    }

    const roots = visibleDrives
      .filter((drive) => !drive.isNetwork)
      .map((drive) => drive.path)
    if (searchScope === 'global') {
      void window.trove.ensureGlobalIndex(roots)
    } else {
      void window.trove.ensureIndex(searchRoot)
    }
    const offProgress = window.trove.onIndexProgress((progress) => {
      if (
        searchScope === 'global' ||
        progress.root.toLowerCase() === searchRoot.toLowerCase()
      ) {
        void run()
      }
    })
    const timer = window.setTimeout(() => void run(), 120)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      offProgress()
      setRecursiveSearching(false)
    }
  }, [activeTab.id, visibleDrives, query, searchRefresh, searchRoot, searchScope, showToast])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (searchScope === 'global') {
        void window.trove.ensureGlobalIndex(
          visibleDrives
            .filter((drive) => !drive.isNetwork)
            .map((drive) => drive.path)
        )
      } else if (searchRoot) {
        void window.trove.ensureIndex(searchRoot)
      }
    }, 300)
    return () => window.clearTimeout(timer)
  }, [visibleDrives, searchRoot, searchScope])


  useEffect(() => {
    if (!recursiveResults) return
    for (const entry of recursiveResults) {
      if (entry.isDirectory) void window.trove.requestFolderSize(entry.path)
    }
  }, [recursiveResults])

  const selectedEntries = useMemo(
    () => displayEntries.filter((entry) => selection.has(entry.path)),
    [displayEntries, selection]
  )

  const selectedSummary = useMemo(
    () => selectedTotals(displayEntries, selection, sizes),
    [displayEntries, selection, sizes]
  )

  const known = useMemo(() => knownTotal(displayEntries, sizes), [displayEntries, sizes])
  const pendingFolders = useMemo(
    () =>
      displayEntries.filter(
        (entry) => entry.isDirectory && sizes[entry.path]?.status === 'pending'
      ).length,
    [displayEntries, sizes]
  )

  const activateTab = useCallback((id: string): void => {
    if (!id) return
    activeTabIdRef.current = id
    setActiveTabId(id)
    setContextMenu(null)
  }, [])

  const navigate = useCallback(
    (target: string): void => {
      if (!target) return
      if (pinnedTabIds.has(activeTab.id) && !samePath(target, displayPath)) {
        openNewTabRef.current?.(target)
        return
      }
      void loadPath(activeTab.id, target, { historyMode: 'push' })
    },
    [activeTab.id, displayPath, loadPath, pinnedTabIds]
  )

  const goHistory = useCallback(
    (nextIndex: number): void => {
      const target = activeTab.history[nextIndex]
      if (!target) return
      if (pinnedTabIds.has(activeTab.id)) {
        openNewTabRef.current?.(target)
        return
      }
      void loadPath(activeTab.id, target, { historyMode: 'none', historyIndex: nextIndex })
    },
    [activeTab.history, activeTab.id, loadPath, pinnedTabIds]
  )

  const goUp = useCallback((): void => {
    const parent = listing?.parent ?? dirnamePath(displayPath)
    if (parent) navigate(parent)
    else showToast('已经在最顶层了。')
  }, [displayPath, listing?.parent, navigate, showToast])

  const goHome = useCallback((): void => {
    if (homePath) navigate(homePath)
  }, [homePath, navigate])

  const openNewTab = useCallback(
    (target?: string): void => {
      const path =
        target || activeTab.listing?.path || activeTab.path || homePath || 'C:\\'
      const tab = createTab(path)
      setTabs((previous) => {
        const index = previous.findIndex((item) => item.id === activeTab.id)
        const next = [...previous]
        next.splice(index >= 0 ? index + 1 : next.length, 0, tab)
        return next
      })
      activeTabIdRef.current = tab.id
      setActiveTabId(tab.id)
      setContextMenu(null)
      void loadPath(tab.id, path, { historyMode: 'init' })
    },
    [activeTab, homePath, loadPath]
  )
  openNewTabRef.current = openNewTab

  const duplicateTab = useCallback(
    (tabId: string): void => {
      const tab = tabs.find((item) => item.id === tabId)
      if (!tab) return
      openNewTab(tab.listing?.path ?? tab.path)
    },
    [openNewTab, tabs]
  )

  const closeTab = useCallback(
    (tabId: string): void => {
      const index = tabs.findIndex((tab) => tab.id === tabId)
      if (index < 0) return
      if (pinnedTabIds.has(tabId)) {
        showToast('固定标签页不能关闭')
        return
      }
      if (tabs.length <= 1) {
        void window.trove.closeWindow()
        return
      }
      const next = tabs.filter((tab) => tab.id !== tabId)
      setTabs(next)
      setTerminalTabs((previous) => {
        if (!previous.has(tabId)) return previous
        const updated = new Set(previous)
        updated.delete(tabId)
        return updated
      })
      if (activeTabId === tabId) {
        const candidate = next[Math.min(index, next.length - 1)]
        if (candidate) {
          activeTabIdRef.current = candidate.id
          setActiveTabId(candidate.id)
        }
      }
      setContextMenu(null)
    },
    [activeTabId, pinnedTabIds, showToast, tabs]
  )

  const closeOtherTabs = useCallback(
    (tabId: string): void => {
      const tab = tabs.find((item) => item.id === tabId)
      if (!tab) return
      const kept = tabs.filter((item) => item.id === tab.id || pinnedTabIds.has(item.id))
      setTabs(kept)
      const keptIds = new Set(kept.map((item) => item.id))
      setTerminalTabs((previous) => {
        const next = new Set([...previous].filter((id) => keptIds.has(id)))
        return next
      })
      setPinnedTabIds((previous) => {
        const next = new Set([...previous].filter((id) => keptIds.has(id)))
        return next
      })
      activeTabIdRef.current = tab.id
      setActiveTabId(tab.id)
      setContextMenu(null)
    },
    [pinnedTabIds, tabs]
  )

  const toggleTabPin = useCallback(
    (tabId: string): void => {
      const pinned = pinnedTabIds.has(tabId)
      setPinnedTabIds((previous) => {
        const next = new Set(previous)
        if (next.has(tabId)) next.delete(tabId)
        else next.add(tabId)
        return next
      })
      showToast(pinned ? '标签页已取消固定' : '标签页已固定')
    },
    [pinnedTabIds, showToast]
  )

  const cycleTab = useCallback(
    (direction: number): void => {
      if (tabs.length < 2) return
      const index = tabs.findIndex((tab) => tab.id === activeTabId)
      const next = (index + direction + tabs.length) % tabs.length
      activateTab(tabs[next].id)
    },
    [activateTab, activeTabId, tabs]
  )

  const requestSize = useCallback((path: string): void => {
    if (!path || requestedSizes.current.has(path)) return
    requestedSizes.current.add(path)
    setSizes((previous) =>
      previous[path]
        ? previous
        : {
            ...previous,
            [path]: { path, status: 'pending', bytes: 0, files: 0, folders: 0 }
          }
    )
    void window.trove
      .requestFolderSize(path)
      .then((result) => {
        if (result.info) {
          const info = result.info
          setSizes((previous) => ({ ...previous, [info.path]: info }))
        }
      })
      .catch(() => {
        setSizes((previous) => ({
          ...previous,
          [path]: {
            path,
            status: 'error',
            bytes: 0,
            files: 0,
            folders: 0,
            error: '无法读取'
          }
        }))
      })
  }, [])

  const updateSettings = useCallback(
    (patch: Partial<AppSettings>): void => {
      setSettings((previous) => ({
        ...previous,
        ...patch,
        sort: patch.sort ?? previous.sort,
        pinnedFolders: patch.pinnedFolders ?? previous.pinnedFolders,
        recentFolders: patch.recentFolders ?? previous.recentFolders
      }))
      void window.trove.updateSettings(patch).then(setSettings).catch((updateError) => {
        showToast(cleanError(updateError), 'error')
      })
    },
    [showToast]
  )

  const hideDrive = useCallback(
    (letter: string): void => {
      const normalized = `${letter.slice(0, 1).toUpperCase()}:`
      if (settings.hiddenDrives.includes(normalized)) return
      updateSettings({
        hiddenDrives: [...settings.hiddenDrives, normalized]
      })
      showToast(`已隐藏 ${normalized} 磁盘`)
    },
    [settings.hiddenDrives, showToast, updateSettings]
  )

  const updateActiveTab = useCallback(
    (patch: TabPatch): void => {
      patchTab(activeTabIdRef.current, patch)
    },
    [patchTab]
  )

  const setSelection = useCallback(
    (next: Set<string> | ((previous: Set<string>) => Set<string>)): void => {
      updateActiveTab((tab) => ({
        selection: typeof next === 'function' ? next(tab.selection) : next
      }))
    },
    [updateActiveTab]
  )

  const setAnchorPath = useCallback(
    (next: string | null): void => {
      updateActiveTab({ anchorPath: next })
    },
    [updateActiveTab]
  )

  const toggleHidden = useCallback((): void => {
    updateSettings({ showHidden: !settings.showHidden })
    setSelection(new Set())
    setAnchorPath(null)
  }, [setAnchorPath, setSelection, settings.showHidden, updateSettings])

  const refresh = useCallback(
    async (clearSizes = true): Promise<void> => {
      const tab = activeTab
      const target = tab.listing?.path ?? tab.path
      if (!target) return
      if (clearSizes) {
        await window.trove.clearFolderSizeCache()
        for (const entry of tab.listing?.entries ?? []) requestedSizes.current.delete(entry.path)
      }
      await loadPath(tab.id, target, {
        historyMode: 'none',
        selectPaths: [...tab.selection],
        keepQuery: true
      })
      setSearchRefresh((previous) => previous + 1)
    },
    [activeTab, loadPath]
  )

  const handleSelect = useCallback(
    (entry: FsEntry, index: number, options: { toggle: boolean; range: boolean }): void => {
      if (options.range && anchorPath) {
        const anchorIndex = displayEntries.findIndex((item) => item.path === anchorPath)
        if (anchorIndex >= 0) {
          const start = Math.min(anchorIndex, index)
          const end = Math.max(anchorIndex, index)
          setSelection((previous) => {
            const next = options.toggle ? new Set(previous) : new Set<string>()
            for (let cursor = start; cursor <= end; cursor += 1) {
              next.add(displayEntries[cursor].path)
            }
            return next
          })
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
      } else {
        setSelection(new Set([entry.path]))
      }
      setAnchorPath(entry.path)
    },
    [anchorPath, displayEntries, setAnchorPath, setSelection]
  )

  const handleKeyboardSelect = useCallback(
    (index: number, extend: boolean): void => {
      const entry = displayEntries[index]
      if (!entry) return
      handleSelect(entry, index, { toggle: false, range: extend })
    },
    [displayEntries, handleSelect]
  )

  const selectAll = useCallback((): void => {
    setSelection(new Set(displayEntries.map((entry) => entry.path)))
    setAnchorPath(displayEntries[0]?.path ?? null)
  }, [displayEntries, setAnchorPath, setSelection])

  const clearSelection = useCallback((): void => {
    setSelection(new Set())
    setAnchorPath(null)
  }, [setAnchorPath, setSelection])

  const openEntry = useCallback(
    async (entry: FsEntry): Promise<void> => {
      if (entry.isDirectory) {
        navigate(entry.path)
        return
      }
      const result = await window.trove.openPath(entry.path)
      if (!result.ok) showToast(result.error ?? '无法打开这个文件。', 'error')
    },
    [navigate, showToast]
  )

  const openTargets = useCallback(
    (targets: FsEntry[]): void => {
      if (targets.length === 0) return
      if (targets.length === 1) {
        void openEntry(targets[0])
        return
      }
      const folder = targets.find((entry) => entry.isDirectory)
      if (folder) {
        navigate(folder.path)
        return
      }
      for (const entry of targets.slice(0, 10)) void window.trove.openPath(entry.path)
    },
    [navigate, openEntry]
  )

  const copyPath = useCallback(
    (path: string): void => {
      void window.trove.copyText(path)
      showToast('已复制路径')
    },
    [showToast]
  )

  useEffect(() => {
    return window.trove.onFileOperationProgress((progress) => {
      setOperationProgress(progress)
    })
  }, [])

  useEffect(() => {
    if (!operationProgress) return
    if (operationProgress.phase === 'done' || operationProgress.phase === 'cancelled') {
      const timer = window.setTimeout(() => setOperationProgress(null), 1200)
      return () => window.clearTimeout(timer)
    }
    if (operationProgress.phase === 'error') {
      const timer = window.setTimeout(() => setOperationProgress(null), 4000)
      return () => window.clearTimeout(timer)
    }
    return undefined
  }, [operationProgress])

  const runFileOperation = useCallback(
    async (
      kind: 'copy' | 'move',
      paths: string[],
      destination: string,
      policy?: ConflictPolicy
    ): Promise<void> => {
      if (paths.length === 0) return
      const id = `file-op-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      const result =
        kind === 'copy'
          ? await window.trove.copyEntries(paths, destination, policy, id)
          : await window.trove.moveEntries(paths, destination, policy, id)
      if (result.ok) {
        setUndoStack([])
        if (kind === 'move') setClipboardState(null)
        await refresh(true)
        secondaryPaneRef.current?.refresh()
        setSearchRefresh((previous) => previous + 1)
        showToast(kind === 'copy' ? '复制完成' : '移动完成')
      } else if (!result.cancelled) {
        showToast(result.error ?? '文件操作失败。', 'error')
      }
    },
    [refresh, showToast]
  )

  const copySelection = useCallback(
    (mode: 'copy' | 'cut'): void => {
      if (selectedEntries.length === 0) return
      const paths = selectedEntries.map((entry) => entry.path)
      setClipboardState({ mode, paths })
      void window.trove.setFileClipboard(paths, mode)
      showToast(mode === 'copy' ? `已复制 ${selectedEntries.length} 个项目` : `已剪切 ${selectedEntries.length} 个项目`)
    },
    [selectedEntries, showToast]
  )

  const pasteInto = useCallback(
    (destination?: string): void => {
      const target = destination ?? displayPath
      if (!target) return
      void window.trove.getFileClipboard().then((clipboard) => {
        const source =
          clipboard.paths.length > 0
            ? clipboard
            : clipboardState
        if (!source || source.paths.length === 0) {
          showToast('剪贴板中没有可粘贴的文件。')
          return
        }
        void runFileOperation(
          source.mode === 'cut' ? 'move' : 'copy',
          source.paths,
          target
        )
      })
    },
    [clipboardState, displayPath, runFileOperation, showToast]
  )

  const undoLastOperation = useCallback((): void => {
    const record = undoStack[undoStack.length - 1]
    if (!record) {
      showToast('没有可撤销的操作')
      return
    }
    setUndoStack((previous) => previous.slice(0, -1))
    void window.trove.undoFileOperation(record).then(async (result) => {
      if (!result.ok) {
        showToast(result.error ?? '撤销失败。', 'error')
        return
      }
      await refresh(true)
      showToast('已撤销上一步操作')
    })
  }, [refresh, showToast, undoStack])

  const handleDropPaths = useCallback(
    (destination: string, paths: string[], copy: boolean): void => {
      if (paths.length === 0) return
      void runFileOperation(copy ? 'copy' : 'move', paths, destination)
    },
    [runFileOperation]
  )

  const launchFolderWith = useCallback(
    (entry: FsEntry, openerId: string): void => {
      if (!entry.isDirectory) return
      void window.trove.openFolderWith(entry.path, openerId).then((result) => {
        if (!result.ok) showToast(result.error ?? '无法用这个程序打开文件夹。', 'error')
      })
    },
    [showToast]
  )

  const openPreferred = useCallback(
    (entry: FsEntry): void => {
      launchFolderWith(entry, preferredOpener.id)
    },
    [launchFolderWith, preferredOpener.id]
  )

  const showOpenWithMenu = useCallback(
    (entry: FsEntry, event: ReactMouseEvent): void => {
      if (!entry.isDirectory) return
      event.preventDefault()
      event.stopPropagation()
      setContextMenu(null)
      setOpenWithMenu({ x: event.clientX, y: event.clientY, entry })
    },
    []
  )

  const handleEntryDragStart = useCallback(
    (entry: FsEntry, event: ReactDragEvent<HTMLElement>): void => {
      const paths =
        selectedEntries.length > 0
          ? selectedEntries.map((selected) => selected.path)
          : [entry.path]
      event.dataTransfer.effectAllowed = 'copyMove'
      event.dataTransfer.setData('application/x-trove-paths', JSON.stringify(paths))
      event.dataTransfer.setData('application/x-trove-pin', entry.path)
      if (entry.isDirectory) {
        event.dataTransfer.setData('application/x-trove-folder', entry.path)
      }
      event.dataTransfer.setData('text/plain', paths.join('\r\n'))
    },
    [selectedEntries]
  )

  const pinDroppedPath = useCallback(
    (path: string): void => {
      if (!path) return
      if (settings.pinnedFolders.some((item) => samePath(item, path))) {
        showToast('这个项目已经在快速访问中')
        return
      }
      const next = [...settings.pinnedFolders, path]
      setSettings((previous) => ({ ...previous, pinnedFolders: next }))
      void window.trove.updateSettings({ pinnedFolders: next })
      showToast('已添加到快速访问')
    },
    [settings.pinnedFolders, showToast]
  )

  const reorderPinned = useCallback(
    (source: string, target: string, position: 'before' | 'after'): void => {
      const list = [...settings.pinnedFolders]
      const from = list.findIndex((item) => samePath(item, source))
      if (from < 0) return
      const [item] = list.splice(from, 1)
      const targetIndex = list.findIndex((entry) => samePath(entry, target))
      if (targetIndex < 0) return
      list.splice(position === 'after' ? targetIndex + 1 : targetIndex, 0, item)
      setSettings((previous) => ({ ...previous, pinnedFolders: list }))
      void window.trove.updateSettings({ pinnedFolders: list })
    },
    [settings.pinnedFolders]
  )

  const openPinned = useCallback(
    async (path: string): Promise<void> => {
      const knownKind = pinnedKinds[path.toLowerCase()]
      const directory = knownKind ?? (await window.trove.isDirectory(path))
      if (directory) {
        navigate(path)
        return
      }
      const result = await window.trove.openPath(path)
      if (!result.ok) showToast(result.error ?? '无法打开这个固定项目。', 'error')
    },
    [navigate, pinnedKinds, showToast]
  )

  const navigateActive = useCallback(
    (target: string): void => {
      if (activePane === 'secondary') {
        secondaryPaneRef.current?.navigate(target)
      } else {
        navigate(target)
      }
    },
    [activePane, navigate]
  )

  const openPinnedActive = useCallback(
    async (path: string): Promise<void> => {
      if (activePane === 'secondary') {
        secondaryPaneRef.current?.navigate(path)
        return
      }
      await openPinned(path)
    },
    [activePane, openPinned]
  )

  const goHomeActive = useCallback((): void => {
    if (activePane === 'secondary' && homePath) {
      secondaryPaneRef.current?.navigate(homePath)
      return
    }
    goHome()
  }, [activePane, goHome, homePath])

  const togglePinned = useCallback(
    (path: string): void => {
      const exists = settings.pinnedFolders.some((item) => samePath(item, path))
      const next = exists
        ? settings.pinnedFolders.filter((item) => !samePath(item, path))
        : [...settings.pinnedFolders, path]
      setSettings((previous) => ({ ...previous, pinnedFolders: next }))
      void window.trove.updateSettings({ pinnedFolders: next })
      showToast(exists ? '已从快速访问移除' : '已添加到快速访问')
    },
    [settings.pinnedFolders, showToast]
  )

  const toggleWindowPin = useCallback((): void => {
    void window.trove.setPinned(!windowState.isPinned).then(setWindowState)
  }, [windowState.isPinned])

  const newTabShortcut = useCallback((): void => {
    openNewTab()
  }, [openNewTab])

  const openRenameDialog = useCallback((): void => {
    if (selectedEntries.length !== 1) return
    setDialog({ kind: 'rename', entry: selectedEntries[0], tabId: activeTab.id })
  }, [activeTab.id, selectedEntries])

  const renameEntryInline = useCallback(
    async (entry: FsEntry, newName: string): Promise<boolean> => {
      const result = await window.trove.renameEntry({
        path: entry.path,
        newName
      })
      if (!result.ok) {
        showToast(result.error ?? '无法重命名。', 'error')
        return false
      }
      const newPath = result.path ?? entry.path
      setUndoStack((previous) => [...previous, { kind: 'rename', from: entry.path, to: newPath }])
      await loadPath(activeTab.id, listing?.path ?? displayPath, {
        historyMode: 'none',
        selectPaths: [newPath]
      })
      showToast('已重命名')
      return true
    },
    [activeTab.id, displayPath, listing?.path, loadPath, showToast]
  )

  const openDeleteDialog = useCallback((permanent = false): void => {
    if (selectedEntries.length === 0) return
    setDialog({ kind: 'delete', entries: selectedEntries, tabId: activeTab.id, permanent })
  }, [activeTab.id, selectedEntries])

  const dialogTab = dialog ? tabs.find((tab) => tab.id === dialog.tabId) ?? activeTab : null
  const dialogBasePath = dialogTab?.listing?.path ?? dialogTab?.path ?? ''

  const submitRename = useCallback(
    async (name: string): Promise<string | null> => {
      if (!dialog || dialog.kind !== 'rename') return null
      const result = await window.trove.renameEntry({
        path: dialog.entry.path,
        newName: name
      })
      if (!result.ok) return result.error ?? '无法重命名。'
      setDialog(null)
      const newPath = result.path ?? dialog.entry.path
      setUndoStack((previous) => [
        ...previous,
        { kind: 'rename', from: dialog.entry.path, to: newPath }
      ])
      await loadPath(dialog.tabId, dialogBasePath, {
        historyMode: 'none',
        selectPaths: [newPath]
      })
      showToast('已重命名')
      return null
    },
    [dialog, dialogBasePath, loadPath, showToast]
  )

  const submitNewFolder = useCallback(
    async (name: string): Promise<string | null> => {
      if (!dialog || dialog.kind !== 'mkdir') return null
      if (!dialogBasePath) return '当前位置不可用。'
      const result = await window.trove.makeFolder({ parent: dialogBasePath, name })
      if (!result.ok) return result.error ?? '无法创建文件夹。'
      setDialog(null)
      if (result.path) {
        setUndoStack((previous) => [...previous, { kind: 'mkdir', path: result.path as string }])
      }
      await loadPath(dialog.tabId, dialogBasePath, {
        historyMode: 'none',
        selectPaths: result.path ? [result.path] : []
      })
      showToast('已创建文件夹')
      return null
    },
    [dialog, dialogBasePath, loadPath, showToast]
  )

  const submitNewFile = useCallback(
    async (name: string): Promise<string | null> => {
      if (!dialog || dialog.kind !== 'newfile') return null
      if (!dialogBasePath) return '当前位置不可用。'
      const result = await window.trove.createFile({ parent: dialogBasePath, name })
      if (!result.ok) return result.error ?? '无法创建文件。'
      setDialog(null)
      if (result.path) {
        setUndoStack((previous) => [
          ...previous,
          { kind: 'copy', created: [result.path as string] }
        ])
      }
      await loadPath(dialog.tabId, dialogBasePath, {
        historyMode: 'none',
        selectPaths: result.path ? [result.path] : []
      })
      showToast('已创建文件')
      return null
    },
    [dialog, dialogBasePath, loadPath, showToast]
  )

  const submitDelete = useCallback(async (): Promise<string | null> => {
    if (!dialog || dialog.kind !== 'delete') return null
    const result = await window.trove.trashPaths(dialog.entries.map((entry) => entry.path))
    if (!result.ok) return result.error ?? '无法删除。'
    setUndoStack((previous) => [
      ...previous,
      { kind: 'trash', paths: dialog.entries.map((entry) => entry.path) }
    ])
    setDialog(null)
    await loadPath(dialog.tabId, dialogBasePath, {
      historyMode: 'none',
      selectPaths: []
    })
    showToast('已移至回收站')
    return null
  }, [dialog, dialogBasePath, loadPath, showToast])

  const submitForceDelete = useCallback(async (): Promise<string | null> => {
    if (!dialog || dialog.kind !== 'delete') return null
    const result = await window.trove.deletePaths(dialog.entries.map((entry) => entry.path))
    if (!result.ok) return result.error ?? '无法删除。'
    setUndoStack([])
    setDialog(null)
    await loadPath(dialog.tabId, dialogBasePath, {
      historyMode: 'none',
      selectPaths: []
    })
    showToast('已永久删除')
    return null
  }, [dialog, dialogBasePath, loadPath, showToast])

  const handleContextMenu = useCallback(
    (event: ReactMouseEvent, entry: FsEntry | null): void => {
      event.preventDefault()
      setOpenWithMenu(null)
      if (entry && selection.has(entry.path)) {
        setContextMenu({ x: event.clientX, y: event.clientY, entry })
      } else {
        setSelection(new Set())
        setAnchorPath(null)
        setContextMenu({ x: event.clientX, y: event.clientY, entry: null })
      }
    },
    [selection, setAnchorPath, setSelection]
  )

  useEffect(() => {
    const paths = [displayPath, splitOpen ? secondaryState.path : ''].filter(
      (path): path is string => Boolean(path)
    )
    for (const path of paths) void window.trove.watchDirectory(path)
    const unsubscribe = window.trove.onDirectoryChanged((changed) => {
      if (samePath(changed, displayPath)) {
        void refresh(false)
      } else if (splitOpen && samePath(changed, secondaryState.path)) {
        secondaryPaneRef.current?.refresh()
      }
    })
    return () => {
      unsubscribe()
      for (const path of paths) void window.trove.unwatchDirectory(path)
    }
  }, [displayPath, refresh, secondaryState.path, splitOpen])

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return
      const target = event.target
      const typing =
        target instanceof HTMLElement &&
        (target.matches('input, textarea, select') || target.isContentEditable)
      const mod = event.ctrlKey || event.metaKey

      if (
        target instanceof HTMLElement &&
        target.closest('.secondary-pane') &&
        ['c', 'x', 'v', 'a', 'z', 'delete', 'f2', 'f5'].includes(
          event.key.toLowerCase()
        )
      ) {
        return
      }

      if (dialog || settingsOpen || contextMenu) return

      if (mod && event.key.toLowerCase() === 't') {
        event.preventDefault()
        openNewTab()
        return
      }
      if (mod && event.key.toLowerCase() === 'w') {
        event.preventDefault()
        closeTab(activeTab.id)
        return
      }
      if (mod && event.key === 'Tab') {
        event.preventDefault()
        cycleTab(event.shiftKey ? -1 : 1)
        return
      }
      if (mod && event.key === 'PageDown') {
        event.preventDefault()
        cycleTab(1)
        return
      }
      if (mod && event.key === 'PageUp') {
        event.preventDefault()
        cycleTab(-1)
        return
      }
      if (mod && !event.shiftKey && /^[1-9]$/.test(event.key)) {
        event.preventDefault()
        const index = event.key === '9' ? tabs.length - 1 : Number(event.key) - 1
        if (tabs[index]) activateTab(tabs[index].id)
        return
      }
      if (mod && event.shiftKey && event.key.toLowerCase() === 'n') {
        event.preventDefault()
        setDialog({ kind: 'mkdir', tabId: activeTab.id })
        return
      }
      if (mod && event.shiftKey && event.key.toLowerCase() === 'p') {
        event.preventDefault()
        toggleWindowPin()
        return
      }
      if (mod && event.shiftKey && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
        return
      }
      if (mod && !event.shiftKey && event.key.toLowerCase() === 'n') {
        event.preventDefault()
        newTabShortcut()
        return
      }
      if (mod && event.key.toLowerCase() === 'l') {
        event.preventDefault()
        setAddressToken((value) => value + 1)
        return
      }
      if (mod && !event.shiftKey && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
        return
      }
      if (mod && !event.shiftKey && event.key.toLowerCase() === 'h') {
        event.preventDefault()
        toggleHidden()
        return
      }
      if (!typing && mod && !event.shiftKey && event.key.toLowerCase() === 'a') {
        event.preventDefault()
        selectAll()
        return
      }
      if (!typing && mod && event.shiftKey && event.key.toLowerCase() === 'c') {
        event.preventDefault()
        copyPath(selectedEntries.map((entry) => entry.path).join('\r\n'))
        return
      }
      if (!typing && mod && !event.shiftKey && event.key.toLowerCase() === 'c') {
        event.preventDefault()
        copySelection('copy')
        return
      }
      if (!typing && mod && !event.shiftKey && event.key.toLowerCase() === 'x') {
        event.preventDefault()
        copySelection('cut')
        return
      }
      if (!typing && mod && !event.shiftKey && event.key.toLowerCase() === 'v') {
        event.preventDefault()
        pasteInto()
        return
      }
      if (!typing && mod && !event.shiftKey && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        undoLastOperation()
        return
      }
      if (event.altKey && event.key === 'ArrowLeft') {
        event.preventDefault()
        if (historyIndex > 0) goHistory(historyIndex - 1)
        return
      }
      if (event.altKey && event.key === 'ArrowRight') {
        event.preventDefault()
        if (historyIndex < history.length - 1) goHistory(historyIndex + 1)
        return
      }
      if (event.key === 'F5') {
        event.preventDefault()
        void refresh(true)
        return
      }
      if (typing) return
      if (event.key === 'Escape') {
        clearSelection()
      } else if (event.key === 'F2') {
        openRenameDialog()
      } else if (event.key === 'Delete') {
        openDeleteDialog(event.shiftKey)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [
    activateTab,
    activeTab.id,
    clearSelection,
    closeTab,
    contextMenu,
    copyPath,
    copySelection,
    cycleTab,
    dialog,
    goHistory,
    history.length,
    historyIndex,
    newTabShortcut,
    openDeleteDialog,
    pasteInto,
    undoLastOperation,
    openNewTab,
    openRenameDialog,
    refresh,
    selectAll,
    selectedEntries,
    settingsOpen,
    tabs,
    toggleHidden,
    toggleWindowPin
  ])

  const menuTargets = contextMenu?.entry
    ? selection.has(contextMenu.entry.path)
      ? selectedEntries
      : [contextMenu.entry]
    : []
  const menuSingle = menuTargets.length === 1 ? menuTargets[0] : null
  const menuEntry = menuSingle ?? menuTargets[0] ?? null
  const menuPinned = Boolean(
    menuSingle &&
      settings.pinnedFolders.some((item) => samePath(item, menuSingle.path))
  )

  const contextItems: MenuEntry[] = []
  if (contextMenu?.entry && menuTargets.length > 0) {
    contextItems.push({
      id: 'open',
      label: '打开',
      icon: FolderOpen,
      shortcut: 'Enter',
      onSelect: () => openTargets(menuTargets)
    })
    if (menuSingle?.isDirectory) {
      contextItems.push({
        id: 'open-tab',
        label: '在新标签页中打开',
        icon: SquarePlus,
        onSelect: () => openNewTab(menuSingle.path)
      })
    }
    if (menuSingle) {
      contextItems.push({
        id: 'pin',
        label: menuPinned ? '从快速访问移除' : '添加到快速访问',
        icon: menuPinned ? PinOff : Pin,
        onSelect: () => togglePinned(menuSingle.path)
      })
    }
    contextItems.push(
      { separator: true },
      {
        id: 'copy-files',
        label: '复制',
        icon: Copy,
        shortcut: 'Ctrl C',
        onSelect: () => copySelection('copy')
      },
      {
        id: 'cut-files',
        label: '剪切',
        icon: Scissors,
        shortcut: 'Ctrl X',
        onSelect: () => copySelection('cut')
      },
      {
        id: 'paste-files',
        label: '粘贴',
        icon: ClipboardPaste,
        shortcut: 'Ctrl V',
        disabled: !clipboardState,
        onSelect: () =>
          pasteInto(
            menuSingle?.isDirectory ? menuSingle.path : displayPath
          )
      },
      { separator: true },
      {
        id: 'copy',
        label: '复制路径',
        icon: Copy,
        shortcut: 'Ctrl ⇧ C',
        onSelect: () => copyPath(menuTargets.map((target) => target.path).join('\r\n'))
      },
      {
        id: 'reveal',
        label: '在资源管理器中显示',
        icon: ExternalLink,
        disabled: !menuEntry,
        onSelect: () => menuEntry && void window.trove.revealPath(menuEntry.path)
      }
    )
    if (contextMenu?.entry && menuTargets.length > 0) {
      contextItems.push(
        { separator: true },
        {
          id: 'native-menu',
          label: '更多',
          icon: MoreHorizontal,
          onSelect: () => {
            void window.trove
              .showNativeContextMenu(menuTargets.map((target) => target.path))
              .then((result) => {
                if (!result.ok) showToast(result.error ?? '无法打开原生菜单。', 'error')
              })
          }
        }
      )
    }
    if (menuSingle) {
      contextItems.push(
        { separator: true },
        {
          id: 'rename',
          label: '重命名',
          icon: Pencil,
          shortcut: 'F2',
          onSelect: () => setDialog({ kind: 'rename', entry: menuSingle, tabId: activeTab.id })
        }
      )
    }
    contextItems.push(
      { separator: true },
      {
        id: 'delete',
        label: '移至回收站',
        icon: Trash2,
        shortcut: 'Delete',
        danger: true,
        onSelect: () =>
          setDialog({ kind: 'delete', entries: menuTargets, tabId: activeTab.id })
      }
    )
    if (menuSingle) {
      contextItems.push({
        id: 'details',
        label: '查看详细信息',
        icon: Info,
        onSelect: () => {
          updateSettings({ detailsPane: true })
          setSelection(new Set([menuSingle.path]))
          setAnchorPath(menuSingle.path)
        }
      })
    }
  } else {
    contextItems.push(
      {
        id: 'new-tab',
        label: '新建标签页',
        icon: SquarePlus,
        shortcut: 'Ctrl T',
        onSelect: () => openNewTab()
      },
      {
        id: 'new-folder',
        label: '新建文件夹',
        icon: FolderPlus,
        shortcut: 'Ctrl ⇧ N',
        onSelect: () => setDialog({ kind: 'mkdir', tabId: activeTab.id })
      },
      {
        id: 'new-file',
        label: '新建文件',
        icon: FilePlus2,
        onSelect: () => setDialog({ kind: 'newfile', tabId: activeTab.id })
      },
      {
        id: 'paste-here',
        label: '粘贴',
        icon: ClipboardPaste,
        shortcut: 'Ctrl V',
        disabled: !clipboardState,
        onSelect: () => pasteInto(displayPath)
      },
      {
        id: 'undo',
        label: '撤销上一步',
        icon: Undo2,
        shortcut: 'Ctrl Z',
        disabled: undoStack.length === 0,
        onSelect: undoLastOperation
      },
      {
        id: 'refresh',
        label: '刷新',
        icon: RefreshCw,
        shortcut: 'F5',
        onSelect: () => void refresh(true)
      },
      { separator: true },
      {
        id: 'copy-current',
        label: '复制当前路径',
        icon: Copy,
        disabled: !displayPath,
        onSelect: () => copyPath(displayPath)
      },
      {
        id: 'reveal-current',
        label: '在资源管理器中显示',
        icon: ExternalLink,
        disabled: !displayPath,
        onSelect: () => displayPath && void window.trove.revealPath(displayPath)
      },
      { separator: true },
      {
        id: 'toggle-details',
        label: settings.detailsPane ? '隐藏详细信息面板' : '显示详细信息面板',
        icon: PanelRight,
        onSelect: () => updateSettings({ detailsPane: !settings.detailsPane })
      }
    )
  }

  const pinnedSelection =
    selectedEntries.length === 1 &&
    settings.pinnedFolders.some((item) => samePath(item, selectedEntries[0].path))

  const openWithTarget = openWithMenu?.entry ?? null
  const openWithItems: MenuEntry[] = openWithTarget
    ? folderOpeners
        .filter((opener) => opener.id !== 'explorer')
        .map((opener) => ({
          id: `open-with-${opener.id}`,
          label: `用 ${opener.label} 打开`,
          icon: openerIcon(opener.kind),
          onSelect: () => {
            setFolderOpeners((previous) => [
              opener,
              ...previous.filter((item) => item.id !== opener.id)
            ])
            launchFolderWith(openWithTarget, opener.id)
          }
        }))
    : []

  const toggleSearchScope = useCallback((): void => {
    setSearchScope((previous) => (previous === 'current' ? 'global' : 'current'))
  }, [])

  const toggleTerminal = useCallback((): void => {
    setTerminalTabs((previous) => {
      const next = new Set(previous)
      if (next.has(activeTab.id)) next.delete(activeTab.id)
      else next.add(activeTab.id)
      return next
    })
  }, [activeTab.id])

  const closeTerminal = useCallback((tabId: string): void => {
    setTerminalTabs((previous) => {
      if (!previous.has(tabId)) return previous
      const next = new Set(previous)
      next.delete(tabId)
      return next
    })
  }, [])

  const toggleSplit = useCallback((): void => {
    if (!splitOpen) {
      setSplitPath(displayPath || currentPath)
      setSplitRatio(0.5)
    }
    setSplitOpen((previous) => !previous)
  }, [currentPath, displayPath, splitOpen])

  const startSplitDrag = useCallback((event: ReactPointerEvent<HTMLDivElement>): void => {
    event.preventDefault()
    const workspace = workspaceRef.current
    if (!workspace) return
    const rect = workspace.getBoundingClientRect()
    const sidebar = workspace.querySelector('.sidebar')?.getBoundingClientRect().width ?? 0
    const available = rect.width - sidebar - 6
    if (available <= 0) return
    const move = (next: PointerEvent): void => {
      const ratio = Math.min(0.72, Math.max(0.28, (rect.right - next.clientX) / available))
      setSplitRatio(ratio)
    }
    const stop = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      document.body.classList.remove('resizing-split')
    }
    document.body.classList.add('resizing-split')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
  }, [])

  return (
    <div className={`app ${windowState.isPinned ? 'window-pinned' : ''}`}>
      <TitleBar
        isPinned={windowState.isPinned}
        onPin={toggleWindowPin}
        onNewTab={newTabShortcut}
        onSettings={() => setSettingsOpen(true)}
        onHome={goHomeActive}
      />

      <TabBar
        tabs={tabs.map((tab) => ({
          id: tab.id,
          title: tab.title,
          path: tab.path,
          loading: tab.loading,
          error: tab.error
        }))}
        activeId={activeTab.id}
        quickAccess={quickAccess}
        pinnedFolders={settings.pinnedFolders}
        recentFolders={settings.recentFolders}
        pinnedKinds={pinnedKinds}
        drives={visibleDrives}
        currentPath={currentPath}
        onActivate={activateTab}
        onClose={closeTab}
        onNewTab={() => openNewTab()}
        onNavigate={navigate}
        onOpenPinned={openPinned}
        onOpenNewTab={openNewTab}
        onDuplicate={duplicateTab}
        onCloseOthers={closeOtherTabs}
        onTogglePin={togglePinned}
        pinnedTabIds={pinnedTabIds}
        onToggleTabPin={toggleTabPin}
      />

      <div className={`workspace ${splitOpen ? 'with-split' : ''}`} ref={workspaceRef}>
        <Sidebar
          quickAccess={quickAccess}
          pinnedFolders={settings.pinnedFolders}
          recentFolders={settings.recentFolders}
          pinnedKinds={pinnedKinds}
          drives={visibleDrives}
          scanning={indexStatus.scanning}
          indexed={indexStatus.indexed}
          currentPath={activePane === 'secondary' ? secondaryState.path : currentPath}
          onNavigate={navigateActive}
          onOpenPinned={openPinnedActive}
          onUnpin={togglePinned}
          onPinDrop={pinDroppedPath}
          onReorderPinned={reorderPinned}
          onHideDrive={hideDrive}
          onRefreshDrives={() => {
            void window.trove.refreshDrives().then(setDrives)
          }}
        />

        <div className="main-stack">
          <CommandBar
            path={activePane === 'secondary' ? secondaryState.path : displayPath}
            canGoBack={
              activePane === 'secondary' ? secondaryState.canGoBack : historyIndex > 0
            }
            canGoForward={
              activePane === 'secondary'
                ? secondaryState.canGoForward
                : historyIndex >= 0 && historyIndex < history.length - 1
            }
            canGoUp={
              activePane === 'secondary'
                ? secondaryState.canGoUp
                : Boolean(listing?.parent ?? dirnamePath(displayPath))
            }
            loading={activePane === 'primary' && loading}
            query={activePane === 'secondary' ? secondaryQuery : query}
            view={settings.view}
            detailsOpen={settings.detailsPane}
            showHidden={settings.showHidden}
            splitOpen={splitOpen}
            terminalOpen={terminalOpen}
            searching={recursiveSearching}
            searchScope={searchScope}
            searchRef={searchRef}
            addressFocusToken={addressToken}
            onBack={() => {
              if (activePane === 'secondary') secondaryPaneRef.current?.goBack()
              else goHistory(historyIndex - 1)
            }}
            onForward={() => {
              if (activePane === 'secondary') secondaryPaneRef.current?.goForward()
              else goHistory(historyIndex + 1)
            }}
            onUp={() => {
              if (activePane === 'secondary') secondaryPaneRef.current?.goUp()
              else goUp()
            }}
            onNavigate={(target) => {
              if (activePane === 'secondary') secondaryPaneRef.current?.navigate(target)
              else navigate(target)
            }}
            onRefresh={() => {
              if (activePane === 'secondary') {
                secondaryPaneRef.current?.refresh()
              } else {
                void refresh(true)
              }
            }}
            onQueryChange={(next) => {
              if (activePane === 'secondary') {
                setSecondaryQuery(next)
                return
              }
              updateActiveTab({ query: next })
              setSelection(new Set())
              setAnchorPath(null)
            }}
            onViewChange={(view) => updateSettings({ view })}
            onToggleDetails={() => updateSettings({ detailsPane: !settings.detailsPane })}
            onToggleHidden={toggleHidden}
            onToggleSplit={toggleSplit}
            onToggleUsage={() => setUsageOpen(true)}
            onToggleTerminal={toggleTerminal}
            onToggleSearchScope={toggleSearchScope}
          />


        <div className="split-area">
        <main
          className={`content ${terminalOpen ? 'with-terminal' : ''} ${
            splitOpen && activePane === 'primary' ? 'pane-active' : ''
          }`}
          onPointerDown={(event) => {
            if (
              splitOpen &&
              event.target instanceof HTMLElement &&
              event.target.closest('.stage')
            ) {
              setActivePane('primary')
            }
          }}
        >
          <div className="stage">
            <Explorer
              listing={listing}
              entries={displayEntries}
              totalEntries={listing?.entries.length ?? 0}
              loading={loading}
              error={error}
              errorPath={errorPath}
              query={query}
              view={settings.view}
              selection={selection}
              anchorPath={anchorPath}
              sort={settings.sort}
              sizes={sizes}
              onSelect={handleSelect}
              onKeyboardSelect={handleKeyboardSelect}
              onSelectAll={selectAll}
              onClearSelection={clearSelection}
              onOpen={(entry) => void openEntry(entry)}
              onOpenSelected={() => openTargets(selectedEntries)}
              onOpenWith={openPreferred}
              onOpenWithMenu={showOpenWithMenu}
              onEntryDragStart={handleEntryDragStart}
              openWithLabel={preferredOpener.label}
              OpenWithIcon={openerIcon(preferredOpener.kind)}
              onContextMenu={handleContextMenu}
              onRequestSize={requestSize}
              onSort={(key) => updateSettings({ sort: nextSort(settings.sort, key) })}
              onRetry={() =>
                void loadPath(activeTab.id, errorPath ?? displayPath, { historyMode: 'none' })
              }
              onOpenPath={(path) => {
                void window.trove.openPath(path).then((result) => {
                  if (!result.ok) showToast(result.error ?? '无法打开这个位置。', 'error')
                })
              }}
              onGoHome={goHomeActive}
              onGoUp={goUp}
              onClearSearch={() => {
                updateActiveTab({ query: '' })
                searchRef.current?.focus()
              }}
              onNewFolder={() => setDialog({ kind: 'mkdir', tabId: activeTab.id })}
              onRename={openRenameDialog}
              onRenameEntry={renameEntryInline}
              onDelete={openDeleteDialog}
              onCopyPath={() => copyPath(selectedEntries.map((entry) => entry.path).join('\r\n'))}
              onDropPaths={handleDropPaths}
              showPath={recursiveActive}
            />

            <DetailsPane
              open={settings.detailsPane && !splitOpen}
              listing={listing}
              selected={selectedEntries}
              sizes={sizes}
              pinned={Boolean(pinnedSelection)}
              onClose={() => updateSettings({ detailsPane: false })}
              onOpen={(entry) => void openEntry(entry)}
              onRequestSize={requestSize}
              onTogglePin={(entry) => togglePinned(entry.path)}
              onReveal={(entry) => void window.trove.revealPath(entry.path)}
              onCopyPath={copyPath}
            />
          </div>

          <StatusBar
            itemCount={displayEntries.length}
            selectedCount={selectedSummary.count}
            selectedBytes={selectedSummary.bytes}
            selectedUnknown={selectedSummary.unknown}
            knownBytes={known.bytes}
            pendingFolders={pendingFolders}
            unknownFolders={known.unknownFolders}
            errors={listing?.errors ?? 0}
            loading={loading}
            hiddenCount={hiddenCount}
            showHidden={settings.showHidden}
          />

          {lowDisks.length > 0 ? (
            <div className="disk-warning-bar">
              <TriangleAlert size={14} strokeWidth={1.8} />
              <span className="disk-warning-text">
                磁盘空间不足：
                {lowDisks
                  .map((drive) => {
                    const threshold = settings.diskThresholds[drive.letter] ?? 10
                    return `${drive.letter} 剩余 ${Math.round(drive.free / 1024 ** 3)} GB（阈值 ${threshold} GB）`
                  })
                  .join('；')}
              </span>
              <button className="disk-warning-action" onClick={() => setSettingsOpen(true)}>
                设置阈值
              </button>
            </div>
          ) : null}

          {terminalTabs.size > 0 ? (
            <div className={`terminal-dock ${terminalOpen ? 'open' : ''}`}>
              {tabs
                .filter((tab) => terminalTabs.has(tab.id))
                .map((tab) => (
                  <TerminalPanel
                    key={tab.id}
                    initialCwd={tab.listing?.path ?? tab.path}
                    hidden={tab.id !== activeTab.id}
                    onClose={() => closeTerminal(tab.id)}
                  />
                ))}
            </div>
          ) : null}
        </main>

        {splitOpen && splitPath ? (
          <div
            className="pane-splitter"
            role="separator"
            aria-orientation="vertical"
            aria-label="调整第二窗格宽度"
            onPointerDown={startSplitDrag}
          />
        ) : null}

        {splitOpen && splitPath ? (
          <SecondaryPane
            ref={secondaryPaneRef}
            key={splitPath}
            initialPath={splitPath}
            view={settings.view}
            showHidden={settings.showHidden}
            opener={preferredOpener}
            openers={folderOpeners}
            query={secondaryQuery}
            active={activePane === 'secondary'}
            onQueryChange={setSecondaryQuery}
            onActivate={() => setActivePane('secondary')}
            onStateChange={setSecondaryState}
            onViewChange={(view) => updateSettings({ view })}
            onClose={() => setSplitOpen(false)}
            onDropPaths={handleDropPaths}
            style={{ flexBasis: `calc(${splitRatio * 100}% - 3px)` }}
          />
        ) : null}
        </div>
        </div>
      </div>

      {contextMenu ? (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextItems}
          onClose={() => setContextMenu(null)}
        />
      ) : null}

      {openWithTarget ? (
        <ContextMenu
          x={openWithMenu?.x ?? 0}
          y={openWithMenu?.y ?? 0}
          items={openWithItems}
          onClose={() => setOpenWithMenu(null)}
        />
      ) : null}

      {settingsOpen ? (
        <SettingsPanel
          settings={settings}
          drives={drives}
          version={version}
          onUpdate={updateSettings}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}

      {dialog?.kind === 'rename' ? (
        <RenameDialog
          entry={dialog.entry}
          onCancel={() => setDialog(null)}
          onSubmit={submitRename}
        />
      ) : null}

      {dialog?.kind === 'mkdir' ? (
        <NewFolderDialog
          parent={dialogBasePath}
          onCancel={() => setDialog(null)}
          onSubmit={submitNewFolder}
        />
      ) : null}

      {dialog?.kind === 'newfile' ? (
        <NewFileDialog
          parent={dialogBasePath}
          onCancel={() => setDialog(null)}
          onSubmit={submitNewFile}
        />
      ) : null}

      {dialog?.kind === 'delete' ? (
        <DeleteDialog
          entries={dialog.entries}
          initialPermanent={dialog.permanent}
          onCancel={() => setDialog(null)}
          onSubmit={submitDelete}
          onForceSubmit={submitForceDelete}
        />
      ) : null}

      {usageOpen ? (
        <UsagePanel
          rootPath={displayPath}
          onOpenLocation={(path) => {
            setUsageOpen(false)
            navigate(path)
          }}
          onClose={() => setUsageOpen(false)}
        />
      ) : null}

      {operationProgress ? (
        <OperationPanel
          progress={operationProgress}
          onCancel={() => {
            if (operationIdRef.current) {
              void window.trove.cancelFileOperation(operationIdRef.current)
            }
          }}
        />
      ) : null}

      {conflictState ? (
        <ConflictDialog
          conflicts={conflictState.conflicts}
          onCancel={() => setConflictState(null)}
          onChoose={(policy) => {
            const state = conflictState
            setConflictState(null)
            if (state) {
              void runFileOperation(state.kind, state.paths, state.destination, policy)
            }
          }}
        />
      ) : null}

      <UpdateNotice />
      <Toast toast={toast} onDismiss={dismissToast} />
    </div>
  )
}
