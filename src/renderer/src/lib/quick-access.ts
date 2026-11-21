import {
  Download,
  FileText,
  Folder,
  Home,
  Image as ImageIcon,
  Monitor,
  Music,
  Video
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export const QUICK_ACCESS_ICONS: Record<string, LucideIcon> = {
  home: Home,
  desktop: Monitor,
  documents: FileText,
  downloads: Download,
  pictures: ImageIcon,
  music: Music,
  videos: Video
}

export function quickAccessIcon(id: string): LucideIcon {
  return QUICK_ACCESS_ICONS[id] ?? Folder
}
