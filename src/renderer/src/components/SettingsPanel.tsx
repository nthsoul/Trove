import { useEffect, useState } from 'react'
import {
  Check,
  ExternalLink,
  Minus,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  Sun
} from 'lucide-react'
import type { AppSettings, DriveInfo, ThemeMode, UpdateStatus } from '../../../shared/types'
import { formatBytes } from '../lib/format'
import { Modal } from './Modal'

interface SettingsPanelProps {
  settings: AppSettings
  drives: DriveInfo[]
  version: string
  onUpdate: (patch: Partial<AppSettings>) => void
  onClose: () => void
}

const THEMES: Array<{ id: ThemeMode; label: string; icon: typeof Sun }> = [
  { id: 'light', label: '浅色', icon: Sun },
  { id: 'dark', label: '深色', icon: Moon },
  { id: 'system', label: '跟随系统', icon: Monitor }
]

function Switch({
  checked,
  onChange,
  label
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
}) {
  return (
    <button
      className={`switch ${checked ? 'on' : ''}`}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
    >
      <span className="switch-thumb" />
    </button>
  )
}

export function SettingsPanel({
  settings,
  drives,
  version,
  onUpdate,
  onClose
}: SettingsPanelProps) {
  const thresholdDrives = drives.filter(
    (drive) => !settings.hiddenDrives.includes(drive.letter.toUpperCase())
  )
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>({ state: 'idle' })
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    void window.trove.getUpdateStatus().then(setUpdateStatus)
    return window.trove.onUpdateStatus(setUpdateStatus)
  }, [])

  const checkUpdates = async (): Promise<void> => {
    setChecking(true)
    try {
      setUpdateStatus(await window.trove.checkForUpdates())
    } finally {
      setChecking(false)
    }
  }

  const updateText =
    updateStatus.state === 'checking' || checking
      ? '正在检查更新…'
      : updateStatus.state === 'not-available'
        ? `已是最新版本${updateStatus.version ? ` v${updateStatus.version}` : ''}`
        : updateStatus.state === 'available'
          ? `发现新版本${updateStatus.version ? ` v${updateStatus.version}` : ''}，关闭设置后可下载`
          : updateStatus.state === 'downloading'
            ? `正在下载更新 ${Math.round(updateStatus.percent ?? 0)}%`
            : updateStatus.state === 'downloaded'
              ? `新版本${updateStatus.version ? ` v${updateStatus.version}` : ''}已就绪，关闭设置后可重启更新`
              : updateStatus.state === 'error'
                ? updateStatus.message ?? '检查更新失败'
                : '启动时会自动检查更新'
  return (
    <Modal
      title="设置"
      description="让 Trove 更贴近你的使用习惯。"
      width={570}
      onClose={onClose}
      footer={
        <button className="btn" onClick={onClose}>
          完成
        </button>
      }
    >
      <section className="settings-section">
        <div className="settings-label">外观</div>
        <div className="theme-grid">
          {THEMES.map((theme) => {
            const Icon = theme.icon
            return (
              <button
                key={theme.id}
                className={`theme-card ${settings.theme === theme.id ? 'active' : ''}`}
                onClick={() => onUpdate({ theme: theme.id })}
                aria-pressed={settings.theme === theme.id}
              >
                <span className={`theme-preview ${theme.id}`}>
                  <span className="theme-preview-side" />
                  <span className="theme-preview-main">
                    <span />
                    <span />
                    <span />
                  </span>
                </span>
                <span className="theme-name">
                  <Icon size={13} strokeWidth={1.7} />
                  {theme.label}
                </span>
              </button>
            )
          })}
        </div>
      </section>

      <section className="settings-section">
        <div className="settings-label">浏览</div>
        <div className="settings-row">
          <div>
            <div className="settings-row-title">显示详细信息面板</div>
            <div className="settings-row-desc">在右侧查看所选文件的大小、日期和完整路径。</div>
          </div>
          <Switch
            checked={settings.detailsPane}
            onChange={(checked) => onUpdate({ detailsPane: checked })}
            label="显示详细信息面板"
          />
        </div>
        <div className="settings-row">
          <div>
            <div className="settings-row-title">显示隐藏文件</div>
            <div className="settings-row-desc">显示带隐藏或系统属性的项目；也可以按 Ctrl+H。</div>
          </div>
          <Switch
            checked={settings.showHidden}
            onChange={(checked) => onUpdate({ showHidden: checked })}
            label="显示隐藏文件"
          />
        </div>
        <div className="settings-row">
          <div>
            <div className="settings-row-title">默认视图</div>
            <div className="settings-row-desc">详细信息适合整理，大图标适合浏览图片。</div>
          </div>
          <div className="mini-segment">
            <button
              className={settings.view === 'details' ? 'active' : ''}
              onClick={() => onUpdate({ view: 'details' })}
            >
              列表
            </button>
            <button
              className={settings.view === 'grid' ? 'active' : ''}
              onClick={() => onUpdate({ view: 'grid' })}
            >
              图标
            </button>
          </div>
        </div>
      </section>

      <section className="settings-section">
        <div className="settings-label">启动</div>
        <div className="settings-row">
          <div>
            <div className="settings-row-title">开机自启动</div>
            <div className="settings-row-desc">登录 Windows 后自动启动 Trove，默认开启。</div>
          </div>
          <Switch
            checked={settings.autoLaunch}
            onChange={(checked) => onUpdate({ autoLaunch: checked })}
            label="开机自启动"
          />
        </div>
      </section>

      <section className="settings-section">
        <div className="settings-label">磁盘空间提醒</div>
        {thresholdDrives.length === 0 ? (
          <div className="settings-hint">所有磁盘都已隐藏，恢复显示后才会参与空间提醒。</div>
        ) : null}
        <div className="disk-threshold-list">
          {thresholdDrives.map((drive) => {
            const value = settings.diskThresholds[drive.letter] ?? 10
            return (
              <div className="settings-row disk-threshold-row" key={drive.letter}>
                <div>
                  <div className="settings-row-title">
                    {drive.letter} {drive.label}
                  </div>
                  <div className="settings-row-desc">
                    可用 {formatBytes(drive.free)} / {formatBytes(drive.total)}
                  </div>
                </div>
                <div className="disk-threshold-input">
                  <button
                    type="button"
                    className="disk-threshold-step"
                    aria-label={`减少 ${drive.letter} 阈值`}
                    onClick={() =>
                      onUpdate({
                        diskThresholds: {
                          ...settings.diskThresholds,
                          [drive.letter]: Math.max(0, value - 1)
                        }
                      })
                    }
                  >
                    <Minus size={11} strokeWidth={2} />
                  </button>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={value}
                    onChange={(event) => {
                      const next = Math.max(0, Number(event.target.value) || 0)
                      onUpdate({
                        diskThresholds: {
                          ...settings.diskThresholds,
                          [drive.letter]: next
                        }
                      })
                    }}
                    aria-label={`${drive.letter} 磁盘提醒阈值 GB`}
                  />
                  <span className="disk-threshold-unit">GB</span>
                  <button
                    type="button"
                    className="disk-threshold-step"
                    aria-label={`增加 ${drive.letter} 阈值`}
                    onClick={() =>
                      onUpdate({
                        diskThresholds: {
                          ...settings.diskThresholds,
                          [drive.letter]: Math.min(1000000, value + 1)
                        }
                      })
                    }
                  >
                    <Plus size={11} strokeWidth={2} />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      <section className="settings-section">
        <div className="settings-label">隐藏的磁盘</div>
        {settings.hiddenDrives.length === 0 ? (
          <div className="settings-hint">没有隐藏的磁盘。在左侧驱动器上右键可以隐藏。</div>
        ) : (
          <div className="hidden-drive-list">
            {settings.hiddenDrives.map((letter) => {
              const drive = drives.find(
                (item) => item.letter.toUpperCase() === letter.toUpperCase()
              )
              return (
                <div className="settings-row hidden-drive-row" key={letter}>
                  <div className="settings-copy">
                    <div className="settings-row-title">
                      {drive?.label ?? letter}
                      <span className="hidden-drive-letter">{letter}</span>
                    </div>
                    <div className="settings-row-desc">已隐藏，不参与扫描和搜索。</div>
                  </div>
                  <button
                    className="btn small"
                    onClick={() =>
                      onUpdate({
                        hiddenDrives: settings.hiddenDrives.filter((item) => item !== letter)
                      })
                    }
                  >
                    恢复显示
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </section>

      <section className="settings-section">
        <div className="settings-label">快捷键</div>
        <div className="shortcut-grid">
          <div><span>新建标签页</span><kbd>Ctrl N</kbd></div>
          <div><span>搜索此文件夹</span><kbd>Ctrl F</kbd></div>
          <div><span>编辑路径</span><kbd>Ctrl L</kbd></div>
          <div><span>刷新</span><kbd>F5</kbd></div>
          <div><span>新建文件夹</span><kbd>Ctrl ⇧ N</kbd></div>
          <div><span>重命名</span><kbd>F2</kbd></div>
          <div><span>移至回收站</span><kbd>Delete</kbd></div>
          <div><span>窗口置顶</span><kbd>Ctrl ⇧ P</kbd></div>
        </div>
      </section>

      <section className="settings-section about-section">
        <div className="settings-label">关于</div>
        <div className="about-row">
          <div>
            <div className="about-name">Trove 文件浏览器</div>
            <div className="about-meta">版本 {version} · Electron + React</div>
          </div>
          <button
            className="about-link"
            onClick={() =>
              window.trove.openExternal(
                'https://github.com/anthropics/skills/tree/main/skills/frontend-design'
              )
            }
          >
            界面设计参考
            <ExternalLink size={12} strokeWidth={1.8} />
          </button>
        </div>
        <div className="update-check-row">
          <div className="update-check-copy">
            <div className="update-check-title">自动更新</div>
            <div className="update-check-state">{updateText}</div>
          </div>
          <button
            className="btn"
            onClick={() => void checkUpdates()}
            disabled={checking || updateStatus.state === 'checking'}
          >
            <RefreshCw size={13} strokeWidth={1.9} className={checking ? 'spin' : ''} />
            {checking ? '检查中…' : '检查更新'}
          </button>
        </div>
        <ul className="about-advantages">
          <li>
            <Check size={12} strokeWidth={2.2} />
            <span>
              <strong>磁盘空间不足主动预警</strong>
              每个磁盘可单独设置阈值，默认 10 GB；传统文件浏览器不会提前提醒，往往等写满才发现。
            </span>
          </li>
          <li>
            <Check size={12} strokeWidth={2.2} />
            <span>
              <strong>占用分析一键刷新</strong>
              启动后后台预扫描，打开分析先显示已有结果；需要时点刷新按钮重新读取。
            </span>
          </li>
          <li>
            <Check size={12} strokeWidth={2.2} />
            <span>
              <strong>搜索不用每次等遍历</strong>
              启动后静默建立索引，当前目录和全盘都能快速查，不必每输入一次就重新扫磁盘。
            </span>
          </li>
          <li>
            <Check size={12} strokeWidth={2.2} />
            <span>
              <strong>单窗口多标签、双栏和固定标签</strong>
              不用堆一桌资源管理器窗口；标签可固定，常用目录始终在手边。
            </span>
          </li>
          <li>
            <Check size={12} strokeWidth={2.2} />
            <span>
              <strong>文件操作更完整</strong>
              撤销、冲突处理、跨盘复制、原地复制自动改名；比传统覆盖式操作更不容易丢文件。
            </span>
          </li>
          <li>
            <Check size={12} strokeWidth={2.2} />
            <span>
              <strong>终端和文件同屏</strong>
              每个标签页有独立 PowerShell，不用再单独开一个终端窗口来回切换。
            </span>
          </li>
          <li>
            <Check size={12} strokeWidth={2.2} />
            <span>
              <strong>托盘常驻与开机自启</strong>
              关闭主界面后继续在托盘运行，登录 Windows 时静默启动，不打断当前工作。
            </span>
          </li>
          <li>
            <Check size={12} strokeWidth={2.2} />
            <span>
              <strong>完全本地运行</strong>
              不上传文件名、路径或内容；搜索索引和文件操作都只在本机完成。
            </span>
          </li>
        </ul>
        <div className="about-note">完全本地运行，不上传文件名、路径或任何内容。</div>
      </section>
    </Modal>
  )
}
