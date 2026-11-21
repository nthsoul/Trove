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
    `--user-data-dir=${join(root, `.trove-search-terminal-${Date.now()}`)}`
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

await search.fill('')
await page.getByRole('button', { name: '打开终端面板' }).click()
await page.waitForSelector('.terminal-panel')
const panelBefore = await page.locator('.terminal-panel').boundingBox()
const terminalResizer = await page.locator('.terminal-resizer').boundingBox()
assert.ok(panelBefore && terminalResizer)
await page.mouse.move(terminalResizer.x + 300, terminalResizer.y + 2)
await page.mouse.down()
await page.mouse.move(terminalResizer.x + 300, terminalResizer.y - 80, { steps: 8 })
await page.mouse.up()
await page.waitForTimeout(200)
const panelAfter = await page.locator('.terminal-panel').boundingBox()
assert.ok(panelAfter && panelAfter.height > panelBefore.height + 50)
const input = page.locator('.terminal-input')
await input.fill('cd 0')
await page.waitForSelector('.terminal-suggest-row')
await input.press('Tab')
const completed = await input.inputValue()
assert.match(completed, /01_项目资料/)
await input.press('Enter')
await page.waitForFunction(() =>
  document.querySelector('.terminal-prompt')?.textContent?.includes('01_项目资料')
)

await input.fill('Write-Output hello')
await input.press('Enter')
await page.waitForFunction(() =>
  Array.from(document.querySelectorAll('.terminal-line.output')).some((element) =>
    element.textContent?.includes('hello')
  )
)
await page.screenshot({ path: join(shots, 'terminal-themed.png') })
await page.getByRole('button', { name: '复制终端输出' }).click()
const copied = await page.evaluate(() => window.trove.readClipboard())
assert.match(copied, /hello/)

await page.locator('.terminal-log').click({ button: 'right' })
await page.waitForSelector('.context-menu')
assert.match(await page.locator('.context-menu').innerText(), /复制/)
assert.match(await page.locator('.context-menu').innerText(), /粘贴/)
await page.getByRole('menuitem', { name: /^复制/ }).click()

await input.click({ button: 'right' })
await page.waitForSelector('.context-menu')
await page.getByRole('menuitem', { name: /^粘贴/ }).click()
await page.waitForTimeout(250)
assert.ok((await input.inputValue()).length > 0)
await input.fill('')

await page.evaluate(() => window.trove.copyText('Write-Output pasted'))
await page.getByRole('button', { name: '粘贴到终端' }).click()
await page.waitForTimeout(250)
assert.match(await input.inputValue(), /Write-Output pasted/)
await input.press('Enter')
await page.waitForFunction(() =>
  Array.from(document.querySelectorAll('.terminal-line.output')).some((element) =>
    element.textContent?.includes('pasted')
  )
)

console.log('search and terminal test passed')
await app.close()
