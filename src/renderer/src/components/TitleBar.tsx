import { Pin, Settings, SquarePlus } from 'lucide-react'

interface TitleBarProps {
  isPinned: boolean
  onPin: () => void
  onNewWindow: () => void
  onSettings: () => void
  onHome: () => void
}

export function TitleBar({
  isPinned,
  onPin,
  onNewWindow,
  onSettings,
  onHome
}: TitleBarProps) {
  return (
    <header className={`titlebar ${isPinned ? 'is-pinned' : ''}`}>
      <button className="brand" onClick={onHome} aria-label="返回主目录" title="返回主目录">
        <span className="brand-mark" aria-hidden="true">
          <span className="brand-bar brand-bar-1" />
          <span className="brand-bar brand-bar-2" />
          <span className="brand-bar brand-bar-3" />
          <span className="brand-pin" />
        </span>
        <span className="brand-name">Trove</span>
        <span className="brand-divider" aria-hidden="true" />
        <span className="brand-sub">文件浏览器</span>
      </button>

      <div className="titlebar-actions">
        <button
          className={`tb-button ${isPinned ? 'active' : ''}`}
          onClick={onPin}
          data-tip={isPinned ? '取消置顶' : '窗口置顶'}
          aria-label={isPinned ? '取消窗口置顶' : '窗口置顶'}
          aria-pressed={isPinned}
        >
          <Pin size={15} strokeWidth={1.7} fill={isPinned ? 'currentColor' : 'none'} />
        </button>
        <button
          className="tb-button"
          onClick={onNewWindow}
          data-tip="新建窗口  Ctrl+N"
          aria-label="新建窗口"
        >
          <SquarePlus size={16} strokeWidth={1.6} />
        </button>
        <button
          className="tb-button"
          onClick={onSettings}
          data-tip="设置"
          aria-label="设置"
        >
          <Settings size={16} strokeWidth={1.6} />
        </button>
      </div>
    </header>
  )
}
