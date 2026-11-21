import {
  File,
  FileArchive,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Film,
  Image as ImageIcon,
  Music,
  Presentation,
  Terminal,
  AppWindow
} from 'lucide-react'
import type { FsEntry } from '../../../shared/types'
import { canThumbnail, isImage, isVideo } from '../lib/format'
import { useFileVisual } from '../hooks/useFileVisual'
import { FolderGlyph } from './FolderGlyph'

const CODE_EXTENSIONS = new Set([
  '.js',
  '.mjs',
  '.cjs',
  '.ts',
  '.tsx',
  '.jsx',
  '.py',
  '.rs',
  '.go',
  '.java',
  '.c',
  '.cpp',
  '.h',
  '.cs',
  '.php',
  '.rb',
  '.sh',
  '.vue',
  '.svelte',
  '.css',
  '.scss',
  '.less',
  '.html',
  '.htm',
  '.json',
  '.yaml',
  '.yml',
  '.toml',
  '.xml',
  '.sql'
])

function fallbackIcon(entry: FsEntry): typeof File {
  if (isImage(entry)) return ImageIcon
  if (isVideo(entry)) return Film
  if (entry.ext === '.pdf' || entry.ext === '.txt' || entry.ext === '.md' || entry.ext === '.log') {
    return FileText
  }
  if (['.xls', '.xlsx', '.csv'].includes(entry.ext)) return FileSpreadsheet
  if (['.ppt', '.pptx'].includes(entry.ext)) return Presentation
  if (['.zip', '.rar', '.7z', '.tar', '.gz'].includes(entry.ext)) return FileArchive
  if (['.mp3', '.wav', '.flac', '.m4a'].includes(entry.ext)) return Music
  if (['.exe', '.msi', '.lnk'].includes(entry.ext)) return AppWindow
  if (['.bat', '.cmd', '.ps1'].includes(entry.ext)) return Terminal
  if (CODE_EXTENSIONS.has(entry.ext)) return FileCode2
  return File
}

interface FileIconProps {
  entry: FsEntry
  large?: boolean
  preferThumbnail?: boolean
  className?: string
}

export function FileIcon({
  entry,
  large = false,
  preferThumbnail = false,
  className = ''
}: FileIconProps) {
  const visual = useFileVisual(entry, large, preferThumbnail && canThumbnail(entry))
  const size = large ? 48 : 18

  if (entry.isDirectory) {
    return <FolderGlyph size={large ? 56 : 20} className={className} />
  }

  if (visual.src) {
    return (
      <img
        className={`${visual.kind === 'thumb' ? 'file-thumb' : 'file-native-icon'} ${className}`}
        src={visual.src}
        alt=""
        draggable={false}
        style={visual.kind === 'thumb' ? undefined : { width: size, height: size }}
      />
    )
  }

  const Fallback = fallbackIcon(entry)
  return (
    <span className={`file-fallback ${className}`} data-tone={fallbackTone(entry)}>
      <Fallback size={large ? 34 : 17} strokeWidth={1.5} aria-hidden="true" />
    </span>
  )
}

function fallbackTone(entry: FsEntry): string {
  if (isImage(entry)) return 'image'
  if (isVideo(entry)) return 'video'
  if (entry.ext === '.pdf') return 'pdf'
  if (CODE_EXTENSIONS.has(entry.ext)) return 'code'
  if (['.xls', '.xlsx', '.csv'].includes(entry.ext)) return 'sheet'
  if (['.ppt', '.pptx'].includes(entry.ext)) return 'deck'
  return 'plain'
}
