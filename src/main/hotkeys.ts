import { globalShortcut } from 'electron'
import type { HotkeyAction, HotkeyMap } from '@shared/types'
import { bindingToAccelerator } from '@shared/defaults'

export type HotkeyHandler = (action: HotkeyAction) => void

export interface HotkeyRegistrationResult {
  registered: { action: HotkeyAction; accelerator: string }[]
  failed: { action: HotkeyAction; accelerator: string }[]
  conflicts: string[]
}

/**
 * Global hotkeys via Electron globalShortcut. Bindings are plain
 * {vk, ctrl, alt, shift} objects (same shape as the Ofradr config schema we
 * observed) and are converted to Electron accelerators here.
 */
export class HotkeyManager {
  private current: HotkeyMap | null = null
  private lastResult: HotkeyRegistrationResult = { registered: [], failed: [], conflicts: [] }

  apply(hotkeys: HotkeyMap, handler: HotkeyHandler): HotkeyRegistrationResult {
    globalShortcut.unregisterAll()
    this.current = hotkeys
    const result: HotkeyRegistrationResult = { registered: [], failed: [], conflicts: [] }
    const seen = new Map<string, HotkeyAction>()
    for (const [action, binding] of Object.entries(hotkeys) as [HotkeyAction, HotkeyMap[HotkeyAction]][]) {
      if (!binding || binding.vk === 0) continue
      const accelerator = bindingToAccelerator(binding)
      const previous = seen.get(accelerator)
      if (previous) {
        result.conflicts.push(`${accelerator}: ${previous} vs ${action}`)
        continue
      }
      seen.set(accelerator, action)
      try {
        const ok = globalShortcut.register(accelerator, () => handler(action))
        if (ok) result.registered.push({ action, accelerator })
        else result.failed.push({ action, accelerator })
      } catch {
        result.failed.push({ action, accelerator })
      }
    }
    this.lastResult = result
    return result
  }

  getLastResult(): HotkeyRegistrationResult {
    return this.lastResult
  }

  getCurrent(): HotkeyMap | null {
    return this.current
  }

  dispose(): void {
    globalShortcut.unregisterAll()
  }
}
