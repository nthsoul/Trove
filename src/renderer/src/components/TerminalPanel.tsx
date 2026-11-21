import { useEffect, useRef, useState } from 'react'
import { ClipboardPaste, Copy, SquareTerminal, Trash2, X } from 'lucide-react'
import type { FsEntry } from '../../../shared/types'
import { ContextMenu, type MenuEntry } from './ContextMenu'

interface TerminalPanelProps {
  initialCwd: string
  onClose: () => void
}

interface TerminalLine {
  kind: 'command' | 'output' | 'error'
  text: string
}

interface Suggestion {
  value: string
  label: string
  hint: string
}

const COMMANDS = [
  'cd',
  'cls',
  'Get-ChildItem',
  'Get-ChildItem -Force',
  'Set-Location',
  'Copy-Item',
  'Move-Item',
  'Remove-Item',
  'New-Item',
  'Get-Content',
  'Select-String',
  'Get-Process',
  'Get-Location',
  'Clear-Host'
]

const TERMINAL_HEIGHT_KEY = 'trove.terminalHeight'
const DEFAULT_TERMINAL_HEIGHT = 230
const MIN_TERMINAL_HEIGHT = 120

export function TerminalPanel({ initialCwd, onClose }: TerminalPanelProps) {
  const [cwd, setCwd] = useState(initialCwd)
  const [input, setInput] = useState('')
  const [lines, setLines] = useState<TerminalLine[]>([
    { kind: 'output', text: 'Trove 终端 · 命令在下方目录中执行' }
  ])
  const [running, setRunning] = useState(false)
  const [history, setHistory] = useState<string[]>([])
  const [historyIndex, setHistoryIndex] = useState(-1)
  const [entries, setEntries] = useState<FsEntry[]>([])
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [suggestIndex, setSuggestIndex] = useState(0)
  const [menu, setMenu] = useState<{
    x: number
    y: number
    area: 'output' | 'input'
  } | null>(null)
  const [height, setHeight] = useState(() => {
    const stored = Number(window.localStorage.getItem(TERMINAL_HEIGHT_KEY))
    return Number.isFinite(stored) && stored >= MIN_TERMINAL_HEIGHT
      ? stored
      : DEFAULT_TERMINAL_HEIGHT
  })
  const logRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let alive = true
    void window.trove
      .listDirectory(cwd)
      .then((listing) => {
        if (alive) setEntries(listing.entries)
      })
      .catch(() => {
        if (alive) setEntries([])
      })
    return () => {
      alive = false
    }
  }, [cwd])

  useEffect(() => {
    window.localStorage.setItem(TERMINAL_HEIGHT_KEY, String(height))
  }, [height])

  const startResize = (event: React.PointerEvent<HTMLDivElement>): void => {
    event.preventDefault()
    const startY = event.clientY
    const startHeight = height
    const move = (next: PointerEvent): void => {
      const maximum = Math.max(MIN_TERMINAL_HEIGHT, window.innerHeight - 180)
      setHeight(Math.min(maximum, Math.max(MIN_TERMINAL_HEIGHT, startHeight + startY - next.clientY)))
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
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight })
  }, [lines, running])

  const buildSuggestions = (value: string): Suggestion[] => {
    const tokenMatch = value.match(/([^\s]*)$/)
    const token = tokenMatch?.[1] ?? ''
    const isPathCommand = /^(cd|sl|set-location|pushd|dir|ls)\b/i.test(value)
    const hasPathSeparator = /[\\/]/.test(token)
    const hasCommandArgument = /^\S+\s+/.test(value) && !token.startsWith('-')
    if (isPathCommand || hasPathSeparator || hasCommandArgument) {
      const separator = Math.max(token.lastIndexOf('\\'), token.lastIndexOf('/'))
      const directoryPrefix = separator >= 0 ? token.slice(0, separator + 1) : ''
      const namePrefix = (separator >= 0 ? token.slice(separator + 1) : token).toLowerCase()
      const base = value.slice(0, value.length - token.length)
      return entries
        .filter((entry) => entry.name.toLowerCase().startsWith(namePrefix))
        .filter((entry) => (isPathCommand ? entry.isDirectory : true))
        .slice(0, 12)
        .map<Suggestion>((entry) => ({
          value: `${base}${directoryPrefix}${entry.name}${entry.isDirectory ? '\\' : ''}`,
          label: entry.name,
          hint: entry.isDirectory ? '文件夹' : '文件'
        }))
    }

    const needle = value.trim().toLowerCase()
    if (!needle) return []
    return [...new Set([...history.slice().reverse(), ...COMMANDS])]
      .filter((command) => command.toLowerCase().startsWith(needle))
      .slice(0, 8)
      .map<Suggestion>((command) => ({ value: command, label: command, hint: '命令' }))
  }

  const updateSuggestions = (value: string): void => {
    setSuggestions(buildSuggestions(value))
    setSuggestIndex(0)
  }

  const applySuggestion = (suggestion: Suggestion): void => {
    setInput(suggestion.value)
    setSuggestions([])
    setSuggestIndex(0)
    inputRef.current?.focus()
  }

  const append = (entry: TerminalLine): void => {
    setLines((previous) => [...previous, entry])
  }

  const changeDirectory = async (target: string): Promise<boolean> => {
    const raw = target.trim()
    if (!raw) return false
    const candidate = /^[A-Za-z]:[\\/]/.test(raw) || raw.startsWith('\\\\')
      ? raw
      : `${cwd}\\${raw}`
    try {
      const resolved = await window.trove.resolvePath(candidate)
      if (!(await window.trove.isDirectory(resolved))) {
        append({ kind: 'error', text: `不是文件夹：${resolved}` })
        return true
      }
      setCwd(resolved)
      append({ kind: 'output', text: resolved })
      return true
    } catch (reason) {
      append({ kind: 'error', text: (reason as Error).message })
      return true
    }
  }

  const run = async (): Promise<void> => {
    const command = input.trim()
    if (!command || running) return
    setInput('')
    setHistory((previous) => [...previous.filter((item) => item !== command), command])
    setHistoryIndex(-1)

    if (command === 'cls' || command === 'clear') {
      setLines([])
      return
    }
    if (command === 'cd' || command.startsWith('cd ')) {
      append({ kind: 'command', text: `${cwd}> ${command}` })
      const target = command.slice(2).trim()
      if (target === '..') {
        const parent = cwd.replace(/[\\/][^\\/]+$/, '')
        await changeDirectory(parent || cwd)
      } else if (target === '.') {
        append({ kind: 'output', text: cwd })
      } else {
        await changeDirectory(target)
      }
      return
    }

    append({ kind: 'command', text: `${cwd}> ${command}` })
    setRunning(true)
    try {
      const result = await window.trove.runTerminalCommand(cwd, command)
      if (result.output) append({ kind: result.code === 0 ? 'output' : 'error', text: result.output })
      if (result.code !== 0) {
        append({ kind: 'error', text: `命令退出码：${result.code ?? '未知'}` })
      }
    } catch (reason) {
      append({ kind: 'error', text: (reason as Error).message })
    } finally {
      setRunning(false)
    }
  }

  const copyOutput = (): void => {
    const text = lines.map((line) => line.text).join('\r\n')
    void window.trove.copyText(text)
  }

  const copySelectionOrAll = (): void => {
    const selected = window.getSelection()?.toString() ?? ''
    if (selected.trim()) {
      void window.trove.copyText(selected)
      return
    }
    copyOutput()
  }

  const copyInput = (): void => {
    const inputElement = inputRef.current
    if (!inputElement) return
    const start = inputElement.selectionStart ?? 0
    const end = inputElement.selectionEnd ?? inputElement.value.length
    void window.trove.copyText(inputElement.value.slice(start, end) || inputElement.value)
  }

  const pasteAtCursor = async (): Promise<void> => {
    const text = await window.trove.readClipboard()
    if (!text) return
    const inputElement = inputRef.current
    const start = inputElement?.selectionStart ?? input.length
    const end = inputElement?.selectionEnd ?? input.length
    const next = `${input.slice(0, start)}${text.replace(/\r?\n/g, ' ')}${input.slice(end)}`
    setInput(next)
    setSuggestions([])
    window.setTimeout(() => {
      inputRef.current?.focus()
      const cursor = start + text.length
      inputRef.current?.setSelectionRange(cursor, cursor)
    }, 0)
  }

  const selectAllOutput = (): void => {
    const element = logRef.current
    if (!element) return
    const range = document.createRange()
    range.selectNodeContents(element)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
  }

  const selectAllInput = (): void => {
    const inputElement = inputRef.current
    if (!inputElement) return
    inputElement.focus()
    inputElement.select()
  }

  const menuItems: MenuEntry[] = menu
    ? menu.area === 'output'
      ? [
          { id: 'terminal-copy', label: '复制', shortcut: 'Ctrl+C', onSelect: copySelectionOrAll },
          {
            id: 'terminal-paste',
            label: '粘贴到输入框',
            shortcut: 'Ctrl+V',
            onSelect: () => void pasteAtCursor()
          },
          { id: 'terminal-select-all', label: '全选输出', onSelect: selectAllOutput },
          { id: 'terminal-sep', separator: true },
          { id: 'terminal-clear', label: '清空终端', onSelect: () => setLines([]) }
        ]
      : [
          { id: 'terminal-input-copy', label: '复制', shortcut: 'Ctrl+C', onSelect: copyInput },
          {
            id: 'terminal-input-paste',
            label: '粘贴',
            shortcut: 'Ctrl+V',
            onSelect: () => void pasteAtCursor()
          },
          { id: 'terminal-input-select-all', label: '全选', onSelect: selectAllInput },
          { id: 'terminal-input-sep', separator: true },
          { id: 'terminal-input-clear', label: '清空终端', onSelect: () => setLines([]) }
        ]
    : []

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v') {
      inputRef.current?.focus()
      return
    }
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'c') {
      event.preventDefault()
      copyOutput()
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      void run()
      return
    }
    if (event.key === 'Tab') {
      const candidates = suggestions.length > 0 ? suggestions : buildSuggestions(input)
      if (candidates.length > 0) {
        event.preventDefault()
        applySuggestion(candidates[Math.min(suggestIndex, candidates.length - 1)])
      }
      return
    }
    if (event.key === 'Escape') {
      setSuggestions([])
      return
    }
    if (event.key === 'ArrowDown' && suggestions.length > 0) {
      event.preventDefault()
      setSuggestIndex((previous) => (previous + 1) % suggestions.length)
      return
    }
    if (event.key === 'ArrowUp' && suggestions.length > 0) {
      event.preventDefault()
      setSuggestIndex(
        (previous) => (previous - 1 + suggestions.length) % suggestions.length
      )
      return
    }
    if (event.key === 'ArrowUp' && history.length > 0) {
      event.preventDefault()
      const next = historyIndex < 0 ? history.length - 1 : Math.max(0, historyIndex - 1)
      setHistoryIndex(next)
      setInput(history[next])
    }
    if (event.key === 'ArrowDown' && historyIndex >= 0) {
      event.preventDefault()
      const next = historyIndex + 1
      if (next >= history.length) {
        setHistoryIndex(-1)
        setInput('')
      } else {
        setHistoryIndex(next)
        setInput(history[next])
      }
    }
  }

  return (
    <section
      className="terminal-panel"
      aria-label="终端"
      style={{ height, flexBasis: height }}
    >
      <div className="terminal-resizer" onPointerDown={startResize} title="拖动调整终端高度" />
      <div className="terminal-head">
        <div className="terminal-title">
          <SquareTerminal size={14} strokeWidth={1.8} />
          终端
          <span className="terminal-cwd" title={cwd}>{cwd}</span>
        </div>
        <div className="terminal-actions">
          <button
            className="icon-action"
            onClick={copyOutput}
            aria-label="复制终端输出"
            data-tip="复制输出"
          >
            <Copy size={13} strokeWidth={1.7} />
          </button>
          <button
            className="icon-action"
            onClick={() => void pasteAtCursor()}
            aria-label="粘贴到终端"
            data-tip="粘贴"
          >
            <ClipboardPaste size={13} strokeWidth={1.7} />
          </button>
          <button
            className="icon-action"
            onClick={() => setLines([])}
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
        className="terminal-log"
        ref={logRef}
        onContextMenu={(event) => {
          event.preventDefault()
          setMenu({ x: event.clientX, y: event.clientY, area: 'output' })
        }}
      >
        {lines.map((line, index) => (
          <div key={index} className={`terminal-line ${line.kind}`}>
            {line.text}
          </div>
        ))}
        {running ? <div className="terminal-line output">运行中…</div> : null}
      </div>
      <div className="terminal-input-row">
        <span className="terminal-prompt">PS {cwd}&gt;</span>
        <input
          className="terminal-input"
          ref={inputRef}
          value={input}
          onChange={(event) => {
            setInput(event.target.value)
            updateSuggestions(event.target.value)
          }}
          onKeyDown={onKeyDown}
          onFocus={() => updateSuggestions(input)}
          onContextMenu={(event) => {
            event.preventDefault()
            setMenu({ x: event.clientX, y: event.clientY, area: 'input' })
          }}
          onBlur={() => {
            window.setTimeout(() => setSuggestions([]), 120)
          }}
          placeholder="输入命令，Tab 补全，↑↓ 历史"
          spellCheck={false}
          autoFocus
        />
        {suggestions.length > 0 ? (
          <div className="terminal-suggest">
            {suggestions.map((suggestion, index) => (
              <button
                key={`${suggestion.hint}-${suggestion.value}`}
                className={`terminal-suggest-row ${index === suggestIndex ? 'active' : ''}`}
                onMouseDown={(event) => {
                  event.preventDefault()
                  applySuggestion(suggestion)
                }}
              >
                <span className="terminal-suggest-label">{suggestion.label}</span>
                <span className="terminal-suggest-hint">{suggestion.hint}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>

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
