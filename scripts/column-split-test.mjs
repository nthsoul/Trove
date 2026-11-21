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
    `--user-data-dir=${join(root, `.trove-column-split-${Date.now()}`)}`
  ],
  cwd: root,
  env
})
const page = await app.firstWindow()
await page.waitForSelector('.file-row')

async function dragResizer(scope, index, delta) {
  const resizer = page.locator(`${scope} .list-head .col-resizer`).nth(index)
  const box = await resizer.boundingBox()
  assert.ok(box, 'resizer not found')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + delta, box.y + box.height / 2, { steps: 10 })
  await page.mouse.up()
  await page.waitForTimeout(200)
}

const beforeMain = await page.locator('.content .column-name').boundingBox()
assert.ok(beforeMain)
await dragResizer('.content', 0, 180)
const afterMain = await page.locator('.content .column-name').boundingBox()
assert.ok(afterMain && afterMain.width > beforeMain.width + 100)

await page.getByRole('button', { name: '打开双栏分屏' }).click()
await page.waitForSelector('.split-pane')
await page.waitForFunction(() => document.querySelectorAll('.split-pane .file-row').length > 0)

const beforeSecond = await page.locator('.split-pane .column-date').boundingBox()
assert.ok(beforeSecond)
await dragResizer('.split-pane', 1, 160)
const afterSecond = await page.locator('.split-pane .column-date').boundingBox()
assert.ok(afterSecond && afterSecond.width > beforeSecond.width + 80)

const beforeName = await page.locator('.split-pane .column-name').boundingBox()
assert.ok(beforeName)
await dragResizer('.split-pane', 0, 110)
const afterName = await page.locator('.split-pane .column-name').boundingBox()
assert.ok(afterName && afterName.width > beforeName.width + 60)

console.log('column resize test passed')
await app.close()
