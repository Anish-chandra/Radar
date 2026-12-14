import { BrowserWindow, desktopCapturer, nativeImage, screen } from 'electron'
import type { DualCaptureResult, ScreenshotSource } from '@shared/types'
import { AppError, serializeError } from './errors'
import type { AiService } from './ai-service'

export type OverlayEvent =
  | { type: 'captured'; capture: DualCaptureResult }
  | { type: 'analysis'; text: string }
  | { type: 'status'; text: string }
  | { type: 'send-to-chat'; text: string; image?: string }
  | { type: 'hotkey'; action: string }
  | { type: 'region-image'; image: string; width: number; height: number }

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Screen/window capture plus the always-on-top duel overlay and the
 * region-selection overlay. Unlike the excluded original behavior, these
 * windows never block close and never respawn processes.
 */
export class DualService {
  private overlay: BrowserWindow | null = null
  private lastAnalysis = ''
  private regionWindow: BrowserWindow | null = null
  private regionCapture: DualCaptureResult | null = null
  private regionResolve: ((r: DualCaptureResult | null) => void) | null = null

  constructor(
    private ai: AiService,
    private getMainWindow: () => BrowserWindow | null,
    private preloadPath: string,
    private rendererUrl: string | null,
    private rendererFile: string | null,
    private onOverlayEvent: (e: OverlayEvent) => void
  ) {}

