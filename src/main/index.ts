import {
  app,
  BrowserWindow,
  clipboard,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  shell,
  Tray
} from 'electron'
import { existsSync, promises as fs } from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'
import type {
  AppSettings,
  Bootstrap,
  DriveInfo,
  FileUndo,
  MakeFolderRequest,
  QuickAccessItem,
  RenameRequest,
  SearchFilters,
  SetThemeRequest
} from '../shared/types'
import { FolderSizeService } from './folder-size'
import {
  clearFileCaches,
  enumerateDrives,
  friendlyFsError,
  getFileIcon,
  getThumbnail,
  isRootPath,
  isNetworkPath,
  listDirectory,
  normalizeInputPath,
  primeDriveLabels
} from './fs-service'
import { SettingsStore } from './settings'
import { showNativeContextMenu } from './native-menu'
import { watchDirectory, unwatchDirectory } from './watchers'
import { disposeAllTerminals, registerTerminalIpc } from './terminal'
import { scanDiskUsage } from './tools'
import {
  checkForUpdates,
  downloadUpdate,
  getUpdateStatus,
  initUpdater,
  installUpdate
} from './updater'
import {
  cancelFileOperation,
  createFile,
  undoFileOperation
} from './file-operations'
import { cancelSearch, searchFiles } from './search'
import {
  ensureGlobalIndex,
  ensureIndex,
  getIndexStatus,
  invalidateIndexes,
  searchGlobalIndex,
  searchIndex,
  startGlobalScan
} from './index-service'
import { nativeCopyMove, nativeDelete } from './native-file-ops'
import { readFileClipboard, writeFileClipboard } from './clipboard-files'
import { listFolderOpeners, openFolderWith } from './openers'
import { DARK_TITLEBAR, LIGHT_TITLEBAR, WindowManager, resolveExistingPath } from './windows'

let windows: WindowManager
let settingsStore: SettingsStore
let tray: Tray | null = null

function isDriveHidden(target: string): boolean {
  const match = /^([a-zA-Z]):/.exec(target)
  if (!match) return false
  const letter = `${match[1].toUpperCase()}:`
  return settingsStore.get().hiddenDrives.includes(letter)
}

function scanRootsFor(drives: DriveInfo[]): string[] {
  const hidden = settingsStore.get().hiddenDrives
  return drives
    .filter((drive) => !drive.isNetwork && !hidden.includes(drive.letter.toUpperCase()))
    .map((drive) => drive.path)
}
const folderSizes = new FolderSizeService((info) => {
  windows?.broadcast('folder-size:update', info)
})

function applyAutoLaunch(enabled: boolean): void {
  if (process.platform !== 'win32' || !app.isPackaged) return
  try {
    app.setLoginItemSettings({
      openAtLogin: enabled,
      path: process.execPath,
      args: enabled ? ['--autostart'] : []
    })
  } catch (error) {
    console.error('[trove] could not update auto launch setting', error)
  }
}

function trayIconPath(): string | undefined {
  const candidate = app.isPackaged
    ? join(process.resourcesPath, 'icon.ico')
    : join(app.getAppPath(), 'build', 'icon.ico')
  return existsSync(candidate) ? candidate : undefined
}

function createTray(): void {
  if (tray) return
  const iconPath = trayIconPath()
  try {
    const image = iconPath ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty()
    tray = new Tray(image)
    tray.setToolTip('Trove')
    tray.setContextMenu(
      Menu.buildFromTemplate([
        {
          label: '打开 Trove',
          click: () => windows?.show()
        },
        { type: 'separator' },
        {
          label: '退出 Trove',
          click: () => {
            windows?.allowClose()
            app.quit()
          }
        }
      ])
    )
    tray.on('click', () => windows?.show())
    tray.on('double-click', () => windows?.show())
  } catch (error) {
    console.error('[trove] could not create tray icon', error)
    tray = null
  }
}

function parseCliPath(argv: string[]): string | null {
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg.startsWith('--path=')) {
      const value = arg.slice('--path='.length).trim().replace(/^"|"$/g, '')
      if (value) return value
    }
    if (arg === '--path' && argv[index + 1]) {
      return argv[index + 1].replace(/^"|"$/g, '')
    }
  }
  return null
}

