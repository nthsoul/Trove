export type ThemeMode = 'light' | 'dark' | 'system'
export type ViewMode = 'details' | 'grid'
export type SortKey = 'name' | 'mtime' | 'type' | 'size'
export type SortDirection = 'asc' | 'desc'

export interface SortState {
  key: SortKey
  direction: SortDirection
}

export interface AppSettings {
  theme: ThemeMode
  view: ViewMode
  detailsPane: boolean
  showHidden: boolean
  autoLaunch: boolean
  diskThresholds: Record<string, number>
  hiddenDrives: string[]
  sort: SortState
  pinnedFolders: string[]
  recentFolders: string[]
  lastPath: string | null
  windowBounds: { width: number; height: number } | null
}

export type FolderSizeStatus = 'pending' | 'done' | 'partial' | 'error'

export interface FolderSizeInfo {
  path: string
  status: FolderSizeStatus
  bytes: number
  files: number
  folders: number
  error?: string
}

export interface FsEntry {
  name: string
  path: string
  isDirectory: boolean
  isSymlink: boolean
  isHidden: boolean
  isSystem: boolean
  size: number
  mtimeMs: number
  ctimeMs: number
  birthtimeMs: number
  ext: string
}

export interface DirListing {
  path: string
  parent: string | null
  name: string
  entries: FsEntry[]
  fileCount: number
  folderCount: number
  fileBytes: number
  errors: number
  drive: string | null
}

export interface DriveInfo {
  path: string
  letter: string
  label: string
  total: number
  free: number
  isSystem: boolean
  isNetwork: boolean
}

export interface QuickAccessItem {
  id: string
  label: string
  path: string
}

export interface FolderOpener {
  id: string
  label: string
  kind: 'code' | 'terminal' | 'powershell' | 'cmd' | 'folder'
}

export interface WindowStateInfo {
  isPinned: boolean
  isMaximized: boolean
  isFullScreen: boolean
}

export interface Bootstrap {
  version: string
  isDev: boolean
  platform: string
  startPath: string
  settings: AppSettings
  drives: DriveInfo[]
  quickAccess: QuickAccessItem[]
  folderOpeners: FolderOpener[]
  window: WindowStateInfo
  isDark: boolean
}

export interface SizeRequestResult {
  status: 'cached' | 'queued' | 'error'
  info?: FolderSizeInfo
  message?: string
}

export interface OperationResult {
  ok: boolean
  error?: string
  path?: string
}

export interface FileClipboardResult {
  paths: string[]
  mode: 'copy' | 'cut'
}

export interface UpdateStatus {
  state:
    | 'idle'
    | 'checking'
    | 'available'
    | 'not-available'
    | 'downloading'
    | 'downloaded'
    | 'error'
  version?: string
  percent?: number
  message?: string
}


export interface RenameRequest {
  path: string
  newName: string
}

export interface MakeFolderRequest {
  parent: string
  name: string
}

export interface SetThemeRequest {
  isDark: boolean
  backgroundColor: string
  symbolColor: string
}

export interface DiskUsageNode {
  name: string
  path: string
  size: number
  isDirectory: boolean
  children?: DiskUsageNode[]
  error?: boolean
}

export interface DiskUsageResult {
  root: DiskUsageNode
  totalBytes: number
  totalFiles: number
  totalFolders: number
  truncated: boolean
}

export interface TerminalDataEvent {
  id: string
  data: string
}

export interface TerminalExitEvent {
  id: string
  exitCode: number
}

export type ConflictPolicy = 'replace' | 'skip' | 'rename'

export interface FileConflict {
  source: string
  target: string
  name: string
}

export interface FileUndo {
  kind: 'copy' | 'move' | 'mkdir' | 'rename' | 'trash'
  created?: string[]
  moves?: Array<{ from: string; to: string }>
  paths?: string[]
  path?: string
  from?: string
  to?: string
}

export interface FileOperationResult extends OperationResult {
  conflicts?: FileConflict[]
  undo?: FileUndo
  cancelled?: boolean
}

export interface FileOperationProgress {
  id: string
  kind: 'copy' | 'move'
  phase: 'scanning' | 'copying' | 'moving' | 'done' | 'cancelled' | 'error'
  current: string
  doneBytes: number
  totalBytes: number
  doneFiles: number
  totalFiles: number
}

export interface SearchFilters {
  terms: string[]
  exclude: string[]
  extensions: string[]
  types: string[]
  minSize: number | null
  maxSize: number | null
  modifiedAfter: number | null
  modifiedBefore: number | null
}

export interface SearchProgress {
  id: string
  scanned: number
  found: number
  done: boolean
  current: string
}

export interface SearchResult {
  entries: FsEntry[]
  truncated: boolean
}

