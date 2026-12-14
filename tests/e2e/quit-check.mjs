import { _electron as electron } from 'playwright'

const app = await electron.launch({ args: ['.'], cwd: process.cwd() })
const win = await app.firstWindow()
await win.waitForSelector('.sidebar', { timeout: 30000 })
await win.locator('.nav-item', { hasText: 'Browser' }).click()
await win.waitForSelector('.tab', { timeout: 20000 })
await app.close()
console.log('QUITCHECK: app closed cleanly')
