import { useState } from 'react'
import { FilePlus2 } from 'lucide-react'
import { Modal } from './Modal'

interface NewFileDialogProps {
  parent: string
  onCancel: () => void
  onSubmit: (name: string) => Promise<string | null>
}

export function NewFileDialog({ parent, onCancel, onSubmit }: NewFileDialogProps) {
  const [name, setName] = useState('新建文本文档.txt')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (): Promise<void> => {
    if (!name.trim()) {
      setError('名称不能为空。')
      return
    }
    setBusy(true)
    const message = await onSubmit(name.trim())
    setBusy(false)
    if (message) setError(message)
  }

  return (
    <Modal
      title="新建文件"
      description={parent}
      onClose={busy ? () => undefined : onCancel}
      footer={
        <>
          <button className="btn" onClick={onCancel} disabled={busy}>
            取消
          </button>
          <button className="btn primary" onClick={() => void submit()} disabled={busy || !name.trim()}>
            {busy ? '正在创建…' : '创建'}
          </button>
        </>
      }
    >
      <div className="input-with-icon">
        <FilePlus2 size={22} strokeWidth={1.6} />
        <input
          className="input"
          value={name}
          onChange={(event) => {
            setName(event.target.value)
            setError(null)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              void submit()
            }
          }}
          aria-label="文件名"
          spellCheck={false}
          data-autofocus
        />
      </div>
      {error ? <div className="form-error">{error}</div> : null}
    </Modal>
  )
}
