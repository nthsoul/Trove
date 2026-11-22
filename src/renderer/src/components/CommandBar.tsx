import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Columns2,
  Eye,
  EyeOff,
  LayoutGrid,
  Loader2,
  PanelRight,
  Pencil,
  PieChart,
  RefreshCw,
  Rows3,
  Search,
  SquareTerminal,
  X
} from 'lucide-react'
import type { ViewMode } from '../../../shared/types'
import { buildBreadcrumbs, samePath } from '../lib/format'

interface CommandBarProps {
  path: string
  canGoBack: boolean
  canGoForward: boolean
  canGoUp: boolean
  loading: boolean
  query: string
  view: ViewMode
  detailsOpen: boolean
  showHidden: boolean
  splitOpen: boolean
  terminalOpen: boolean
  searching: boolean
  searchScope: 'current' | 'global'
  searchRef: RefObject<HTMLInputElement | null>
  addressFocusToken: number
  onBack: () => void
  onForward: () => void
  onUp: () => void
  onNavigate: (path: string) => void
  onRefresh: () => void
  onQueryChange: (query: string) => void
  onViewChange: (view: ViewMode) => void
  onToggleDetails: () => void
  onToggleHidden: () => void
  onToggleSplit: () => void
  onToggleUsage: () => void
  onToggleTerminal: () => void
  onToggleSearchScope: () => void
}

