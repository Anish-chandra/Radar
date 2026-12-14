import type { HotkeyMap, HotkeyProfileName, InstructionProfileId, InstructionSettings, ProviderInfo } from './types'

export const PROVIDERS: ProviderInfo[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    kind: 'openai-compatible',
    baseUrl: 'https://api.openai.com/v1',
    requiresKey: true,
    supportsVision: true,
    defaultModels: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'o4-mini']
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    kind: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    requiresKey: true,
    supportsVision: true,
    defaultModels: ['claude-sonnet-4-5', 'claude-haiku-4-5', 'claude-opus-4-1']
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    kind: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    requiresKey: true,
    supportsVision: true,
    defaultModels: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash']
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    kind: 'openai-compatible',
    baseUrl: 'https://api.deepseek.com/v1',
    requiresKey: true,
    supportsVision: false,
    defaultModels: ['deepseek-chat', 'deepseek-reasoner']
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    kind: 'openai-compatible',
    baseUrl: 'https://openrouter.ai/api/v1',
    requiresKey: true,
    supportsVision: true,
    defaultModels: ['openai/gpt-4o-mini', 'anthropic/claude-sonnet-4.5', 'google/gemini-2.5-flash']
  },
  {
    id: 'ollama',
    name: 'Ollama (local, free)',
    kind: 'ollama',
    baseUrl: 'http://localhost:11434',
    requiresKey: false,
    supportsVision: true,
    defaultModels: ['llama3.2', 'qwen2.5', 'llava']
  }
]

const key = (vk: number, mods: { ctrl?: boolean; alt?: boolean; shift?: boolean } = {}) => ({
  vk,
  ctrl: !!mods.ctrl,
  alt: !!mods.alt,
  shift: !!mods.shift
})

export const HOTKEY_PROFILES: Record<Exclude<HotkeyProfileName, 'custom'>, HotkeyMap> = {
  classic: {
    toggle: key(0x48, { alt: true }), // Alt+H
    inspect: key(0x49, { alt: true }), // Alt+I
    screenshot: key(0x53, { alt: true }), // Alt+S
    send: key(0x0d, { alt: true }), // Alt+Enter
    paste: key(0x56, { ctrl: true }), // Ctrl+V
    quitDuel: key(0x51, { alt: true }), // Alt+Q
    duel: key(0x44, { alt: true }), // Alt+D
    duelCapture: key(0x43, { alt: true, shift: true }), // Alt+Shift+C
    recordToggle: key(0x4c, { ctrl: true, shift: true }) // Ctrl+Shift+L
  },
  modern: {
    toggle: key(0xdc, { alt: true }), // Alt+\
    inspect: key(0xdd, { alt: true }), // Alt+]
    screenshot: key(0xbf, { alt: true }), // Alt+/
    send: key(0x0d, { alt: true }),
    paste: key(0x56, { ctrl: true }),
    quitDuel: key(0x1b, { alt: true }), // Alt+Esc
    duel: key(0xdb, { alt: true }), // Alt+[
    duelCapture: key(0xdb, { alt: true, shift: true }),
    recordToggle: key(0x4c, { ctrl: true, shift: true })
  },
  universal: {
    toggle: key(0x50, { alt: true }), // Alt+P
    inspect: key(0x50, { alt: true, shift: true }), // Alt+Shift+P
    screenshot: key(0x53, { alt: true, shift: true }), // Alt+Shift+S
    send: key(0x0d, { alt: true }),
    paste: key(0x56, { ctrl: true }),
    quitDuel: key(0x51, { alt: true, shift: true }),
    duel: key(0x44, { alt: true, shift: true }),
    duelCapture: key(0x43, { alt: true, shift: true }),
    recordToggle: key(0x4c, { ctrl: true, shift: true })
  }
}

export function bindingToAccelerator(b: { vk: number; ctrl: boolean; alt: boolean; shift: boolean }): string {
  const parts: string[] = []
  if (b.ctrl) parts.push('Ctrl')
  if (b.alt) parts.push('Alt')
  if (b.shift) parts.push('Shift')
  parts.push(vkToString(b.vk))
  return parts.join('+')
}

const VK_NAMES: Record<number, string> = {
  0x08: 'Backspace',
  0x09: 'Tab',
  0x0d: 'Enter',
  0x1b: 'Esc',
  0x20: 'Space',
  0x25: 'Left',
  0x26: 'Up',
  0x27: 'Right',
  0x28: 'Down',
  0x2c: 'PrintScreen',
  0x2e: 'Delete',
  0x5b: 'Super',
  0xba: ';',
  0xbb: '=',
  0xbc: ',',
  0xbd: '-',
  0xbe: '.',
  0xbf: '/',
  0xc0: '`',
  0xdb: '[',
  0xdc: '\\',
  0xdd: ']',
  0xde: "'"
}

