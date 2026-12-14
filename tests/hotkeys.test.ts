import { describe, expect, it } from 'vitest'
import { HOTKEY_PROFILES, bindingToAccelerator, vkToString } from '../src/shared/defaults'

describe('hotkey mapping', () => {
  it('converts bindings to Electron accelerators', () => {
    expect(bindingToAccelerator({ vk: 0x48, ctrl: false, alt: true, shift: false })).toBe('Alt+H')
    expect(bindingToAccelerator({ vk: 0xdc, ctrl: false, alt: true, shift: false })).toBe('Alt+\\')
    expect(bindingToAccelerator({ vk: 0x0d, ctrl: true, alt: true, shift: true })).toBe('Ctrl+Alt+Shift+Enter')
  })

  it('names special keys', () => {
    expect(vkToString(0x0d)).toBe('Enter')
    expect(vkToString(0x1b)).toBe('Esc')
    expect(vkToString(0x70)).toBe('F1')
    expect(vkToString(0x41)).toBe('A')
  })

  it('defines the three profiles with toggle bindings', () => {
    expect(bindingToAccelerator(HOTKEY_PROFILES.classic.toggle)).toBe('Alt+H')
    expect(bindingToAccelerator(HOTKEY_PROFILES.modern.toggle)).toBe('Alt+\\')
    expect(bindingToAccelerator(HOTKEY_PROFILES.universal.toggle)).toBe('Alt+P')
  })
})
