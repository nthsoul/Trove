import assert from 'node:assert/strict'
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { _electron as electron } from 'playwright-core'

const root = process.cwd()
const demo = join(root, '.trove-demo')
const crud = join(root, '.trove-crud')
await rm(crud, { recursive: true, force: true })
await mkdir(crud, { recursive: true })
await rm(join(root, '.trove-e2e-data'), { recursive: true, force: true })

const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE

const app = await electron.launch({
  args: [
    '.',
    `--path=${crud}`,
    '--no-sandbox',
    `--user-data-dir=${join(root, '.trove-e2e-data')}`
  ],
  cwd: root,
  env
})

const page = await app.firstWindow()
const pageErrors = []
page.on('pageerror', (error) => pageErrors.push(error.message))
page.on('console', (message) => {
  if (message.type() === 'error') console.log(`[console.error] ${message.text()}`)
})

const wait = (ms) => page.waitForTimeout(ms)

await page.waitForSelector('.content-state h2')
assert.match(await page.locator('.content-state h2').innerText(), /空的/)

// New folder
await page.locator('.state-actions .btn.primary').click()
await page.waitForSelector('.dialog')
await page.locator('input[aria-label="文件夹名称"]').fill('测试文件夹')
await page.keyboard.press('Enter')
await page.waitForSelector('.file-row')
assert.equal(await page.locator('.file-row .row-name').first().innerText(), '测试文件夹')

// Rename with F2
await page.keyboard.press('F2')
await page.waitForSelector('.dialog')
await page.locator('input[aria-label="新名称"]').fill('已重命名')
await page.keyboard.press('Enter')
await page.waitForFunction(
  () => document.querySelector('.file-row .row-name')?.textContent === '已重命名'
)

// Delete to recycle bin (fall back to permanent delete when the environment
// cannot reach the Windows Recycle Bin)
await page.keyboard.press('Delete')
await page.waitForSelector('.dialog')
await page.getByRole('button', { name: '移至回收站' }).click()
await wait(900)
if (await page.locator('.dialog').count()) {
  await page.getByRole('button', { name: '永久删除' }).click()
}
await page.waitForSelector('.content-state h2')
assert.match(await page.locator('.content-state h2').innerText(), /空的/)

// Jump to the demo folder through the address bar
await page.keyboard.press('Control+l')
await page.waitForSelector('input[aria-label="路径"]')
await page.locator('input[aria-label="路径"]').fill(demo)
await page.keyboard.press('Enter')
await page.waitForFunction(() => document.querySelectorAll('.file-row').length === 7)

// Wait for folder sizes to settle
await page.waitForFunction(
  () => document.querySelectorAll('.cell-size.is-pending').length === 0,
  null,
  { timeout: 20000 }
)

const photoSize = await page
  .locator('.file-row', { hasText: '03_照片' })
  .locator('.cell-size')
  .innerText()
assert.match(photoSize, /96\.6 KB/)
console.log('folder size:', photoSize)

// Search
await page.locator('input[aria-label="搜索此文件夹"]').fill('照片')
await page.waitForFunction(() => document.querySelectorAll('.file-row').length === 1)
assert.match(await page.locator('.file-row .row-name').innerText(), /03_照片/)
await page.locator('.search-clear').click()
await page.waitForFunction(() => document.querySelectorAll('.file-row').length === 7)

// Sort by size
await page.getByRole('button', { name: '按大小排序' }).click()
await wait(400)
console.log('first by size:', await page.locator('.file-row .row-name').first().innerText())
assert.equal(await page.locator('.file-row .row-name').first().innerText(), '03_照片')

// Details pane + multi-select
await page.locator('.file-row').first().click()
await page.waitForFunction(() => document.querySelector('.details-hero .hero-name')?.textContent === '03_照片')
await page.locator('.file-row').nth(2).click({ modifiers: ['Shift'] })
assert.match(await page.locator('.status-selected').innerText(), /3/)

// Keyboard navigation works after clicking a row
await page.locator('.file-row').first().click()
await page.keyboard.press('ArrowDown')
await page.waitForFunction(() => document.querySelector('.details-hero .hero-name')?.textContent === '归档')
assert.match(await page.locator('.status-selected').innerText(), /1/)

// Pin folder to sidebar from context menu
await page.locator('.file-row').first().click()
await page.locator('.file-row').first().click({ button: 'right' })
await page.waitForSelector('.context-menu')
await page.getByRole('menuitem', { name: '固定到边栏' }).click()
await page.waitForFunction(() => document.querySelector('.side-title')?.textContent?.includes('已固定'))

// Copy path from context menu
await page.locator('.file-row').first().click({ button: 'right' })
await page.getByRole('menuitem', { name: '复制路径' }).click()
await wait(300)
const clipboardText = await app.evaluate(({ clipboard }) => clipboard.readText())
assert.match(clipboardText, /03_照片/)
console.log('clipboard:', clipboardText.split('\n')[0])

// Pin window
await page.getByRole('button', { name: '窗口置顶' }).click()
await wait(400)
assert.equal(
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isAlwaysOnTop()),
  true
)
await page.getByRole('button', { name: '取消窗口置顶' }).click()
await wait(300)
assert.equal(
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isAlwaysOnTop()),
  false
)

// New tab from the context menu, still only one top-level window.
const beforeTabs = await page.locator('.tab').count()
const beforeWindows = app.windows().length
await page.locator('.file-row').first().click({ button: 'right' })
await page.getByRole('menuitem', { name: '在新标签页中打开' }).click()
await page.waitForFunction(
  (count) => document.querySelectorAll('.tab').length === count,
  beforeTabs + 1
)
await wait(800)
assert.equal(app.windows().length, beforeWindows)
assert.match(await page.locator('.tab.active .tab-title').innerText(), /03_照片/)
await page.locator('.tab.active .tab-close').click()
await page.waitForFunction(
  (count) => document.querySelectorAll('.tab').length === count,
  beforeTabs
)

// Dark theme
await page.getByRole('button', { name: '设置' }).click()
await page.waitForSelector('.dialog')
await page.getByRole('button', { name: '深色' }).click()
await page.getByRole('button', { name: '完成' }).click()
await wait(500)
assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark')

// Back to light
await page.getByRole('button', { name: '设置' }).click()
await page.getByRole('button', { name: '浅色' }).click()
await page.getByRole('button', { name: '完成' }).click()
await wait(400)

// Invalid path error state and recovery
await page.keyboard.press('Control+l')
await page.locator('input[aria-label="路径"]').fill('Z:\\missing-folder')
await page.keyboard.press('Enter')
await page.waitForSelector('.content-state')
assert.match(await page.locator('.content-state h2').innerText(), /无法打开/)
await page.locator('.state-actions .btn', { hasText: '返回主目录' }).click()
await page.waitForFunction(() => document.querySelectorAll('.file-row').length > 0)

assert.deepEqual(pageErrors, [])
console.log('e2e passed')
await app.close()
