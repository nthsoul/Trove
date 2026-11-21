import { useEffect, useState } from 'react'
import { Archive, File, Folder, Search, X } from 'lucide-react'
import type { ArchiveListing } from '../../../shared/types'
import { formatBytes, formatDate } from '../lib/format'

interface ArchivePanelProps {
  path: string
  onClose: () => void
}

export function ArchivePanel({ path, onClose }: ArchivePanelProps) {
  const [listing, setListing] = useState<ArchiveListing | null>(null)
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [extracting, setExtracting] = useState(false)
  const [extractedPath, setExtractedPath] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(null)
    void window.trove
      .listArchive(path)
      .then((next) => {
        if (alive) setListing(next)
      })
      .catch((reason: Error) => {
        if (alive) setError(reason.message)
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [path])

  const entries = (listing?.entries ?? [])
    .filter((entry) => entry.name.toLowerCase().includes(query.toLowerCase()))
    .slice(0, 1200)

  const extract = async (): Promise<void> => {
    const base = path.replace(/[\\/][^\\/]+$/, '')
    const name = path.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '') ?? 'archive'
    const destination = `${base}\\${name}_解压`
    setExtracting(true)
    setError(null)
    try {
      const result = await window.trove.extractArchive(path, destination)
      if (!result.ok) {
        setError(result.error ?? '解压失败。')
        return
      }
      setExtractedPath(result.path ?? destination)
    } finally {
      setExtracting(false)
    }
  }

  return (
    <div className="archive-overlay" onClick={onClose}>
      <div className="archive-panel" onClick={(event) => event.stopPropagation()}>
        <div className="archive-head">
          <div className="archive-heading">
            <span className="archive-icon">
              <Archive size={16} strokeWidth={1.7} />
            </span>
            <div>
              <div className="archive-title">{path.split(/[\\/]/).pop()}</div>
              <div className="archive-sub">
                {listing
                  ? `${listing.format} · ${listing.entries.length} 个条目 · ${formatBytes(
                      listing.totalBytes
                    )}`
                  : '读取压缩包…'}
              </div>
            </div>
          </div>
          <button className="icon-action" onClick={onClose} aria-label="关闭">
            <X size={16} strokeWidth={1.8} />
          </button>
        </div>

        <div className="archive-toolbar">
          <label className="archive-search">
            <Search size={14} strokeWidth={1.7} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="筛选压缩包内容"
              spellCheck={false}
            />
          </label>
          <button className="btn" onClick={() => void extract()} disabled={extracting}>
            {extracting ? '解压中…' : '解压到当前文件夹'}
          </button>
          {extractedPath ? (
            <button className="btn primary" onClick={() => void window.trove.openPath(extractedPath)}>
              打开解压目录
            </button>
          ) : null}
        </div>

        {error ? <div className="archive-state error">{error}</div> : null}
        {loading ? <div className="archive-state">正在读取压缩包…</div> : null}
        {!loading && !error ? (
          <div className="archive-list">
            <div className="archive-row archive-row-head">
              <span />
              <span>名称</span>
              <span>修改日期</span>
              <span>大小</span>
            </div>
            {entries.map((entry) => (
              <div className="archive-row" key={`${entry.path}-${entry.name}`}>
                <span className="archive-glyph">
                  {entry.isDirectory ? (
                    <Folder size={14} strokeWidth={1.7} />
                  ) : (
                    <File size={14} strokeWidth={1.7} />
                  )}
                </span>
                <span className="archive-name" title={entry.path}>
                  {entry.path}
                </span>
                <span className="archive-date">{entry.mtimeMs ? formatDate(entry.mtimeMs) : ''}</span>
                <span className="archive-size">{entry.isDirectory ? '' : formatBytes(entry.size)}</span>
              </div>
            ))}
            {entries.length === 0 ? <div className="archive-state">没有匹配的条目</div> : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}