export interface IndexProgress {
  root: string
  scanned: number
  indexed: number
  done: boolean
  truncated: boolean
}

export interface IndexSearchResult {
  entries: FsEntry[]
  ready: boolean
}

export interface IndexStatus {
  scanning: boolean
  scanned: number
  indexed: number
  roots: number
}

export interface TroveApi {
  bootstrap(): Promise<Bootstrap>
  listDirectory(path: string): Promise<DirListing>
  isDirectory(path: string): Promise<boolean>
  resolvePath(input: string): Promise<string>
  getFileIcon(path: string, large: boolean): Promise<string | null>
  getThumbnail(path: string): Promise<string | null>
  requestFolderSize(path: string): Promise<SizeRequestResult>
  clearFolderSizeCache(): Promise<void>
  onFolderSize(callback: (info: FolderSizeInfo) => void): () => void
  onDrivesChanged(callback: (drives: DriveInfo[]) => void): () => void
  onWindowState(callback: (state: WindowStateInfo) => void): () => void
  onSystemTheme(callback: (isDark: boolean) => void): () => void
  onSettingsChanged(callback: (settings: AppSettings) => void): () => void
  openPath(path: string): Promise<OperationResult>
  openFolderWith(path: string, openerId: string): Promise<OperationResult>
  showNativeContextMenu(paths: string[]): Promise<OperationResult>
  revealPath(path: string): Promise<OperationResult>
  openExternal(url: string): Promise<void>
  trashPaths(paths: string[]): Promise<OperationResult>
  deletePaths(paths: string[]): Promise<OperationResult>
  renameEntry(request: RenameRequest): Promise<OperationResult>
  makeFolder(request: MakeFolderRequest): Promise<OperationResult>
  copyText(text: string): Promise<void>
  readClipboard(): Promise<string>
  setFileClipboard(paths: string[], mode: 'copy' | 'cut'): Promise<OperationResult>
  getFileClipboard(): Promise<FileClipboardResult>
  watchDirectory(path: string): Promise<void>
  unwatchDirectory(path: string): Promise<void>
  onDirectoryChanged(callback: (path: string) => void): () => void
  checkForUpdates(): Promise<UpdateStatus>
  getUpdateStatus(): Promise<UpdateStatus>
  downloadUpdate(): Promise<void>
  installUpdate(): Promise<void>
  onUpdateStatus(callback: (status: UpdateStatus) => void): () => void
  copyEntries(
    paths: string[],
    destination: string,
    policy: ConflictPolicy | undefined,
    operationId: string
  ): Promise<FileOperationResult>
  moveEntries(
    paths: string[],
    destination: string,
    policy: ConflictPolicy | undefined,
    operationId: string
  ): Promise<FileOperationResult>
  cancelFileOperation(operationId: string): Promise<void>
  undoFileOperation(record: FileUndo): Promise<OperationResult>
  createFile(request: MakeFolderRequest): Promise<OperationResult>
  onFileOperationProgress(callback: (progress: FileOperationProgress) => void): () => void
  searchFiles(
    root: string,
    filters: SearchFilters,
    recursive: boolean,
    operationId: string
  ): Promise<SearchResult>
  cancelSearch(operationId: string): Promise<void>
  onSearchProgress(callback: (progress: SearchProgress) => void): () => void
  ensureIndex(root: string): Promise<IndexProgress>
  searchIndex(root: string, filters: SearchFilters): Promise<IndexSearchResult>
  ensureGlobalIndex(roots: string[]): Promise<IndexProgress[]>
  searchGlobalIndex(filters: SearchFilters): Promise<IndexSearchResult>
  getIndexStatus(): Promise<IndexStatus>
  onIndexProgress(callback: (progress: IndexProgress) => void): () => void
  createTerminal(cwd: string, cols: number, rows: number): Promise<string>
  writeTerminal(id: string, data: string): void
  resizeTerminal(id: string, cols: number, rows: number): void
  disposeTerminal(id: string): void
  onTerminalData(callback: (event: TerminalDataEvent) => void): () => void
  onTerminalExit(callback: (event: TerminalExitEvent) => void): () => void
  scanDiskUsage(path: string, forceLive?: boolean): Promise<DiskUsageResult>
  updateSettings(patch: Partial<AppSettings>): Promise<AppSettings>
  refreshDrives(): Promise<DriveInfo[]>
  setPinned(pinned: boolean): Promise<WindowStateInfo>
  getWindowState(): Promise<WindowStateInfo>
  setWindowTitle(title: string): Promise<void>
  setThemeColors(theme: SetThemeRequest): Promise<void>
  minimize(): Promise<void>
  toggleMaximize(): Promise<void>
  closeWindow(): Promise<void>
}
