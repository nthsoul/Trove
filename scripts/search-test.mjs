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
    `--user-data-dir=${join(root, `.trove-search-${Date.now()}`)}`
  ],
  cwd: root,
  env
})
const page = await app.firstWindow()
await page.waitForSelector('.file-row')

const search = page.locator('.search-box input').first()
await search.fill('ext:md')
await page.waitForTimeout(250)
assert.equal(await page.locator('.content .file-row').count(), 1)
assert.match(await page.locator('.content .file-row').innerText(), /2026_计划\.md/)

await search.fill('type:folder')
await page.waitForTimeout(250)
assert.equal(await page.locator('.content .file-row').count(), 5)

await search.fill('2026计')
await page.waitForTimeout(250)
assert.equal(await page.locator('.content .file-row').count(), 1)
assert.match(await page.locator('.content .file-row').innerText(), /2026_计划\.md/)

await page.keyboard.press('Control+Shift+F')
await page.waitForSelector('.search-panel')
await page.locator('.search-query input').fill('2026计')
await page.keyboard.press('Enter')
await page.waitForFunction(
  () => document.querySelectorAll('.search-result').length > 0,
  undefined,
  { timeout: 15000 }
)
assert.match(await page.locator('.search-panel').innerText(), /2026_计划\.md/)

console.log('search test passed')
await app.close()
