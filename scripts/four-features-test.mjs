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
await page.waitForFunction(() => document.querySelectorAll('.split-row').length > 0)
assert.ok((await page.locator('.split-row').count()) > 0)
await page.screenshot({ path: join(shots, 'split-pane.png') })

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
const input = page.locator('.terminal-input')
await input.fill('Write-Output hello-trove')
await input.press('Enter')
await page.waitForFunction(() =>
  Array.from(document.querySelectorAll('.terminal-line.output')).some((element) =>
    element.textContent?.includes('hello-trove')
  )
)
assert.match(await page.locator('.terminal-panel').innerText(), /hello-trove/)
await page.screenshot({ path: join(shots, 'terminal-panel.png') })

// Archive browsing
await page.locator('.file-row', { hasText: '示例压缩包.zip' }).dblclick()
await page.waitForSelector('.archive-panel')
await page.waitForFunction(
  () => !document.querySelector('.archive-panel')?.textContent?.includes('正在读取压缩包')
)
const archiveText = await page.locator('.archive-panel').innerText()
assert.match(archiveText, /2026_计划\.md/)
assert.match(archiveText, /阅读清单\.txt/)
await page.screenshot({ path: join(shots, 'archive-panel.png') })
await page.locator('.archive-head button[aria-label="关闭"]').click()

assert.deepEqual(errors, [])
console.log('four features test passed')
await app.close()
