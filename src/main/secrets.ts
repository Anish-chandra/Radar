import { app, safeStorage } from 'electron'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { SecretName, SecretStatus } from '@shared/types'

interface VaultFile {
  version: 1
  encrypted: boolean
  entries: Record<string, string>
}

/**
 * API keys are encrypted at rest with Electron safeStorage (DPAPI on Windows,
 * Keychain on macOS, libsecret on Linux). Plaintext is only used as a last
 * resort when the OS keyring is unavailable, and the vault records that.
 */
export class SecretStore {
  private file: string
  private data: VaultFile = { version: 1, encrypted: true, entries: {} }

  constructor() {
    this.file = join(app.getPath('userData'), 'secrets.enc.json')
  }

  async load(): Promise<void> {
    try {
      this.data = JSON.parse(await readFile(this.file, 'utf8')) as VaultFile
    } catch {
      this.data = { version: 1, encrypted: true, entries: {} }
    }
  }

  status(): SecretStatus[] {
    const providers: SecretName[] = ['openai', 'anthropic', 'gemini', 'deepseek', 'openrouter', 'ollama']
    return providers.map((provider) => ({ provider, hasKey: provider in this.data.entries }))
  }

  hasKey(name: SecretName): boolean {
    return name in this.data.entries
  }

  getKey(name: SecretName): string | undefined {
    const raw = this.data.entries[name]
    if (!raw) return undefined
    try {
      if (this.data.encrypted && safeStorage.isEncryptionAvailable()) {
        return safeStorage.decryptString(Buffer.from(raw, 'base64'))
      }
      return Buffer.from(raw, 'base64').toString('utf8')
    } catch {
      return undefined
    }
  }

  async setKey(name: SecretName, key: string): Promise<void> {
    const canEncrypt = safeStorage.isEncryptionAvailable()
    this.data.encrypted = canEncrypt
    this.data.entries[name] = canEncrypt
      ? safeStorage.encryptString(key).toString('base64')
      : Buffer.from(key, 'utf8').toString('base64')
    await this.save()
  }

  async clearKey(name: SecretName): Promise<void> {
    delete this.data.entries[name]
    await this.save()
  }

  private async save(): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp`
    await writeFile(tmp, JSON.stringify(this.data), 'utf8')
    await rename(tmp, this.file)
  }
}
