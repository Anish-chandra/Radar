import { app } from 'electron'
import type { UpdateInfo } from '@shared/types'
import { compareVersions } from '@shared/version'

/**
 * Local version badge plus an optional check against OUR OWN GitHub releases.
 * Never contacts the vendor endpoint and never runs an auto-updater: it only
 * reports the latest release and lets the user open its page.
 */
export async function checkForUpdates(repo: string): Promise<UpdateInfo> {
  const currentVersion = app.getVersion()
  if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    return { currentVersion, error: 'Set a GitHub releases repository (owner/name) in Settings.' }
  }
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { 'User-Agent': 'radar-desktop', Accept: 'application/vnd.github+json' }
    })
    if (!res.ok) {
      return { currentVersion, error: `GitHub returned HTTP ${res.status}` }
    }
    const data = (await res.json()) as { tag_name?: string; html_url?: string }
    const latestVersion = (data.tag_name ?? '').replace(/^v/i, '') || undefined
    return {
      currentVersion,
      latestVersion,
      available: latestVersion ? compareVersions(latestVersion, currentVersion) > 0 : undefined,
      url: data.html_url
    }
  } catch (err) {
    return { currentVersion, error: `Could not reach GitHub: ${String(err)}` }
  }
}
