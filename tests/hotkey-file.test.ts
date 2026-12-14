import { describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadHotkeyFile, parseHotkeyFile, saveHotkeyFile } from '../src/main/hotkey-file'

const binding = (vk: number, mods: Partial<{ ctrl: boolean; alt: boolean; shift: boolean }> = {}) => ({
  vk,
  ctrl: !!mods.ctrl,
  alt: !!mods.alt,
  shift: !!mods.shift
})

describe('hotkeys.json compatibility', () => {
  it('parses our canonical schema', () => {
    const parsed = parseHotkeyFile({
      version: 1,
      profile: 'classic',
      bindings: { toggle: binding(0x48, { alt: true }), screenshot: binding(0x53, { alt: true }) }
    })
    expect(parsed?.profile).toBe('classic')
    expect(parsed?.bindings.toggle.alt).toBe(true)
    expect(parsed?.bindings.toggle.vk).toBe(0x48)
  })

  it('parses the flat observed schema and ignores non-hotkey keys', () => {
    const parsed = parseHotkeyFile({
      toggle: binding(0x41, { alt: true }),
      inspect: binding(0x49, { alt: true }),
      telegram: { enabled: true, token: 'SHOULD-NOT-BE-IMPORTED', chatId: '123' },
      chatHistory: { enabled: false },
      interview: { modelPath: 'x', modelArch: 5 },
      paste: binding(0)
    })
    expect(parsed).not.toBeNull()
    expect(Object.keys(parsed!.bindings).sort()).toEqual(['inspect', 'paste', 'toggle'])
    expect(JSON.stringify(parsed)).not.toContain('SHOULD-NOT-BE-IMPORTED')
  })

  it('rejects invalid values and empty files', () => {
    expect(parseHotkeyFile(null)).toBeNull()
    expect(parseHotkeyFile('nope')).toBeNull()
    expect(parseHotkeyFile({})).toBeNull()
    expect(parseHotkeyFile({ toggle: { vk: 999 } })).toBeNull()
    expect(parseHotkeyFile({ toggle: { vk: 'x' } })).toBeNull()
  })

  it('round-trips through disk', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'radar-hk-'))
    try {
      const path = join(dir, 'hotkeys.json')
      const bindings = {
        toggle: binding(0x48, { alt: true }),
        inspect: binding(0x49, { alt: true }),
        screenshot: binding(0x53, { alt: true }),
        send: binding(0x0d, { alt: true }),
        paste: binding(0x56, { ctrl: true }),
        quitDuel: binding(0x51, { alt: true }),
        duel: binding(0x44, { alt: true }),
        duelCapture: binding(0x43, { alt: true, shift: true })
      }
      await saveHotkeyFile(path, 'custom', bindings)
      const loaded = await loadHotkeyFile(path)
      expect(loaded?.bindings.toggle.vk).toBe(0x48)
      expect(loaded?.bindings.paste.ctrl).toBe(true)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