async function isDirectory(target: string): Promise<boolean> {
  try {
    const stats = await fs.stat(target)
    return stats.isDirectory()
  } catch {
    return false
  }
}

async function buildQuickAccess(): Promise<QuickAccessItem[]> {
  const candidates: Array<{ id: string; label: string; path: string }> = []
  const add = (id: string, label: string, key: Parameters<typeof app.getPath>[0]): void => {
    try {
      candidates.push({ id, label, path: app.getPath(key) })
    } catch {
      // Some known folders are unavailable on stripped-down installs.
    }
  }
  add('home', '主目录', 'home')
  add('desktop', '桌面', 'desktop')
  add('documents', '文档', 'documents')
  add('downloads', '下载', 'downloads')
  add('pictures', '图片', 'pictures')
  add('music', '音乐', 'music')
  add('videos', '视频', 'videos')

  const seen = new Set<string>()
  const result: QuickAccessItem[] = []
  for (const item of candidates) {
    const key = item.path.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    if (await isDirectory(item.path)) result.push(item)
  }
  return result
}

function isDarkFor(theme: AppSettings['theme']): boolean {
  return theme === 'dark' || (theme === 'system' && nativeTheme.shouldUseDarkColors)
}

async function bootstrapFor(window: BrowserWindow): Promise<Bootstrap> {
  const settings = settingsStore.get()
  const home = app.getPath('home')
  const initial = windows.getInitialPath(window)
  const candidates = [initial, settings.lastPath, home]
  let startPath = home
  for (const candidate of candidates) {
    if (!candidate) continue
    const resolved = resolveExistingPath(candidate)
    if (resolved && (await isDirectory(resolved))) {
      startPath = resolved
      break
    }
  }

  const [drives, quickAccess] = await Promise.all([enumerateDrives(), buildQuickAccess()])
  return {
    version: app.getVersion(),
    isDev: !app.isPackaged,
    platform: process.platform,
    startPath,
    settings,
    drives,
    quickAccess,
    folderOpeners: listFolderOpeners(),
    window: windows.state(window),
    isDark: isDarkFor(settings.theme)
  }
}

function validateEntryName(name: string): string {
  const cleaned = String(name ?? '').trim()
  if (!cleaned) throw new Error('名称不能为空。')
  if (cleaned === '.' || cleaned === '..') throw new Error('这个名称不可用。')
  if (/[<>:"/\\|?*\u0000-\u001f]/.test(cleaned)) {
    throw new Error('名称不能包含 \\ / : * ? " < > | 这些字符。')
  }
  if (/[. ]$/.test(cleaned)) throw new Error('名称不能以句点或空格结尾。')
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(cleaned)) {
    throw new Error('这是 Windows 保留名称，请换一个。')
  }
  if (cleaned.length > 240) throw new Error('名称太长。')
  return cleaned
}

async function uniqueFolderPath(parent: string, name: string): Promise<string> {
  const base = name.replace(/\s+/g, ' ').trim() || '新建文件夹'
  let candidate = join(parent, base)
  let counter = 2
  while (existsSync(candidate)) {
    candidate = join(parent, `${base} (${counter})`)
    counter += 1
    if (counter > 999) throw new Error('无法创建文件夹。')
  }
  return candidate
}

