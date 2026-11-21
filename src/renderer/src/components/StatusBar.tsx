import { formatBytes, formatCount } from '../lib/format'

interface StatusBarProps {
  itemCount: number
  selectedCount: number
  selectedBytes: number
  selectedUnknown: number
  knownBytes: number
  pendingFolders: number
  unknownFolders: number
  errors: number
  loading: boolean
  hiddenCount: number
  showHidden: boolean
}

export function StatusBar({
  itemCount,
  selectedCount,
  selectedBytes,
  selectedUnknown,
  knownBytes,
  pendingFolders,
  unknownFolders,
  errors,
  loading,
  hiddenCount,
  showHidden
}: StatusBarProps) {
  return (
    <footer className="statusbar">
      <div className="status-left">
        {loading ? (
          <span className="status-loading">
            <span className="mini-spinner" aria-hidden="true" />
            正在读取…
          </span>
        ) : (
          <span>{formatCount(itemCount)} 个项目</span>
        )}
        {selectedCount > 0 ? (
          <>
            <span className="status-dot" aria-hidden="true" />
            <span className="status-selected">已选择 {formatCount(selectedCount)} 项</span>
            {selectedBytes > 0 || selectedUnknown === 0 ? (
              <span className="status-bytes">{formatBytes(selectedBytes)}</span>
            ) : null}
            {selectedUnknown > 0 && selectedBytes > 0 ? (
              <span className="status-faint">+ 统计中</span>
            ) : null}
          </>
        ) : null}
        {errors > 0 ? (
          <>
            <span className="status-dot" aria-hidden="true" />
            <span className="status-faint">{errors} 项无法读取</span>
          </>
        ) : null}
        {hiddenCount > 0 && !showHidden ? (
          <>
            <span className="status-dot" aria-hidden="true" />
            <span className="status-faint">已隐藏 {formatCount(hiddenCount)} 项 · Ctrl+H</span>
          </>
        ) : null}
      </div>

      <div className="status-right">
        {pendingFolders > 0 ? (
          <>
            <span className="status-loading">
              <span className="mini-spinner" aria-hidden="true" />
              正在统计 {pendingFolders} 个文件夹
            </span>
            <span className="status-dot" aria-hidden="true" />
          </>
        ) : null}
        <span className="status-total">
          {pendingFolders > 0 ? '已统计' : '总计'} {formatBytes(knownBytes)}
        </span>
        {unknownFolders > 0 ? (
          <span className="status-faint">· {unknownFolders} 个未计入</span>
        ) : null}
      </div>
    </footer>
  )
}
