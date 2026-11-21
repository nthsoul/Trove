import { useId } from 'react'

interface FolderGlyphProps {
  size?: number
  open?: boolean
  className?: string
}

export function FolderGlyph({ size = 20, open = false, className = '' }: FolderGlyphProps) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const backId = `folder-back-${id}`
  const frontId = `folder-front-${id}`
  return (
    <svg
      className={`folder-glyph ${className}`}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={backId} x1="10" y1="14" x2="51" y2="55" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--folder-back-a)" />
          <stop offset="1" stopColor="var(--folder-back-b)" />
        </linearGradient>
        <linearGradient id={frontId} x1="14" y1="28" x2="46" y2="58" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--folder-front-a)" />
          <stop offset="1" stopColor="var(--folder-front-b)" />
        </linearGradient>
      </defs>
      <path
        d="M7.5 20.5c0-2.76 2.24-5 5-5h13.2c1.55 0 3.02.72 3.98 1.95l2.6 3.33c.48.62 1.22.98 2 .98h17.22c2.76 0 5 2.24 5 5v23.74c0 2.76-2.24 5-5 5H12.5c-2.76 0-5-2.24-5-5V20.5Z"
        fill={`url(#${backId})`}
      />
      <path
        d="M7.5 31.2c0-2.76 2.24-5 5-5h39c2.76 0 5 2.24 5 5v19.04c0 2.76-2.24 5-5 5h-39c-2.76 0-5-2.24-5-5V31.2Z"
        fill={`url(#${frontId})`}
      />
      <path
        d="M12.5 15.5h13.2c1.55 0 3.02.72 3.98 1.95l2.6 3.33c.48.62 1.22.98 2 .98h17.22"
        stroke="var(--folder-line)"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity=".65"
      />
      <path
        d="M12.5 26.2h39"
        stroke="var(--folder-line)"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity=".5"
      />
      {open ? (
        <path
          d="M11 31.2h42"
          stroke="var(--folder-line)"
          strokeWidth="1.4"
          strokeLinecap="round"
          opacity=".75"
        />
      ) : null}
    </svg>
  )
}