  /** Media source ids of Radar's own windows: never offered as capture targets. */
  private ownSourceIds(): Set<string> {
    const ids = new Set<string>()
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed()) ids.add(w.getMediaSourceId())
    }
    return ids
  }

  private displayForSource(displayId?: string): Electron.Display {
    if (displayId) {
      const match = screen.getAllDisplays().find((d) => String(d.id) === displayId)
      if (match) return match
    }
    return screen.getPrimaryDisplay()
  }

  /**
   * Screen and window sources for the picker. Radar's own windows are excluded
   * so a capture can never silently target the app itself.
   */
  async sources(): Promise<ScreenshotSource[]> {
    const own = this.ownSourceIds()
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 320, height: 180 }
    })
    const out: ScreenshotSource[] = []
    for (const s of sources) {
      if (own.has(s.id)) continue
      const isScreen = s.id.startsWith('screen')
      const display = isScreen ? this.displayForSource(s.display_id) : null
      const size = display ? `${display.size.width}×${display.size.height}` : ''
      out.push({
        id: s.id,
        name: isScreen ? `Entire desktop - ${s.name}${size ? ` (${size})` : ''}` : s.name,
        thumbnail: s.thumbnail.toDataURL(),
        kind: isScreen ? 'screen' : 'window',
        displayId: s.display_id || undefined,
        width: display?.size.width,
        height: display?.size.height
      })
    }
    return out
  }

  /**
   * Capture a screen or window at its native resolution. Defaults to the
   * primary display's desktop (never a Radar window).
   */
  async capture(sourceId?: string): Promise<DualCaptureResult> {
    const own = this.ownSourceIds()
    const primary = screen.getPrimaryDisplay()

    // First pass: resolve the target cheaply.
    const light = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 32, height: 32 }
    })
    let target: Electron.DesktopCapturerSource | undefined
    if (sourceId) {
      if (own.has(sourceId)) {
        throw new AppError('invalid_request', "Radar's own windows cannot be captured.")
      }
      target = light.find((s) => s.id === sourceId)
      if (!target) {
        throw new AppError('invalid_request', 'The selected capture source is no longer available.')
      }
    } else {
      target =
        light.find((s) => s.id.startsWith('screen') && s.display_id === String(primary.id)) ??
        light.find((s) => s.id.startsWith('screen'))
      if (!target) throw new AppError('invalid_request', 'No screen source available for capture.')
    }

    // Second pass: request the largest useful size for the chosen target.
    const isScreen = target.id.startsWith('screen')
    const display = isScreen ? this.displayForSource(target.display_id) : primary
    const physical = {
      width: Math.round(display.size.width * display.scaleFactor),
      height: Math.round(display.size.height * display.scaleFactor)
    }
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: isScreen ? physical : { width: 3840, height: 2400 }
    })
    const source = sources.find((s) => s.id === target!.id)
    if (!source) {
      throw new AppError('invalid_request', 'The selected capture source disappeared during capture.')
    }
    const image = source.thumbnail
    const size = image.getSize()
    return {
      imageDataUrl: image.toDataURL(),
      sourceId: source.id,
      sourceName: source.name,
      capturedAt: Date.now(),
      width: size.width,
      height: size.height
    }
  }

  /**
   * Opens a full-screen frozen-screenshot overlay and resolves with the
   * cropped selection, or null when the user cancels (Esc / right click).
   */
  async selectRegion(): Promise<DualCaptureResult | null> {
    if (this.regionWindow) this.finishRegion(null)
    const display = screen.getPrimaryDisplay()
    this.regionCapture = await this.capture()
    const win = new BrowserWindow({
      x: display.bounds.x,
      y: display.bounds.y,
      width: display.bounds.width,
      height: display.bounds.height,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      movable: false,
      hasShadow: false,
      fullscreenable: false,
      backgroundColor: '#00000000',
      webPreferences: {
        preload: this.preloadPath,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false
      }
    })
    win.setAlwaysOnTop(true, 'screen-saver')
    this.regionWindow = win
    const promise = new Promise<DualCaptureResult | null>((res) => {
      this.regionResolve = res
    })
    win.on('closed', () => {
      if (this.regionWindow === win) {
        this.regionWindow = null
        this.regionResolve?.(null)
        this.regionResolve = null
      }
    })
    win.webContents.on('did-finish-load', () => {
      win.webContents.send('overlay:event', {
        type: 'region-image',
        image: this.regionCapture?.imageDataUrl ?? '',
        width: display.bounds.width,
        height: display.bounds.height
      } satisfies OverlayEvent)
    })
    if (this.rendererUrl) void win.loadURL(`${this.rendererUrl}?mode=region`)
    else if (this.rendererFile) void win.loadFile(this.rendererFile, { query: { mode: 'region' } })
    return promise
  }

  private finishRegion(result: DualCaptureResult | null): void {
    const win = this.regionWindow
    this.regionWindow = null
    const resolve = this.regionResolve
    this.regionResolve = null
    if (win && !win.isDestroyed()) win.destroy()
    resolve?.(result)
  }

  private cropRegion(rect: Rect): DualCaptureResult | null {
    if (!this.regionCapture) return null
    const display = screen.getPrimaryDisplay()
    const img = nativeImage.createFromDataURL(this.regionCapture.imageDataUrl)
    const size = img.getSize()
    const scaleX = size.width / display.bounds.width
    const scaleY = size.height / display.bounds.height
    const x = Math.max(0, Math.round(rect.x * scaleX))
    const y = Math.max(0, Math.round(rect.y * scaleY))
    const width = Math.min(size.width - x, Math.max(1, Math.round(rect.width * scaleX)))
    const height = Math.min(size.height - y, Math.max(1, Math.round(rect.height * scaleY)))
    if (width < 2 || height < 2) return null
    const cropped = img.crop({ x, y, width, height })
    return {
      imageDataUrl: cropped.toDataURL(),
      sourceId: 'region',
      sourceName: `Region ${width}x${height}`,
      capturedAt: Date.now()
    }
  }

  async inspect(imageDataUrl: string, question?: string): Promise<string> {
    const text = await this.ai.complete({
      system:
        'You are a screen analysis assistant. Look at the screenshot and answer precisely. ' +
        'If text is visible, quote the important parts. If the user asks a question, answer it directly.',
      messages: [
        {
          role: 'user',
          content: question?.trim() || 'Describe this screen and highlight anything important.'
        }
      ],
      images: [imageDataUrl]
    })
    this.lastAnalysis = text
    return text
  }

  showOverlay(): void {
    if (this.overlay && !this.overlay.isDestroyed()) {
      this.overlay.show()
      return
    }
    const display = screen.getPrimaryDisplay()
    const width = 380
    const height = 340
    this.overlay = new BrowserWindow({
      width,
      height,
      x: display.workArea.x + display.workArea.width - width - 24,
      y: display.workArea.y + display.workArea.height - height - 24,
      frame: false,
      alwaysOnTop: true,
      resizable: true,
      skipTaskbar: true,
      transparent: true,
      backgroundColor: '#00000000',
      webPreferences: {
        preload: this.preloadPath,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false
      }
    })
    this.overlay.setAlwaysOnTop(true, 'screen-saver')
    if (this.rendererUrl) void this.overlay.loadURL(`${this.rendererUrl}?mode=overlay`)
    else if (this.rendererFile) void this.overlay.loadFile(this.rendererFile, { query: { mode: 'overlay' } })
    this.overlay.on('closed', () => {
      this.overlay = null
    })
  }

  hideOverlay(): void {
    this.overlay?.hide()
  }

  quitOverlay(): void {
    this.overlay?.destroy()
    this.overlay = null
  }

  async handleOverlayAction(action: string, payload?: unknown): Promise<void> {
    try {
      switch (action) {
        case 'capture': {
          const capture = await this.capture()
          this.overlay?.webContents.send('overlay:event', { type: 'captured', capture } satisfies OverlayEvent)
          return
        }
        case 'inspect': {
          const question = typeof payload === 'string' ? payload : undefined
          this.overlay?.webContents.send('overlay:event', { type: 'status', text: 'Analyzing...' } satisfies OverlayEvent)
          const capture = await this.capture()
          const text = await this.inspect(capture.imageDataUrl, question)
          this.overlay?.webContents.send('overlay:event', { type: 'analysis', text } satisfies OverlayEvent)
          this.getMainWindow()?.webContents.send('overlay:event', { type: 'analysis', text } satisfies OverlayEvent)
          return
        }
        case 'send': {
          const text = this.lastAnalysis || 'Screen inspection result ready in the Dual panel.'
          this.getMainWindow()?.webContents.send('overlay:event', { type: 'send-to-chat', text } satisfies OverlayEvent)
          return
        }
        case 'region-selected': {
          const rect = payload as Rect
          if (!rect || typeof rect.width !== 'number') {
            this.finishRegion(null)
            return
          }
          this.finishRegion(this.cropRegion(rect))
          return
        }
        case 'region-cancel':
          this.finishRegion(null)
          return
        case 'hide':
          this.hideOverlay()
          return
        case 'quit':
          this.quitOverlay()
          return
        default:
          return
      }
    } catch (err) {
      this.overlay?.webContents.send('overlay:event', {
        type: 'status',
        text: `Error: ${serializeError(err).message}`
      } satisfies OverlayEvent)
    }
  }

  get overlayWindow(): BrowserWindow | null {
    return this.overlay
  }
}
