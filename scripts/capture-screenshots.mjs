// Captures real Radar UI screenshots for the README (safe demo state only).
// Usage: node scripts/capture-screenshots.mjs   (app must be built)
import { _electron as electron } from 'playwright'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

const OUT = join(process.cwd(), 'docs', 'assets', 'screenshots')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

await mkdir(OUT, { recursive: true })
const app = await electron.launch({ args: ['.'], cwd: process.cwd() })
const win = await app.firstWindow()
await win.waitForSelector('.sidebar', { timeout: 30000 })
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 900))
await sleep(800)

// 1. Chat, empty conversation
await win.locator('.nav-item', { hasText: 'AI Chat' }).first().click()
await sleep(300)
const newChat = win.locator('button', { hasText: 'New chat' })
if ((await newChat.count()) > 0) await newChat.click()
await sleep(600)
await win.screenshot({ path: join(OUT, '01-chat.png') })

// 2. Interview Audio tab
await win.locator('.nav-item', { hasText: 'Interview' }).first().click()
await win.locator('.segmented button', { hasText: 'Audio' }).click()
await sleep(1500)
await win.screenshot({ path: join(OUT, '02-interview-audio.png') })

// 3. AI Instructions card
await win.locator('.nav-item', { hasText: 'Settings' }).first().click()
await sleep(500)
const card = win
  .locator('.card')
  .filter({ has: win.locator('h3', { hasText: 'AI Instructions' }) })
  .first()
await card.scrollIntoViewIfNeeded()
await sleep(400)
await card.screenshot({ path: join(OUT, '03-ai-instructions.png') })

await app.close()
console.log('screenshots written to', OUT)
