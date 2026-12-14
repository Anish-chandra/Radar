import { BrowserWindow, WebContentsView, session } from 'electron'
import type { Session } from 'electron'
import type {
  BrowserAutomationRequest,
  BrowserAutomationResult,
  BrowserContext,
  BrowserSettings,
  BrowserTabInfo
} from '@shared/types'
import { AppError } from './errors'
import { normalizeUrl } from '@shared/url'

/** Only web, file and blank URLs may be loaded in the embedded browser. */
function safeUrl(input: string): string {
  const normalized = normalizeUrl(input)
  return /^(https?|file|about):/i.test(normalized) ? normalized : 'about:blank'
}

interface Tab {
  id: number
  view: WebContentsView
  info: BrowserTabInfo
}

type Bounds = { x: number; y: number; width: number; height: number }

/**
 * Embedded Chromium browser using one WebContentsView per tab inside the main
 * window. Views are positioned from renderer-reported bounds and hidden when
 * another mode is active.
 */
export class BrowserService {
  private tabs = new Map<number, Tab>()
  private activeId: number | null = null
  private nextId = 1
  private bounds: Bounds = { x: 0, y: 0, width: 0, height: 0 }
  private ses: Session
  private homeUrl: string

  constructor(
    private win: BrowserWindow,
    settings: BrowserSettings,
    private onChange: (tabs: BrowserTabInfo[], activeId: number | null) => void,
    private onLoadError: (tabId: number, url: string, code: number, description: string) => void
  ) {
    this.ses = session.fromPartition('persist:radar-browser')
    // Embedded web content is untrusted: deny camera, mic, geolocation,
    // notifications, clipboard, MIDI and every other permission by default.
    this.ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
    this.ses.setPermissionCheckHandler(() => false)
    this.homeUrl = settings.homeUrl
    if (settings.proxyEnabled && settings.proxyServer) {
      void this.setProxy(settings)
    }
  }

  private snapshot(): BrowserTabInfo[] {
    return [...this.tabs.values()].map((t) => t.info)
  }

  listTabs(): { tabs: BrowserTabInfo[]; activeId: number | null } {
    return { tabs: this.snapshot(), activeId: this.activeId }
  }

  private emitChange(): void {
    this.onChange(this.snapshot(), this.activeId)
  }

  createTab(url?: string): BrowserTabInfo {
    const id = this.nextId++
    const view = new WebContentsView({
      webPreferences: {
        session: this.ses,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false
      }
    })
    const info: BrowserTabInfo = { id, url: url ?? this.homeUrl, title: 'New tab', loading: false }
    const tab: Tab = { id, view, info }
    this.tabs.set(id, tab)
    this.win.contentView.addChildView(view)
    view.setBounds({ x: -10000, y: -10000, width: 0, height: 0 })

    const wc = view.webContents
    const update = (patch: Partial<BrowserTabInfo>) => {
      Object.assign(tab.info, patch)
      this.emitChange()
    }
    wc.on('did-navigate', (_e, u) => update({ url: u }))
    wc.on('did-navigate-in-page', (_e, u) => update({ url: u }))
    wc.on('page-title-updated', (_e, title) => update({ title }))
    wc.on('did-start-loading', () => update({ loading: true }))
    wc.on('did-stop-loading', () => update({ loading: false, url: wc.getURL() }))
    wc.on('did-fail-load', (_e, code, description, validatedUrl, isMainFrame) => {
      if (!isMainFrame || code === -3) return
      update({ loading: false })
      this.onLoadError(id, validatedUrl || tab.info.url, code, description)
    })
    wc.setWindowOpenHandler(({ url: openUrl }) => {
      this.createTab(openUrl)
      return { action: 'deny' }
    })

    void wc.loadURL(safeUrl(info.url)).catch(() => undefined)
    this.activateTab(id)
    return info
  }

  closeTab(id: number): void {
    const tab = this.tabs.get(id)
    if (!tab) return
    // During app quit the window may already be destroyed; guard every step.
    if (!this.win.isDestroyed()) {
      try {
        this.win.contentView.removeChildView(tab.view)
      } catch {
        // view already detached
      }
    }
    if (!tab.view.webContents.isDestroyed()) tab.view.webContents.close()
    this.tabs.delete(id)
    if (this.activeId === id) {
      const next = [...this.tabs.keys()].pop() ?? null
      this.activeId = null
      if (next !== null) this.activateTab(next)
    }
    this.emitChange()
  }

