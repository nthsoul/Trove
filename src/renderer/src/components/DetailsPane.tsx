import { useEffect } from 'react'
import type { ReactNode } from 'react'
import {
  Copy,
  ExternalLink,
  FolderOpen,
  Pin,
  PinOff,
  X
} from 'lucide-react'
import type { DirListing, FsEntry, FolderSizeInfo } from '../../../shared/types'
import {
  fileType,
  formatBytes,
  formatCompactBytes,
  formatCount,
  formatFullDate
} from '../lib/format'
import { FileIcon } from './FileIcon'
import { FolderGlyph } from './FolderGlyph'

interface DetailsPaneProps {
  open: boolean
  listing: DirListing | null
  selected: FsEntry[]
  sizes: Record<string, FolderSizeInfo>
  pinned: boolean
  onClose: () => void
  onOpen: (entry: FsEntry) => void
  onRequestSize: (path: string) => void
  onTogglePin: (entry: FsEntry) => void
  onReveal: (entry: FsEntry) => void
  onCopyPath: (path: string) => void
}

function MetaRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="meta-row">
      <span className="meta-label">{label}</span>
      <span className="meta-value">{children}</span>
    </div>
  )
}

function FolderSizeReadout({ info }: { info: FolderSizeInfo | undefined }) {
  if (!info) {
    return (
      <span className="size-readout pending">
        <span className="mini-spinner" aria-hidden="true" />
        计算中
      </span>
    )
  }
  if (info.status === 'error') {
    return <span className="size-readout muted">无法读取</span>
  }
  const compact = formatCompactBytes(info.bytes)
  return (
    <span className={`size-readout ${info.status === 'pending' ? 'pending' : ''}`}>
      <span className="size-number">{compact.value}</span>
      <span className="size-unit">{compact.unit}</span>
      {info.status === 'pending' ? <span className="mini-spinner" aria-hidden="true" /> : null}
    </span>
  )
}

