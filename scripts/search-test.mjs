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
await page.waitForTimeout(1000)
assert.ok(await page.locator('.content .file-row', { hasText: '2026_计划.md' }).count())

await search.fill('type:folder')
await page.waitForTimeout(1000)
assert.ok(await page.locator('.content .file-row', { hasText: '01_项目资料' }).count())

await search.fill('2026计')
await page.waitForSelector('.content .row-path', { timeout: 15000 })
await page.waitForTimeout(300)
assert.ok(await page.locator('.content .file-row', { hasText: '2026_计划.md' }).count())
assert.match(await page.locator('.content .row-path').first().innerText(), /\.trove-demo/)

await page.keyboard.press('Control+Shift+F')
await page.waitForTimeout(200)
const focused = await page.evaluate(
  () => document.activeElement?.getAttribute('aria-label') === '递归搜索当前文件夹及子目录'
)
assert.equal(focused, true)

await page.getByRole('button', { name: '切换到全局搜索' }).click()
await page.waitForTimeout(300)
assert.equal(await page.locator('.search-scope').innerText(), '全局')
await page.getByRole('button', { name: '切换到当前目录搜索' }).click()
await page.waitForTimeout(300)
assert.equal(await page.locator('.search-scope').innerText(), '当前')

console.log('search test passed')
await app.close()
