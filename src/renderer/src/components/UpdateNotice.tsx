import { useEffect, useState } from 'react'
import { Download, RefreshCw, Rocket, X } from 'lucide-react'
import type { UpdateStatus } from '../../../shared/types'

export function UpdateNotice() {
  const [status, setStatus] = useState<UpdateStatus>({ state: 'idle' })
  const [dismissed, setDismissed] = useState<string | null>(null)

  useEffect(() => {
    void window.trove.getUpdateStatus().then(setStatus)
    return window.trove.onUpdateStatus((next) => {
      setStatus(next)
      if (next.state === 'available') setDismissed(null)
    })
  }, [])

  if (status.state === 'idle' || status.state === 'checking') return null
  if (status.state === 'not-available') return null
  if (dismissed === status.state) return null

  const version = status.version ? ` v${status.version}` : ''

  return (
    <aside className="update-notice" role="status" aria-live="polite">
      <div className="update-notice-head">
        <div className="update-notice-title">
          {status.state === 'error' ? '检查更新失败' : status.state === 'downloaded' ? '更新已就绪' : '发现新版本'}
          {version}
        </div>
        <button
          className="update-notice-close"
          onClick={() => setDismissed(status.state)}
          aria-label="关闭"
        >
          <X size={13} strokeWidth={1.8} />
        </button>
      </div>

      {status.state === 'available' ? (
        <>
          <p>Trove{version} 已发布，可以下载后重启更新。</p>
          <div className="update-notice-actions">
            <button className="btn" onClick={() => setDismissed('available')}>
              稍后
            </button>
            <button className="btn primary" onClick={() => void window.trove.downloadUpdate()}>
              <Download size={13} strokeWidth={1.9} />
              下载更新
            </button>
          </div>
        </>
      ) : null}

      {status.state === 'downloading' ? (
        <>
          <p>正在下载 Trove{version}…</p>
          <div className="update-progress">
            <span style={{ width: `${Math.max(2, Math.min(100, status.percent ?? 0))}%` }} />
          </div>
          <div className="update-progress-label">{Math.round(status.percent ?? 0)}%</div>
        </>
      ) : null}

      {status.state === 'downloaded' ? (
        <>
          <p>Trove{version} 已下载完成，重启后生效。</p>
          <div className="update-notice-actions">
            <button className="btn" onClick={() => setDismissed('downloaded')}>
              稍后
            </button>
            <button className="btn primary" onClick={() => void window.trove.installUpdate()}>
              <Rocket size={13} strokeWidth={1.9} />
              重启并更新
            </button>
          </div>
        </>
      ) : null}

      {status.state === 'error' ? (
        <>
          <p>{status.message ?? '暂时无法连接更新服务器。'}</p>
          <div className="update-notice-actions">
            <button className="btn" onClick={() => setDismissed('error')}>
              关闭
            </button>
            <button className="btn primary" onClick={() => void window.trove.checkForUpdates()}>
              <RefreshCw size={13} strokeWidth={1.9} />
              重新检查
            </button>
          </div>
        </>
      ) : null}
    </aside>
  )
}
