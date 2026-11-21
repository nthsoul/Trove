import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { LucideIcon } from 'lucide-react'
import { clampMenu } from '../lib/format'

export interface MenuAction {
  id: string
  label: string
  icon?: LucideIcon
  shortcut?: string
  danger?: boolean
  disabled?: boolean
  onSelect: () => void
}

export interface MenuSeparator {
  separator: true
}

export type MenuEntry = MenuAction | MenuSeparator

interface ContextMenuProps {
  x: number
  y: number
  items: MenuEntry[]
  onClose: () => void
}

function isSeparator(entry: MenuEntry): entry is MenuSeparator {
  return 'separator' in entry
}

export function ContextMenu({ x, y, items, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ x, y, ready: false })

  useLayoutEffect(() => {
    const element = menuRef.current
    if (!element) return
    const rect = element.getBoundingClientRect()
    setPosition({
      ...clampMenu(x, y, rect.width, rect.height),
      ready: true
    })
  }, [x, y])

  useEffect(() => {
    const element = menuRef.current
    const first = element?.querySelector<HTMLButtonElement>('button:not(:disabled)')
    first?.focus()
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const focusables = (): HTMLButtonElement[] =>
    [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]

  return createPortal(
    <div
      className="menu-layer"
      onMouseDown={onClose}
      onContextMenu={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <div
        ref={menuRef}
        className="context-menu"
        role="menu"
        style={{
          left: position.x,
          top: position.y,
          visibility: position.ready ? 'visible' : 'hidden'
        }}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          const buttons = focusables()
          const index = buttons.findIndex((button) => button === document.activeElement)
          if (event.key === 'Escape') {
            event.preventDefault()
            onClose()
          } else if (event.key === 'ArrowDown') {
            event.preventDefault()
            buttons[(index + 1 + buttons.length) % buttons.length]?.focus()
          } else if (event.key === 'ArrowUp') {
            event.preventDefault()
            buttons[(index - 1 + buttons.length) % buttons.length]?.focus()
          } else if (event.key === 'Tab') {
            event.preventDefault()
            const direction = event.shiftKey ? -1 : 1
            buttons[(index + direction + buttons.length) % buttons.length]?.focus()
          }
        }}
      >
        {items.map((entry, index) => {
          if (isSeparator(entry)) {
            return <div className="menu-separator" key={`sep-${index}`} role="separator" />
          }
          const Icon = entry.icon
          return (
            <button
              key={entry.id}
              className={`menu-item ${entry.danger ? 'danger' : ''}`}
              role="menuitem"
              disabled={entry.disabled}
              onClick={() => {
                onClose()
                entry.onSelect()
              }}
            >
              {Icon ? <Icon size={14.5} strokeWidth={1.7} className="menu-icon" /> : <span className="menu-icon" />}
              <span className="menu-label">{entry.label}</span>
              {entry.shortcut ? <span className="menu-shortcut">{entry.shortcut}</span> : null}
            </button>
          )
        })}
      </div>
    </div>,
    document.body
  )
}
