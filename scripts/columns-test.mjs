import assert from 'node:assert/strict'
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { _electron as electron } from 'playwright-core'

const root = process.cwd()
const shots = join(root, 'shots')
await mkdir(shots, { recursive: true })
const dataDir = join(root, '.trove-columns-data')
await rm(dataDir, { recursive: true, force: true })

const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE

async function launch() {
  const app = await electron.launch({
    args: [
      '.',
      `--path=${join(root, '.trove-demo')}`,
      '--no-sandbox',
      `--user-data-dir=${dataDir}`
    ],
    cwd: root,
    env
  })
  const page = await app.firstWindow()
  await page.waitForSelector('.file-row')
  return { app, page }
}

const { app, page } = await launch()
const errors = []
page.on('pageerror', (error) => errors.push(error.message))

const widths = async () =>
  page.evaluate(() => {
    const header = (selector) =>
      document.querySelector(selector)?.getBoundingClientRect().width ?? 0
    const row = document.querySelector('.file-row')
    const rowCell = (selector) =>
      row?.querySelector(selector)?.getBoundingClientRect().width ?? 0
    return {
      headName: header('.column-name'),
      headDate: header('.column-date'),
      rowName: rowCell('.cell-name'),
      rowDate: rowCell('.cell-date')
    }
  })

const initial = await widths()
assert.ok(initial.headDate > 100)
assert.ok(Math.abs(initial.headName - initial.rowName) < 2)
assert.ok(Math.abs(initial.headDate - initial.rowDate) < 2)

const resizer = page.locator('.column-date .col-resizer')
const box = await resizer.boundingBox()
assert.ok(box)
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
await page.mouse.down()
await page.mouse.move(box.x + box.width / 2 + 44, box.y + box.height / 2, { steps: 6 })
await page.mouse.up()
await page.waitForTimeout(250)

const resized = await widths()
assert.ok(resized.headDate > initial.headDate + 30)
assert.ok(resized.headName < initial.headName - 20)
assert.ok(Math.abs(resized.headDate - resized.rowDate) < 2)
assert.ok(Math.abs(resized.headName - resized.rowName) < 2)
await page.screenshot({ path: join(shots, 'columns.png') })

await app.close()
await new Promise((resolve) => setTimeout(resolve, 500))

const second = await launch()
const persisted = await second.page.evaluate(() =>
  document.querySelector('.column-date')?.getBoundingClientRect().width ?? 0
)
assert.ok(Math.abs(persisted - resized.headDate) < 2)

await second.page.locator('.column-date .col-resizer').dblclick()
await second.page.waitForTimeout(250)
const reset = await second.page.evaluate(() =>
  document.querySelector('.column-date')?.getBoundingClientRect().width ?? 0
)
assert.ok(Math.abs(reset - 128) < 2)
assert.deepEqual(errors, [])
console.log('columns test passed')
await second.app.close()
