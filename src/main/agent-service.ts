import { randomUUID } from 'node:crypto'
import type { AgentStartRequest, AgentStep, AgentToolCall, AppSettings } from '@shared/types'
import { AppError, serializeError } from './errors'
import type { AiService } from './ai-service'
import { executeWorkspaceTool } from './workspace-tools'

const PLAN_SYSTEM = [
  'You are an autonomous desktop agent. Break the task into a short plan of concrete steps.',
  'Reply ONLY with a JSON array. Each item: {"title": string, "detail": string, "tool"?: "list_dir"|"read_file"|"write_file"|"run_command", "args"?: object}.',
  'Tool args: list_dir {path}, read_file {path}, write_file {path, content}, run_command {command}.',
  'Paths are relative to the workspace root. Use at most 8 steps. Prefer reading before writing.',
  'For analysis-only steps omit "tool".'
].join('\n')

interface PlannedStep {
  title: string
  detail: string
  tool?: AgentToolCall
}

const TOOL_NAMES = ['list_dir', 'read_file', 'write_file', 'run_command'] as const

/**
 * Some small models put the tool call inside the step's detail text as
 * `[{"tool": "write_file", "args": {...}}]` instead of the structured fields.
 * Recover it instead of dropping the step's action.
 */
export function extractToolFromDetail(detail: string): AgentToolCall | undefined {
  const match = /\[\s*\{\s*"tool"\s*:\s*"([a-z_]+)"\s*,\s*"args"\s*:\s*(\{[\s\S]*?\})\s*\}\s*\]/.exec(detail)
  if (!match) return undefined
  const name = match[1] as (typeof TOOL_NAMES)[number]
  if (!TOOL_NAMES.includes(name)) return undefined
  try {
    return { name, args: JSON.parse(match[2]) as Record<string, unknown> }
  } catch {
    return undefined
  }
}

export function parsePlan(text: string): PlannedStep[] {
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)
  const candidate = fence ? fence[1] : text
  const start = candidate.indexOf('[')
  const end = candidate.lastIndexOf(']')
  if (start < 0 || end <= start) return []
  try {
    const raw = JSON.parse(candidate.slice(start, end + 1)) as unknown
    if (!Array.isArray(raw)) return []
    const out: PlannedStep[] = []
    for (const item of raw) {
      if (typeof item !== 'object' || item === null) continue
      const o = item as Record<string, unknown>
      const title = typeof o.title === 'string' ? o.title : ''
      const detail =
        typeof o.detail === 'string' ? o.detail : typeof o.description === 'string' ? o.description : ''
      const toolName = o.tool
      let tool: AgentToolCall | undefined
      if (TOOL_NAMES.includes(toolName as (typeof TOOL_NAMES)[number])) {
        tool = { name: toolName as (typeof TOOL_NAMES)[number], args: (o.args as Record<string, unknown>) ?? {} }
      } else {
        // Small models sometimes embed the call in text or emit a bare tool item.
        tool = extractToolFromDetail(detail) ?? extractToolFromDetail(JSON.stringify(o))
      }
      if (!title && !tool) continue
      out.push({ title: title || `Run ${tool!.name}`, detail, tool })
    }
    return out.slice(0, 8)
  } catch {
    return []
  }
}

export class AgentService {
  private approvals = new Map<string, (approved: boolean) => void>()
  private stopped = false
  private running = false

  constructor(
    private ai: AiService,
    private getSettings: () => AppSettings,
    private sendStep: (step: AgentStep) => void,
    private sendDone: (payload: { stopped: boolean; summary: string }) => void
  ) {}

  get isRunning(): boolean {
    return this.running
  }

  approve(stepId: string, approved: boolean): void {
    this.approvals.get(stepId)?.(approved)
    this.approvals.delete(stepId)
  }

  stop(): void {
    this.stopped = true
    for (const [id, resolveApproval] of this.approvals) {
      resolveApproval(false)
      this.approvals.delete(id)
    }
  }

  async start(req: AgentStartRequest): Promise<void> {
    if (this.running) throw new AppError('invalid_request', 'An agent task is already running.')
    this.running = true
    this.stopped = false
    const workspace = this.getSettings().agent.workspace
    let summary = ''
    try {
      const planText = await this.ai.complete({
        system: PLAN_SYSTEM,
        messages: [
          {
            role: 'user',
            content: `Workspace: ${workspace}\nTask: ${req.task}\n\nReturn the JSON plan.`
          }
        ],
        provider: req.provider,
        model: req.model
      })
      let plan = parsePlan(planText)
      if (plan.length === 0) {
        plan = [{ title: 'Analyze the request', detail: planText.slice(0, 4000) }]
      }

      const executed: { step: AgentStep; output: string }[] = []
      for (let i = 0; i < plan.length; i++) {
        if (this.stopped) break
        const planned = plan[i]
        const step: AgentStep = {
          id: randomUUID(),
          index: i,
          title: planned.title,
          detail: planned.detail,
          status: 'running',
          tool: planned.tool
        }
        this.sendStep(step)

        if (!planned.tool) {
          step.status = 'done'
          step.output = planned.detail
          this.sendStep(step)
          executed.push({ step, output: planned.detail })
          continue
        }

        const needsApproval = this.needsApproval(planned.tool)
        if (needsApproval) {
          step.status = 'awaiting_approval'
          this.sendStep(step)
          const approved = await new Promise<boolean>((res) => this.approvals.set(step.id, res))
          if (!approved) {
            step.status = 'denied'
            this.sendStep(step)
            executed.push({ step, output: 'Denied by user.' })
            continue
          }
          step.status = 'running'
          this.sendStep(step)
        }

        try {
          const output = await executeWorkspaceTool(planned.tool, workspace)
          step.status = 'done'
          step.output = output
          this.sendStep(step)
          executed.push({ step, output })
        } catch (err) {
          const e = serializeError(err)
          step.status = 'error'
          step.output = e.message
          this.sendStep(step)
          executed.push({ step, output: `ERROR: ${e.message}` })
        }
      }

      if (!this.stopped && executed.length > 0) {
        try {
          summary = await this.ai.complete({
            system:
              'Summarize the completed agent task for the user: what was done, what changed on disk, and any errors. Be brief and factual.',
            messages: [
              {
                role: 'user',
                content:
                  `Task: ${req.task}\n\nSteps and outputs:\n` +
                  executed.map((e) => `- ${e.step.title} [${e.step.status}]\n  ${e.output.slice(0, 1500)}`).join('\n')
              }
            ],
            provider: req.provider,
            model: req.model
          })
        } catch (err) {
          summary = `Task finished, but the summary failed: ${serializeError(err).message}`
        }
      }
    } catch (err) {
      summary = `Agent failed: ${serializeError(err).message}`
    } finally {
      this.running = false
      this.sendDone({ stopped: this.stopped, summary })
    }
  }

  private needsApproval(tool: AgentToolCall): boolean {
    if (tool.name === 'write_file' || tool.name === 'run_command') return true
    return !this.getSettings().agent.autoApproveReads
  }
}
