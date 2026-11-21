import { _electron as electron } from 'playwright-core'
import { join } from 'node:path'

const root = process.cwd()
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  args: ['.', `--path=${join(root, '.trove-demo')}`, '--no-sandbox', `--user-data-dir=${join(root, '.trove-debug-data')}`],
  cwd: root,
  env
})
const page = await app.firstWindow()
page.on('pageerror', (error) => console.log('PAGEERROR', error.stack))
page.on('console', (message) => console.log('CONSOLE', message.type(), message.text()))
await page.waitForTimeout(5000)
console.log('TITLE', await page.title())
console.log('BODY', (await page.locator('body').innerText()).slice(0, 1000))
console.log('ROWS', await page.locator('.file-row').count())
await page.screenshot({ path: join(root, 'debug-app.png') })
await app.close()