function registerIpc(): void {
  ipcMain.handle('app:bootstrap', async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window) throw new Error('窗口不可用。')
    return bootstrapFor(window)
  })

  ipcMain.handle('fs:list', async (_event, target: string) => {
    return listDirectory(String(target ?? ''))
  })

  ipcMain.handle('fs:is-directory', async (_event, target: string) => {
    if (typeof target !== 'string' || !target) return false
    return isDirectory(target)
  })

  ipcMain.handle('fs:resolve', async (_event, input: string) => {
    return normalizeInputPath(String(input ?? ''))
  })

  ipcMain.handle('fs:icon', async (_event, target: string, large: boolean) => {
    if (typeof target !== 'string' || !target) return null
    return getFileIcon(target, Boolean(large))
  })

  ipcMain.handle('fs:thumbnail', async (_event, target: string) => {
    if (typeof target !== 'string' || !target) return null
    return getThumbnail(target)
  })

  ipcMain.handle('fs:size', async (_event, target: string) => {
    if (typeof target !== 'string' || !isAbsolute(target)) {
      return { status: 'error', message: '路径无效。' }
    }
    if (isNetworkPath(target)) {
      return { status: 'error', message: '网络磁盘不参与扫描。' }
    }
    if (isDriveHidden(target)) {
      return { status: 'error', message: '该磁盘已隐藏，不参与扫描。' }
    }
    return folderSizes.request(target)
  })

  ipcMain.handle('fs:clear-size-cache', async () => {
    folderSizes.clear()
  })

  ipcMain.handle('fs:open', async (_event, target: string) => {
    try {
      const error = await shell.openPath(String(target))
      return error ? { ok: false, error } : { ok: true }
    } catch (error) {
      return { ok: false, error: friendlyFsError(error, target).message }
    }
  })

  ipcMain.handle('fs:reveal', async (_event, target: string) => {
    if (typeof target !== 'string' || !target) {
      return { ok: false, error: '路径无效。' }
    }
    if (!existsSync(target)) {
      return { ok: false, error: '项目已不存在，无法在资源管理器中显示。' }
    }
    try {
      shell.showItemInFolder(target)
      return { ok: true }
    } catch (error) {
      return { ok: false, error: friendlyFsError(error, target).message }
    }
  })

  ipcMain.handle('fs:open-folder-with', async (_event, target: string, openerId: string) => {
    if (typeof target !== 'string' || !target) {
      return { ok: false, error: '路径无效。' }
    }
    return openFolderWith(target, String(openerId ?? ''))
  })

  ipcMain.handle('shell:native-context-menu', async (_event, target) => {
    const paths = Array.isArray(target)
      ? target.filter((item): item is string => typeof item === 'string' && item.length > 0)
      : []
    if (paths.length === 0) {
      return { ok: false, error: '路径无效。' }
    }
    return showNativeContextMenu(paths)
  })

  ipcMain.handle('fs:trash', async (_event, targets: string[]) => {
    if (!Array.isArray(targets) || targets.length === 0) {
      return { ok: false, error: '没有选择项目。' }
    }
    const valid = targets.filter((target): target is string => typeof target === 'string' && target.length > 0)
    if (valid.some((target) => isRootPath(target))) {
      return { ok: false, error: '不能删除驱动器根目录。' }
    }
    const result = nativeDelete(valid, true)
    if (result.ok) invalidateIndexes()
    return result
  })

  ipcMain.handle('fs:delete', async (_event, targets: string[]) => {
    if (!Array.isArray(targets) || targets.length === 0) {
      return { ok: false, error: '没有选择项目。' }
    }
    const valid = targets.filter((target): target is string => typeof target === 'string' && target.length > 0)
    if (valid.some((target) => isRootPath(target))) {
      return { ok: false, error: '不能删除驱动器根目录。' }
    }
    const result = nativeDelete(valid, false)
    if (result.ok) invalidateIndexes()
    return result
  })

  ipcMain.handle('fs:rename', async (_event, request: RenameRequest) => {
    try {
      const source = String(request?.path ?? '')
      const name = validateEntryName(request?.newName ?? '')
      const target = join(dirname(source), name)
      if (target.toLowerCase() === source.toLowerCase()) return { ok: true, path: source }
      if (existsSync(target)) return { ok: false, error: `“${name}”已经存在。` }
      await fs.rename(source, target)
      invalidateIndexes()
      return { ok: true, path: target }
    } catch (error) {
      return { ok: false, error: friendlyFsError(error, request?.path ?? '').message }
    }
  })

  ipcMain.handle('fs:mkdir', async (_event, request: MakeFolderRequest) => {
    try {
      const parent = String(request?.parent ?? '')
      const name = validateEntryName(request?.name ?? '新建文件夹')
      const target = await uniqueFolderPath(parent, name)
      await fs.mkdir(target)
      invalidateIndexes()
      return { ok: true, path: target }
    } catch (error) {
      return { ok: false, error: friendlyFsError(error, request?.parent ?? '').message }
    }
  })

  ipcMain.handle('fs:copy-text', async (_event, text: string) => {
    clipboard.writeText(String(text ?? ''))
  })

  ipcMain.handle('fs:read-text', async () => {
    return clipboard.readText()
  })

  ipcMain.handle('fs:set-file-clipboard', async (_event, paths: string[], mode: 'copy' | 'cut') => {
    return writeFileClipboard(
      Array.isArray(paths) ? paths.filter((path): path is string => typeof path === 'string') : [],
      mode === 'cut' ? 'cut' : 'copy'
    )
  })

  ipcMain.handle('fs:get-file-clipboard', async () => {
    return readFileClipboard()
  })

  ipcMain.handle('fs:watch-directory', async (_event, target: string) => {
    if (typeof target === 'string' && target) watchDirectory(target)
  })

  ipcMain.handle('fs:unwatch-directory', async (_event, target: string) => {
    if (typeof target === 'string' && target) unwatchDirectory(target)
  })

  ipcMain.handle('update:check', async () => checkForUpdates())
  ipcMain.handle('update:status', async () => getUpdateStatus())
  ipcMain.handle('update:download', async () => downloadUpdate())
  ipcMain.handle('update:install', async () => installUpdate())

  ipcMain.handle('tools:disk-usage', async (_event, target: string, forceLive?: boolean) => {
    if (typeof target !== 'string' || !target) {
      throw new Error('路径无效。')
    }
    if (isDriveHidden(target)) {
      throw new Error('该磁盘已隐藏，不参与扫描。')
    }
    return scanDiskUsage(target, Boolean(forceLive))
  })

  ipcMain.handle('fs:copy-entries', async (_event, paths: string[], destination: string) => {
    const result = nativeCopyMove('copy', paths ?? [], destination)
    if (result.ok) invalidateIndexes()
    return result
  })

  ipcMain.handle('fs:move-entries', async (_event, paths: string[], destination: string) => {
    const result = nativeCopyMove('move', paths ?? [], destination)
    if (result.ok) invalidateIndexes()
    return result
  })

  ipcMain.handle('fs:cancel-operation', async (_event, id: string) => {
    cancelFileOperation(id)
  })

  ipcMain.handle('fs:undo-operation', async (_event, record: FileUndo) => {
    const result = await undoFileOperation(record)
    if (result.ok) invalidateIndexes()
    return result
  })

  ipcMain.handle('fs:create-file', async (_event, request: MakeFolderRequest) => {
    if (!request?.parent || !request.name) return { ok: false, error: '名称无效。' }
    const result = await createFile(request.parent, request.name)
    if (result.ok) invalidateIndexes()
    return result
  })

  ipcMain.handle('fs:search', async (
    event,
    root: string,
    filters: SearchFilters,
    recursive: boolean,
    id: string
  ) => {
    if (isNetworkPath(root)) {
      throw new Error('网络磁盘不参与搜索。')
    }
    if (isDriveHidden(root)) {
      throw new Error('该磁盘已隐藏，不参与搜索。')
    }
    return searchFiles(root, filters, recursive, id, (progress) => {
      if (!event.sender.isDestroyed()) event.sender.send('search:progress', progress)
    })
  })

  ipcMain.handle('index:ensure', async (event, root: string) => {
    if (isDriveHidden(root) || isNetworkPath(root)) {
      return { root, scanned: 0, indexed: 0, done: true, truncated: false }
    }
    return ensureIndex(root, (progress) => {
      if (!event.sender.isDestroyed()) event.sender.send('index:progress', progress)
    })
  })

  ipcMain.handle('index:search', async (_event, root: string, filters: SearchFilters) => {
    return searchIndex(root, filters)
  })

  ipcMain.handle('index:ensure-global', async (event, roots: string[]) => {
    const allowed = (Array.isArray(roots) ? roots : []).filter(
      (root) => !isNetworkPath(root) && !isDriveHidden(root)
    )
    return ensureGlobalIndex(allowed, (progress) => {
      if (!event.sender.isDestroyed()) event.sender.send('index:progress', progress)
    })
  })

  ipcMain.handle('index:search-global', async (_event, filters: SearchFilters) => {
    return searchGlobalIndex(filters)
  })

  ipcMain.handle('index:status', async () => {
    return getIndexStatus()
  })

  ipcMain.handle('fs:cancel-search', async (_event, id: string) => {
    cancelSearch(id)
  })

  ipcMain.handle('app:settings:update', async (_event, patch: Partial<AppSettings>) => {
    const beforeHidden = settingsStore.get().hiddenDrives.join('|')
    const next = settingsStore.update(patch ?? {})
    applyAutoLaunch(next.autoLaunch)
    if (next.hiddenDrives.join('|') !== beforeHidden) {
      invalidateIndexes()
      void enumerateDrives().then((drives) => {
        startGlobalScan(scanRootsFor(drives))
      })
    }
    windows.broadcast('settings:changed', next)
    return next
  })

  ipcMain.handle('app:drives', async () => {
    return enumerateDrives()
  })

  ipcMain.handle('app:drives:refresh', async () => {
    clearFileCaches()
    const drives = await enumerateDrives()
    windows.broadcast('drives:changed', drives)
    return drives
  })

  ipcMain.handle('app:open-external', async (_event, url: string) => {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return
    await shell.openExternal(url)
  })

  ipcMain.handle('window:state', async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window) throw new Error('窗口不可用。')
    return windows.state(window)
  })

  ipcMain.handle('window:pin', async (event, pinned: boolean) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window) throw new Error('窗口不可用。')
    return windows.setPinned(window, Boolean(pinned))
  })

  ipcMain.handle('window:set-title', async (event, title: string) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window) return
    const clean = String(title ?? '').slice(0, 240)
    window.setTitle(clean || 'Trove')
  })

  ipcMain.handle('window:theme', async (event, request: SetThemeRequest) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window) return
    const color = /^#[0-9a-f]{6}$/i.test(request?.backgroundColor ?? '')
      ? request.backgroundColor
      : request?.isDark
        ? DARK_TITLEBAR
        : LIGHT_TITLEBAR
    try {
      window.setTitleBarOverlay({
        color,
        symbolColor: request?.isDark ? '#edece4' : '#1d1e1a',
        height: 46
      })
      window.setBackgroundColor(color)
    } catch {
      // Overlay theming is unsupported on some Windows builds.
    }
  })

  ipcMain.handle('window:minimize', async (event) => {
    BrowserWindow.fromWebContents(event.sender)?.minimize()
  })

  ipcMain.handle('window:toggle-maximize', async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window) return
    if (window.isMaximized()) window.unmaximize()
    else window.maximize()
  })

  ipcMain.handle('window:close', async (event) => {
    BrowserWindow.fromWebContents(event.sender)?.close()
  })
}

