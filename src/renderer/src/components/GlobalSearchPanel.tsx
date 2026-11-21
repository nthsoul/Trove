import { useEffect, useRef, useState } from 'react'
import { FolderSearch, Search, Square, X } from 'lucide-react'
import type { FsEntry, SearchProgress, SearchResult } from '../../../shared/types'
import { formatBytes, formatDate } from '../lib/format'
import { parseSearch } from '../lib/search'
import { FileIcon } from './FileIcon'

interface GlobalSearchPanelProps {
  rootPath: string
  onClose: () => void
  onOpenFolder: (path: string) => void
}

export function GlobalSearchPanel({ rootPath, onClose, onOpenFolder }: GlobalSearchPanelProps) {
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<'folder' | 'drive'>('folder')
  const [results, setResults] = useState<FsEntry[]>([])
  const [progress, setProgress] = useState<SearchProgress | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [truncated, setTruncated] = useState(false)
  const operationRef = useRef<string | null>(null)

  useEffect(() => {
    return window.trove.onSearchProgress((next) => {
      if (next.id === operationRef.current) setProgress(next)
    })
  }, [])

  const driveRoot = /^[A-Za-z]:[\\/]/.test(rootPath) ? `${rootPath.slice(0, 2)}\\` : rootPath
  const searchRoot = scope === 'drive' ? driveRoot : rootPath

  const start = async (): Promise<void> => {
    const trimmed = query.trim()
    if (!trimmed) return
    if (operationRef.current) await window.trove.cancelSearch(operationRef.current)
    const id = `search-${Date.now()}`
    operationRef.current = id
    setBusy(true)
    setError(null)
    setTruncated(false)
    setResults([])
    setProgress({ id, scanned: 0, found: 0, done: false, current: searchRoot })
    try {
      const filters = parseSearch(trimmed)
      const result: SearchResult = await window.trove.searchFiles(searchRoot, filters, true, id)
      setResults(result.entries)
      setTruncated(result.truncated)
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
      operationRef.current = null
    }
  }

  const cancel = (): void => {
    if (operationRef.current) void window.trove.cancelSearch(operationRef.current)
    setBusy(false)
  }

  const openEntry = (entry: FsEntry): void => {
    if (entry.isDirectory) onOpenFolder(entry.path)
    else void window.trove.openPath(entry.path)
  }

  return (
    <div className="search-overlay" onClick={onClose}>
      <div className="search-panel" onClick={(event) => event.stopPropagation()}>
        <div className="search-head">
          <div className="search-heading">
            <span className="search-icon-box">
              <FolderSearch size={16} strokeWidth={1.7} />
            </span>
            <div>
              <div className="search-title">递归 / 全局搜索</div>
              <div className="search-scope-path" title={searchRoot}>
                {searchRoot}
              </div>
            </div>
          </div>
          <button className="icon-action" onClick={onClose} aria-label="关闭搜索">
            <X size={16} strokeWidth={1.8} />
          </button>
        </div>

        <div className="search-toolbar">
          <label className="search-query">
            <Search size={14} strokeWidth={1.7} />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void start()
                if (event.key === 'Escape') onClose()
              }}
              placeholder="名称 / ext:md / type:image / size:>10mb / modified:today"
              spellCheck={false}
            />
          </label>
          <div className="scope-switch">
            <button
              className={scope === 'folder' ? 'active' : ''}
              onClick={() => setScope('folder')}
            >
              当前文件夹
            </button>
            <button
              className={scope === 'drive' ? 'active' : ''}
              onClick={() => setScope('drive')}
            >
              整个驱动器
            </button>
          </div>
          {busy ? (
            <button className="btn" onClick={cancel}>
              <Square size={12} /> 停止
            </button>
          ) : (
            <button className="btn primary" onClick={() => void start()} disabled={!query.trim()}>
              搜索
            </button>
          )}
        </div>

        {progress && busy ? (
          <div className="search-progress">
            已扫描 {progress.scanned.toLocaleString()} 项 · 找到 {progress.found} 项
            {progress.current ? ` · ${progress.current}` : ''}
          </div>
        ) : null}
        {error ? <div className="search-state error">{error}</div> : null}
        {!busy && !error && results.length === 0 ? (
          <div className="search-state">输入条件后按 Enter 开始搜索</div>
        ) : null}
        {truncated ? <div className="search-state">结果过多，仅显示前 2000 项。</div> : null}

        <div className="search-results">
          {results.map((entry) => (
            <button
              key={entry.path}
              className="search-result"
              onDoubleClick={() => openEntry(entry)}
              title={entry.path}
            >
              <span className="search-result-icon">
                <FileIcon entry={entry} />
              </span>
              <span className="search-result-main">
                <span className="search-result-name">{entry.name}</span>
                <span className="search-result-path">{entry.path}</span>
              </span>
              <span className="search-result-meta">
                {entry.isDirectory ? '文件夹' : formatBytes(entry.size)}
              </span>
              <span className="search-result-date">{formatDate(entry.mtimeMs)}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
