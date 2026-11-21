import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright-core'

const browser = await chromium.connectOverCDP('http://127.0.0.1:9333')
const contexts = browser.contexts()
const page = contexts[0]?.pages()[0]
assert.ok(page, 'no packaged renderer page found')

await page.waitForSelector('.file-row')
const wait = (ms) => page.waitForTimeout(ms)

assert.equal(await page.locator('.file-row').count(), 7)
assert.match(await page.locator('.statusbar').innerText(), /已隐藏 2 项/)

await page.keyboard.press('Control+h')
await page.waitForFunction(() => document.querySelectorAll('.file-row').length === 9)
assert.equal(await page.locator('.statusbar').innerText().then((text) => text.includes('已隐藏')), false)
await page.keyboard.press('Control+h')
await page.waitForFunction(() => document.querySelectorAll('.file-row').length === 7)

await page.locator('.file-row', { hasText: '03_照片' }).click({ button: 'right' })
await page.waitForSelector('.context-menu')
await page.getByRole('menuitem', { name: '显示完整资源管理器右键菜单' }).click()
await wait(1200)

const tasks = execFileSync('tasklist', ['/FI', 'IMAGENAME eq ShellContextMenu.exe'], {
  encoding: 'utf8'
})
assert.match(tasks, /ShellContextMenu\.exe/)
console.log('packaged features test passed (native menu process is running)')

execFileSync('taskkill', ['/IM', 'ShellContextMenu.exe', '/F'], { stdio: 'ignore' })
await browser.close()
