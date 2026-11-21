import { useEffect, useRef, useState } from 'react'
import { SquareTerminal, Trash2, X } from 'lucide-react'

interface TerminalPanelProps {
  initialCwd: string
  onClose: () => void
}

interface TerminalLine {
  kind: 'command' | 'output' | 'error'
  text: string
}

export function TerminalPanel({ initialCwd, onClose }: TerminalPanelProps) {
  const [cwd, setCwd] = useState(initialCwd)
  const [input, setInput] = useState('')
  const [lines, setLines] = useState<TerminalLine[]>([
    { kind: 'output', text: 'Trove 终端 · 命令在下方目录中执行' }
  ])
  const [running, setRunning] = useState(false)
  const [history, setHistory] = useState<string[]>([])
  const [historyIndex, setHistoryIndex] = useState(-1)
  const logRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight })
  }, [lines, running])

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

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter') {
      event.preventDefault()
      void run()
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
    <section className="terminal-panel" aria-label="终端">
      <div className="terminal-head">
        <div className="terminal-title">
          <SquareTerminal size={14} strokeWidth={1.8} />
          终端
          <span className="terminal-cwd" title={cwd}>{cwd}</span>
        </div>
        <div className="terminal-actions">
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
      <div className="terminal-log" ref={logRef}>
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
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder="输入命令，Enter 执行，↑↓ 历史"
          spellCheck={false}
          autoFocus
        />
      </div>
    </section>
  )
}
