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
    `--user-data-dir=${join(root, `.trove-ops-${Date.now()}`)}`
  ],
  cwd: root,
  env
})
const page = await app.firstWindow()
page.on('pageerror', (error) => console.log('PAGEERROR', error.message))
await page.waitForSelector('.file-row')

const source = page.locator('.file-row', { hasText: '2026_计划.md' }).first()
await source.click()
await page.keyboard.press('Control+c')
await page.locator('.file-row', { hasText: '01_项目资料' }).first().dblclick()
await page.waitForFunction(() =>
  document.querySelector('.crumbs')?.textContent?.includes('01_项目资料')
)
await page.keyboard.press('Control+v')
await page.waitForFunction(
  () => Array.from(document.querySelectorAll('.file-row')).some((row) => row.textContent?.includes('2026_计划.md')),
  undefined,
  { timeout: 15000 }
)
assert.ok(await page.locator('.file-row', { hasText: '2026_计划.md' }).count())

await page.keyboard.press('Control+z')
await page.waitForFunction(
  () => !Array.from(document.querySelectorAll('.file-row')).some((row) => row.textContent?.includes('2026_计划.md')),
  undefined,
  { timeout: 15000 }
)

// Re-copy, then paste twice to exercise conflict handling.
await page.keyboard.press('Control+v')
await page.waitForFunction(
  () => Array.from(document.querySelectorAll('.file-row')).some((row) => row.textContent?.includes('2026_计划.md')),
  undefined,
  { timeout: 15000 }
)
await page.keyboard.press('Control+v')
await page.waitForSelector('.modal-layer')
assert.match(await page.locator('.modal-layer').innerText(), /同名项目/)
await page.getByRole('button', { name: '保留两者' }).click()
await page.waitForFunction(
  () => Array.from(document.querySelectorAll('.file-row')).some((row) => row.textContent?.includes('2026_计划 (2).md')),
  undefined,
  { timeout: 15000 }
)

// New file from the blank-area context menu.
const newFileName = `test-new-file-${Date.now()}.txt`
await page.locator('.rows-scroll').click({ button: 'right', position: { x: 30, y: 300 } })
await page.waitForSelector('.context-menu')
await page.getByRole('menuitem', { name: '新建文件', exact: true }).click()
await page.waitForSelector('.modal-layer')
const input = page.locator('.modal-layer input').first()
await input.fill(newFileName)
await page.getByRole('button', { name: '创建' }).click()
await page.waitForFunction(
  (name) => Array.from(document.querySelectorAll('.file-row')).some((row) => row.textContent?.includes(name)),
  newFileName,
  { timeout: 10000 }
)

// Recursive search panel.
await page.getByRole('button', { name: '打开递归全局搜索' }).click()
await page.waitForSelector('.search-panel')
await page.locator('.search-query input').fill(newFileName.replace(/\.txt$/, ''))
await page.keyboard.press('Enter')
await page.waitForFunction(
  () => document.querySelectorAll('.search-result').length > 0,
  undefined,
  { timeout: 15000 }
)
assert.match(await page.locator('.search-panel').innerText(), new RegExp(newFileName.replace(/\./g, '\\.')))

console.log('file operations test passed')
await app.close()
