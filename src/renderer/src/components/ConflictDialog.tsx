import type { FileConflict } from '../../../shared/types'
import { Modal } from './Modal'

interface ConflictDialogProps {
  conflicts: FileConflict[]
  onCancel: () => void
  onChoose: (policy: 'replace' | 'skip' | 'rename') => void
}

export function ConflictDialog({ conflicts, onCancel, onChoose }: ConflictDialogProps) {
  return (
    <Modal
      title="目标位置已有同名项目"
      description={`有 ${conflicts.length} 个项目发生冲突，请选择处理方式。`}
      onClose={onCancel}
      footer={
        <>
          <button className="btn" onClick={onCancel}>
            取消
          </button>
          <button className="btn" onClick={() => onChoose('skip')}>
            跳过
          </button>
          <button className="btn" onClick={() => onChoose('rename')}>
            保留两者
          </button>
          <button className="btn danger" onClick={() => onChoose('replace')}>
            替换
          </button>
        </>
      }
    >
      <div className="conflict-list">
        {conflicts.slice(0, 20).map((conflict) => (
          <div className="conflict-row" key={conflict.target}>
            <span className="conflict-name">{conflict.name}</span>
            <span className="conflict-path" title={conflict.target}>
              {conflict.target}
            </span>
          </div>
        ))}
        {conflicts.length > 20 ? (
          <div className="conflict-more">还有 {conflicts.length - 20} 个项目…</div>
        ) : null}
      </div>
    </Modal>
  )
}
