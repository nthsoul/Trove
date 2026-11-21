import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { _electron as electron } from 'playwright-core'

const root = process.cwd()
const shotDir = join(root, 'shots')
await mkdir(shotDir, { recursive: true })
await rm(join(root, '.trove-test-data'), { recursive: true, force: true })

const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
env.ELECTRON_ENABLE_LOGGING = '1'

const app = await electron.launch({
  args: [
    '.',
    `--path=${join(root, '.trove-demo')}`,
    '--no-sandbox',
    `--user-data-dir=${join(root, '.trove-test-data')}`
  ],
  cwd: root,
  env
})

const page = await app.firstWindow()
page.on('console', (message) => {
  if (message.type() === 'error' || message.type() === 'warning') {
    console.log(`[renderer:${message.type()}] ${message.text()}`)
  }
})
page.on('pageerror', (error) => console.log(`[pageerror] ${error.message}`))

await page.waitForLoadState('domcontentloaded')
await page.waitForTimeout(3000)
console.log('title:', await page.title())
console.log('window:', await page.evaluate(() => ({ w: innerWidth, h: innerHeight })))
console.log('rows:', await page.locator('.file-row').count())
console.log('errors:', await page.locator('.content-state').count())

await page.screenshot({ path: join(shotDir, 'details.png') })

await page.locator('.file-row').first().click()
await page.waitForTimeout(1200)
await page.screenshot({ path: join(shotDir, 'selected.png') })

await page.getByRole('button', { name: '大图标视图' }).click()
await page.waitForTimeout(900)
console.log('tiles:', await page.locator('.file-tile').count())
await page.screenshot({ path: join(shotDir, 'grid.png') })

const photoFolder = page.locator('.file-tile', { hasText: '03_照片' }).first()
if (await photoFolder.count()) {
  await photoFolder.dblclick()
  await page.waitForTimeout(3500)
  await page.screenshot({ path: join(shotDir, 'photos.png') })
  await page.getByRole('button', { name: '后退' }).click()
  await page.waitForTimeout(800)
}

await page.getByRole('button', { name: '详细信息视图' }).click()
await page.waitForTimeout(500)

// Context menu
await page.locator('.file-row').first().click({ button: 'right' })
await page.waitForTimeout(400)
await page.screenshot({ path: join(shotDir, 'context.png') })
await page.keyboard.press('Escape')

// Settings
await page.getByRole('button', { name: '设置' }).click()
await page.waitForTimeout(500)
await page.screenshot({ path: join(shotDir, 'settings.png') })
await page.getByRole('button', { name: '完成' }).click()
await page.waitForTimeout(300)

// Dark theme
await page.getByRole('button', { name: '设置' }).click()
await page.waitForTimeout(300)
await page.getByRole('button', { name: '深色' }).click()
await page.waitForTimeout(600)
await page.getByRole('button', { name: '完成' }).click()
await page.waitForTimeout(900)
await page.screenshot({ path: join(shotDir, 'dark.png') })

// Back to light
await page.getByRole('button', { name: '设置' }).click()
await page.waitForTimeout(300)
await page.getByRole('button', { name: '浅色' }).click()
await page.waitForTimeout(400)
await page.getByRole('button', { name: '完成' }).click()
await page.waitForTimeout(500)

// Pin
const pin = page.getByRole('button', { name: '窗口置顶' })
if (await pin.count()) {
  await pin.click()
  await page.waitForTimeout(500)
  console.log(
    'pinned:',
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0]
      return win?.isAlwaysOnTop()
    })
  )
  await page.screenshot({ path: join(shotDir, 'pinned.png') })
}

// New tab in the same (only) window
const beforeWindows = app.windows().length
await page.locator('.tb-button[aria-label="新建标签页"]').click()
await page.waitForFunction(() => document.querySelectorAll('.tab').length === 2)
await page.waitForTimeout(800)
console.log(`windows: ${beforeWindows} -> ${app.windows().length}`)
await page.screenshot({ path: join(shotDir, 'new-tab.png') })
await page.locator('.tab.active .tab-close').click()
await page.waitForFunction(() => document.querySelectorAll('.tab').length === 1)

await app.close()
console.log('done')
