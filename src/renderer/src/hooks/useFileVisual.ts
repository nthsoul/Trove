import { useEffect, useState } from 'react'
import type { FsEntry } from '../../../shared/types'
import { canThumbnail } from '../lib/format'

interface Visual {
  src: string | null
  kind: 'icon' | 'thumb'
}

const iconCache = new Map<string, string | null>()
const iconPending = new Map<string, Promise<string | null>>()
const thumbCache = new Map<string, string | null>()
const thumbPending = new Map<string, Promise<string | null>>()

async function loadIcon(path: string, large: boolean): Promise<string | null> {
  const key = `${path}|${large ? 'l' : 's'}`
  if (iconCache.has(key)) return iconCache.get(key) ?? null
  const pending = iconPending.get(key)
  if (pending) return pending
  const request = window.trove
    .getFileIcon(path, large)
    .then((url) => {
      iconCache.set(key, url)
      return url
    })
    .catch(() => {
      iconCache.set(key, null)
      return null
    })
    .finally(() => iconPending.delete(key))
  iconPending.set(key, request)
  return request
}

async function loadThumbnail(path: string): Promise<string | null> {
  if (thumbCache.has(path)) return thumbCache.get(path) ?? null
  const pending = thumbPending.get(path)
  if (pending) return pending
  const request = window.trove
    .getThumbnail(path)
    .then((url) => {
      thumbCache.set(path, url)
      return url
    })
    .catch(() => {
      thumbCache.set(path, null)
      return null
    })
    .finally(() => thumbPending.delete(path))
  thumbPending.set(path, request)
  return request
}

export function useFileVisual(
  entry: FsEntry | null,
  large: boolean,
  preferThumbnail: boolean
): Visual {
  const initial = (): Visual => {
    if (!entry || entry.isDirectory) return { src: null, kind: 'icon' }
    const icon = iconCache.get(`${entry.path}|${large ? 'l' : 's'}`)
    if (preferThumbnail && canThumbnail(entry)) {
      const thumb = thumbCache.get(entry.path)
      if (thumb) return { src: thumb, kind: 'thumb' }
    }
    return { src: icon ?? null, kind: 'icon' }
  }

  const [visual, setVisual] = useState<Visual>(initial)

  useEffect(() => {
    if (!entry || entry.isDirectory) {
      setVisual({ src: null, kind: 'icon' })
      return
    }
    let cancelled = false
    const iconKey = `${entry.path}|${large ? 'l' : 's'}`
    const cachedIcon = iconCache.get(iconKey)
    const cachedThumb =
      preferThumbnail && canThumbnail(entry) ? thumbCache.get(entry.path) : undefined

    if (cachedThumb) setVisual({ src: cachedThumb, kind: 'thumb' })
    else if (cachedIcon !== undefined) setVisual({ src: cachedIcon, kind: 'icon' })
    else setVisual({ src: null, kind: 'icon' })

    if (!cachedThumb && preferThumbnail && canThumbnail(entry)) {
      void loadThumbnail(entry.path).then((thumb) => {
        if (!cancelled && thumb) setVisual({ src: thumb, kind: 'thumb' })
      })
    }
    if (cachedIcon === undefined) {
      void loadIcon(entry.path, large).then((icon) => {
        if (!cancelled) {
          setVisual((current) =>
            current.kind === 'thumb' ? current : { src: icon, kind: 'icon' }
          )
        }
      })
    }

    return () => {
      cancelled = true
    }
  }, [entry, large, preferThumbnail])

  return visual
}
