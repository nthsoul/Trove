import assert from 'node:assert/strict'
import { join } from 'node:path'
import { _electron as electron } from 'playwright-core'

const root = process.cwd()
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  args: [
    '.',
    `--path=${join(root, '.trove-demo')}`,
    '--no-sandbox',
    `--user-data-dir=${join(root, `.trove-xterm-${Date.now()}`)}`
  ],
  cwd: root,
  env
})
const page = await app.firstWindow()
await page.waitForSelector('.file-row')
await page.getByRole('button', { name: '打开终端面板' }).click()
await page.waitForSelector('.terminal-xterm .xterm')
await page.locator('.terminal-xterm').click()
await page.waitForTimeout(2600)
const initial = await page.locator('.terminal-xterm').innerText()
assert.match(initial, /PS /)

await page.keyboard.type('Write-Output hello-pty')
await page.keyboard.press('Enter')
await page.waitForFunction(
  () => document.querySelector('.terminal-xterm')?.textContent?.includes('hello-pty'),
  undefined,
  { timeout: 15000 }
)

await page.keyboard.type('Get-Chi')
await page.keyboard.press('Tab')
await page.waitForFunction(
  () => document.querySelector('.terminal-xterm')?.textContent?.includes('Get-ChildItem'),
  undefined,
  { timeout: 10000 }
)
await page.keyboard.press('Control+c')

await page.locator('.terminal-xterm').click({ button: 'right' })
await page.waitForSelector('.context-menu')
assert.match(await page.locator('.context-menu').innerText(), /复制/)
assert.match(await page.locator('.context-menu').innerText(), /粘贴/)
await page.getByRole('menuitem', { name: /^复制/ }).click()
const copied = await page.evaluate(() => window.trove.readClipboard())
assert.ok(copied.length > 0)

await page.evaluate(() => window.trove.copyText('Write-Output pasted-pty'))
await page.locator('.terminal-xterm').click({ button: 'right' })
await page.waitForSelector('.context-menu')
await page.getByRole('menuitem', { name: /^粘贴/ }).click()
await page.waitForTimeout(300)
await page.keyboard.press('Enter')
await page.waitForFunction(
  () => document.querySelector('.terminal-xterm')?.textContent?.includes('pasted-pty'),
  undefined,
  { timeout: 15000 }
)

const before = await page.locator('.terminal-panel').boundingBox()
const resizer = await page.locator('.terminal-resizer').boundingBox()
assert.ok(before && resizer)
await page.mouse.move(resizer.x + 300, resizer.y + 2)
await page.mouse.down()
await page.mouse.move(resizer.x + 300, resizer.y - 70, { steps: 8 })
await page.mouse.up()
await page.waitForTimeout(200)
const after = await page.locator('.terminal-panel').boundingBox()
assert.ok(after && after.height > before.height + 40)

console.log('xterm terminal test passed')
await app.close()
