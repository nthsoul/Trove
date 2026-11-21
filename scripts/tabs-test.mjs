import assert from 'node:assert/strict'
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { _electron as electron } from 'playwright-core'

const root = process.cwd()
const demo = join(root, '.trove-demo')
const shots = join(root, 'shots')
await mkdir(shots, { recursive: true })
await rm(join(root, '.trove-tabs-data'), { recursive: true, force: true })

const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE

const app = await electron.launch({
  args: [
    '.',
    `--path=${demo}`,
    '--no-sandbox',
    `--user-data-dir=${join(root, '.trove-tabs-data')}`
  ],
  cwd: root,
  env
})

const page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
await page.waitForSelector('.file-row')
const wait = (ms) => page.waitForTimeout(ms)

assert.equal(await page.locator('.tab').count(), 1)
assert.match(await page.locator('.tab.active .tab-title').innerText(), /trove-demo/)

// New tab
await page.keyboard.press('Control+t')
await page.waitForFunction(() => document.querySelectorAll('.tab').length === 2)
await wait(800)
assert.match(await page.locator('.tab.active .tab-title').innerText(), /trove-demo/)

// Navigate the second tab to the photos folder
await page.keyboard.press('Control+l')
await page.locator('input[aria-label="路径"]').fill(join(demo, '03_照片'))
await page.keyboard.press('Enter')
await page.waitForFunction(
  () => document.querySelectorAll('.file-tile').length === 4 || document.querySelectorAll('.file-row').length === 4
)
assert.equal(await page.locator('.tab').count(), 2)
assert.match(await page.locator('.tab.active .tab-title').innerText(), /03_照片/)
await page.screenshot({ path: join(shots, 'tabs.png') })

// Switching back restores the first tab's folder
await page.locator('.tab').first().click()
await wait(500)
assert.match(await page.locator('.crumbs').innerText(), /trove-demo/)
assert.match(await page.locator('.tab.active .tab-title').innerText(), /trove-demo/)

// Ctrl+Tab cycles to the other tab
await page.keyboard.press('Control+Tab')
await wait(500)
assert.match(await page.locator('.crumbs').innerText(), /03_照片/)

// Quick access popover
await page.getByRole('button', { name: '快速访问' }).click()
await page.waitForSelector('.quick-panel')
assert.match(await page.locator('.quick-panel').innerText(), /快速访问/)
assert.match(await page.locator('.quick-panel').innerText(), /最近/)
await page.waitForTimeout(450)
await page.screenshot({ path: join(shots, 'quick-access.png') })
await page.keyboard.press('Escape')
await wait(200)
assert.equal(await page.locator('.quick-panel').count(), 0)

// Tab context menu and duplicate
await page.locator('.tab.active').click({ button: 'right' })
await page.waitForSelector('.context-menu')
await page.waitForTimeout(250)
await page.screenshot({ path: join(shots, 'tab-menu.png') })
await page.getByRole('menuitem', { name: '复制标签页' }).click()
await page.waitForFunction(() => document.querySelectorAll('.tab').length === 3)
await wait(600)
assert.match(await page.locator('.tab.active .tab-title').innerText(), /03_照片/)

// Close the duplicate, then close the photos tab
await page.locator('.tab.active .tab-close').click()
await page.waitForFunction(() => document.querySelectorAll('.tab').length === 2)
await page.locator('.tab.active .tab-close').click()
await page.waitForFunction(() => document.querySelectorAll('.tab').length === 1)
assert.match(await page.locator('.tab.active .tab-title').innerText(), /trove-demo/)

// Close others is disabled with one tab; menu still opens
await page.locator('.tab.active').click({ button: 'right' })
await page.waitForSelector('.context-menu')
const closeOthers = page.getByRole('menuitem', { name: '关闭其他标签页' })
assert.equal(await closeOthers.isDisabled(), true)
await page.keyboard.press('Escape')

// Ctrl+N opens a tab, not another window.
const windowCount = app.windows().length
await page.keyboard.press('Control+n')
await page.waitForFunction(() => document.querySelectorAll('.tab').length === 2)
assert.equal(app.windows().length, windowCount)
await page.keyboard.press('Control+w')
await page.waitForFunction(() => document.querySelectorAll('.tab').length === 1)

// URL shortcut should not open a dialog
assert.deepEqual(errors, [])
console.log('tabs test passed')
await app.close()
