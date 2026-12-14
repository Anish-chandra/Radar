import { spawn } from 'node:child_process'
import { mkdir, readdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { AgentToolCall } from '@shared/types'
import { AppError } from './errors'

/**
 * Lexical workspace sandbox: resolves a path and refuses anything outside the
 * root. Used as the first pass; `resolveInsideReal` adds symlink resolution.
 */
export function resolveInside(root: string, p: string): string {
  const rootAbs = resolve(root)
  const target = resolve(rootAbs, p)
  const rel = relative(rootAbs, target)
  if (rel === '') return target
  if (rel.startsWith('..') || isAbsolute(rel) || rel.split(sep)[0] === '..') {
    throw new AppError('invalid_request', `Path escapes the workspace: ${p}`)
  }
  return target
}

/**
 * Symlink-aware sandbox check. The nearest existing ancestor of the target is
 * canonicalized; it must live inside the canonical workspace. Non-existent
 * trailing segments are re-appended (creation is then done by the caller).
 *
 * Residual risk: a concurrent swap of a directory for a symlink between this
 * check and the file operation (TOCTOU) is not eliminated by Node's path APIs.
 */
export async function resolveInsideReal(root: string, p: string): Promise<string> {
  const rootReal = await realpath(root)
  const target = resolveInside(rootReal, p)
  const missing: string[] = []
  let probe = target
  for (;;) {
    try {
      const real = await realpath(probe)
      const joined = missing.length > 0 ? join(real, ...missing.slice().reverse()) : real
      const rel = relative(rootReal, joined)
      if (rel !== '' && (rel.startsWith('..') || isAbsolute(rel))) {
        throw new AppError('invalid_request', `Path escapes the workspace (symlink): ${p}`)
      }
      return joined
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code
      if (code !== 'ENOENT') throw err
      const parent = dirname(probe)
      if (parent === probe) throw new AppError('invalid_request', `Unresolvable path: ${p}`)
      missing.push(basename(probe))
      probe = parent
    }
  }
}

/**
 * The real execution path for agent tools. AgentService calls this after
 * approval, and integration tests call it directly with adversarial input.
 */
export async function executeWorkspaceTool(tool: AgentToolCall, workspace: string): Promise<string> {
  await mkdir(workspace, { recursive: true })
  switch (tool.name) {
    case 'list_dir': {
      const dir = await resolveInsideReal(workspace, String(tool.args.path ?? '.'))
      const entries = await readdir(dir, { withFileTypes: true })
      return entries
        .slice(0, 500)
        .map((e) => `${e.name}${e.isDirectory() ? '/' : ''}`)
        .join('\n')
    }
    case 'read_file': {
      const file = await resolveInsideReal(workspace, String(tool.args.path ?? ''))
      const content = await readFile(file, 'utf8')
      return content.slice(0, 100_000)
    }
    case 'write_file': {
      const file = await resolveInsideReal(workspace, String(tool.args.path ?? ''))
      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, String(tool.args.content ?? ''), 'utf8')
      return `Wrote ${file}`
    }
    case 'run_command': {
      const command = String(tool.args.command ?? '')
      if (!command) throw new AppError('invalid_request', 'run_command needs a command')
      return await runCommand(command, workspace)
    }
    default:
      throw new AppError('invalid_request', `Unknown tool ${String((tool as AgentToolCall).name)}`)
  }
}

export function runCommand(command: string, cwd: string): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    const isWin = process.platform === 'win32'
    const child = isWin
      ? spawn('powershell.exe', ['-NoProfile', '-Command', command], { cwd, windowsHide: true })
      : spawn('/bin/sh', ['-c', command], { cwd })
    let output = ''
    const append = (d: Buffer): void => {
      output += d.toString()
      if (output.length > 40_000) output = output.slice(-40_000)
    }
    child.stdout.on('data', append)
    child.stderr.on('data', append)
    const timer = setTimeout(() => {
      child.kill()
      output += '\n[timed out after 120s]'
    }, 120_000)
    child.on('error', (err) => {
      clearTimeout(timer)
      reject(err)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolvePromise(`exit code ${code}\n${output || '(no output)'}`)
    })
  })
}
