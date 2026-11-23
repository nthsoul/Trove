import type { AppSettings, SortDirection, SortKey } from '../shared/types'

const defaultSettings: AppSettings = {
  theme: 'system',
  view: 'details',
  detailsPane: true,
  showHidden: false,
  autoLaunch: true,
  diskThresholds: {},
  hiddenDrives: [],
  sort: { key: 'name', direction: 'asc' },
  pinnedFolders: [],
  recentFolders: [],
  lastPath: null,
  windowBounds: null
}

const isSortKey = (value: unknown): value is SortKey =>
  value === 'name' || value === 'mtime' || value === 'type' || value === 'size'

const isSortDirection = (value: unknown): value is SortDirection =>
  value === 'asc' || value === 'desc'

function normalizeDiskThresholds(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object') return {}
  const result: Record<string, number> = {}
  for (const [key, raw] of Object.entries(value)) {
    if (!/^[A-Za-z]:$/.test(key) || typeof raw !== 'number' || !Number.isFinite(raw)) continue
    result[key.toUpperCase()] = Math.min(1000000, Math.max(0, raw))
  }
  return result
}

export function normalizeSettings(value: unknown): AppSettings {
  if (!value || typeof value !== 'object') return { ...defaultSettings }
  const input = value as Partial<AppSettings>
  const sort = input.sort as Partial<AppSettings['sort']> | undefined
  const bounds = input.windowBounds

  return {
    theme:
      input.theme === 'light' || input.theme === 'dark' || input.theme === 'system'
        ? input.theme
        : defaultSettings.theme,
    view: input.view === 'grid' ? 'grid' : 'details',
    detailsPane: typeof input.detailsPane === 'boolean' ? input.detailsPane : true,
    showHidden: typeof input.showHidden === 'boolean' ? input.showHidden : false,
    autoLaunch: typeof input.autoLaunch === 'boolean' ? input.autoLaunch : true,
    diskThresholds: normalizeDiskThresholds(input.diskThresholds),
    hiddenDrives: Array.isArray(input.hiddenDrives)
      ? Array.from(
          new Set(
            input.hiddenDrives.filter(
              (item): item is string => typeof item === 'string' && /^[A-Za-z]:$/.test(item)
            )
          )
        ).map((item) => item.toUpperCase())
      : [],
    sort: {
      key: sort && isSortKey(sort.key) ? sort.key : 'name',
      direction:
        sort && isSortDirection(sort.direction) ? sort.direction : 'asc'
    },
    pinnedFolders: Array.isArray(input.pinnedFolders)
      ? Array.from(
          new Set(
            input.pinnedFolders.filter(
              (item): item is string => typeof item === 'string' && item.length > 0
            )
          )
        ).slice(0, 30)
      : [],
    recentFolders: Array.isArray(input.recentFolders)
      ? Array.from(
          new Set(
            input.recentFolders.filter(
              (item): item is string => typeof item === 'string' && item.length > 0
            )
          )
        ).slice(0, 12)
      : [],
    lastPath: typeof input.lastPath === 'string' ? input.lastPath : null,
    windowBounds:
      bounds &&
      Number.isFinite(bounds.width) &&
      Number.isFinite(bounds.height) &&
      bounds.width >= 900 &&
      bounds.height >= 560
        ? { width: Math.round(bounds.width), height: Math.round(bounds.height) }
        : null
  }
}

export { defaultSettings }
