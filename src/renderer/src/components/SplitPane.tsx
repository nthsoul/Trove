import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, ArrowUp, RotateCw, X } from 'lucide-react'
import type { DirListing, FsEntry } from '../../../shared/types'
import { fileType, formatBytes, formatDate } from '../lib/format'
import { FileIcon } from './FileIcon'

interface SplitPaneProps {
  initialPath: string
  onClose: () => void
}

export function SplitPane({ initialPath, onClose }: SplitPaneProps) {
  const [history, setHistory] = useState<string[]>([initialPath])
  const [index, setIndex] = useState(0)
  const [listing, setListing] = useState<DirListing | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const path = history[index]

  const load = useCallback(
    async (target: string, replace = false): Promise<void> => {
      setLoading(true)
      setError(null)
      try {
        const next = await window.trove.listDirectory(target)
        setListing(next)
        setSelected(null)
        if (replace) {
          setHistory((previous) => {
            const copy = previous.slice(0, index + 1)
            copy[index] = next.path
            return copy
          })
        }
      } catch (reason) {
        setError((reason as Error).message)
      } finally {
        setLoading(false)
      }
    },
    [index]
  )

  useEffect(() => {
    void load(path)
  }, [path, load])

  const navigate = (target: string): void => {
    setHistory((previous) => {
      const next = previous.slice(0, index + 1)
      next.push(target)
      return next
    })
    setIndex((previous) => previous + 1)
  }

  const goBack = (): void => {
    if (index > 0) setIndex(index - 1)
  }
  const goUp = (): void => {
    if (listing?.parent) navigate(listing.parent)
  }
  const openEntry = (entry: FsEntry): void => {
    if (entry.isDirectory) navigate(entry.path)
    else void window.trove.openPath(entry.path)
  }

  return (
    <aside className="split-pane" aria-label="第二窗格">
      <div className="split-head">
        <div className="split-title">第二窗格</div>
        <div className="split-tools">
          <button
            className="icon-action"
            onClick={goBack}
            disabled={index === 0}
            aria-label="后退"
            data-tip="后退"
          >
            <ArrowLeft size={14} strokeWidth={1.7} />
          </button>
          <button
            className="icon-action"
            onClick={goUp}
            disabled={!listing?.parent}
            aria-label="上一级"
            data-tip="上一级"
          >
            <ArrowUp size={14} strokeWidth={1.7} />
          </button>
          <button
            className="icon-action"
            onClick={() => void load(path, true)}
            aria-label="刷新"
            data-tip="刷新"
          >
            <RotateCw size={14} strokeWidth={1.7} />
          </button>
          <button className="icon-action" onClick={onClose} aria-label="关闭分屏" data-tip="关闭分屏">
            <X size={14} strokeWidth={1.7} />
          </button>
        </div>
      </div>
      <div className="split-path" title={path}>
        {path}
      </div>
      <div className="split-list" role="listbox">
        {loading ? <div className="split-empty">读取中…</div> : null}
        {error ? <div className="split-empty error">{error}</div> : null}
        {!loading && !error && listing?.entries.length === 0 ? (
          <div className="split-empty">空文件夹</div>
        ) : null}
        {!loading &&
          !error &&
          listing?.entries.map((entry) => (
            <div
              key={entry.path}
              className={`split-row ${selected === entry.path ? 'selected' : ''}`}
              role="option"
              aria-selected={selected === entry.path}
              title={entry.path}
              onClick={() => setSelected(entry.path)}
              onDoubleClick={() => openEntry(entry)}
            >
              <span className="split-icon">
                <FileIcon entry={entry} />
              </span>
              <span className="split-name">{entry.name}</span>
              <span className="split-meta">
                {entry.isDirectory ? fileType(entry) : formatBytes(entry.size)}
              </span>
              <span className="split-date">{formatDate(entry.mtimeMs)}</span>
            </div>
          ))}
      </div>
      <div className="split-foot">
        {listing ? `${listing.entries.length} 个项目` : ''}
        {selected ? ' · 双击打开' : ''}
      </div>
    </aside>
  )
}