  activateTab(id: number): void {
    if (!this.tabs.has(id)) return
    this.activeId = id
    this.layout()
    this.emitChange()
  }

  setBounds(b: Bounds): void {
    const num = (n: unknown): number => (Number.isFinite(n) ? Math.max(0, Math.round(Number(n))) : 0)
    this.bounds = { x: num(b?.x), y: num(b?.y), width: num(b?.width), height: num(b?.height) }
    this.layout()
  }

  private layout(): void {
    for (const tab of this.tabs.values()) {
      if (tab.id === this.activeId && this.bounds.width > 0 && this.bounds.height > 0) {
        tab.view.setBounds(this.bounds)
      } else {
        tab.view.setBounds({ x: -10000, y: -10000, width: 0, height: 0 })
      }
    }
  }

  activeWebContents(): Electron.WebContents | null {
    if (this.activeId === null) return null
    return this.tabs.get(this.activeId)?.view.webContents ?? null
  }

  navigate(url: string): void {
    const wc = this.activeWebContents()
    if (!wc) return
    void wc.loadURL(safeUrl(url)).catch(() => undefined)
  }

  back(): void {
    this.activeWebContents()?.navigationHistory.goBack()
  }

  forward(): void {
    this.activeWebContents()?.navigationHistory.goForward()
  }

  reload(): void {
    this.activeWebContents()?.reload()
  }

  stop(): void {
    this.activeWebContents()?.stop()
  }

  async captureContext(): Promise<BrowserContext> {
    const wc = this.activeWebContents()
    if (!wc) throw new AppError('browser_load_failed', 'No active browser tab.')
    try {
      const result = (await wc.executeJavaScript(`(() => {
        const sel = window.getSelection ? String(window.getSelection()) : '';
        const text = document.body ? document.body.innerText : '';
        return { url: location.href, title: document.title, selectedText: sel, text: text.slice(0, 20000) };
      })()`)) as BrowserContext
      return result
    } catch (err) {
      throw new AppError('browser_load_failed', `Could not read page context: ${String(err)}`, { retryable: true })
    }
  }

  async setProxy(settings: BrowserSettings): Promise<void> {
    if (settings.proxyEnabled && settings.proxyServer) {
      await this.ses.setProxy({
        proxyRules: settings.proxyServer,
        proxyBypassRules: settings.proxyBypass || '<local>'
      })
    } else {
      await this.ses.setProxy({ mode: 'direct' })
    }
    await this.ses.closeAllConnections()
  }

  async automate(req: BrowserAutomationRequest): Promise<BrowserAutomationResult> {
    const wc = this.activeWebContents()
    if (!wc) throw new AppError('browser_load_failed', 'No active browser tab.')
    switch (req.action) {
      case 'navigate':
        if (!req.url) throw new AppError('invalid_request', 'navigate requires a URL')
        this.navigate(req.url)
        return { ok: true, detail: `Navigating to ${req.url}` }
      case 'read_text': {
        const text = (await wc.executeJavaScript(
          `document.body ? document.body.innerText.slice(0, 20000) : ''`
        )) as string
        return { ok: true, detail: text }
      }
      case 'click': {
        if (!req.selector) throw new AppError('invalid_request', 'click requires a selector')
        const clicked = (await wc.executeJavaScript(
          `(() => { const el = document.querySelector(${JSON.stringify(req.selector)}); if (!el) return false; el.click(); return true; })()`
        )) as boolean
        return { ok: clicked, detail: clicked ? `Clicked ${req.selector}` : `No element matched ${req.selector}` }
      }
      case 'type': {
        if (!req.selector) throw new AppError('invalid_request', 'type requires a selector')
        const typed = (await wc.executeJavaScript(
          `(() => { const el = document.querySelector(${JSON.stringify(req.selector)});
            if (!el) return false;
            el.focus();
            el.value = ${JSON.stringify(req.text ?? '')};
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
            return true; })()`
        )) as boolean
        return { ok: typed, detail: typed ? `Typed into ${req.selector}` : `No element matched ${req.selector}` }
      }
      default:
        throw new AppError('invalid_request', `Unknown automation action ${String(req.action)}`)
    }
  }

  destroy(): void {
    for (const id of [...this.tabs.keys()]) this.closeTab(id)
  }
}
