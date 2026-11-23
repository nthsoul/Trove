import { useState } from 'react'
import {
  Clock3,
  EyeOff,
  HardDrive,
  Pin,
  PinOff,
  RefreshCw
} from 'lucide-react'
import type { DriveInfo, QuickAccessItem } from '../../../shared/types'
import { basenamePath, driveUsage, formatBytes, formatCount, isInside, samePath } from '../lib/format'
import { quickAccessIcon } from '../lib/quick-access'
import { ContextMenu, type MenuEntry } from './ContextMenu'

interface SidebarProps {
  quickAccess: QuickAccessItem[]
  pinnedFolders: string[]
  recentFolders: string[]
  pinnedKinds: Record<string, boolean>
  drives: DriveInfo[]
  scanning: boolean
  indexed: number
  currentPath: string
  onNavigate: (path: string) => void
  onOpenPinned: (path: string) => void
  onUnpin: (path: string) => void
  onPinDrop: (path: string) => void
  onReorderPinned: (source: string, target: string, position: 'before' | 'after') => void
  onRefreshDrives: () => void
  onHideDrive: (letter: string) => void
}

export function Sidebar({
  quickAccess,
  pinnedFolders,
  recentFolders,
  pinnedKinds,
  drives,
  scanning,
  indexed,
  currentPath,
  onNavigate,
  onOpenPinned,
  onUnpin,
  onPinDrop,
  onReorderPinned,
  onRefreshDrives,
  onHideDrive
}: SidebarProps) {
  const [dropActive, setDropActive] = useState(false)
  const [pinDrag, setPinDrag] = useState<string | null>(null)
  const [pinDrop, setPinDrop] = useState<{ path: string; position: 'before' | 'after' } | null>(
    null
  )
  const [driveMenu, setDriveMenu] = useState<{
    x: number
    y: number
    drive: DriveInfo
  } | null>(null)
  const excluded = new Set(
    [...pinnedFolders, ...quickAccess.map((item) => item.path)].map((path) => path.toLowerCase())
  )
  const recent = recentFolders
    .filter(
      (path) =>
        !excluded.has(path.toLowerCase()) &&
        !samePath(path, currentPath)
    )
    .slice(0, 6)

  return (
    <aside className="sidebar">
      <div className="sidebar-scroll">
        <section className="side-section drives-section">
          <div className="side-title">
            <span>驱动器</span>
            <button
              className="side-mini-button"
              onClick={onRefreshDrives}
              aria-label="刷新驱动器"
              data-tip="刷新驱动器"
            >
              <RefreshCw size={12} strokeWidth={1.8} />
            </button>
          </div>
          <div className="drive-list">
            {drives.map((drive) => {
              const active = isInside(currentPath, drive.path)
              const usage = driveUsage(drive)
              return (
                <button
                  key={drive.path}
                  className={`drive-item ${active ? 'active' : ''}`}
                  onClick={() => onNavigate(drive.path)}
                  onContextMenu={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    setDriveMenu({
                      x: event.clientX,
                      y: event.clientY,
                      drive
                    })
                  }}
                  title={`${drive.path}\n右键可隐藏此磁盘`}
                >
                  <div className="drive-head">
                    <HardDrive size={15} strokeWidth={1.6} className="side-icon" />
                    <span className="drive-label">{drive.label}</span>
                    <span className="drive-letter">{drive.letter}</span>
                  </div>
                  {drive.total > 0 ? (
                    <>
                      <div className="drive-meter" aria-hidden="true">
                        <span
                          className={`drive-meter-fill ${usage > 0.94 ? 'critical' : ''}`}
                          style={{ width: `${Math.max(2, usage * 100)}%` }}
                        />
                      </div>
                      <div className="drive-meta">
                        {formatBytes(drive.free)} 可用
                        <span className="drive-dot">·</span>
                        {formatBytes(drive.total)}
                      </div>
                    </>
                  ) : (
                    <div className="drive-meta">容量未知</div>
                  )}
                </button>
              )
            })}
            {drives.length === 0 ? <div className="side-empty">没有可用的驱动器</div> : null}
          </div>
        </section>

        <section
          className={`side-section pin-section ${dropActive ? 'drop-active' : ''}`}
          onDragOver={(event) => {
            const types = Array.from(event.dataTransfer.types)
            if (
              !types.includes('application/x-trove-pin') &&
              !types.includes('application/x-trove-folder')
            ) {
              return
            }
            event.preventDefault()
            event.dataTransfer.dropEffect = 'copy'
            setDropActive(true)
          }}
          onDragLeave={(event) => {
            if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
            setDropActive(false)
          }}
          onDrop={(event) => {
            event.preventDefault()
            setDropActive(false)
            const path =
              event.dataTransfer.getData('application/x-trove-pin') ||
              event.dataTransfer.getData('application/x-trove-folder')
            if (path) onPinDrop(path)
          }}
        >
          <div className="side-title">
            <span>快速访问</span>
            <span className="side-count">{pinnedFolders.length}</span>
          </div>
          <div className="side-list">
            {pinnedFolders.map((path) => {
              const active = isInside(currentPath, path)
              const dropPosition = pinDrop?.path === path ? pinDrop.position : null
              return (
                <div
                  key={path}
                  className={`side-pin-wrap ${pinDrag === path ? 'dragging' : ''} ${
                    dropPosition ? `drop-${dropPosition}` : ''
                  }`}
                  draggable
                  onDragStart={(event) => {
                    event.stopPropagation()
                    event.dataTransfer.effectAllowed = 'move'
                    event.dataTransfer.setData('application/x-trove-pinned', path)
                    setPinDrag(path)
                    setPinDrop(null)
                  }}
                  onDragOver={(event) => {
                    if (
                      !Array.from(event.dataTransfer.types).includes(
                        'application/x-trove-pinned'
                      )
                    ) {
                      return
                    }
                    event.preventDefault()
                    event.stopPropagation()
                    event.dataTransfer.dropEffect = 'move'
                    const rect = event.currentTarget.getBoundingClientRect()
                    const position: 'before' | 'after' =
                      event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
                    setPinDrop({ path, position })
                  }}
                  onDragLeave={(event) => {
                    if (
                      event.currentTarget.contains(event.relatedTarget as Node | null)
                    ) {
                      return
                    }
                    setPinDrop((previous) => (previous?.path === path ? null : previous))
                  }}
                  onDrop={(event) => {
                    if (
                      !Array.from(event.dataTransfer.types).includes(
                        'application/x-trove-pinned'
                      )
                    ) {
                      return
                    }
                    event.preventDefault()
                    event.stopPropagation()
                    const source = event.dataTransfer.getData('application/x-trove-pinned')
                    const position = dropPosition
                    setPinDrop(null)
                    setPinDrag(null)
                    if (source && position && source !== path) {
                      onReorderPinned(source, path, position)
                    }
                  }}
                  onDragEnd={() => {
                    setPinDrag(null)
                    setPinDrop(null)
                  }}
                >
                  <button
                    className={`side-item ${active ? 'active' : ''}`}
                    onClick={() => onOpenPinned(path)}
                    title={`${path}\n拖动可调整固定顺序`}
                  >
                    <Pin size={14} strokeWidth={1.7} className="side-icon pin-icon" />
                    <span className="side-label">{basenamePath(path)}</span>
                    {pinnedKinds[path.toLowerCase()] === false ? (
                      <span className="side-kind">文件</span>
                    ) : null}
                  </button>
                  <button
                    className="side-unpin"
                    onClick={() => onUnpin(path)}
                    aria-label={`从快速访问移除 ${basenamePath(path)}`}
                    data-tip="从快速访问移除"
                  >
                    <PinOff size={13} strokeWidth={1.7} />
                  </button>
                </div>
              )
            })}
            {pinnedFolders.length === 0 ? (
              <div className="pin-empty">
                <Pin size={13} strokeWidth={1.6} />
                拖动文件夹到这里固定
              </div>
            ) : null}
          </div>
        </section>

        

        <section className="side-section">
          <div className="side-title">
            <span>常用位置</span>
          </div>
          <div className="side-list">
            {quickAccess.map((item) => {
              const Icon = quickAccessIcon(item.id)
              const active = samePath(currentPath, item.path)
              return (
                <button
                  key={item.id}
                  className={`side-item ${active ? 'active' : ''}`}
                  onClick={() => onNavigate(item.path)}
                  title={item.path}
                >
                  <Icon size={15.5} strokeWidth={1.6} className="side-icon" />
                  <span className="side-label">{item.label}</span>
                </button>
              )
            })}
          </div>
        </section>

        {recent.length > 0 ? (
          <section className="side-section">
            <div className="side-title">
              <span>最近</span>
            </div>
            <div className="side-list">
              {recent.map((path) => (
                <button
                  key={path}
                  className={`side-item ${samePath(currentPath, path) ? 'active' : ''}`}
                  onClick={() => onNavigate(path)}
                  title={path}
                >
                  <Clock3 size={14.5} strokeWidth={1.6} className="side-icon" />
                  <span className="side-label">{basenamePath(path)}</span>
                </button>
              ))}
            </div>
          </section>
        ) : null}

        
      </div>

      <div className={`side-foot ${scanning ? 'is-scanning' : ''}`}>
        <span className={`pulse-dot ${scanning ? 'is-scanning' : ''}`} aria-hidden="true" />
        <span>{scanning ? '扫描中' : '扫描完成'}</span>
        {indexed > 0 ? <span className="side-foot-count">{formatCount(indexed)} 项</span> : null}
      </div>

      {driveMenu ? (
        <ContextMenu
          x={driveMenu.x}
          y={driveMenu.y}
          items={
            [
              {
                id: 'hide-drive',
                label: `隐藏 ${driveMenu.drive.letter} 磁盘`,
                icon: EyeOff,
                onSelect: () => {
                  onHideDrive(driveMenu.drive.letter)
                  setDriveMenu(null)
                }
              }
            ] as MenuEntry[]
          }
          onClose={() => setDriveMenu(null)}
        />
      ) : null}
    </aside>
  )
}
