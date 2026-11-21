import { useEffect, useRef, useState } from 'react'
import { ClipboardPaste, Copy, SquareTerminal, Trash2, X } from 'lucide-react'
import { Terminal as XTerm } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import { ContextMenu, type MenuEntry } from './ContextMenu'

interface TerminalPanelProps {
  initialCwd: string
  onClose: () => void
  hidden?: boolean
}

const TERMINAL_HEIGHT_KEY = 'trove.terminalHeight'
const DEFAULT_TERMINAL_HEIGHT = 260
const MIN_TERMINAL_HEIGHT = 140

function terminalTheme(): {
  background: string
  foreground: string
  cursor: string
  selectionBackground: string
  black: string
  red: string
  green: string
  yellow: string
  blue: string
  magenta: string
  cyan: string
  white: string
  brightBlack: string
} {
  const styles = window.getComputedStyle(document.documentElement)
  const value = (name: string, fallback: string): string =>
    styles.getPropertyValue(name).trim() || fallback
  return {
    background: value('--canvas', '#fbfaf6'),
    foreground: value('--ink', '#292d27'),
    cursor: value('--accent-strong', '#2f6b58'),
    selectionBackground: value('--selection', 'rgba(47, 107, 88, 0.18)'),
    black: '#2b302b',
    red: '#b35a4f',
    green: '#4f7d5f',
    yellow: '#a9833f',
    blue: '#4d7390',
    magenta: '#8a668e',
    cyan: '#4f8583',
    white: '#d9d8ce',
    brightBlack: '#747a70'
  }
}

