import { useEffect } from 'react'

export interface ToastMessage {
  id: number
  message: string
  tone: 'default' | 'error'
}

interface ToastProps {
  toast: ToastMessage | null
  onDismiss: () => void
}

export function Toast({ toast, onDismiss }: ToastProps) {
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(onDismiss, 3200)
    return () => window.clearTimeout(timer)
  }, [toast, onDismiss])

  if (!toast) return null

  return (
    <div className={`toast ${toast.tone === 'error' ? 'error' : ''}`} role="status">
      <span className="toast-dot" aria-hidden="true" />
      {toast.message}
    </div>
  )
}
