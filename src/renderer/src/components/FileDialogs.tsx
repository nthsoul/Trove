import { useEffect, useRef, useState } from 'react'
import type { FsEntry } from '../../../shared/types'
import { Modal } from './Modal'
import { FolderGlyph } from './FolderGlyph'
import { FileIcon } from './FileIcon'

interface RenameDialogProps {
  entry: FsEntry
  onCancel: () => void
  onSubmit: (name: string) => Promise<string | null>
}

export function RenameDialog({ entry, onCancel, onSubmit }: RenameDialogProps) {
  const baseName = entry.isDirectory
    ? entry.name
    : entry.name.slice(0, entry.name.length - entry.ext.length) || entry.name
  const [name, setName] = useState(entry.name)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const input = inputRef.current
    if (!input) return
    input.focus()
    input.setSelectionRange(0, baseName.length)
  }, [baseName])

  const submit = async (): Promise<void> => {
    const trimmed = name.trim()
    if (!trimmed) {
      setError('名称不能为空。')
      return
    }
    const finalName =
      entry.isDirectory || trimmed.includes('.') || !entry.ext ? trimmed : `${trimmed}${entry.ext}`
    setBusy(true)
    const message = await onSubmit(finalName)
    setBusy(false)
    if (message) setError(message)
  }

  return (
    <Modal
      title="重命名"
      description="输入一个新的名称。扩展名会自动保留。"
      onClose={busy ? () => undefined : onCancel}
      footer={
        <>
          <button className="btn" onClick={onCancel} disabled={busy}>
            取消
          </button>
          <button className="btn primary" onClick={() => void submit()} disabled={busy || !name.trim()}>
            {busy ? '正在重命名…' : '重命名'}
          </button>
        </>
      }
    >
      <div className="rename-preview">
        <span className="rename-icon">
          {entry.isDirectory ? <FolderGlyph size={22} /> : <FileIcon entry={entry} />}
        </span>
        <span className="rename-original">{entry.name}</span>
      </div>
      <input
        ref={inputRef}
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
        aria-label="新名称"
        spellCheck={false}
      />
      {error ? <div className="form-error">{error}</div> : null}
    </Modal>
  )
}

interface NewFolderDialogProps {
  parent: string
  onCancel: () => void
  onSubmit: (name: string) => Promise<string | null>
}

export function NewFolderDialog({ parent, onCancel, onSubmit }: NewFolderDialogProps) {
  const [name, setName] = useState('新建文件夹')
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
      title="新建文件夹"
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
        <FolderGlyph size={22} />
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
          aria-label="文件夹名称"
          spellCheck={false}
          data-autofocus
        />
      </div>
      {error ? <div className="form-error">{error}</div> : null}
    </Modal>
  )
}

interface DeleteDialogProps {
  entries: FsEntry[]
  initialPermanent?: boolean
  onCancel: () => void
  onSubmit: () => Promise<string | null>
  onForceSubmit: () => Promise<string | null>
}

export function DeleteDialog({
  entries,
  initialPermanent = false,
  onCancel,
  onSubmit,
  onForceSubmit
}: DeleteDialogProps) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [permanent, setPermanent] = useState(initialPermanent)

  const submit = async (): Promise<void> => {
    setBusy(true)
    const message = await onSubmit()
    setBusy(false)
    if (message) {
      setError(message)
      setPermanent(true)
    }
  }

  const forceSubmit = async (): Promise<void> => {
    setBusy(true)
    const message = await onForceSubmit()
    setBusy(false)
    if (message) setError(message)
  }

  const count = entries.length
  return (
    <Modal
      title={permanent ? `永久删除 ${count} 个项目？` : `将 ${count} 个项目移至回收站？`}
      description={
        permanent
          ? '回收站当前不可用。你可以取消，或永久删除这些项目。'
          : '这些项目会进入 Windows 回收站，可以在那里恢复。'
      }
      onClose={busy ? () => undefined : onCancel}
      footer={
        <>
          <button className="btn" onClick={onCancel} disabled={busy}>
            取消
          </button>
          {permanent ? (
            <button className="btn danger" onClick={() => void forceSubmit()} disabled={busy}>
              {busy ? '正在删除…' : '永久删除'}
            </button>
          ) : (
            <button
              className="btn primary"
              data-autofocus
              onClick={() => void submit()}
              disabled={busy}
            >
              {busy ? '正在移至回收站…' : '移至回收站'}
            </button>
          )}
        </>
      }
    >
      <div className="delete-list">
        {entries.slice(0, 6).map((entry) => (
          <div className="delete-row" key={entry.path} title={entry.path}>
            <span className="delete-glyph">
              {entry.isDirectory ? <FolderGlyph size={20} /> : <FileIcon entry={entry} />}
            </span>
            <span className="delete-name">{entry.name}</span>
          </div>
        ))}
        {entries.length > 6 ? (
          <div className="delete-more">以及另外 {entries.length - 6} 个项目</div>
        ) : null}
      </div>
      {error ? <div className="form-error">{error}</div> : null}
      {permanent ? (
        <div className="form-warning">永久删除不会经过回收站，无法恢复。</div>
      ) : null}
    </Modal>
  )
}
