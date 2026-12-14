// Verifies a packaged Radar executable actually launches and its UI works.
// Usage: node tests/e2e/package-check.mjs [path-to-Radar.exe]
import { _electron as electron } from 'playwright'

const exe = process.argv[2] ?? 'D:/radar/dist/win-unpacked/Radar.exe'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const app = await electron.launch({ executablePath: exe, timeout: 90000 })
const win = await app.firstWindow()
await win.waitForSelector('.sidebar', { timeout: 30000 })
const title = await win.title()
const version = await win.evaluate(() => window.radar.app.version())
const settings = await win.evaluate(() => window.radar.settings.get())
const paths = await win.evaluate(() => window.radar.app.paths())
const navCount = await win.locator('.nav-item').count()
console.log(JSON.stringify({ exe, title, version, navCount, provider: settings.activeProvider, userData: paths.userData, historyRoot: paths.historyRoot }, null, 2))
if (navCount !== 8) throw new Error(`expected 8 nav items, got ${navCount}`)

// New 0.2.0 features in the packaged build:
await win.locator('.nav-item', { hasText: 'Dual / Overlay' }).first().click()
await win.locator('.thumb').first().waitFor({ timeout: 20000 })
const capture = await win.evaluate(() => window.radar.dual.capture())
if (!capture.imageDataUrl.startsWith('data:image') || !capture.sourceId.startsWith('screen'))
  throw new Error('packaged capture did not return a screen image')
console.log(`packaged capture OK: ${capture.width}x${capture.height} ${capture.sourceId}`)

await app.evaluate(({ BrowserWindow }) => {
  BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('mode=overlay'))?.setSize(800, 600)
})
await sleep(600)
const layout = await win.evaluate(() => ({
  overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
  sidebar: Math.round(document.querySelector('.sidebar')?.getBoundingClientRect().width ?? 0)
}))
if (layout.overflow) throw new Error('horizontal overflow at 800x600')
console.log(`packaged responsive OK: sidebar=${layout.sidebar}px at 800x600`)

await win.locator('.nav-item', { hasText: 'Interview' }).first().click()
await win.locator('.segmented button', { hasText: 'Audio' }).click()
await win.locator('.card', { hasText: 'Transcription providers' }).first().waitFor({ timeout: 10000 })
console.log('packaged interview audio tab OK')

await win.locator('.nav-item', { hasText: 'Settings' }).first().click()
const instrCard = win.locator('.card').filter({ has: win.locator('h3', { hasText: 'AI Instructions' }) }).first()
await instrCard.waitFor({ timeout: 10000 })
const modeButtons = await instrCard.locator('.segmented button').count()
if (modeButtons !== 3) throw new Error('AI Instructions profiles missing in packaged build')
console.log('packaged AI Instructions OK')

await app.close()
console.log('PACKAGED APP OK')
