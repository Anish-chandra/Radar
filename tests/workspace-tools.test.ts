import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  executeWorkspaceTool,
  resolveInside,
  resolveInsideReal,
  runCommand
} from '../src/main/workspace-tools'

let root: string
let ws: string
let outside: string

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'radar-ws-'))
  ws = join(root, 'workspace')
  outside = join(root, 'outside')
  await mkdir(ws)
  await mkdir(outside)
  await writeFile(join(ws, 'inside.txt'), 'inside')
  await writeFile(join(outside, 'secret.txt'), 'SECRET')
  if (process.platform === 'win32') {
    await symlink(outside, join(ws, 'link'), 'junction')
  } else {
    await symlink(outside, join(ws, 'link'), 'dir')
  }
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('workspace sandbox (lexical)', () => {
  it('allows paths inside the workspace', () => {
    expect(resolveInside(ws, 'notes/todo.md')).toBe(resolve(ws, 'notes/todo.md'))
    expect(resolveInside(ws, '.')).toBe(resolve(ws))
  })

  it('rejects parent escapes', () => {
    expect(() => resolveInside(ws, '../secret.txt')).toThrow(/escapes/)
    expect(() => resolveInside(ws, 'a/../../b')).toThrow(/escapes/)
  })

  it('rejects absolute paths outside the workspace', () => {
    expect(() => resolveInside(ws, 'C:/Windows/System32/cmd.exe')).toThrow(/escapes/)
  })
})

describe('workspace sandbox (real execution path)', () => {
  it('reads files inside the workspace', async () => {
    const out = await executeWorkspaceTool({ name: 'read_file', args: { path: 'inside.txt' } }, ws)
    expect(out).toBe('inside')
  })

  it('writes files inside the workspace, creating directories', async () => {
    const out = await executeWorkspaceTool(
      { name: 'write_file', args: { path: 'nested/deep/out.txt', content: 'ok' } },
      ws
    )
    expect(out).toContain('out.txt')
    const back = await executeWorkspaceTool({ name: 'read_file', args: { path: 'nested/deep/out.txt' } }, ws)
    expect(back).toBe('ok')
  })

  it('rejects traversal and absolute outside paths at execution time', async () => {
    await expect(executeWorkspaceTool({ name: 'read_file', args: { path: '../outside/secret.txt' } }, ws)).rejects.toThrow(
      /escapes/
    )
    await expect(
      executeWorkspaceTool({ name: 'write_file', args: { path: 'C:/Windows/evil.txt', content: 'x' } }, ws)
    ).rejects.toThrow(/escapes/)
  })

  it('rejects symlink escapes for read and write', async () => {
    await expect(resolveInsideReal(ws, 'link/secret.txt')).rejects.toThrow(/escapes/)
    await expect(executeWorkspaceTool({ name: 'read_file', args: { path: 'link/secret.txt' } }, ws)).rejects.toThrow(
      /escapes/
    )
    await expect(
      executeWorkspaceTool({ name: 'write_file', args: { path: 'link/evil.txt', content: 'x' } }, ws)
    ).rejects.toThrow(/escapes/)
  })

  it('survives malicious argument types without escaping', async () => {
    await expect(executeWorkspaceTool({ name: 'read_file', args: { path: 42 } }, ws)).rejects.toThrow()
    await expect(executeWorkspaceTool({ name: 'read_file', args: { path: null } }, ws)).rejects.toThrow()
    await expect(executeWorkspaceTool({ name: 'read_file', args: {} }, ws)).rejects.toThrow()
    await expect(
      executeWorkspaceTool({ name: 'read_file', args: { path: { toString: () => '../outside/secret.txt' } } }, ws)
    ).rejects.toThrow(/escapes/)
  })

  // These two tests spawn a real shell; cold CI runners can exceed the 5 s default.
  it('requires a command and runs it with the workspace as cwd', { timeout: 30_000 }, async () => {
    await expect(executeWorkspaceTool({ name: 'run_command', args: {} }, ws)).rejects.toThrow(/needs a command/)
    const cmd = process.platform === 'win32' ? '(Get-Location).Path' : 'pwd'
    const out = await runCommand(cmd, ws)
    // Compare against the canonical long path: Windows may hand out 8.3 names
    // (e.g. RUNNER~1) from os.tmpdir() on CI runners while the shell prints the
    // long form. realpath resolves both to the same location.
    const wsReal = await realpath(ws)
    expect(out.toLowerCase()).toContain(wsReal.toLowerCase())
  })

  it('reports the exit code of failed commands', { timeout: 30_000 }, async () => {
    const out = await runCommand('exit 3', ws)
    expect(out).toContain('exit code 3')
  })
})
