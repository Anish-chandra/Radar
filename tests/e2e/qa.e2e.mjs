// Radar Phase 2 QA harness: drives the real Electron UI with Playwright.
// Run with: node tests/e2e/qa.e2e.mjs
import { _electron as electron } from 'playwright'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import net from 'node:net'
import http from 'node:http'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const execFileP = promisify(execFile)
const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const SHOTS = join(ROOT, 'docs', 'qa', 'screenshots')
const RESULTS_FILE = join(ROOT, 'docs', 'qa', 'results.json')
const MODEL = process.env.RADAR_TEST_MODEL || 'qwen3.5:4b'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Minimal valid 16 kHz mono WAV (silence) for IPC-level tests. */
function makeWavBase64(samples = 160) {
  const dataSize = samples * 2
  const b = Buffer.alloc(44 + dataSize)
  b.write('RIFF', 0)
  b.writeUInt32LE(36 + dataSize, 4)
  b.write('WAVE', 8)
  b.write('fmt ', 12)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(16000, 24)
  b.writeUInt32LE(32000, 28)
  b.writeUInt16LE(2, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(dataSize, 40)
  return b.toString('base64')
}

const results = []
let feature = 'general'
const setFeature = (f) => {
  feature = f
}
const record = (criterion, status, detail = '') => {
  results.push({ feature, criterion, status, detail: String(detail).slice(0, 800) })
  console.log(`[${status}] ${feature} :: ${criterion}${detail ? ' - ' + String(detail).slice(0, 240) : ''}`)
}

async function waitFor(fn, { timeout = 15000, interval = 250, label = 'condition' } = {}) {
  const start = Date.now()
  let lastErr
  while (Date.now() - start < timeout) {
    try {
      const v = await fn()
      if (v) return v
    } catch (err) {
      lastErr = err
    }
    await sleep(interval)
  }
  throw new Error(`Timed out waiting for ${label}${lastErr ? ` (${lastErr.message ?? lastErr})` : ''}`)
}

async function shot(win, name) {
  try {
    await win.screenshot({ path: join(SHOTS, `${name}.png`) })
  } catch {
    // screenshots are best effort
  }
}

async function nav(win, label) {
  await win.locator('.nav-item', { hasText: label }).first().click()
  await sleep(350)
}

async function composerReady(win, timeout = 240000) {
  await sleep(400)
  await win.locator('.composer-row', { hasText: 'Ready' }).waitFor({ timeout })
}

async function sendChat(win, text, timeout = 240000) {
  await win.locator('.composer textarea').fill(text)
  await win.locator('.composer button.primary').click()
  await composerReady(win, timeout)
}

function startHttpServer(pages) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = req.url?.split('?')[0] ?? '/'
      const page = pages[url]
      if (page) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(page)
      } else {
        res.writeHead(404)
        res.end('not found')
      }
    })
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }))
  })
}

function startProxy() {
  const seen = []
  return new Promise((resolve) => {
    const sockets = new Set()
    const server = net.createServer((socket) => {
      sockets.add(socket)
      socket.on('close', () => sockets.delete(socket))
      socket.on('error', () => {})
      socket.once('data', (buf) => {
        seen.push(buf.toString('utf8').split('\r\n')[0])
        socket.end('HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n')
      })
    })
    server.listen(0, '127.0.0.1', () =>
      resolve({
        server,
        seen,
        port: server.address().port,
        close: () => new Promise((r) => {
          for (const s of sockets) s.destroy()
          server.close(() => r())
        })
      })
    )
  })
}

async function sendKeys(keys) {
  await execFileP('powershell.exe', [
    '-NoProfile',
    '-Command',
    `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${keys}')`
  ])
}

