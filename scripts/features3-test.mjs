import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { _electron as electron } from 'playwright-core'

const root = process.cwd()
const shots = join(root, 'shots')
await mkdir(shots, { recursive: true })
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  args: [
    '.',
    `--path=${join(root, '.trove-demo')}`,
    '--no-sandbox',
    `--user-data-dir=${join(root, '.trove-features4-data')}`
  ],
  cwd: root,
  env
})
const page = await app.firstWindow()
page.on('pageerror', (error) => console.log('pageerror:', error.message))
await page.waitForSelector('.file-row')
const wait = (ms) => page.waitForTimeout(ms)
const errors = []
page.on('pageerror', (error) => errors.push(error.message))

// Dual pane
await page.getByRole('button', { name: '打开双栏分屏' }).click()
await page.waitForSelector('.split-pane')
await page.waitForFunction(
  () => document.querySelectorAll('.split-pane .file-row').length > 0
)
assert.ok((await page.locator('.split-pane .file-row').count()) > 0)
const splitArea = await page.locator('.split-area').boundingBox()
const secondaryBefore = await page.locator('.split-pane').boundingBox()
assert.ok(splitArea && secondaryBefore)
assert.ok(secondaryBefore.width / splitArea.width > 0.4)
assert.ok(secondaryBefore.width / splitArea.width < 0.6)
await page.screenshot({ path: join(shots, 'split-pane.png') })
const splitter = await page.locator('.pane-splitter').boundingBox()
assert.ok(splitter)
await page.mouse.move(splitter.x + splitter.width / 2, splitter.y + 200)
await page.mouse.down()
await page.mouse.move(splitter.x - 140, splitter.y + 200, { steps: 8 })
await page.mouse.up()
await page.waitForTimeout(300)
const secondaryAfter = await page.locator('.split-pane').boundingBox()
assert.ok(secondaryAfter && secondaryAfter.width > secondaryBefore.width + 80)

// Disk usage
await page.getByRole('button', { name: '磁盘占用分析' }).click()
await page.waitForSelector('.usage-panel')
await page.waitForFunction(
  () => !document.querySelector('.usage-panel')?.textContent?.includes('正在扫描')
)
assert.match(await page.locator('.usage-panel').innerText(), /当前目录/)
await page.screenshot({ path: join(shots, 'disk-usage.png') })
await page.locator('.usage-actions button[aria-label="关闭"]').click()

// Terminal
await page.getByRole('button', { name: '打开终端面板' }).click()
await page.waitForSelector('.terminal-panel')
await page.locator('.terminal-xterm').click()
await page.waitForTimeout(1200)
await page.keyboard.type('Write-Output hello-trove')
await page.keyboard.press('Enter')
await page.waitForFunction(
  () => document.querySelector('.terminal-xterm')?.textContent?.includes('hello-trove'),
  undefined,
  { timeout: 15000 }
)
assert.match(await page.locator('.terminal-panel').innerText(), /hello-trove/)
await page.screenshot({ path: join(shots, 'terminal-panel.png') })

// Archive browsing removed.

assert.deepEqual(errors, [])
console.log('four features test passed')
await app.close()