export function DetailsPane({
  open,
  listing,
  selected,
  sizes,
  pinned,
  onClose,
  onOpen,
  onRequestSize,
  onTogglePin,
  onReveal,
  onCopyPath
}: DetailsPaneProps) {
  const single = selected.length === 1 ? selected[0] : null

  useEffect(() => {
    if (open && single?.isDirectory && !sizes[single.path]) onRequestSize(single.path)
  }, [open, single, sizes, onRequestSize])

  if (!open) return null

  const multiTotal = selected.reduce((total, entry) => {
    if (!entry.isDirectory) return total + entry.size
    const info = sizes[entry.path]
    return total + (info && info.status !== 'error' ? info.bytes : 0)
  }, 0)
  const multiUnknown = selected.filter((entry) => {
    if (!entry.isDirectory) return false
    const info = sizes[entry.path]
    return !info || info.status === 'error'
  }).length

  const folderStats = listing
    ? {
        items: listing.entries.length,
        files: listing.fileCount,
        folders: listing.folderCount,
        bytes: listing.fileBytes
      }
    : null

  return (
    <aside className="details-pane" aria-label="详细信息">
      <div className="details-head">
        <span>详细信息</span>
        <button
          className="details-close"
          onClick={onClose}
          aria-label="关闭详细信息面板"
          data-tip="关闭面板"
        >
          <X size={14} strokeWidth={1.8} />
        </button>
      </div>

      {single ? (
        <div className="details-body" key={single.path}>
          <div className="details-hero">
            <div className={`hero-art ${single.isDirectory ? 'is-folder' : ''}`}>
              {single.isDirectory ? (
                <FolderGlyph size={62} />
              ) : (
                <FileIcon entry={single} large preferThumbnail />
              )}
            </div>
            <h2 className="hero-name" title={single.name}>
              {single.name}
            </h2>
            <div className="hero-type">
              {fileType(single)}
              {single.isSymlink ? ' · 链接' : ''}
            </div>
            {single.isDirectory ? (
              <FolderSizeReadout info={sizes[single.path]} />
            ) : (
              <span className="size-readout">
                <span className="size-number">
                  {formatCompactBytes(single.size).value}
                </span>
                <span className="size-unit">{formatCompactBytes(single.size).unit}</span>
              </span>
            )}
            {single.isDirectory && sizes[single.path]?.status === 'partial' ? (
              <div className="hero-note">部分内容无法读取，大小可能不完整</div>
            ) : null}
          </div>

          <div className="detail-actions">
            <button className="btn primary wide" onClick={() => onOpen(single)}>
              <FolderOpen size={14} strokeWidth={1.8} />
              打开
            </button>
            <button
              className="icon-action"
              onClick={() => onReveal(single)}
              aria-label="在资源管理器中显示"
              data-tip="在资源管理器中显示"
            >
              <ExternalLink size={15} strokeWidth={1.7} />
            </button>
            <button
              className="icon-action"
              onClick={() => onCopyPath(single.path)}
              aria-label="复制路径"
              data-tip="复制路径"
            >
              <Copy size={15} strokeWidth={1.7} />
            </button>
            {single.isDirectory ? (
              <button
                className={`icon-action ${pinned ? 'active' : ''}`}
                onClick={() => onTogglePin(single)}
                aria-label={pinned ? '取消固定到边栏' : '固定到边栏'}
                data-tip={pinned ? '取消固定' : '固定到边栏'}
              >
                {pinned ? (
                  <PinOff size={15} strokeWidth={1.7} />
                ) : (
                  <Pin size={15} strokeWidth={1.7} />
                )}
              </button>
            ) : null}
          </div>

          <div className="meta-section">
            <MetaRow label="类型">{fileType(single)}</MetaRow>
            <MetaRow label="大小">
              {single.isDirectory
                ? sizes[single.path]
                  ? formatBytes(sizes[single.path].bytes)
                  : '计算中'
                : formatBytes(single.size)}
            </MetaRow>
            {single.isDirectory ? (
              <MetaRow label="包含">
                {sizes[single.path] && sizes[single.path].status !== 'error'
                  ? `${formatCount(sizes[single.path].files)} 个文件 · ${formatCount(
                      sizes[single.path].folders
                    )} 个文件夹`
                  : '—'}
              </MetaRow>
            ) : null}
            <MetaRow label="修改时间">{formatFullDate(single.mtimeMs)}</MetaRow>
            <MetaRow label="创建时间">{formatFullDate(single.birthtimeMs)}</MetaRow>
            <MetaRow label="扩展名">
              {single.isDirectory ? '—' : single.ext ? single.ext.slice(1).toUpperCase() : '—'}
            </MetaRow>
            <MetaRow label="位置">
              <button
                className="path-link"
                onClick={() => onCopyPath(single.path)}
                title={`${single.path}\n点击复制`}
              >
                {single.path}
              </button>
            </MetaRow>
          </div>
        </div>
      ) : selected.length > 1 ? (
        <div className="details-body">
          <div className="details-hero multi">
            <div className="multi-count">{selected.length}</div>
            <div className="hero-type">个项目已选择</div>
            <span className="size-readout">
              <span className="size-number">{formatCompactBytes(multiTotal).value}</span>
              <span className="size-unit">{formatCompactBytes(multiTotal).unit}</span>
            </span>
            {multiUnknown > 0 ? (
              <div className="hero-note">还有 {multiUnknown} 个文件夹正在统计</div>
            ) : null}
          </div>
          <div className="detail-actions">
            <button className="btn primary wide" onClick={() => onOpen(selected[0])}>
              <FolderOpen size={14} strokeWidth={1.8} />
              打开第一项
            </button>
            <button
              className="icon-action"
              onClick={() => onCopyPath(selected.map((entry) => entry.path).join('\r\n'))}
              aria-label="复制所有路径"
              data-tip="复制所有路径"
            >
              <Copy size={15} strokeWidth={1.7} />
            </button>
          </div>
          <div className="meta-section">
            {selected.slice(0, 8).map((entry) => (
              <div className="multi-row" key={entry.path} title={entry.path}>
                <FileIcon entry={entry} />
                <span>{entry.name}</span>
              </div>
            ))}
            {selected.length > 8 ? (
              <div className="multi-more">以及另外 {selected.length - 8} 个项目</div>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="details-body empty">
          <div className="details-hero current-folder">
            <div className="hero-art is-folder">
              <FolderGlyph size={62} />
            </div>
            <h2 className="hero-name" title={listing?.path}>
              {listing?.name || '此电脑'}
            </h2>
            <div className="hero-type">当前文件夹</div>
          </div>

          {folderStats ? (
            <div className="folder-stats">
              <div className="stat">
                <span className="stat-value">{formatCount(folderStats.items)}</span>
                <span className="stat-label">项目</span>
              </div>
              <div className="stat">
                <span className="stat-value">{formatCount(folderStats.files)}</span>
                <span className="stat-label">文件</span>
              </div>
              <div className="stat">
                <span className="stat-value">{formatCount(folderStats.folders)}</span>
                <span className="stat-label">文件夹</span>
              </div>
              <div className="stat wide">
                <span className="stat-value">{formatBytes(folderStats.bytes)}</span>
                <span className="stat-label">文件总大小</span>
              </div>
            </div>
          ) : null}

          <div className="meta-section">
            <MetaRow label="位置">
              <button
                className="path-link"
                onClick={() => onCopyPath(listing?.path ?? '')}
                title={listing?.path}
              >
                {listing?.path || '—'}
              </button>
            </MetaRow>
            <MetaRow label="提示">
              选择文件或文件夹查看大小、日期与完整路径。
            </MetaRow>
          </div>
        </div>
      )}
    </aside>
  )
}