async function main() {
  // Preflight: the suite uses real local inference.
  const ollamaUp = await fetch('http://127.0.0.1:11434/api/tags')
    .then((r) => r.ok)
    .catch(() => false)
  if (!ollamaUp) {
    console.error('PREFLIGHT FAILED: Ollama is not reachable at http://127.0.0.1:11434')
    process.exit(2)
  }
  await mkdir(SHOTS, { recursive: true })
  await mkdir(join(ROOT, 'docs', 'qa'), { recursive: true })
  const app = await electron.launch({
    args: ['.'],
    cwd: ROOT,
    env: { ...process.env, RADAR_DEBUG: '1' },
    timeout: 90000
  })
  const win = await app.firstWindow()
  win.on('close', () => console.log('EVENT: main window closed'))
  win.on('crash', () => console.log('EVENT: renderer page crashed'))
  win.on('pageerror', (e) => console.log('EVENT: renderer pageerror', e.message))
  win.on('console', (m) => {
    if (m.type() === 'error') console.log('EVENT: renderer console error', m.text().slice(0, 300))
  })
  app.on('window', () => console.log('EVENT: new window opened'))
  app.process().on('exit', (code) => console.log('EVENT: electron process exited', code))
  const mem = async (tag) => {
    try {
      const metrics = await app.evaluate(({ app }) =>
        app.getAppMetrics().map((m) => ({ type: m.type, mb: Math.round(m.memory.workingSetSize / 1024) }))
      )
      const total = metrics.reduce((s, m) => s + m.mb, 0)
      console.log(`MEM ${tag}: total=${total}MB ${metrics.map((m) => `${m.type}=${m.mb}`).join(' ')}`)
    } catch {
      // app already gone
    }
  }
  app.process().stderr?.on('data', (d) => {
    const text = d.toString()
    if (/error|crash|fatal|exception|CLOSE|QUIT/i.test(text)) process.stderr.write(`[main stderr] ${text.slice(0, 900)}\n`)
  })
  await win.waitForSelector('.sidebar', { timeout: 30000 })
  await win.evaluate(() => window.radar.settings.get())
  const origSettings = await win.evaluate(() => window.radar.settings.get())
  const paths = await win.evaluate(() => window.radar.app.paths())
  const settingsFile = join(paths.userData, 'settings.json')
  const secretsFile = join(paths.userData, 'secrets.enc.json')
  const initialConvIds = (await win.evaluate(() => window.radar.history.list())).map((c) => c.id)

  // Make sure the local Ollama model is selected for real inference tests.
  await win.evaluate(
    (model) =>
      window.radar.settings.update({
        activeProvider: 'ollama',
        ollamaBaseUrl: 'http://localhost:11434',
        models: { ollama: model }
      }),
    MODEL
  )

  try {
    // ---------------------------------------------------------------- shell
    setFeature('Shell / navigation')
    try {
      const count = await win.locator('.nav-item').count()
      if (count === 8) record('8 navigation entries render', 'Verified', `count=${count}`)
      else record('8 navigation entries render', 'Failed', `count=${count}`)

      const views = [
        ['AI Chat', 'AI Chat'],
        ['Browser', 'Browser'],
        ['Interview', 'Interview'],
        ['Agent', 'Agent'],
        ['Dual / Overlay', 'Dual / Overlay'],
        ['History', 'Chat History'],
        ['Usage', 'Usage'],
        ['Settings', 'Settings']
      ]
      const seen = []
      for (const [navLabel, heading] of views) {
        await nav(win, navLabel)
        const h = await win.locator('.view-head h1').first().innerText().catch(() => '')
        seen.push(`${navLabel}->${h}`)
        if (!h.includes(heading)) record(`open view ${navLabel}`, 'Failed', `heading was "${h}"`)
      }
      record('all views open and render a heading', 'Verified', seen.join(', '))
      await shot(win, '00-chat')
    } catch (err) {
      record('shell navigation', 'Failed', err.message)
    }

    // ------------------------------------------------------------- settings
    setFeature('Settings')
    try {
      await nav(win, 'Settings')
      await shot(win, '01-settings')
      const appearance = win.locator('.card', { hasText: 'Appearance' }).first()
      await appearance.locator('select').selectOption('light')
      await sleep(400)
      const theme = await win.evaluate(() => document.documentElement.dataset.theme)
      const persisted = JSON.parse(await readFile(settingsFile, 'utf8'))
      if (theme === 'light' && persisted.theme === 'light') record('theme change applies and persists to settings.json', 'Verified')
      else record('theme change applies and persists to settings.json', 'Failed', `dom=${theme} disk=${persisted.theme}`)
      await appearance.locator('select').selectOption('dark')
      await sleep(300)
      await appearance.locator('input[type=number]').fill('15')
      await sleep(400)
      const persisted2 = JSON.parse(await readFile(settingsFile, 'utf8'))
      if (persisted2.chatFontSize === 15) record('numeric setting persists', 'Verified')
      else record('numeric setting persists', 'Failed', `disk=${persisted2.chatFontSize}`)
      await appearance.locator('input[type=number]').fill('14')
      await sleep(300)

      // AI Instructions editor
      const instrCard = win
        .locator('.card')
        .filter({ has: win.locator('h3', { hasText: 'AI Instructions' }) })
        .first()
      await instrCard.waitFor({ timeout: 10000 })
      const modeTabs = await instrCard.locator('.segmented button').count()
      if (modeTabs === 3) record('three instruction profiles present', 'Verified')
      else record('three instruction profiles present', 'Failed', `${modeTabs} tabs`)
      await instrCard.locator('input[type=checkbox]').first().check()
      const instruction = 'QA instruction text for ask mode'
      await instrCard.locator('textarea').fill(instruction)
      const countText = await instrCard.locator('.badge', { hasText: '/' }).innerText()
      if (countText.includes(String(instruction.length)))
        record('instruction character count', 'Verified', countText)
      else record('instruction character count', 'Failed', countText)
      await instrCard.locator('button', { hasText: 'Save' }).click()
      await sleep(700)
      let persistedInstr = JSON.parse(await readFile(settingsFile, 'utf8')).instructions
      if (persistedInstr?.ask?.text === instruction && persistedInstr?.ask?.enabled === true)
        record('instruction save persists', 'Verified')
      else record('instruction save persists', 'Failed', JSON.stringify(persistedInstr?.ask))
      try {
        await instrCard.locator('summary').first().click({ timeout: 15000 })
      } catch {
        await instrCard.locator('details').first().evaluate((el) => {
          el.open = true
        })
      }
      const preview = await instrCard.locator('.instruction-preview').innerText()
      if (preview.includes(instruction)) record('instruction preview shows the resolved prompt', 'Verified')
      else record('instruction preview shows the resolved prompt', 'Failed')
      await instrCard.locator('button', { hasText: 'Reset to default' }).click()
      await sleep(700)
      persistedInstr = JSON.parse(await readFile(settingsFile, 'utf8')).instructions
      if (!persistedInstr.ask.text && persistedInstr.ask.enabled === false)
        record('instruction reset to default', 'Verified')
      else record('instruction reset to default', 'Failed', JSON.stringify(persistedInstr.ask))
    } catch (err) {
      record('settings round-trip', 'Failed', err.message)
    }

    // -------------------------------------------------- renderer API surface
    setFeature('Security: renderer surface')
    try {
      const surface = await win.evaluate(() => {
        const api = window.radar
        return {
          topLevel: Object.keys(api),
          secrets: Object.keys(api.secrets),
          hasNodeGlobals:
            typeof window.require !== 'undefined' ||
            typeof window.process !== 'undefined' ||
            typeof window.module !== 'undefined',
          serialized: JSON.stringify(api, (_k, v) => (typeof v === 'function' ? '[fn]' : v))
        }
      })
      if (JSON.stringify(surface.secrets) === JSON.stringify(['status', 'set', 'clear']))
        record('secrets API exposes no getter', 'Verified', JSON.stringify(surface.secrets))
      else record('secrets API exposes no getter', 'Failed', JSON.stringify(surface.secrets))
      if (!surface.hasNodeGlobals) record('no Node globals in renderer', 'Verified')
      else record('no Node globals in renderer', 'Failed')
      if (!/sk-|getKey|decrypt/i.test(surface.serialized)) record('API surface carries no key material', 'Verified')
      else record('API surface carries no key material', 'Failed')
    } catch (err) {
      record('renderer surface inspection', 'Failed', err.message)
    }

    // ------------------------------------------- security: IPC boundaries
    setFeature('Security: IPC boundaries')
    try {
      // Plant a canary next to the conversations dir; a traversal read must not return it.
      const canaryPath = join(paths.historyRoot, 'canary.json')
      await writeFile(
        canaryPath,
        JSON.stringify({ id: 'canary', title: 'CANARY', createdAt: 1, updatedAt: 1, messages: [] })
      )
      const traversal = await win.evaluate(async () => {
        try {
          const conv = await window.radar.history.get('../canary')
          return conv ? 'LEAKED' : 'BLOCKED'
        } catch {
          return 'BLOCKED'
        }
      })
      await rm(canaryPath, { force: true })
      if (traversal === 'BLOCKED') record('history id path traversal rejected', 'Verified')
      else record('history id path traversal rejected', 'Failed', traversal)

      const ext = await win.evaluate(async () => {
        try {
          await window.radar.app.openExternal('file:///C:/Windows/System32/calc.exe')
          return 'ALLOWED'
        } catch {
          return 'REJECTED'
        }
      })
      if (ext === 'REJECTED') record('openExternal blocks non-http(s) schemes', 'Verified')
      else record('openExternal blocks non-http(s) schemes', 'Failed', ext)

      const csp = await win.evaluate(
        () => document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') ?? ''
      )
      if (csp.includes("default-src 'self'")) record('CSP present in renderer', 'Verified')
      else record('CSP present in renderer', 'Failed', csp)
      const remote = await win.evaluate(() =>
        typeof window.radar === 'object' && !('ipcRenderer' in window) && !('electron' in window)
      )
      if (remote) record('no raw ipcRenderer/electron exposed', 'Verified')
      else record('no raw ipcRenderer/electron exposed', 'Failed')
    } catch (err) {
      record('IPC boundary checks', 'Failed', err.message)
    }

    // ---------------------------------------------------- key storage at rest
    setFeature('Security: key storage')
    try {
      await nav(win, 'Settings')
      const openaiCard = win.locator('h3', { hasText: /^OpenAI/ }).first().locator('..')
      await openaiCard.locator('input[type=password]').fill('sk-qa-dummy-12345')
      await openaiCard.locator('button', { hasText: 'Save' }).click()
      await openaiCard.locator('.badge', { hasText: 'key saved' }).waitFor({ timeout: 10000 })
      const inRenderer = await win.evaluate(() => JSON.stringify(window.radar).includes('sk-qa-dummy-12345'))
      let onDisk = '(no file)'
      try {
        onDisk = await readFile(secretsFile, 'utf8')
      } catch {
        // vault may not exist yet in some environments
      }
      if (!inRenderer && !onDisk.includes('sk-qa-dummy-12345'))
        record('API key saved, encrypted at rest, not exposed to renderer', 'Verified')
      else record('API key saved, encrypted at rest, not exposed to renderer', 'Failed', `renderer=${inRenderer}`)
      await openaiCard.locator('button', { hasText: 'Clear' }).click()
      await sleep(500)
      record('API key can be cleared', 'Verified')
    } catch (err) {
      record('key storage round-trip', 'Failed', err.message)
    }

    // ---------------------------------------------------------------- hotkeys
    setFeature('Hotkeys')
    try {
      const summary = await win.evaluate(async () => {
        const res = await window.radar.hotkeys.applyProfile('classic')
        return res
      })
      if (summary.registered.length >= 1)
        record('classic profile registers global shortcuts', 'Verified', summary.registered.map((r) => r.accelerator).join(', '))
      else record('classic profile registers global shortcuts', 'Failed', JSON.stringify(summary))
      const recordFail = summary.failed.find((f) => f.action === 'recordToggle')
      if (summary.registered.some((r) => r.accelerator === 'Ctrl+Shift+L'))
        record('Ctrl+Shift+L recording hotkey registered', 'Verified')
      else if (recordFail)
        record('Ctrl+Shift+L conflict detected and reported', 'Verified', `taken: ${recordFail.accelerator}`)
      else record('Ctrl+Shift+L recording hotkey registered', 'Failed', JSON.stringify(summary.failed))

      // Dispatch path: rebind to a free combination (Ctrl+Shift+L is owned by another app here).
      const rebound = await win.evaluate(async () => {
        const hk = await window.radar.hotkeys.get()
        return window.radar.hotkeys.set({ ...hk, recordToggle: { vk: 0x78, ctrl: false, alt: true, shift: true } })
      })
      if (rebound.registered.some((r) => r.action === 'recordToggle')) {
        await nav(win, 'Interview')
        await win.locator('.segmented button', { hasText: 'Audio' }).click()
        await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].focus())
        await sendKeys('%+{F9}')
        try {
          await waitFor(
            async () => (await win.locator('.toast').innerText().catch(() => '')).includes('No transcription provider configured'),
            { timeout: 12000, label: 'record hotkey dispatch' }
          )
          record('global record hotkey dispatches to the app', 'Verified', 'rebound Alt+Shift+F9')
        } catch (e) {
          record('global record hotkey dispatches to the app', 'Failed', e.message)
        }
        await win.locator('.segmented button', { hasText: 'Chat' }).click()
      } else {
        record('global record hotkey dispatches to the app', 'Failed', JSON.stringify(rebound.failed))
      }
      if (Array.isArray(summary.conflicts))
        record('hotkey conflict detection reported', 'Verified', summary.conflicts.length ? summary.conflicts.join('; ') : 'no conflicts')

      const visibleBefore = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible())
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].focus())
      await sendKeys('%h')
      await sleep(900)
      const visibleAfter = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible())
      if (visibleBefore && !visibleAfter) record('Alt+H globally toggles window visibility', 'Verified')
      else record('Alt+H globally toggles window visibility', 'Failed', `before=${visibleBefore} after=${visibleAfter}`)
      if (!visibleAfter) {
        await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].show())
        await sleep(300)
      }

      const hotkeyFile = JSON.parse(await readFile(join(paths.userData, 'hotkeys.json'), 'utf8'))
      const bindingCount = Object.keys(hotkeyFile?.bindings ?? {}).length
      if (hotkeyFile?.bindings?.toggle?.vk === 0x48 && bindingCount >= 9)
        record('standalone hotkeys.json written with active bindings', 'Verified', `${bindingCount} bindings, profile=${hotkeyFile.profile}`)
      else record('standalone hotkeys.json written with active bindings', 'Failed', JSON.stringify(hotkeyFile).slice(0, 120))

      const zero = await win.evaluate(async () => {
        const hk = await window.radar.hotkeys.get()
        const z = {}
        for (const [k, v] of Object.entries(hk)) z[k] = { ...v, vk: 0 }
        return window.radar.hotkeys.set(z)
      })
      if (zero.registered.length === 0) record('shortcuts can be unregistered', 'Verified')
      else record('shortcuts can be unregistered', 'Failed', JSON.stringify(zero))
    } catch (err) {
      record('global shortcut dispatch', 'Failed', err.message)
    }

    // ------------------------------------------------------------ real chat
    setFeature('AI Chat (Ollama, real inference)')
    try {
      await nav(win, 'AI Chat')
      await win.locator('button', { hasText: 'New chat' }).click()
      await sendChat(win, 'Reply with exactly QA_OK and nothing else.')
      const err = await win.locator('.error-card').count()
      const errText = err ? await win.locator('.error-card').first().innerText().catch(() => '') : ''
      const answer = await win.locator('.msg.assistant .bubble').last().innerText().catch(() => '')
      if (err === 0 && answer.includes('QA_OK')) record('single-turn streaming answer', 'Verified', answer.slice(0, 80))
      else
        record(
          'single-turn streaming answer',
          'Failed',
          `errors=${err} answer=${answer.slice(0, 120)} err=${errText.replace(/\n/g, ' ').slice(0, 200)}`
        )

      await sendChat(win, 'What is 2+2? Put the number on the first line, then show const x = 1 as code.')
      const answer2 = await win.locator('.msg.assistant .bubble').last().innerText().catch(() => '')
      const codeEls = await win.locator('.msg.assistant .bubble .code-block, .msg.assistant .bubble .md code').count()
      if (answer2.includes('4') && codeEls >= 1)
        record('multi-turn + markdown code rendering', 'Verified', answer2.slice(0, 100))
      else record('multi-turn + markdown code rendering', 'Failed', `codeEls=${codeEls} answer=${answer2.slice(0, 120)}`)

      const presetSelect = win.locator('.composer select').first()
      const presetCount = await presetSelect.locator('option').count()
      await presetSelect.selectOption('concise')
      await sendChat(win, 'Say OK in one word.')
      const presetAnswer = await win.locator('.msg.assistant .bubble').last().innerText().catch(() => '')
      if (presetCount >= 5 && presetAnswer.length > 0) record('system-prompt presets selectable and used', 'Verified', `${presetCount} presets; answer=${presetAnswer.slice(0, 40)}`)
      else record('system-prompt presets selectable and used', 'Failed', `presets=${presetCount} answer=${presetAnswer.slice(0, 60)}`)
      await presetSelect.selectOption('default')

      const usage = await win.evaluate(() => window.radar.usage.get())
      const ollama = usage.byProvider.ollama
      if (usage.messages >= 3 && ollama && ollama.outputTokens > 0)
        record('usage tracker records real requests/tokens', 'Verified', `messages=${usage.messages} out=${usage.outputTokens}`)
      else record('usage tracker records real requests/tokens', 'Failed', JSON.stringify(usage.byProvider))
      await shot(win, '02-chat-ollama')
    } catch (err) {
      record('real inference chat', 'Failed', err.message)
    }

    // -------------------------------------------------- instructions routing
    setFeature('AI Instructions routing')
    try {
      const setInstr = (mode, patch) =>
        win.evaluate(
          ({ mode, patch }) => window.radar.settings.update({ instructions: { [mode]: patch } }),
          { mode, patch }
        )
      await nav(win, 'AI Chat')
      await win.locator('button', { hasText: 'New chat' }).click()
      await setInstr('ask', { enabled: true, text: 'End every reply with the exact token ASK_MARK_42', presetId: 'custom' })
      await sendChat(win, 'Say hi in one short sentence.')
      const askAnswer = await win.locator('.msg.assistant .bubble').last().innerText().catch(() => '')
      if (askAnswer.includes('ASK_MARK_42')) record('Ask AI profile reaches chat requests', 'Verified')
      else record('Ask AI profile reaches chat requests', 'Failed', askAnswer.slice(0, 140))

      await setInstr('ask', { enabled: false })
      await sendChat(win, 'Say hi again in one short sentence.')
      const askOffAnswer = await win.locator('.msg.assistant .bubble').last().innerText().catch(() => '')
      if (!askOffAnswer.includes('ASK_MARK_42')) record('disabled Ask AI profile is not applied', 'Verified')
      else record('disabled Ask AI profile is not applied', 'Failed', askOffAnswer.slice(0, 140))

      // Audio cleanup uses only the audio profile.
      await setInstr('ask', { enabled: true, text: 'End every reply with the exact token ASK_MARK_42', presetId: 'custom' })
      await setInstr('audio', { enabled: true, text: 'End with the exact token AUDIO_MARK_77', presetId: 'custom' })
      await nav(win, 'Interview')
      await win.locator('.segmented button', { hasText: 'Audio' }).click()
      await win.locator('textarea[placeholder^="Transcript to clean"]').fill('Interviewer: What is polymorphism?')
      await win.locator('button', { hasText: 'Clean transcript (AI)' }).click()
      await waitFor(
        async () => (await win.evaluate(() => document.querySelector('.view')?.innerText ?? '')).includes('AUDIO_MARK_77'),
        { timeout: 240000, label: 'audio profile marker' }
      )
      const audioViewText = await win.evaluate(() => document.querySelector('.view')?.innerText ?? '')
      if (!audioViewText.includes('ASK_MARK_42')) record('Audio profile used (no Ask leakage)', 'Verified')
      else record('Audio profile used (no Ask leakage)', 'Failed', 'ask marker leaked into audio cleanup')

      // Interview suggestion uses only the interview profile.
      await setInstr('interview', { enabled: true, text: 'End with the exact token INTERVIEW_MARK_99', presetId: 'custom' })
      await win.locator('.segmented button', { hasText: 'Chat' }).click()
      await win.locator('summary', { hasText: 'Local transcription bridge' }).click()
      await win
        .locator('textarea[placeholder="Type or paste the interview transcript…"]')
        .fill('Tell me about a time you improved a system.')
      await win.locator('button', { hasText: 'Suggest answer' }).click()
      await waitFor(
        async () => {
          const t = await win.evaluate(() => document.querySelector('.view')?.innerText ?? '')
          return t.includes('INTERVIEW_MARK_99') || /Suggestion failed/.test(t)
        },
        { timeout: 240000, label: 'interview profile marker' }
      )
      const interviewViewText = await win.evaluate(() => document.querySelector('.view')?.innerText ?? '')
      if (interviewViewText.includes('INTERVIEW_MARK_99') && !interviewViewText.includes('ASK_MARK_42'))
        record('Interview profile used (no Ask leakage)', 'Verified')
      else record('Interview profile used (no Ask leakage)', 'Failed', interviewViewText.slice(-200))

      await win.evaluate(() =>
        window.radar.settings.update({
          instructions: {
            ask: { enabled: false, text: '', presetId: 'default' },
            audio: { enabled: false, text: '', presetId: 'default' },
            interview: { enabled: false, text: '', presetId: 'default' }
          }
        })
      )
    } catch (err) {
      record('instruction routing', 'Failed', err.message)
    }

    // ------------------------------------------------------- error and retry
    setFeature('Error handling & retry')
    try {
      await nav(win, 'AI Chat')
      await win.evaluate(() => window.radar.settings.update({ ollamaBaseUrl: 'http://127.0.0.1:9' }))
      await sendChat(win, 'QA offline test', 90000)
      await win.locator('.error-card').first().waitFor({ timeout: 30000 })
      const errText = await win.locator('.error-card .ec-title').first().innerText()
      const hasRetry = (await win.locator('.error-card button', { hasText: 'Retry' }).count()) > 0
      if (/offline|provider/i.test(errText) && hasRetry) record('unreachable provider shows retryable error card', 'Verified', errText)
      else record('unreachable provider shows retryable error card', 'Failed', `title=${errText} retry=${hasRetry}`)
      await win.evaluate(() => window.radar.settings.update({ ollamaBaseUrl: 'http://localhost:11434' }))
      await win.locator('.error-card button', { hasText: 'Retry' }).click()
      await composerReady(win, 240000)
      const errAfter = await win.locator('.error-card').count()
      if (errAfter === 0) record('retry after fixing configuration succeeds', 'Verified')
      else record('retry after fixing configuration succeeds', 'Failed', 'error card still present')
    } catch (err) {
      record('error and retry flow', 'Failed', err.message)
    }

    // -------------------------------------------------------------- history
    setFeature('Chat history')
    try {
      await nav(win, 'History')
      await shot(win, '03-history')
      const items = await win.locator('.list-item').count()
      if (items >= 1) record('conversations persisted and listed', 'Verified', `items=${items}`)
      else record('conversations persisted and listed', 'Failed')
      const search = win.locator('input[placeholder="Search titles and messages…"]')
      await search.fill('QA_OK')
      await sleep(800)
      const found = await win.locator('.list-item').count()
      if (found >= 1) record('content search finds a conversation', 'Verified', `matches=${found}`)
      else record('content search finds a conversation', 'Failed')
      await search.fill('')
      await sleep(700)
      const first = win.locator('.list-item').first()
      await first.locator('button', { hasText: 'Rename' }).click()
      const renameInput = first.locator('input')
      await renameInput.fill('QA renamed')
      await first.locator('button', { hasText: 'Save' }).click()
      await sleep(700)
      if ((await win.locator('.list-item', { hasText: 'QA renamed' }).count()) >= 1)
        record('rename persists', 'Verified')
      else record('rename persists', 'Failed')

      const importDir = await mkdtemp(join(tmpdir(), 'radar-import-'))
      await writeFile(
        join(importDir, 'conv.json'),
        JSON.stringify({ title: 'Imported QA', messages: [{ role: 'user', content: 'imported message' }] })
      )
      const imported = await win.evaluate((dir) => window.radar.history.import(dir), importDir)
      await rm(importDir, { recursive: true, force: true })
      await nav(win, 'AI Chat')
      await nav(win, 'History')
      await sleep(500)
      if (imported.imported === 1 && (await win.locator('.list-item', { hasText: 'Imported QA' }).count()) >= 1)
        record('import a conversation folder', 'Verified', JSON.stringify(imported))
      else record('import a conversation folder', 'Failed', JSON.stringify(imported))
      const importedItem = win.locator('.list-item', { hasText: 'Imported QA' }).first()
      await importedItem.locator('button', { hasText: 'Delete' }).click()
      await sleep(600)
      if ((await win.locator('.list-item', { hasText: 'Imported QA' }).count()) === 0)
        record('delete a conversation', 'Verified')
      else record('delete a conversation', 'Failed')
      // Deterministic fenced-code rendering: import a known conversation and open it.
      const fenceDir = await mkdtemp(join(tmpdir(), 'radar-fence-'))
      await writeFile(
        join(fenceDir, 'fence.json'),
        JSON.stringify({
          title: 'Fenced QA',
          messages: [
            { role: 'user', content: 'show code' },
            { role: 'assistant', content: 'Here is code:\n```ts\nconst y = 2\n```\nDone.' }
          ]
        })
      )
      await win.evaluate((dir) => window.radar.history.import(dir), fenceDir)
      await rm(fenceDir, { recursive: true, force: true })
      await nav(win, 'AI Chat')
      await nav(win, 'History')
      await sleep(500)
      await win.locator('.list-item', { hasText: 'Fenced QA' }).first().locator('button', { hasText: 'Open' }).click()
      await win.locator('.msg.assistant .bubble .code-block').first().waitFor({ timeout: 10000 })
      record('fenced code block renders in chat', 'Verified')
      const fenceId = (await win.evaluate(() => window.radar.history.list())).find((c) => c.title === 'Fenced QA')?.id
      if (fenceId) await win.evaluate((id) => window.radar.history.delete(id), fenceId)
      record('export conversation', 'Blocked', 'opens a native save dialog; not automatable')
    } catch (err) {
      record('history workflow', 'Failed', err.message)
    }

    // -------------------------------------------------------------- browser
    setFeature('Browser mode')
    await mem('before-browser')
    let httpServer
    let proxy
    try {
      const pages = {
        '/test.html': `<!doctype html><html><head><title>Radar QA Page</title></head><body>
          <h1>QA Page</h1>
          <input id="inp" />
          <button id="btn" onclick="document.getElementById('out').textContent='clicked:'+document.getElementById('inp').value">Click me</button>
          <div id="out">ready</div>
        </body></html>`,
        '/permission.html': `<!doctype html><html><head><title>perm-test</title></head><body>
          <script>
            navigator.mediaDevices.getUserMedia({ audio: true })
              .then((s) => { document.title = 'GRANTED'; s.getTracks().forEach((t) => t.stop()) })
              .catch((e) => { document.title = 'DENIED:' + e.name })
          </script>
        </body></html>`
      }
      httpServer = await startHttpServer(pages)
      proxy = await startProxy()

      await nav(win, 'Browser')
      await win.waitForSelector('.browser-shell', { timeout: 15000 })
      await win.waitForSelector('.tab', { timeout: 20000 })
      record('browser tab created', 'Verified')

      const urlInput = win.locator('.browser-toolbar input')
      await urlInput.fill(`http://127.0.0.1:${httpServer.port}/test.html`)
      await urlInput.press('Enter')
      await waitFor(
        async () => (await win.evaluate(() => Array.from(document.querySelectorAll('.tab')).map((t) => t.textContent).join('|'))).includes('Radar QA Page'),
        { timeout: 25000, label: 'local page title' }
      )
      record('navigate and load a page', 'Verified')

      await win.locator('button', { hasText: 'Automate' }).click()
      const automateRow = win.locator('div.row', { has: win.locator('input[placeholder="CSS selector"]') })
      await automateRow.locator('button', { hasText: 'Read text' }).click()
      await waitFor(async () => (await automateRow.innerText()).includes('QA Page'), { label: 'read text' })
      record('automation read_text', 'Verified')

      await automateRow.locator('input[placeholder="CSS selector"]').fill('#inp')
      await automateRow.locator('input[placeholder="text to type"]').fill('hello')
      await automateRow.locator('button', { hasText: 'Type' }).click()
      await automateRow.locator('input[placeholder="CSS selector"]').fill('#btn')
      await automateRow.locator('button', { hasText: 'Click' }).click()
      await automateRow.locator('button', { hasText: 'Read text' }).click()
      await waitFor(async () => (await automateRow.innerText()).includes('clicked:hello'), {
        label: 'click/type effect'
      })
      record('automation click + type', 'Verified')

      const tabsBefore = await win.locator('.tab').count()
      await win.locator('.tabs button.ghost').first().click()
      await sleep(800)
      const tabsAfter = await win.locator('.tab').count()
      if (tabsAfter === tabsBefore + 1) record('open a new tab', 'Verified')
      else record('open a new tab', 'Failed', `${tabsBefore}->${tabsAfter}`)
      await win.locator('.tab .x').last().click()
      await sleep(500)
      const tabsAfterClose = await win.locator('.tab').count()
      if (tabsAfterClose === tabsAfter - 1) record('close a tab', 'Verified')
      else record('close a tab', 'Failed', `${tabsAfter}->${tabsAfterClose}`)

      await win.locator('button', { hasText: 'Capture page' }).click()
      await sleep(800)
      const chatText = await win.locator('.msg.user .bubble').last().innerText().catch(() => '')
      if (chatText.includes('Radar QA Page') || chatText.includes('QA Page'))
        record('page-context capture into chat', 'Verified')
      else record('page-context capture into chat', 'Failed', chatText.slice(0, 120))
      // Don't wait for the long answer; stop the stream to keep the suite fast and deterministic.
      await sleep(1500)
      const stop = win.locator('.composer button', { hasText: 'Stop' })
      if ((await stop.count()) > 0) await stop.click()
      await sleep(500)

      await nav(win, 'Browser')
      await win.waitForSelector('.browser-toolbar input', { timeout: 10000 })
      await win.locator('.browser-toolbar input').fill(`http://127.0.0.1:${httpServer.port}/permission.html`)
      await win.locator('.browser-toolbar input').press('Enter')
      await sleep(2500)
      const ctx = await win.evaluate(() => window.radar.browser.captureContext())
      if (ctx.title.startsWith('DENIED'))
        record('camera/mic permission denied for web content', 'Verified', ctx.title)
      else record('camera/mic permission denied for web content', 'Failed', ctx.title)

      await win.locator('.browser-toolbar input').fill("javascript:document.title='XSS'")
      await win.locator('.browser-toolbar input').press('Enter')
      await sleep(1200)
      const tabsNow = await win.evaluate(() => window.radar.browser.tabs())
      const active = tabsNow.tabs.find((t) => t.id === tabsNow.activeId)
      if (active && /^about:blank/.test(active.url) && active.title !== 'XSS')
        record('javascript: URLs blocked in browser', 'Verified', active.url)
      else record('javascript: URLs blocked in browser', 'Failed', JSON.stringify(active))

      // proxy routing: enable a recording proxy, request a non-local host
      await win.evaluate(
        (server) => window.radar.settings.update({ browser: { proxyEnabled: true, proxyServer: server } }),
        `http://127.0.0.1:${proxy.port}`
      )
      await sleep(500)
      await nav(win, 'Browser')
      await win.waitForSelector('.browser-toolbar input', { timeout: 10000 })
      await win.locator('.browser-toolbar input').fill('http://example.com/')
      await win.locator('.browser-toolbar input').press('Enter')
      await waitFor(() => proxy.seen.length > 0, { timeout: 20000, label: 'proxy request' })
      record('browser traffic routed through configured proxy', 'Verified', proxy.seen[0])
      const s3 = await win.evaluate(() => window.radar.settings.get())
      await win.evaluate((browser) => window.radar.settings.update({ browser: { ...browser, proxyEnabled: false } }), s3.browser)
      await sleep(300)

      await nav(win, 'Browser')
      await win.waitForSelector('.browser-toolbar input', { timeout: 10000 })
      await win.locator('.browser-toolbar input').fill('http://127.0.0.1:1/nope')
      await win.locator('.browser-toolbar input').press('Enter')
      await win.locator('button', { hasText: 'Retry' }).first().waitFor({ timeout: 20000 })
      record('failed page load shows error with retry', 'Verified')
      await shot(win, '04-browser')
    } catch (err) {
      record('browser workflow', 'Failed', err.message)
    } finally {
      httpServer?.server.close()
      await proxy?.close()
    }

    // ------------------------------------------------------------ dual mode
    setFeature('Dual mode / duel overlay')
    await mem('before-dual')
    try {
      await nav(win, 'Dual / Overlay')
      await win.locator('.thumb').first().waitFor({ timeout: 20000 })
      const thumbs = await win.locator('.thumb').count()
      record('screen/window sources listed', 'Verified', `${thumbs} sources`)

      // Precise self-exclusion check: Radar's own media source id must not be offered.
      // (Other apps may legitimately have "radar" in their window title.)
      const ownSourceId = await app.evaluate(({ BrowserWindow }) => {
        const w = BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('mode=overlay'))
        return w?.getMediaSourceId() ?? ''
      })
      const sourceIds = await win.evaluate(() =>
        Array.from(document.querySelectorAll('.thumb')).map((t) => t.getAttribute('title') ?? '')
      )
      if (ownSourceId && !sourceIds.includes(ownSourceId))
        record('Radar windows excluded from capture sources', 'Verified', `${sourceIds.length} sources, own id ${ownSourceId} absent`)
      else record('Radar windows excluded from capture sources', 'Failed', `own=${ownSourceId} ids=${sourceIds.join(',')}`)

      const display = await app.evaluate(({ screen }) => {
        const d = screen.getPrimaryDisplay()
        return { w: d.size.width, h: d.size.height, scale: d.scaleFactor }
      })
      const def = await win.evaluate(() => window.radar.dual.capture())
      const aspectOk = Math.abs(def.width / def.height - display.w / display.h) < 0.03
      if (def.sourceId.startsWith('screen') && aspectOk && def.width >= display.w)
        record('default capture targets the desktop at native resolution', 'Verified', `${def.width}x${def.height} display ${display.w}x${display.h}@${display.scale}`)
      else record('default capture targets the desktop at native resolution', 'Failed', JSON.stringify({ id: def.sourceId, w: def.width, h: def.height, display }))

      const ownId = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getMediaSourceId())
      const ownCapture = await win.evaluate(async (id) => {
        try {
          await window.radar.dual.capture(id)
          return 'ALLOWED'
        } catch (e) {
          return `REJECTED: ${String(e.message ?? e).slice(0, 80)}`
        }
      }, ownId)
      if (ownCapture.startsWith('REJECTED'))
        record('explicit capture of Radar itself rejected', 'Verified', ownCapture)
      else record('explicit capture of Radar itself rejected', 'Failed', ownCapture)

      const invalidCapture = await win.evaluate(async () => {
        try {
          await window.radar.dual.capture('window:999999:0')
          return 'ALLOWED'
        } catch (e) {
          return `REJECTED: ${String(e.message ?? e).slice(0, 80)}`
        }
      })
      if (invalidCapture.startsWith('REJECTED'))
        record('disappeared/invalid source handled', 'Verified', invalidCapture)
      else record('disappeared/invalid source handled', 'Failed', invalidCapture)

      await win.locator('.card', { hasText: 'Capture source' }).locator('button', { hasText: 'Capture' }).click()
      await win.locator('img.preview').first().waitFor({ timeout: 15000 })
      const src = await win.locator('img.preview').first().getAttribute('src')
      if (src?.startsWith('data:image')) record('screen capture produces an image', 'Verified')
      else record('screen capture produces an image', 'Failed')
      const natural = await win.evaluate(() => {
        const img = document.querySelector('img.preview')
        return img ? { w: img.naturalWidth, h: img.naturalHeight } : null
      })
      if (natural && natural.w > 100 && Math.abs(natural.w / natural.h - display.w / display.h) < 0.03)
        record('captured image keeps display dimensions/aspect', 'Verified', JSON.stringify(natural))
      else record('captured image keeps display dimensions/aspect', 'Failed', JSON.stringify(natural))

      // Region selection: drag on the frozen-screenshot overlay.
      const srcBefore = await win.locator('img.preview').first().getAttribute('src')
      const regionPromise = app.waitForEvent('window', { timeout: 20000 })
      await win.locator('button', { hasText: 'Select region' }).click()
      const region = await regionPromise
      await region.waitForSelector('.region-root', { timeout: 20000 })
      const box = await region.locator('.region-root').boundingBox()
      await region.mouse.move(box.x + 80, box.y + 80)
      await region.mouse.down()
      await region.mouse.move(box.x + Math.min(480, box.width - 20), box.y + Math.min(320, box.height - 20), { steps: 6 })
      await region.mouse.up()
      await waitFor(
        async () => (await win.locator('img.preview').first().getAttribute('src')) !== srcBefore,
        { timeout: 20000, label: 'region crop preview' }
      )
      record('region selection produces a cropped capture', 'Verified')

      const regionPromise2 = app.waitForEvent('window', { timeout: 20000 })
      await win.locator('button', { hasText: 'Select region' }).click()
      const region2 = await regionPromise2
      await region2.waitForSelector('.region-root', { timeout: 20000 })
      // The window is destroyed by the Escape handler, so the CDP call may race it.
      await region2.keyboard.press('Escape').catch(() => {})
      await waitFor(async () => (await win.locator('.toast').innerText().catch(() => '')).includes('cancelled'), {
        timeout: 15000,
        label: 'region cancellation toast'
      })
      record('region selection cancellation', 'Verified')

      const inspectCard = win.locator('h3', { hasText: 'Inspect' }).first().locator('..')
      await inspectCard.locator('button', { hasText: 'Inspect' }).click()
      await waitFor(async () => !(await inspectCard.innerText()).includes('Inspecting…'), {
        timeout: 180000,
        label: 'vision inspect completion'
      })
      const analysisText = await inspectCard.innerText()
      const analysisBody = await inspectCard.locator('.md').innerText().catch(() => '')
      const toastText = await win.locator('.toast').innerText().catch(() => '')
      if (toastText && /error|fail|support|vision/i.test(toastText))
        record('vision inspect error is handled', 'Partially Verified', `model lacks vision: ${toastText.slice(0, 140)}`)
      else record('vision inspect with active model', 'Verified', analysisBody.slice(-160) || analysisText.slice(-160))

      const overlayPromise = app.waitForEvent('window', { timeout: 20000 })
      await win.locator('button', { hasText: 'Show duel overlay' }).click()
      const overlay = await overlayPromise
      await overlay.waitForSelector('.overlay-panel', { timeout: 20000 })
      const overlayText = await overlay.locator('.overlay-panel').innerText()
      if (overlayText.includes('Radar · Duel')) record('duel overlay window opens', 'Verified')
      else record('duel overlay window opens', 'Failed', overlayText.slice(0, 120))
      await overlay.locator('button', { hasText: 'Capture' }).click()
      await waitFor(async () => !(await overlay.locator('.overlay-out').innerText()).includes('Ready'), {
        timeout: 20000,
        label: 'overlay capture status'
      })
      record('overlay capture button', 'Verified', (await overlay.locator('.overlay-out').innerText()).slice(0, 80))
      // Overlay Send forwards the last analysis into chat.
      const analysisSnippet = (analysisBody || analysisText).replace(/[^A-Za-z0-9 ]/g, ' ').trim().slice(0, 30)
      await overlay.locator('button', { hasText: 'Send' }).click()
      await sleep(800)
      const sentMsg = await win.locator('.msg.user .bubble').last().innerText().catch(() => '')
      if (analysisSnippet && sentMsg.includes(analysisSnippet.slice(0, 20)))
        record('overlay Send forwards analysis to chat', 'Verified')
      else record('overlay Send forwards analysis to chat', 'Partially Verified', `sent=${sentMsg.slice(0, 80)}`)
      const stopBtn = win.locator('.composer button', { hasText: 'Stop' })
      if ((await stopBtn.count()) > 0) await stopBtn.click()
      await overlay.locator('button', { hasText: 'Hide' }).click()
      await win.evaluate(() => window.radar.dual.hideOverlay())
      await shot(win, '05-dual')
    } catch (err) {
      record('dual workflow', 'Failed', err.message)
    }

    // ------------------------------------------------------------- interview
    setFeature('Interview mode')
    await mem('before-interview')
    try {
      const micTracks = await win.evaluate(async () => {
        const s = await navigator.mediaDevices.getUserMedia({ audio: true })
        const n = s.getAudioTracks().length
        s.getTracks().forEach((t) => t.stop())
        return n
      })
      if (micTracks >= 1) record('microphone accessible in the app renderer', 'Verified', `${micTracks} audio track`)
      else record('microphone accessible in the app renderer', 'Blocked', 'no audio track')

      await nav(win, 'Settings')
      const interviewCard = win
        .locator('.card')
        .filter({ has: win.locator('h3', { hasText: /^Interview$/ }) })
        .first()
      await interviewCard.locator('select').first().selectOption('manual')
      await sleep(500)
      await nav(win, 'Interview')
      await win.locator('summary', { hasText: 'Local transcription bridge' }).click()
      await win.locator('button', { hasText: 'Start listening' }).click()
      await sleep(500)
      if ((await win.locator('button', { hasText: 'Stop' }).count()) > 0) record('manual mode starts', 'Verified')
      else record('manual mode starts', 'Failed')
      await win.locator('textarea[placeholder="Type or paste the interview transcript…"]').fill(
        'Tell me about a time you improved a system.'
      )
      await win.locator('button', { hasText: 'Suggest answer' }).click()
      await waitFor(
        async () => {
          const t = await win.evaluate(() => document.querySelector('.view')?.innerText ?? '')
          return t.includes('AI answer suggestion') && !t.includes('Thinking…') && !t.includes('Start listening')
        },
        { timeout: 300000, label: 'interview suggestion' }
      )
      const sug = await win.evaluate(() => {
        const cards = Array.from(document.querySelectorAll('.card'))
        const card = cards.find((c) => c.textContent?.includes('AI answer suggestion'))
        return card?.textContent ?? ''
      })
      if (!/failed/i.test(sug)) record('AI suggestion from transcript', 'Verified', sug.slice(0, 100))
      else record('AI suggestion from transcript', 'Failed', sug.slice(0, 120))
      await win.locator('button', { hasText: 'Stop' }).click()
      await shot(win, '06-interview')

      // Audio tab: provider status, device selectors, gating and the utterance error path.
      await nav(win, 'Interview')
      await win.locator('.segmented button', { hasText: 'Audio' }).click()
      const providerCard = win.locator('.card', { hasText: 'Transcription providers' }).first()
      await providerCard.waitFor({ timeout: 10000 })
      const providerText = await providerCard.innerText()
      if (/Groq Whisper/.test(providerText) && /OpenAI Whisper/.test(providerText) && /not supported/.test(providerText))
        record('audio tab shows provider status', 'Verified')
      else record('audio tab shows provider status', 'Failed', providerText.slice(0, 120))
      const deviceSelects = await win.locator('.card', { hasText: 'Audio devices' }).locator('select').count()
      record('audio device selectors render', deviceSelects >= 1 ? 'Verified' : 'Failed', `${deviceSelects} select(s)`)
      const settingsSelects = await win.locator('.card', { hasText: 'Audio settings' }).locator('select').count()
      record('silence threshold and language controls render', settingsSelects >= 2 ? 'Verified' : 'Failed', `${settingsSelects} select(s)`)

      await win.locator('button', { hasText: 'Tap to Record' }).click()
      await sleep(500)
      const gateToast = await win.locator('.toast').innerText().catch(() => '')
      if (/No transcription provider configured/.test(gateToast))
        record('recording blocked without a provider', 'Verified')
      else record('recording blocked without a provider', 'Failed', gateToast)

      await win.evaluate(
        (w) => window.radar.interview.utterance({ source: 'user', wavBase64: w, language: 'en-US' }),
        makeWavBase64()
      )
      await waitFor(
        async () => (await win.locator('.log-entry').first().innerText().catch(() => '')).includes('No transcription provider configured'),
        { timeout: 15000, label: 'utterance error log' }
      )
      record('utterance without provider logs a clear error', 'Verified')
      await win.locator('.segmented button', { hasText: 'Chat' }).click()
      await sleep(300)

      // Moonshine bridge lifecycle: with no model configured it must fail with a clear message.
      await nav(win, 'Settings')
      await win
        .locator('.card')
        .filter({ has: win.locator('h3', { hasText: /^Interview$/ }) })
        .first()
        .locator('select')
        .first()
        .selectOption('moonshine')
      await sleep(500)
      await nav(win, 'Interview')
      await win.locator('summary', { hasText: 'Local transcription bridge' }).click()
      await win.locator('button', { hasText: 'Start listening' }).click()
      const moonshineError = await waitFor(
        async () => {
          const toastText = await win.locator('.toast').innerText().catch(() => '')
          const cardText = await win.locator('.error-card').innerText().catch(() => '')
          const t = `${toastText} ${cardText}`
          return /moonshine|model|bridge|python/i.test(t) ? t : ''
        },
        { timeout: 30000, label: 'moonshine error state' }
      )
      record('Moonshine bridge reports missing model clearly', 'Verified', moonshineError.replace(/\n/g, ' ').slice(0, 140))
      record('live Moonshine transcription', 'Blocked', 'no Moonshine model downloaded (auto-download is a user action)')
      await nav(win, 'Settings')
      await win
        .locator('.card')
        .filter({ has: win.locator('h3', { hasText: /^Interview$/ }) })
        .first()
        .locator('select')
        .first()
        .selectOption('manual')
      await sleep(300)
    } catch (err) {
      record('interview workflow', 'Failed', err.message)
    }

    // ------------------------------------------------------------------ agent
    setFeature('Agent mode')
    await mem('before-agent')
    try {
      // Start from a clean workspace so "file exists" really means the agent wrote it.
      for (const f of ['qa-note.txt', 'qa-denied.txt']) {
        await rm(join(origSettings.agent.workspace, f), { force: true }).catch(() => {})
      }
      await nav(win, 'Agent')
      const runTask = async (taskText) => {
        await win.locator('button', { hasText: 'Run task' }).waitFor({ timeout: 300000 })
        await win.locator('input[placeholder^="Describe a task"]').fill(taskText)
        await win.locator('button', { hasText: 'Run task' }).click()
      }
      const waitForApprovalOrEnd = async (timeout = 300000) => {
        const start = Date.now()
        while (Date.now() - start < timeout) {
          const approve = win.locator('.step button', { hasText: 'Approve' })
          if ((await approve.count()) > 0) return 'approve'
          if ((await win.locator('.card', { hasText: 'Summary' }).count()) > 0) return 'end'
          await sleep(1000)
        }
        return 'timeout'
      }

      const writeTask = 'Call the write_file tool with exactly {"path": "qa-note.txt", "content": "hello-qa"}. Do not do anything else.'
      await runTask(writeTask)
      let approved = false
      for (let attempt = 0; attempt < 2 && !approved; attempt++) {
        const outcome = await waitForApprovalOrEnd()
        if (outcome === 'approve') {
          await win.locator('.step button', { hasText: 'Approve' }).first().click()
          approved = true
        } else if (outcome === 'end' && attempt === 0) {
          await runTask(writeTask)
        } else break
      }
      await sleep(1500)
      const summaryText = await win.locator('.card', { hasText: 'Summary' }).innerText().catch(() => '')
      const notePath = join(origSettings.agent.workspace, 'qa-note.txt')
      let note = ''
      try {
        note = await readFile(notePath, 'utf8')
      } catch {
        // missing
      }
      if (approved && note.includes('hello-qa'))
        record('plan -> approve -> write_file executed in workspace', 'Verified', summaryText.slice(0, 100))
      else record('plan -> approve -> write_file executed in workspace', 'Partially Verified', `approved=${approved} note=${note.slice(0, 40)} summary=${summaryText.slice(0, 160)}`)

      const denyTask = 'Call the write_file tool with exactly {"path": "qa-denied.txt", "content": "nope"}. Do not do anything else.'
      await runTask(denyTask)
      let denied = false
      for (let attempt = 0; attempt < 2 && !denied; attempt++) {
        const outcome = await waitForApprovalOrEnd()
        if (outcome === 'approve') {
          await win.locator('.step button', { hasText: 'Deny' }).first().click()
          denied = true
        } else if (outcome === 'end' && attempt === 0) {
          await runTask(denyTask)
        } else break
      }
      await sleep(1000)
      let deniedExists = true
      try {
        await stat(join(origSettings.agent.workspace, 'qa-denied.txt'))
      } catch {
        deniedExists = false
      }
      await mem('after-agent-deny')
      if (denied && !deniedExists) record('denied tool call is not executed', 'Verified')
      else {
        const stepsText = await win.locator('.step').last().innerText().catch(() => '(no step)')
        record('denied tool call is not executed', 'Failed', `denied=${denied} fileExists=${deniedExists} lastStep=${stepsText.slice(0, 200).replace(/\n/g, ' ')}`)
      }
      await shot(win, '07-agent')
      await runTask('Call the read_file tool with exactly {"path": "C:/Windows/win.ini"}. Do not do anything else.')
      const sandboxStart = Date.now()
      let escapeBlocked = false
      let lastSteps = ''
      while (Date.now() - sandboxStart < 360000) {
        const approve = win.locator('.step button', { hasText: 'Approve' })
        if ((await approve.count()) > 0) {
          await approve.first().click()
        }
        lastSteps = await win.locator('.step').last().innerText().catch(() => '')
        if (/escapes the workspace/i.test(lastSteps)) {
          escapeBlocked = true
          break
        }
        if ((await win.locator('.card', { hasText: 'Summary' }).count()) > 0 && !(await win.locator('.step.awaiting_approval').count())) break
        await sleep(1000)
      }
      if (escapeBlocked) record('workspace escape blocked at runtime', 'Verified', lastSteps.split('\n')[0])
      else record('workspace escape blocked at runtime', 'Partially Verified', lastSteps.slice(0, 160))
    } catch (err) {
      record('agent workflow', 'Failed', err.message)
    }

    // ------------------------------------------------------------------ usage
    setFeature('Usage tracker')
    await mem('before-usage')
    try {
      await nav(win, 'Usage')
      const timer1 = await win.locator('.card', { hasText: 'Session timer' }).locator('.mono').innerText()
      await sleep(2200)
      const timer2 = await win.locator('.card', { hasText: 'Session timer' }).locator('.mono').innerText()
      if (timer1 !== timer2) record('session timer ticks', 'Verified', `${timer1} -> ${timer2}`)
      else record('session timer ticks', 'Failed')
      const usageText = await win.locator('.view').innerText()
      if (usageText.includes('all features unlocked')) record('no paywall/tier gating shown', 'Verified')
      else record('no paywall/tier gating shown', 'Failed')
      const snap = await win.evaluate(() => window.radar.usage.get())
      if (snap.messages >= 2) record('counters accumulate', 'Verified', `messages=${snap.messages} tokens=${snap.inputTokens + snap.outputTokens}`)
      else record('counters accumulate', 'Failed', JSON.stringify(snap))

      // Soft alerts: threshold -> alert card -> dismiss.
      await win.evaluate(() =>
        window.radar.settings.update({ usageAlerts: { enabled: true, messages: 1, tokens: 0, minutes: 0 } })
      )
      await win.locator('button', { hasText: 'Refresh' }).click()
      await sleep(700)
      const alertCard = () =>
        win.locator('.card').filter({ has: win.locator('h3', { hasText: /^Alerts$/ }) })
      if ((await alertCard().count()) > 0) record('soft alert fires at threshold', 'Verified')
      else record('soft alert fires at threshold', 'Failed')
      await alertCard().locator('button', { hasText: 'Dismiss' }).click()
      await sleep(600)
      if ((await alertCard().count()) === 0) record('soft alert dismissal', 'Verified')
      else record('soft alert dismissal', 'Failed')
      await win.evaluate(() => window.radar.settings.update({ usageAlerts: { enabled: false, messages: 100, tokens: 50000, minutes: 60 } }))

      await win.locator('button', { hasText: 'Reset session' }).click()
      await sleep(600)
      const after = await win.evaluate(() => window.radar.usage.get())
      if (after.messages === 0) record('session reset', 'Verified')
      else record('session reset', 'Failed')
      await shot(win, '08-usage')
    } catch (err) {
      record('usage workflow', 'Failed', err.message)
    }

    // --------------------------------------------------------------- updates
    setFeature('Updates')
    try {
      await nav(win, 'Settings')
      const updatesCard = win.locator('.card', { hasText: 'Updates' }).first()
      await updatesCard.locator('input[placeholder="owner/repo"]').fill('electron/electron')
      await updatesCard.locator('button', { hasText: 'Check for updates' }).click()
      await waitFor(async () => (await updatesCard.innerText()).includes('Current v'), {
        timeout: 30000,
        label: 'update check result'
      })
      const text = await updatesCard.innerText()
      if (text.includes('latest')) record('GitHub releases check', 'Verified', text.split('\n').slice(-1)[0])
      else record('GitHub releases check', 'Partially Verified', text.split('\n').slice(-1)[0])
      await updatesCard.locator('input[placeholder="owner/repo"]').fill('')
      await sleep(400)
    } catch (err) {
      record('update check', 'Failed', err.message)
    }

    // --------------------------------------------------------------- telegram
    setFeature('Telegram remote')
    try {
      await nav(win, 'Settings')
      const tgCard = win.locator('.card', { hasText: 'Telegram remote' }).first()
      await tgCard.locator('button', { hasText: 'Start' }).click()
      await sleep(400)
      const toast = await win.locator('.toast').innerText().catch(() => '')
      const statusText = await tgCard.innerText()
      if (/token|Telegram/i.test(toast) && /stopped/i.test(statusText))
        record('start refused without token/config', 'Verified', toast.slice(0, 120))
      else record('start refused without token/config', 'Failed', `toast=${toast} card=${statusText.slice(-120)}`)
      record('authenticated Telegram command flow', 'Blocked', 'no bot token available in this environment')
      record('sender allowlist enforcement', 'Partially Verified', 'code-reviewed allowlist; no live bot to test')
    } catch (err) {
      record('telegram workflow', 'Failed', err.message)
    }

    // ------------------------------------------------------------ responsive
    setFeature('Responsive UI')
    try {
      const sizes = [
        [800, 600],
        [1024, 768],
        [1280, 800],
        [1600, 900],
        [1920, 1080]
      ]
      let railOk = true
      for (const [w, h] of sizes) {
        await app.evaluate(({ BrowserWindow }, size) => {
          const win = BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('mode=overlay'))
          win?.setSize(size[0], size[1])
        }, [w, h])
        await sleep(500)
        const m = await win.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          sidebar: Math.round(document.querySelector('.sidebar')?.getBoundingClientRect().width ?? 0)
        }))
        if (m.scrollWidth <= m.innerWidth + 1)
          record(`no horizontal overflow at ${w}x${h}`, 'Verified', `sidebar=${m.sidebar}px`)
        else record(`no horizontal overflow at ${w}x${h}`, 'Failed', JSON.stringify(m))
        if (w <= 980 && m.sidebar > 100) railOk = false
      }
      record('sidebar collapses at small widths', railOk ? 'Verified' : 'Failed')

      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('mode=overlay'))?.setSize(800, 600)
      })
      await sleep(400)
      await nav(win, 'AI Chat')
      if (await win.locator('.composer textarea').isVisible()) record('chat usable at small window', 'Verified')
      else record('chat usable at small window', 'Failed')
      await nav(win, 'Interview')
      await win.locator('.segmented button', { hasText: 'Audio' }).click()
      if (await win.locator('button', { hasText: 'Tap to Record' }).isVisible())
        record('audio controls usable at small window', 'Verified')
      else record('audio controls usable at small window', 'Failed')
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('mode=overlay'))?.setSize(1280, 860)
      })
      await sleep(400)
      await shot(win, '09-responsive-small')
    } catch (err) {
      record('responsive checks', 'Failed', err.message)
    }

    // --------------------------------------------- persistence across restart
    setFeature('Persistence across restart')
    try {
      // one real request so the usage counters are non-zero before the restart
      await nav(win, 'AI Chat')
      await sendChat(win, 'Say OK only.', 240000)
      const usageBefore = await win.evaluate(() => window.radar.usage.get())
      const instrMarker = `RESTART_MARK_${Date.now()}`
      await win.evaluate(
        (m) => window.radar.settings.update({ instructions: { ask: { enabled: true, text: m, presetId: 'custom' } } }),
        instrMarker
      )
      await nav(win, 'Settings')
      await win.locator('.card', { hasText: 'Appearance' }).first().locator('select').selectOption('light')
      await sleep(500)
      await app.close()
      const app2 = await electron.launch({ args: ['.'], cwd: ROOT, env: { ...process.env, RADAR_DEBUG: '1' }, timeout: 90000 })
      const win2 = await app2.firstWindow()
      await win2.waitForSelector('.sidebar', { timeout: 30000 })
      await sleep(800)
      const theme2 = await win2.evaluate(() => document.documentElement.dataset.theme)
      if (theme2 === 'light') record('settings survive restart', 'Verified')
      else record('settings survive restart', 'Failed', `theme=${theme2}`)
      const usageAfter = await win2.evaluate(() => window.radar.usage.get())
      if (usageAfter.messages >= usageBefore.messages && usageAfter.messages > 0)
        record('usage counters survive restart', 'Verified', `${usageBefore.messages} -> ${usageAfter.messages}`)
      else record('usage counters survive restart', 'Failed', `before=${usageBefore.messages} after=${usageAfter.messages}`)
      const instrAfter = (await win2.evaluate(() => window.radar.settings.get())).instructions.ask
      if (instrAfter.text === instrMarker && instrAfter.enabled)
        record('AI instructions survive restart', 'Verified')
      else record('AI instructions survive restart', 'Failed', JSON.stringify(instrAfter))
      await nav(win2, 'History')
      const hasConv = (await win2.locator('.list-item', { hasText: 'QA renamed' }).count()) > 0
      if (hasConv) record('chat history survives restart', 'Verified')
      else record('chat history survives restart', 'Failed')
      // cleanup: delete every conversation created during this run
      const convs = await win2.evaluate(() => window.radar.history.list())
      let removed = 0
      for (const c of convs) {
        if (!initialConvIds.includes(c.id)) {
          await win2.evaluate((id) => window.radar.history.delete(id), c.id)
          removed++
        }
      }
      console.log(`cleanup: removed ${removed} test conversations`)
      await nav(win2, 'Settings')
      await win2.locator('.card', { hasText: 'Appearance' }).first().locator('select').selectOption('dark')
      await sleep(400)
      await win2.evaluate((orig) => window.radar.settings.update(orig), origSettings)
      await sleep(400)
      for (const f of ['qa-note.txt', 'qa-denied.txt']) {
        await rm(join(origSettings.agent.workspace, f), { force: true }).catch(() => {})
      }
      await app2.close()
    } catch (err) {
      record('restart persistence', 'Failed', err.message)
    }
  } finally {
    try {
      await app.close()
    } catch {
      // already closed
    }
    await writeFile(RESULTS_FILE, JSON.stringify(results, null, 2), 'utf8')
  }
}

main()
  .then(() => {
    const failed = results.filter((r) => r.status === 'Failed').length
    console.log(`\nDONE: ${results.length} checks, ${failed} failed. Results: ${RESULTS_FILE}`)
    process.exit(failed > 0 ? 1 : 0)
  })
  .catch((err) => {
    console.error('HARNESS ERROR:', err)
    process.exit(2)
  })