export function vkToString(vk: number): string {
  if (VK_NAMES[vk]) return VK_NAMES[vk]
  if (vk >= 0x41 && vk <= 0x5a) return String.fromCharCode(vk)
  if (vk >= 0x30 && vk <= 0x39) return String.fromCharCode(vk)
  if (vk >= 0x60 && vk <= 0x69) return `Num${vk - 0x60}`
  if (vk >= 0x70 && vk <= 0x87) return `F${vk - 0x6f}`
  return `0x${vk.toString(16).toUpperCase()}`
}

export const DEFAULT_SETTINGS_VERSION = 1

/** Safe defaults: disabled and empty, so existing users see no behavior change. */
export const DEFAULT_INSTRUCTIONS: InstructionSettings = {
  ask: { enabled: false, text: '', presetId: 'default' },
  audio: { enabled: false, text: '', presetId: 'default' },
  interview: { enabled: false, text: '', presetId: 'default' }
}

export interface InstructionPreset {
  id: string
  name: string
  text: string
}

export const INSTRUCTION_PRESETS: Record<InstructionProfileId, InstructionPreset[]> = {
  ask: [
    { id: 'default', name: 'Default', text: '' },
    { id: 'concise', name: 'Concise answers', text: 'Keep answers short: at most 3 sentences or 5 bullets unless I ask for detail.' },
    {
      id: 'deep',
      name: 'Deep technical',
      text: 'Explain thoroughly: state assumptions, trade-offs, edge cases and a concrete example. Prefer precise technical detail over analogies.'
    },
    {
      id: 'tutor',
      name: 'Code tutor',
      text: 'Teach step by step: a small example first, then the general rule, then one check-for-understanding question. Explain code line by line when showing it.'
    },
    {
      id: 'reviewer',
      name: 'Code reviewer',
      text: 'Review code rigorously: correctness, security, performance, readability. Rank findings by severity and give concrete fixes.'
    }
  ],
  audio: [
    { id: 'default', name: 'Default', text: '' },
    {
      id: 'verbatim',
      name: 'Verbatim cleanup',
      text: 'Only fix punctuation and obvious casing. Never rephrase, reorder or summarize. Keep every spoken word.'
    },
    {
      id: 'technical',
      name: 'Preserve technical terms',
      text: 'Preserve technical terms, library names, API names, symbols and numbers exactly. Do not "correct" them.'
    },
    {
      id: 'unclear',
      name: 'Mark unclear speech',
      text: 'Mark unintelligible parts as [unclear]. Never guess missing words. Keep the original order of speech.'
    },
    {
      id: 'annotated',
      name: 'Annotated summary',
      text: 'Keep the full transcript, then add one [summary] line at the end. Never change the spoken content.'
    }
  ],
  interview: [
    { id: 'default', name: 'Default', text: '' },
    {
      id: 'star',
      name: 'STAR behavioral',
      text: 'For behavioral questions use STAR: Situation, Task, Action, Result. Stay under 120 words and quantify the result when possible.'
    },
    {
      id: 'cpp',
      name: 'C++ coding',
      text: 'For coding answers give idiomatic modern C++ (C++17/20) with required headers, then state time and space complexity.'
    },
    {
      id: 'step',
      name: 'Step by step',
      text: 'Explain step by step: restate the problem, outline the approach, give the solution, then edge cases.'
    },
    {
      id: 'spoken',
      name: 'Spoken, time-efficient',
      text: 'Answer as if speaking out loud: 60-90 words, no code unless asked, one concrete example.'
    },
    {
      id: 'complexity',
      name: 'Complexity analysis',
      text: 'Always finish with time and space complexity and one likely follow-up question.'
    }
  ]
}

export interface SystemPromptPreset {
  id: string
  name: string
  prompt: string
}

export const SYSTEM_PROMPT_PRESETS: SystemPromptPreset[] = [
  { id: 'default', name: 'Default', prompt: '' },
  {
    id: 'concise',
    name: 'Concise',
    prompt: 'Answer as briefly as possible while remaining correct. Prefer short paragraphs and bullet points.'
  },
  {
    id: 'code',
    name: 'Code',
    prompt:
      'You are a senior software engineer. Give correct, runnable code in fenced blocks with the language tag. ' +
      'Explain only what matters. Point out edge cases and security issues.'
  },
  {
    id: 'explain',
    name: 'Explain simply',
    prompt:
      'Explain concepts in plain language for a smart beginner. Use short analogies, then a concise technical summary.'
  },
  {
    id: 'interview',
    name: 'Interview coach',
    prompt:
      'You are an interview coach. Give structured, concise answers (STAR for behavioral, trade-offs for technical), ' +
      'and add one likely follow-up question.'
  },
  {
    id: 'reviewer',
    name: 'Code reviewer',
    prompt:
      'Review code rigorously for correctness, security, performance and clarity. Rank findings by severity and ' +
      'suggest concrete fixes.'
  },
  { id: 'custom', name: 'Custom…', prompt: '' }
]
