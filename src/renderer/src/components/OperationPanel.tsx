import type { FileOperationProgress } from '../../../shared/types'
import { formatBytes } from '../lib/format'

interface OperationPanelProps {
  progress: FileOperationProgress
  onCancel: () => void
}

export function OperationPanel({ progress, onCancel }: OperationPanelProps) {
  const percent =
    progress.totalBytes > 0
      ? Math.min(100, (progress.doneBytes / progress.totalBytes) * 100)
      : progress.totalFiles > 0
        ? Math.min(100, (progress.doneFiles / progress.totalFiles) * 100)
        : 0
  const label =
    progress.phase === 'scanning'
      ? '正在扫描'
      : progress.phase === 'done'
        ? '已完成'
        : progress.phase === 'cancelled'
          ? '已取消'
          : progress.phase === 'error'
            ? '操作失败'
            : progress.kind === 'copy'
              ? '正在复制'
              : '正在移动'

  return (
    <div className={`op-panel phase-${progress.phase}`}>
      <div className="op-head">
        <span className="op-title">{label}</span>
        <span className="op-count">
          {progress.doneFiles} / {progress.totalFiles}
        </span>
      </div>
      <div className="op-current" title={progress.current}>
        {progress.current || '准备中…'}
      </div>
      <div className="op-bar">
        <span className="op-bar-fill" style={{ width: `${percent}%` }} />
      </div>
      <div className="op-foot">
        <span>{formatBytes(progress.doneBytes)} / {formatBytes(progress.totalBytes)}</span>
        {progress.phase !== 'done' && progress.phase !== 'error' && progress.phase !== 'cancelled' ? (
          <button className="op-cancel" onClick={onCancel}>
            取消
          </button>
        ) : null}
      </div>
    </div>
  )
}