export function CommandBar({
  path,
  canGoBack,
  canGoForward,
  canGoUp,
  loading,
  query,
  view,
  detailsOpen,
  showHidden,
  splitOpen,
  terminalOpen,
  searching,
  searchScope,
  searchRef,
  addressFocusToken,
  onBack,
  onForward,
  onUp,
  onNavigate,
  onRefresh,
  onQueryChange,
  onViewChange,
  onToggleDetails,
  onToggleHidden,
  onToggleSplit,
  onToggleUsage,
  onToggleTerminal,
  onToggleSearchScope
}: CommandBarProps) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(path)
  const addressRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setValue(path)
  }, [path])

  useEffect(() => {
    if (addressFocusToken === 0) return
    setEditing(true)
    const timer = window.setTimeout(() => {
      addressRef.current?.focus()
      addressRef.current?.select()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [addressFocusToken])

  useEffect(() => {
    if (!editing) return
    const input = addressRef.current
    if (!input) return
    input.focus()
    input.select()
  }, [editing])

  const crumbs = buildBreadcrumbs(path)
  const MAX_VISIBLE = splitOpen ? 3 : 7
  const visibleCrumbs =
    crumbs.length <= MAX_VISIBLE
      ? crumbs
      : [crumbs[0], ...crumbs.slice(crumbs.length - (MAX_VISIBLE - 1))]

  const submit = async (): Promise<void> => {
    const input = value.trim()
    if (!input) {
      setEditing(false)
      return
    }
    try {
      const resolved = await window.trove.resolvePath(input)
      setEditing(false)
      onNavigate(resolved)
    } catch {
      setEditing(false)
    }
  }

  return (
    <div className={`commandbar ${splitOpen ? 'compact' : ''}`}>
      <div className="command-row command-row-main">
      <div className="nav-group">
        <button
          className="nav-button"
          onClick={onBack}
          disabled={!canGoBack}
          data-tip="后退  Alt+←"
          aria-label="后退"
        >
          <ArrowLeft size={16} strokeWidth={1.7} />
        </button>
        <button
          className="nav-button"
          onClick={onForward}
          disabled={!canGoForward}
          data-tip="前进  Alt+→"
          aria-label="前进"
        >
          <ArrowRight size={16} strokeWidth={1.7} />
        </button>
        <button
          className="nav-button"
          onClick={onUp}
          disabled={!canGoUp}
          data-tip="上一级  Backspace"
          aria-label="上一级"
        >
          <ArrowUp size={16} strokeWidth={1.7} />
        </button>
      </div>

      <div className="crumb-divider" aria-hidden="true" />

      {editing ? (
        <div className="address-editing">
          <input
            ref={addressRef}
            className="address-input"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void submit()
              } else if (event.key === 'Escape') {
                setEditing(false)
                setValue(path)
              }
            }}
            onBlur={() => {
              window.setTimeout(() => {
                if (!addressRef.current) return
                if (document.activeElement !== addressRef.current) setEditing(false)
              }, 100)
            }}
            spellCheck={false}
            aria-label="路径"
          />
        </div>
      ) : (
        <div
          className="crumbs"
          onDoubleClick={(event) => {
            if (event.target === event.currentTarget) setEditing(true)
          }}
          title="双击或按 Ctrl+L 编辑路径"
        >
          {crumbs.length > MAX_VISIBLE ? (
            <>
              <button
                className="crumb"
                onClick={() => onNavigate(crumbs[0].path)}
                title={crumbs[0].path}
              >
                {crumbs[0].label}
              </button>
              <span className="crumb-sep" aria-hidden="true">
                ›
              </span>
              <span
                className="crumb-ellipsis"
                title={`还有 ${crumbs.length - MAX_VISIBLE} 级`}
              >
                …
              </span>
              <span className="crumb-sep" aria-hidden="true">
                ›
              </span>
            </>
          ) : null}
          {visibleCrumbs
            .slice(crumbs.length > MAX_VISIBLE ? 1 : 0)
            .map((crumb, index, list) => {
              const isLast = index === list.length - 1
              return (
                <span className="crumb-part" key={`${crumb.path}-${index}`}>
                  <button
                    className={`crumb ${isLast ? 'current' : ''}`}
                    onClick={() => {
                      if (!samePath(crumb.path, path)) onNavigate(crumb.path)
                    }}
                    title={crumb.path}
                  >
                    {crumb.label}
                  </button>
                  {!isLast ? (
                    <span className="crumb-sep" aria-hidden="true">
                      ›
                    </span>
                  ) : null}
                </span>
              )
            })}
          <button
            className="crumb-edit"
            onClick={() => setEditing(true)}
            aria-label="编辑路径"
            data-tip="编辑路径  Ctrl+L"
          >
            <Pencil size={12} strokeWidth={1.7} />
          </button>
        </div>
      )}

      <div className="command-spacer" />

      <label className={`search-box ${query ? 'has-query' : ''}`}>
        {searching ? (
          <Loader2 size={14} strokeWidth={1.7} className="search-icon search-spinner" />
        ) : (
          <Search size={14} strokeWidth={1.7} className="search-icon" />
        )}
        <input
          ref={searchRef}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="搜索"
          spellCheck={false}
          title="搜索当前目录及子目录；支持 ext:md、type:image、size:>10mb、modified:today、-排除词"
          aria-label="递归搜索当前文件夹及子目录"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              onQueryChange('')
              event.currentTarget.blur()
            }
          }}
        />
        {query ? (
          <button
            className="search-clear"
            onClick={() => {
              onQueryChange('')
              searchRef.current?.focus()
            }}
            aria-label="清除搜索"
            tabIndex={-1}
          >
            <X size={12} strokeWidth={2} />
          </button>
        ) : null}
        <button
          type="button"
          className={`search-scope ${searchScope === 'global' ? 'is-global' : ''}`}
          onMouseDown={(event) => {
            event.preventDefault()
            event.stopPropagation()
          }}
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            onToggleSearchScope()
          }}
          title={
            searchScope === 'current'
              ? '当前范围：当前目录及子目录；点击切换到全局'
              : '当前范围：整个驱动器；点击切换到当前目录'
          }
          aria-label={searchScope === 'current' ? '切换到全局搜索' : '切换到当前目录搜索'}
        >
          {searchScope === 'current' ? '当前' : '全局'}
        </button>
      </label>
      </div>

      <div className="command-row command-row-tools">
      <div className="view-switch" role="group" aria-label="视图">
        <button
          className={`view-button ${view === 'details' ? 'active' : ''}`}
          onClick={() => onViewChange('details')}
          data-tip="详细信息"
          aria-label="详细信息视图"
          aria-pressed={view === 'details'}
        >
          <Rows3 size={15} strokeWidth={1.7} />
        </button>
        <button
          className={`view-button ${view === 'grid' ? 'active' : ''}`}
          onClick={() => onViewChange('grid')}
          data-tip="大图标"
          aria-label="大图标视图"
          aria-pressed={view === 'grid'}
        >
          <LayoutGrid size={15} strokeWidth={1.7} />
        </button>
      </div>

      <button
        className={`nav-button ${showHidden ? 'active-soft' : ''}`}
        onClick={onToggleHidden}
        data-tip={showHidden ? '隐藏隐藏文件  Ctrl+H' : '显示隐藏文件  Ctrl+H'}
        aria-label={showHidden ? '隐藏隐藏文件' : '显示隐藏文件'}
        aria-pressed={showHidden}
      >
        {showHidden ? (
          <Eye size={16} strokeWidth={1.7} />
        ) : (
          <EyeOff size={16} strokeWidth={1.7} />
        )}
      </button>

      <button
        className={`nav-button ${splitOpen ? 'active-soft' : ''}`}
        onClick={onToggleSplit}
        data-tip={splitOpen ? '关闭双栏分屏' : '双栏分屏'}
        aria-label={splitOpen ? '关闭双栏分屏' : '打开双栏分屏'}
        aria-pressed={splitOpen}
      >
        <Columns2 size={16} strokeWidth={1.7} />
      </button>

      <button
        className="nav-button"
        onClick={onToggleUsage}
        data-tip="磁盘占用分析"
        aria-label="磁盘占用分析"
      >
        <PieChart size={16} strokeWidth={1.7} />
      </button>

      <button
        className={`nav-button ${terminalOpen ? 'active-soft' : ''}`}
        onClick={onToggleTerminal}
        data-tip={terminalOpen ? '关闭终端面板' : '终端面板'}
        aria-label={terminalOpen ? '关闭终端面板' : '打开终端面板'}
        aria-pressed={terminalOpen}
      >
        <SquareTerminal size={16} strokeWidth={1.7} />
      </button>

      <button
        className={`nav-button details-toggle ${detailsOpen ? 'active-soft' : ''}`}
        onClick={onToggleDetails}
        data-tip="详细信息面板"
        aria-label="切换详细信息面板"
        aria-pressed={detailsOpen}
      >
        <PanelRight size={16} strokeWidth={1.7} />
      </button>

      <button
        className={`nav-button refresh-button ${loading ? 'spinning' : ''}`}
        onClick={onRefresh}
        data-tip="刷新  F5"
        aria-label="刷新"
      >
        <RefreshCw size={15} strokeWidth={1.7} />
      </button>
      </div>
    </div>
  )
}
