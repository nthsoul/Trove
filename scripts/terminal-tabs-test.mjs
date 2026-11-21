import assert from 'node:assert/strict'
import { join } from 'node:path'
import { _electron as electron } from 'playwright-core'

const root = process.cwd()
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  args: ['.', `--path=${join(root, '.trove-demo')}`, '--no-sandbox', `--user-data-dir=${join(root, `.trove-terminal-tabs-${Date.now()}`)}`],
  cwd: root,
  env
})
const page = await app.firstWindow()
page.on('pageerror', (error) => console.log('PAGEERROR', error.message))
await page.waitForSelector('.file-row')

await page.getByRole('button', { name: '打开终端面板' }).click()
await page.waitForSelector('.terminal-panel:not(.terminal-panel-hidden)')
await page.locator('.terminal-xterm').click()
await page.waitForTimeout(3000)
await page.keyboard.type('Write-Output tab-ONE')
await page.keyboard.press('Enter')
await page.waitForFunction(
  () => document.querySelector('.terminal-panel:not(.terminal-panel-hidden)')?.textContent?.includes('tab-ONE'),
  undefined,
  { timeout: 20000 }
)

await page.locator('.tab-new').click()
await page.waitForTimeout(1000)
assert.equal(await page.locator('.terminal-dock.open').count(), 0)
assert.equal(await page.locator('.terminal-panel:not(.terminal-panel-hidden)').count(), 0)

await page.locator('.tab', { hasText: '.trove-demo' }).first().click()
await page.waitForTimeout(1200)
assert.equal(await page.locator('.terminal-dock.open').count(), 1)
const firstText = await page.locator('.terminal-panel:not(.terminal-panel-hidden)').innerText()
assert.match(firstText, /tab-ONE/)
assert.equal(firstText.includes('tab-TWO'), false)

await page.locator('.tab').nth(1).click()
await page.waitForTimeout(600)
await page.getByRole('button', { name: '打开终端面板' }).click()
await page.waitForTimeout(1200)
await page.locator('.terminal-xterm').last().click()
await page.keyboard.type('Write-Output tab-TWO')
await page.keyboard.press('Enter')
await page.waitForFunction(
  () => document.querySelector('.terminal-panel:not(.terminal-panel-hidden)')?.textContent?.includes('tab-TWO'),
  undefined,
  { timeout: 15000 }
)

await page.locator('.tab', { hasText: '.trove-demo' }).first().click()
await page.waitForTimeout(1200)
const backText = await page.locator('.terminal-panel:not(.terminal-panel-hidden)').innerText()
assert.match(backText, /tab-ONE/)
assert.equal(backText.includes('tab-TWO'), false)

console.log('per-tab terminal test passed')
await app.close()