export function TerminalPanel({ initialCwd, onClose, hidden = false }: TerminalPanelProps) {
  const [height, setHeight] = useState(() => {
    const stored = Number(window.localStorage.getItem(TERMINAL_HEIGHT_KEY))
    return Number.isFinite(stored) && stored >= MIN_TERMINAL_HEIGHT
      ? stored
      : DEFAULT_TERMINAL_HEIGHT
  })
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const hostRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<XTerm | null>(null)
  const fitRef = useRef<FitAddon | null>(null)

  useEffect(() => {
    window.localStorage.setItem(TERMINAL_HEIGHT_KEY, String(height))
  }, [height])

  const startResize = (event: React.PointerEvent<HTMLDivElement>): void => {
    event.preventDefault()
    const startY = event.clientY
    const startHeight = height
    const move = (next: PointerEvent): void => {
      const maximum = Math.max(MIN_TERMINAL_HEIGHT, window.innerHeight - 180)
      setHeight(
        Math.min(maximum, Math.max(MIN_TERMINAL_HEIGHT, startHeight + startY - next.clientY))
      )
    }
    const stop = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      document.body.classList.remove('resizing-terminal')
    }
    document.body.classList.add('resizing-terminal')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
  }

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const terminal = new XTerm({
      cursorBlink: true,
      cursorStyle: 'bar',
      fontFamily: '"Cascadia Mono", "Cascadia Code", Consolas, monospace',
      fontSize: 12,
      lineHeight: 1.25,
      scrollback: 8000,
      allowProposedApi: true,
      theme: terminalTheme(),
      windowsPty: { backend: 'conpty' }
    })
    const fit = new FitAddon()
    terminal.loadAddon(fit)
    terminal.open(host)
    terminal.options.theme = terminalTheme()
    fit.fit()
    termRef.current = terminal
    fitRef.current = fit

    let sessionId: string | null = null
    let disposed = false
    const pendingOutput: string[] = []

    const dataDisposable = terminal.onData((data) => {
      if (sessionId) window.trove.writeTerminal(sessionId, data)
    })
    const resizeDisposable = terminal.onResize(({ cols, rows }) => {
      if (sessionId) window.trove.resizeTerminal(sessionId, cols, rows)
    })
    const offData = window.trove.onTerminalData((event) => {
      if (event.id === sessionId) terminal.write(event.data)
      else if (!sessionId) pendingOutput.push(event.data)
    })
    const offExit = window.trove.onTerminalExit((event) => {
      if (event.id !== sessionId) return
      terminal.write(`\r\n\x1b[90m[进程已退出，代码 ${event.exitCode}]\x1b[0m\r\n`)
    })

    const observer = new ResizeObserver(() => {
      if (host.clientWidth > 0 && host.clientHeight > 0) fit.fit()
    })
    observer.observe(host)
    const themeObserver = new MutationObserver(() => {
      terminal.options.theme = terminalTheme()
    })
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme']
    })

    void window.trove
      .createTerminal(initialCwd, terminal.cols, terminal.rows)
      .then((id) => {
        if (disposed) {
          window.trove.disposeTerminal(id)
          return
        }
        sessionId = id
        for (const chunk of pendingOutput) terminal.write(chunk)
        pendingOutput.length = 0
        terminal.focus()
      })
      .catch((error: Error) => {
        terminal.writeln(`\x1b[31m无法启动 PowerShell：${error.message}\x1b[0m`)
      })

    const clickFocus = (): void => terminal.focus()
    host.addEventListener('pointerdown', clickFocus)

    return () => {
      disposed = true
      host.removeEventListener('pointerdown', clickFocus)
      observer.disconnect()
      themeObserver.disconnect()
      offData()
      offExit()
      dataDisposable.dispose()
      resizeDisposable.dispose()
      if (sessionId) window.trove.disposeTerminal(sessionId)
      terminal.dispose()
      termRef.current = null
      fitRef.current = null
    }
  }, [initialCwd])

  useEffect(() => {
    if (hidden) return
    const frame = window.requestAnimationFrame(() => {
      fitRef.current?.fit()
      termRef.current?.focus()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [hidden])

  const copySelection = (): void => {
    const terminal = termRef.current
    if (!terminal) return
    const selected = terminal.getSelection()
    if (selected) {
      void window.trove.copyText(selected)
      return
    }
    terminal.selectAll()
    const all = terminal.getSelection()
    terminal.clearSelection()
    if (all) void window.trove.copyText(all)
  }

  const pasteClipboard = async (): Promise<void> => {
    const text = await window.trove.readClipboard()
    if (!text) return
    termRef.current?.paste(text)
    termRef.current?.focus()
  }

  const menuItems: MenuEntry[] = menu
    ? [
        {
          id: 'terminal-copy',
          label: '复制',
          shortcut: 'Ctrl+C',
          onSelect: copySelection
        },
        {
          id: 'terminal-paste',
          label: '粘贴',
          shortcut: 'Ctrl+V',
          onSelect: () => void pasteClipboard()
        },
        {
          id: 'terminal-select-all',
          label: '全选',
          onSelect: () => {
            termRef.current?.selectAll()
            termRef.current?.focus()
          }
        },
        { id: 'terminal-sep', separator: true },
        {
          id: 'terminal-clear',
          label: '清空',
          onSelect: () => termRef.current?.clear()
        }
      ]
    : []

  return (
    <section
      className={`terminal-panel ${hidden ? 'terminal-panel-hidden' : ''}`}
      aria-label="终端"
      style={{ height, flexBasis: height }}
    >
      <div className="terminal-resizer" onPointerDown={startResize} title="拖动调整终端高度" />
      <div className="terminal-head">
        <div className="terminal-title">
          <SquareTerminal size={14} strokeWidth={1.8} />
          终端
          <span className="terminal-cwd" title={initialCwd}>
            PowerShell · {initialCwd}
          </span>
        </div>
        <div className="terminal-actions">
          <button
            className="icon-action"
            onClick={copySelection}
            aria-label="复制终端内容"
            data-tip="复制"
          >
            <Copy size={13} strokeWidth={1.7} />
          </button>
          <button
            className="icon-action"
            onClick={() => void pasteClipboard()}
            aria-label="粘贴到终端"
            data-tip="粘贴"
          >
            <ClipboardPaste size={13} strokeWidth={1.7} />
          </button>
          <button
            className="icon-action"
            onClick={() => termRef.current?.clear()}
            aria-label="清空终端"
            data-tip="清空"
          >
            <Trash2 size={13} strokeWidth={1.7} />
          </button>
          <button className="icon-action" onClick={onClose} aria-label="关闭终端">
            <X size={14} strokeWidth={1.8} />
          </button>
        </div>
      </div>
      <div
        className="terminal-xterm"
        ref={hostRef}
        onContextMenu={(event) => {
          event.preventDefault()
          setMenu({ x: event.clientX, y: event.clientY })
        }}
      />
      {menu ? (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={menuItems}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </section>
  )
}
