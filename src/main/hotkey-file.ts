import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { HotkeyAction, HotkeyMap, HotkeyProfileName } from '@shared/types'

export interface HotkeyFile {
  version: 1
  profile: HotkeyProfileName
  bindings: HotkeyMap
}

const ACTIONS: HotkeyAction[] = [
  'toggle',
  'inspect',
  'screenshot',
  'send',
  'paste',
  'quitDuel',
  'duel',
  'duelCapture',
  'recordToggle'
]

/**
 * Accepts our {version, profile, bindings} file and the flat schema observed in
 * the original hotkeys.json. Only the eight hotkey actions are imported:
 * unrelated keys (telegram credentials, chatHistory, interview) are ignored
 * and never copied or logged.
 */
export function parseHotkeyFile(raw: unknown): HotkeyFile | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const obj = raw as Record<string, unknown>
  const source =
    typeof obj.bindings === 'object' && obj.bindings !== null
      ? (obj.bindings as Record<string, unknown>)
      : obj
  const bindings: Partial<Record<HotkeyAction, { vk: number; ctrl: boolean; alt: boolean; shift: boolean }>> = {}
  for (const action of ACTIONS) {
    const b = source[action]
    if (typeof b !== 'object' || b === null) continue
    const bb = b as Record<string, unknown>
    const vk = Number(bb.vk)
    if (!Number.isInteger(vk) || vk < 0 || vk > 255) continue
    bindings[action] = { vk, ctrl: bb.ctrl === true, alt: bb.alt === true, shift: bb.shift === true }
  }
  if (Object.keys(bindings).length === 0) return null
  const profile = ['classic', 'modern', 'universal', 'custom'].includes(String(obj.profile))
    ? (obj.profile as HotkeyProfileName)
    : 'custom'
  return { version: 1, profile, bindings: bindings as HotkeyMap }
}

export async function loadHotkeyFile(path: string): Promise<HotkeyFile | null> {
  try {
    return parseHotkeyFile(JSON.parse(await readFile(path, 'utf8')))
  } catch {
    return null
  }
}

export async function saveHotkeyFile(
  path: string,
  profile: HotkeyProfileName,
  bindings: HotkeyMap
): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const data: HotkeyFile = { version: 1, profile, bindings }
  const tmp = `${path}.tmp`
  await writeFile(tmp, JSON.stringify(data, null, 2), 'utf8')
  await rename(tmp, path)
}
