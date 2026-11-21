import { contextBridge, ipcRenderer } from 'electron'
import type {
  AppSettings,
  ArchiveListing,
  Bootstrap,
  DirListing,
  DiskUsageResult,
  DriveInfo,
  FolderSizeInfo,
  MakeFolderRequest,
  OperationResult,
  RenameRequest,
  SetThemeRequest,
  SizeRequestResult,
  TerminalResult,
  TroveApi,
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
  revealPath: (path) => ipcRenderer.invoke('fs:reveal', path) as Promise<void>,
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url) as Promise<void>,
  trashPaths: (paths) => ipcRenderer.invoke('fs:trash', paths) as Promise<OperationResult>,
  deletePaths: (paths) => ipcRenderer.invoke('fs:delete', paths) as Promise<OperationResult>,
  renameEntry: (request: RenameRequest) =>
    ipcRenderer.invoke('fs:rename', request) as Promise<OperationResult>,
  makeFolder: (request: MakeFolderRequest) =>
    ipcRenderer.invoke('fs:mkdir', request) as Promise<OperationResult>,
  copyText: (text) => ipcRenderer.invoke('fs:copy-text', text) as Promise<void>,
  scanDiskUsage: (path) =>
    ipcRenderer.invoke('tools:disk-usage', path) as Promise<DiskUsageResult>,
  listArchive: (path) =>
    ipcRenderer.invoke('tools:archive-list', path) as Promise<ArchiveListing>,
  extractArchive: (path, destination) =>
    ipcRenderer.invoke('tools:archive-extract', path, destination) as Promise<OperationResult>,
  runTerminalCommand: (cwd, command) =>
    ipcRenderer.invoke('tools:terminal', cwd, command) as Promise<TerminalResult>,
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
