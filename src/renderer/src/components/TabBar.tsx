import { useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  Clock3,
  Copy,
  File,
  Folder,
  HardDrive,
  Pin,
  PinOff,
  Plus,
  Star,
  X
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { DriveInfo, QuickAccessItem } from '../../../shared/types'
import { basenamePath, formatBytes, samePath } from '../lib/format'
import { quickAccessIcon } from '../lib/quick-access'
import { ContextMenu, type MenuEntry } from './ContextMenu'

export interface TabItem {
  id: string
  title: string
  path: string
  loading: boolean
  error: string | null
}

interface TabBarProps {
  tabs: TabItem[]
  activeId: string
  quickAccess: QuickAccessItem[]
  pinnedFolders: string[]
  recentFolders: string[]
  pinnedKinds: Record<string, boolean>
  drives: DriveInfo[]
  currentPath: string
  onActivate: (id: string) => void
  onClose: (id: string) => void
  onNewTab: () => void
  onNavigate: (path: string) => void
  onOpenPinned: (path: string) => void
  onOpenNewTab: (path: string) => void
  onDuplicate: (id: string) => void
  onCloseOthers: (id: string) => void
  onTogglePin: (path: string) => void
  pinnedTabIds: Set<string>
  onToggleTabPin: (id: string) => void
}

interface TabMenuState {
  x: number
  y: number
  tabId: string
}

export function TabBar({
  tabs,
  activeId,
  quickAccess,
  pinnedFolders,
  recentFolders,
  pinnedKinds,
  drives,
  currentPath,
  onActivate,
  onClose,
  onNewTab,
  onNavigate,
  onOpenPinned,
  onOpenNewTab,
  onDuplicate,
  onCloseOthers,
  onTogglePin,
  pinnedTabIds,
  onToggleTabPin
}: TabBarProps) {
  const [menu, setMenu] = useState<TabMenuState | null>(null)
  const [quickOpen, setQuickOpen] = useState(false)
  const quickButtonRef = useRef<HTMLButtonElement>(null)
  const quickPanelRef = useRef<HTMLDivElement>(null)
  const tabScrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!quickOpen) return
    const onPointerDown = (event: MouseEvent): void => {
      const target = event.target as Node
      if (quickPanelRef.current?.contains(target)) return
      if (quickButtonRef.current?.contains(target)) return
      setQuickOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setQuickOpen(false)
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [quickOpen])

  const menuTab = menu ? tabs.find((tab) => tab.id === menu.tabId) : null
  const menuTabPinned = Boolean(
    menuTab && pinnedFolders.some((path) => samePath(path, menuTab.path))
  )
  const menuTabLocked = Boolean(menuTab && pinnedTabIds.has(menuTab.id))
  const menuItems: MenuEntry[] = []
  if (menuTab) {
    menuItems.push(
      {
        id: 'new-tab',
        label: '新建标签页',
        icon: Plus,
        shortcut: 'Ctrl T',
        onSelect: onNewTab
      },
      {
        id: 'duplicate',
        label: '复制标签页',
        icon: Copy,
        onSelect: () => onDuplicate(menuTab.id)
      },
      { separator: true },
      {
        id: 'pin-tab',
        label: menuTabPinned ? '从快速访问移除' : '添加到快速访问',
        icon: menuTabPinned ? PinOff : Pin,
        onSelect: () => onTogglePin(menuTab.path)
      },
      { separator: true },
      {
        id: 'close',
        label: '关闭标签页',
        icon: X,
        shortcut: 'Ctrl W',
        disabled: menuTabLocked,
        onSelect: () => onClose(menuTab.id)
      },
      {
        id: 'close-others',
        label: '关闭其他标签页',
        icon: X,
        disabled: tabs.length <= 1,
        onSelect: () => onCloseOthers(menuTab.id)
      }
    )
  }

  const openPath = (path: string): void => {
    setQuickOpen(false)
    onNavigate(path)
  }

  const openPathInNewTab = (path: string): void => {
    setQuickOpen(false)
    onOpenNewTab(path)
  }

  const openPinnedPath = (path: string): void => {
    setQuickOpen(false)
    onOpenPinned(path)
  }

  const quickRows = (
    items: Array<{
      label: string
      path: string
      icon: LucideIcon
      meta?: string
      onSelect?: () => void
      allowNewTab?: boolean
    }>
  ) =>
    items.map((item) => {
      const Icon = item.icon
      return (
        <div className="quick-row" key={`${item.path}-${item.label}`}>
          <button
            className="quick-main"
            onClick={() => {
              if (item.onSelect) item.onSelect()
              else openPath(item.path)
            }}
            title={`${item.label}\n${item.path}`}
          >
            <Icon size={14.5} strokeWidth={1.6} className="quick-icon" />
            <span className="quick-label">{item.label}</span>
            {item.meta ? <span className="quick-meta">{item.meta}</span> : null}
          </button>
          {item.allowNewTab === false ? null : (
            <button
              className="quick-new"
              onClick={() => openPathInNewTab(item.path)}
              data-tip="在新标签页中打开"
              aria-label={`在新标签页中打开 ${item.label}`}
            >
              <Plus size={13} strokeWidth={1.9} />
            </button>
          )}
        </div>
      )
    })

  const excluded = new Set(
    [...pinnedFolders, ...quickAccess.map((item) => item.path)].map((path) => path.toLowerCase())
  )
  const recent = recentFolders
    .filter(
      (path) =>
        !excluded.has(path.toLowerCase()) && !samePath(path, currentPath)
    )
    .slice(0, 5)

  return (
    <div className="tabbar">
      <div
        className="tab-scroll"
        role="tablist"
        aria-label="打开的标签页"
        ref={tabScrollRef}
        onWheel={(event) => {
          if (!event.deltaY || !tabScrollRef.current) return
          tabScrollRef.current.scrollLeft += event.deltaY
        }}
      >
        {tabs.map((tab) => {
          const active = tab.id === activeId
          const pinned = pinnedTabIds.has(tab.id)
          return (
            <div
              key={tab.id}
              className={`tab ${active ? 'active' : ''} ${tab.error ? 'has-error' : ''} ${
                pinned ? 'is-pinned' : ''
              }`}
              role="tab"
              aria-selected={active}
              tabIndex={0}
              title={tab.path}
              onClick={() => onActivate(tab.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onActivate(tab.id)
                }
              }}
              onAuxClick={(event) => {
                if (event.button === 1) {
                  event.preventDefault()
                  if (!pinned) onClose(tab.id)
                }
              }}
              onContextMenu={(event) => {
                event.preventDefault()
                onActivate(tab.id)
                setMenu({ x: event.clientX, y: event.clientY, tabId: tab.id })
              }}
            >
              <span className="tab-icon">
                {tab.loading ? (
                  <span className="tab-spinner" aria-hidden="true" />
                ) : (
                  <Folder size={13.5} strokeWidth={1.7} />
                )}
              </span>
              <span className="tab-title">{tab.title || '新标签页'}</span>
              <button
                className={`tab-pin ${pinned ? 'is-pinned' : ''}`}
                onClick={(event) => {
                  event.stopPropagation()
                  onToggleTabPin(tab.id)
                }}
                aria-label={pinned ? `取消固定 ${tab.title || '标签页'}` : `固定 ${tab.title || '标签页'}`}
                data-tip={pinned ? '取消固定标签页' : '固定标签页'}
                tabIndex={-1}
              >
                <Pin size={11} strokeWidth={1.9} />
              </button>
              <button
                className="tab-close"
                onClick={(event) => {
                  event.stopPropagation()
                  onClose(tab.id)
                }}
                disabled={pinned}
                aria-label={
                  pinned ? '固定标签页不能关闭' : `关闭 ${tab.title || '标签页'}`
                }
                title={pinned ? '固定标签页不能关闭' : undefined}
                tabIndex={-1}
              >
                <X size={12} strokeWidth={2} />
              </button>
            </div>
          )
        })}
        <button
          className="tab-new"
          onClick={onNewTab}
          data-tip="新建标签页  Ctrl+T"
          aria-label="新建标签页"
        >
          <Plus size={15} strokeWidth={1.9} />
        </button>
      </div>

      <div className="tabbar-right">
        <button
          ref={quickButtonRef}
          className={`quick-button ${quickOpen ? 'open' : ''}`}
          onClick={() => setQuickOpen((value) => !value)}
          aria-expanded={quickOpen}
          aria-label="快速访问"
          data-tip="快速访问"
        >
          <Star size={14} strokeWidth={1.7} />
          <span className="quick-button-label">快速访问</span>
          <ChevronDown size={11} strokeWidth={1.8} className="quick-chevron" />
        </button>
      </div>

      {quickOpen ? (
        <div
          className="quick-layer"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setQuickOpen(false)
          }}
        >
          <div className="quick-panel" ref={quickPanelRef}>
            <div className="quick-head">
              <div>
                <span className="quick-head-title">快速访问</span>
                <span className="quick-head-hint">点击在当前标签打开，＋ 新建标签页</span>
              </div>
              <button
                className="quick-close"
                onClick={() => setQuickOpen(false)}
                aria-label="关闭快速访问"
              >
                <X size={13} strokeWidth={1.9} />
              </button>
            </div>

            {pinnedFolders.length > 0 ? (
              <div className="quick-section">
                <div className="quick-section-title">快速访问</div>
                {quickRows(
                  pinnedFolders.map((path) => {
                    const isFile = pinnedKinds[path.toLowerCase()] === false
                    return {
                      label: basenamePath(path),
                      path,
                      icon: isFile ? File : Star,
                      onSelect: () => openPinnedPath(path),
                      allowNewTab: !isFile
                    }
                  })
                )}
              </div>
            ) : null}

            {recent.length > 0 ? (
              <div className="quick-section">
                <div className="quick-section-title">最近</div>
                {quickRows(
                  recent.map((path) => ({
                    label: basenamePath(path),
                    path,
                    icon: Clock3
                  }))
                )}
              </div>
            ) : null}

            <div className="quick-section">
              <div className="quick-section-title">快速访问</div>
              {quickRows(
                quickAccess.map((item) => ({
                  label: item.label,
                  path: item.path,
                  icon: quickAccessIcon(item.id)
                }))
              )}
            </div>

            {drives.length > 0 ? (
              <div className="quick-section">
                <div className="quick-section-title">驱动器</div>
                {quickRows(
                  drives.map((drive) => ({
                    label: `${drive.label}  ${drive.letter}`,
                    path: drive.path,
                    icon: HardDrive,
                    meta: drive.total > 0 ? `${formatBytes(drive.free)} 可用` : undefined
                  }))
                )}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {menu ? (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={menuItems}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </div>
  )
}
