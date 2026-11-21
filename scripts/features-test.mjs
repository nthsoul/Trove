import assert from 'node:assert/strict'
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { _electron as electron } from 'playwright-core'

const root = process.cwd()
const demo = join(root, '.trove-demo')
const shots = join(root, 'shots')
await mkdir(shots, { recursive: true })
await rm(join(root, '.trove-features-data'), { recursive: true, force: true })

const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  args: [
    '.',
    `--path=${demo}`,
    '--no-sandbox',
    `--user-data-dir=${join(root, '.trove-features-data')}`
  ],
  cwd: root,
  env
})

const page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
await page.waitForSelector('.file-row')
const wait = (ms) => page.waitForTimeout(ms)

// Hidden files are off by default.
assert.equal(await page.locator('.file-row').count(), 7)
assert.match(await page.locator('.statusbar').innerText(), /已隐藏 2 项/)
assert.match(await page.locator('.explorer-footnote').innerText(), /7 \/ 9/)

// Ctrl+H reveals hidden files and system-marked items.
await page.keyboard.press('Control+h')
await page.waitForFunction(() => document.querySelectorAll('.file-row').length === 9)
assert.equal(await page.locator('.statusbar').innerText().then((text) => text.includes('已隐藏')), false)
await page.screenshot({ path: join(shots, 'hidden-files.png') })
await page.keyboard.press('Control+h')
await page.waitForFunction(() => document.querySelectorAll('.file-row').length === 7)

// Full native Explorer menu entry is present for a single item.
await page.locator('.file-row', { hasText: '03_照片' }).click({ button: 'right' })
await page.waitForSelector('.context-menu')
assert.match(await page.locator('.context-menu').innerText(), /更多/)
await page.keyboard.press('Escape')

// Folder quick-open menu.
const photoRow = page.locator('.file-row', { hasText: '03_照片' }).first()
await photoRow.locator('.row-open').click({ button: 'right' })
await page.waitForSelector('.context-menu')
const openText = await page.locator('.context-menu').innerText()
assert.match(openText, /用 VS Code 打开/)
assert.match(openText, /PowerShell/)
assert.match(openText, /资源管理器/)
await page.waitForTimeout(300)
await page.screenshot({ path: join(shots, 'open-with.png') })
await page.keyboard.press('Escape')

// Drag a folder onto the pinned section.
const pinSection = page.locator('.pin-section')
assert.match(await pinSection.innerText(), /拖动文件夹到这里固定/)
await photoRow.dragTo(pinSection)
await page.waitForFunction(() => document.querySelectorAll('.side-pin-wrap').length === 1)
assert.match(await page.locator('.side-pin-wrap').innerText(), /03_照片/)
await page.waitForTimeout(300)
await page.screenshot({ path: join(shots, 'drag-pin.png') })

// Pin a second folder, then drag it above the first one.
const archiveRow = page.locator('.file-row', { hasText: '归档' }).first()
await archiveRow.dragTo(pinSection)
await page.waitForFunction(() => document.querySelectorAll('.side-pin-wrap').length === 2)
let pinnedLabels = await page.locator('.side-pin-wrap .side-label').allInnerTexts()
assert.deepEqual(pinnedLabels, ['03_照片', '归档'])
const pinned = page.locator('.side-pin-wrap')
await pinned.nth(1).dragTo(pinned.nth(0), { targetPosition: { x: 40, y: 2 } })
await page.waitForFunction(
  () =>
    Array.from(document.querySelectorAll('.side-pin-wrap .side-label')).map(
      (element) => element.textContent
    )[0] === '归档'
)
pinnedLabels = await page.locator('.side-pin-wrap .side-label').allInnerTexts()
assert.deepEqual(pinnedLabels, ['归档', '03_照片'])
await page.waitForTimeout(300)
await page.screenshot({ path: join(shots, 'pinned-reorder.png') })

// Pin a file as well; both files and folders can be dragged to the sidebar.
const fileRow = page.locator('.file-row', { hasText: '2026_计划.md' }).first()
await fileRow.dragTo(pinSection)
await page.waitForFunction(() => document.querySelectorAll('.side-pin-wrap').length === 3)
pinnedLabels = await page.locator('.side-pin-wrap .side-label').allInnerTexts()
assert.deepEqual(pinnedLabels, ['归档', '03_照片', '2026_计划.md'])
assert.match(await page.locator('.side-pin-wrap').nth(2).innerText(), /文件/)
await page.waitForTimeout(300)
await page.screenshot({ path: join(shots, 'pinned-file.png') })

// Dragging the same folder again does not duplicate it.
await photoRow.dragTo(pinSection)
await wait(500)
assert.equal(await page.locator('.side-pin-wrap').count(), 3)
assert.deepEqual(errors, [])
console.log('features test passed')
await app.close()
