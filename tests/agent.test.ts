import { describe, expect, it } from 'vitest'
import { extractToolFromDetail, parsePlan } from '../src/main/agent-service'

describe('agent plan parser', () => {
  it('parses a fenced JSON plan', () => {
    const text = '```json\n[{"title":"Read file","detail":"read it","tool":"read_file","args":{"path":"a.txt"}}]\n```'
    const plan = parsePlan(text)
    expect(plan).toHaveLength(1)
    expect(plan[0].tool?.name).toBe('read_file')
  })

  it('parses raw JSON arrays embedded in prose', () => {
    const text = 'Here is the plan: [{"title":"List","detail":"","tool":"list_dir","args":{"path":"."}}] done'
    expect(parsePlan(text)[0].tool?.name).toBe('list_dir')
  })

  it('ignores unknown tools and empty plans', () => {
    expect(parsePlan('no plan here')).toEqual([])
    const plan = parsePlan('[{"title":"x","tool":"format_disk","args":{}}]')
    expect(plan[0].tool).toBeUndefined()
  })

  it('caps the plan at 8 steps', () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ title: `step ${i}`, detail: '' }))
    expect(parsePlan(JSON.stringify(items))).toHaveLength(8)
  })

  it('recovers a tool call embedded in the detail text', () => {
    const detail = 'done [{"tool": "write_file", "args": {"path": "a.txt", "content": "x"}}]'
    expect(extractToolFromDetail(detail)).toEqual({
      name: 'write_file',
      args: { path: 'a.txt', content: 'x' }
    })
    const plan = parsePlan(JSON.stringify([{ title: 'Write', detail }]))
    expect(plan[0].tool?.name).toBe('write_file')
  })

  it('ignores unknown embedded tools', () => {
    expect(extractToolFromDetail('[{"tool": "format_disk", "args": {}}]')).toBeUndefined()
  })

  it('keeps a bare tool item without a title', () => {
    const plan = parsePlan('[{"tool": "write_file", "args": {"path": "x.txt", "content": "y"}}]')
    expect(plan).toHaveLength(1)
    expect(plan[0].title).toContain('write_file')
    expect(plan[0].tool?.name).toBe('write_file')
  })
})
