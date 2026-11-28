import { contextBridge, ipcRenderer } from 'electron'
import type {
  AppSettings,
  Bootstrap,
  DirListing,
  DiskUsageResult,
  DriveInfo,
  FileOperationProgress,
  FileOperationResult,
  FileClipboardResult,
  FileUndo,
  FolderSizeInfo,
  IndexProgress,
  IndexSearchResult,
  IndexStatus,
  MakeFolderRequest,
  OperationResult,
  RenameRequest,
  SearchFilters,
  SearchProgress,
  SearchResult,
  SetThemeRequest,
  SizeRequestResult,
  TerminalDataEvent,
  TerminalExitEvent,
  TroveApi,
  UpdateStatus,
  WindowStateInfo
} from '../shared/types'

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T): void => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: TroveApi = {
  bootstrap: () => ipcRenderer.invoke('app:bootstrap') as Promise<Bootstrap>,
  listDirectory: (path) => ipcRenderer.invoke('fs:list', path) as Promise<DirListing>,
  isDirectory: (path) => ipcRenderer.invoke('fs:is-directory', path) as Promise<boolean>,
  resolvePath: (input) => ipcRenderer.invoke('fs:resolve', input) as Promise<string>,
  getFileIcon: (path, large) =>
    ipcRenderer.invoke('fs:icon', path, large) as Promise<string | null>,
  getThumbnail: (path) => ipcRenderer.invoke('fs:thumbnail', path) as Promise<string | null>,
  requestFolderSize: (path) =>
    ipcRenderer.invoke('fs:size', path) as Promise<SizeRequestResult>,
  clearFolderSizeCache: () => ipcRenderer.invoke('fs:clear-size-cache') as Promise<void>,
  onFolderSize: (callback) => subscribe<FolderSizeInfo>('folder-size:update', callback),
  onDrivesChanged: (callback) => subscribe<DriveInfo[]>('drives:changed', callback),
  onWindowState: (callback) => subscribe<WindowStateInfo>('window:state', callback),
  onSystemTheme: (callback) => subscribe<boolean>('theme:system', callback),
  openPath: (path) => ipcRenderer.invoke('fs:open', path) as Promise<OperationResult>,
  openFolderWith: (path, openerId) =>
    ipcRenderer.invoke('fs:open-folder-with', path, openerId) as Promise<OperationResult>,
  showNativeContextMenu: (paths) =>
    ipcRenderer.invoke('shell:native-context-menu', paths) as Promise<OperationResult>,
  revealPath: (path) => ipcRenderer.invoke('fs:reveal', path) as Promise<OperationResult>,
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url) as Promise<void>,
  trashPaths: (paths) => ipcRenderer.invoke('fs:trash', paths) as Promise<OperationResult>,
  deletePaths: (paths) => ipcRenderer.invoke('fs:delete', paths) as Promise<OperationResult>,
  renameEntry: (request: RenameRequest) =>
    ipcRenderer.invoke('fs:rename', request) as Promise<OperationResult>,
  makeFolder: (request: MakeFolderRequest) =>
    ipcRenderer.invoke('fs:mkdir', request) as Promise<OperationResult>,
  copyText: (text) => ipcRenderer.invoke('fs:copy-text', text) as Promise<void>,
  readClipboard: () => ipcRenderer.invoke('fs:read-text') as Promise<string>,
  setFileClipboard: (paths, mode) =>
    ipcRenderer.invoke('fs:set-file-clipboard', paths, mode) as Promise<OperationResult>,
  getFileClipboard: () =>
    ipcRenderer.invoke('fs:get-file-clipboard') as Promise<FileClipboardResult>,
  watchDirectory: (path) => ipcRenderer.invoke('fs:watch-directory', path) as Promise<void>,
  unwatchDirectory: (path) => ipcRenderer.invoke('fs:unwatch-directory', path) as Promise<void>,
  onDirectoryChanged: (callback) => subscribe<string>('fs:directory-changed', callback),
  checkForUpdates: () => ipcRenderer.invoke('update:check') as Promise<UpdateStatus>,
  getUpdateStatus: () => ipcRenderer.invoke('update:status') as Promise<UpdateStatus>,
  downloadUpdate: () => ipcRenderer.invoke('update:download') as Promise<void>,
  installUpdate: () => ipcRenderer.invoke('update:install') as Promise<void>,
  onUpdateStatus: (callback) => subscribe<UpdateStatus>('update:status', callback),
  copyEntries: (paths, destination, policy, operationId) =>
    ipcRenderer.invoke('fs:copy-entries', paths, destination, policy, operationId) as Promise<FileOperationResult>,
  moveEntries: (paths, destination, policy, operationId) =>
    ipcRenderer.invoke('fs:move-entries', paths, destination, policy, operationId) as Promise<FileOperationResult>,
  cancelFileOperation: (operationId) =>
    ipcRenderer.invoke('fs:cancel-operation', operationId) as Promise<void>,
  undoFileOperation: (record: FileUndo) =>
    ipcRenderer.invoke('fs:undo-operation', record) as Promise<OperationResult>,
  createFile: (request: MakeFolderRequest) =>
    ipcRenderer.invoke('fs:create-file', request) as Promise<OperationResult>,
  onFileOperationProgress: (callback) =>
    subscribe<FileOperationProgress>('file-op:progress', callback),
  searchFiles: (root, filters: SearchFilters, recursive, operationId) =>
    ipcRenderer.invoke('fs:search', root, filters, recursive, operationId) as Promise<SearchResult>,
  cancelSearch: (operationId) =>
    ipcRenderer.invoke('fs:cancel-search', operationId) as Promise<void>,
  onSearchProgress: (callback) => subscribe<SearchProgress>('search:progress', callback),
  ensureIndex: (root) => ipcRenderer.invoke('index:ensure', root) as Promise<IndexProgress>,
  searchIndex: (root, filters) =>
    ipcRenderer.invoke('index:search', root, filters) as Promise<IndexSearchResult>,
  ensureGlobalIndex: (roots) =>
    ipcRenderer.invoke('index:ensure-global', roots) as Promise<IndexProgress[]>,
  searchGlobalIndex: (filters) =>
    ipcRenderer.invoke('index:search-global', filters) as Promise<IndexSearchResult>,
  getIndexStatus: () => ipcRenderer.invoke('index:status') as Promise<IndexStatus>,
  onIndexProgress: (callback) => subscribe<IndexProgress>('index:progress', callback),
  createTerminal: (cwd, cols, rows) =>
    ipcRenderer.invoke('terminal:create', cwd, cols, rows) as Promise<string>,
  writeTerminal: (id, data) => ipcRenderer.send('terminal:write', id, data),
  resizeTerminal: (id, cols, rows) => ipcRenderer.send('terminal:resize', id, cols, rows),
  disposeTerminal: (id) => ipcRenderer.send('terminal:dispose', id),
  onTerminalData: (callback) => subscribe<TerminalDataEvent>('terminal:data', callback),
  onTerminalExit: (callback) => subscribe<TerminalExitEvent>('terminal:exit', callback),
  scanDiskUsage: (path, forceLive) =>
    ipcRenderer.invoke('tools:disk-usage', path, forceLive) as Promise<DiskUsageResult>,
  updateSettings: (patch: Partial<AppSettings>) =>
    ipcRenderer.invoke('app:settings:update', patch) as Promise<AppSettings>,
  refreshDrives: () => ipcRenderer.invoke('app:drives:refresh') as Promise<DriveInfo[]>,
  setPinned: (pinned) =>
    ipcRenderer.invoke('window:pin', pinned) as Promise<WindowStateInfo>,
  getWindowState: () => ipcRenderer.invoke('window:state') as Promise<WindowStateInfo>,
  setWindowTitle: (title) => ipcRenderer.invoke('window:set-title', title) as Promise<void>,
  setThemeColors: (theme: SetThemeRequest) =>
    ipcRenderer.invoke('window:theme', theme) as Promise<void>,
  minimize: () => ipcRenderer.invoke('window:minimize') as Promise<void>,
  toggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize') as Promise<void>,
  closeWindow: () => ipcRenderer.invoke('window:close') as Promise<void>,
  onSettingsChanged: (callback) =>
    subscribe<AppSettings>('settings:changed', callback)
}

contextBridge.exposeInMainWorld('trove', api)