async function start(): Promise<void> {
  settingsStore = new SettingsStore()
  await settingsStore.load()
  applyAutoLaunch(settingsStore.get().autoLaunch)
  windows = new WindowManager(settingsStore)

  registerIpc()
  Menu.setApplicationMenu(null)

  primeDriveLabels((drives: DriveInfo[]) => {
    windows.broadcast('drives:changed', drives)
  })

  nativeTheme.on('updated', () => {
    windows.broadcast('theme:system', nativeTheme.shouldUseDarkColors)
  })

  const cliPath = parseCliPath(process.argv)
  const initial = cliPath ? resolveExistingPath(cliPath) : null
  registerTerminalIpc()
  const startHidden =
    process.argv.includes('--autostart') && settingsStore.get().autoLaunch
  windows.create(initial, startHidden)
  createTray()
  initUpdater()
  void enumerateDrives().then((drives) => {
    // Build the search index silently while the user browses; hidden and network drives are excluded.
    startGlobalScan(scanRootsFor(drives))
  })
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const existing = windows?.getAll()[0]
    if (existing) {
      if (existing.isMinimized()) existing.restore()
      existing.show()
      existing.focus()
    } else {
      windows?.create()
    }
  })

  app.setAppUserModelId('com.trove.filebrowser')
  app.commandLine.appendSwitch('force-color-profile', 'srgb')
  app.whenReady().then(start).catch((error) => {
    console.error('[trove] failed to start', error)
    app.quit()
  })

  app.on('window-all-closed', () => {
    // The main window hides to the tray; quitting is explicit from the tray.
  })

  let quitting = false
  app.on('before-quit', (event) => {
    windows?.allowClose()
    if (quitting) return
    event.preventDefault()
    quitting = true
    disposeAllTerminals()
    void (settingsStore?.flush() ?? Promise.resolve()).finally(() => app.quit())
  })

  app.on('activate', () => {
    if (windows && windows.count === 0) windows.create()
  })
}
