// The main conversation as one more line of the band: the pure part, tested alone.
//
// The main conversation is no agent of $.agent.list(): it is followed by its turns (turn.start, turn.complete
// with no agentId) and by its task list, the steps it keeps with the app's plan tool. Each change of the steps
// done is one progress report, so its end is estimated as an agent's is (progress.ts), with no call of its own;
// its own estimate comes from one call of the report tool, which a section of its system prompt asks for.
import type { MainState, PlanItem, Report, StepList } from '../types'
import type { AgentLike } from './rows'

/** The app's task-list tool, which the main conversation calls; a subagent has none. */
export const PLAN_TOOL = 'mcp__ccd_turn__update_plan'
/** The main conversation's line, among the agents' ids. */
export const MAIN_ID = 'main'

export type { MainState, PlanItem }

const isStatus = (value: unknown): value is PlanItem['status'] => value === 'pending' || value === 'in_progress' || value === 'completed'

/**
 * The task list after one call of the plan tool, as the app reads it: `items` replace the list; `advance`
 * completes the step in progress and starts the next pending one; `done` (1-based) completes those steps;
 * `start` puts that one in progress. A call it cannot read leaves the list as it was.
 */
export function nextPlan(plan: readonly PlanItem[], input: Record<string, unknown>): PlanItem[] {
  let next = plan.map(item => ({ ...item }))

  if (Array.isArray(input.items)) {
    next = input.items
      .filter((item): item is { content: string; status: unknown } => typeof item === 'object' && item !== null && typeof (item as { content?: unknown }).content === 'string')
      .map(item => ({ content: item.content, status: isStatus(item.status) ? item.status : 'pending' }))
  }

  if (Array.isArray(input.done)) {
    for (const position of input.done) {
      if (Number.isInteger(position) && next[(position as number) - 1]) next[(position as number) - 1]!.status = 'completed'
    }
  }

  if (input.advance === true) {
    const current = next.findIndex(item => item.status === 'in_progress')
    if (current >= 0) next[current]!.status = 'completed'
    const following = next.findIndex((item, index) => index > current && item.status === 'pending')
    if (following >= 0) next[following]!.status = 'in_progress'
  }

  if (Number.isInteger(input.start) && next[(input.start as number) - 1]) {
    next[(input.start as number) - 1]!.status = 'in_progress'
  }

  return next
}

/** Steps done and in all, and the step at hand (the one in progress, else the next pending one). */
export function planProgress(plan: readonly PlanItem[]): { done: number; total: number; step: string | null } {
  const step = plan.find(item => item.status === 'in_progress') ?? plan.find(item => item.status === 'pending')

  return { done: plan.filter(item => item.status === 'completed').length, total: plan.length, step: step?.content ?? null }
}

/** The main conversation's steps by name: its task list, the one at hand the one in progress, else the next pending. */
export function planSteps(plan: readonly PlanItem[]): StepList | null {
  if (plan.length === 0) {
    return null
  }

  const inProgress = plan.findIndex(item => item.status === 'in_progress')
  const pending = plan.findIndex(item => item.status === 'pending')

  return { names: plan.map(item => item.content), current: inProgress >= 0 ? inProgress : pending >= 0 ? pending : plan.length }
}

/**
 * The reports with what a change of the task list says: a new report when the steps done or in all moved,
 * none otherwise (a list rewritten with the same counts, a call that changed nothing).
 */
export function reportsAfterPlan(reports: readonly Report[], plan: readonly PlanItem[], at: number): Report[] {
  const { done, total } = planProgress(plan)
  const last = reports.at(-1)

  if (total === 0 || (last && last.done === done && last.total === total)) {
    return [...reports]
  }

  return [...reports, { at, done, total }]
}

/**
 * The main conversation as the band's agents are: running while its turn runs, its task the step at hand
 * after `label` ("Conversation"), its context the session's.
 */
export function mainAgent(main: MainState, context: { tokens: number; window: number | undefined }, label: string, model: string | undefined): AgentLike {
  const { step } = planProgress(main.plan)
  const running = main.endedAt === null

  return {
    id: MAIN_ID,
    description: step ? `${label} · ${step}` : label,
    status: running ? 'running' : 'completed',
    taskStatus: running ? 'running' : 'completed',
    label: '',
    startTime: main.startTime,
    tokenCount: context.tokens,
    contextWindowSize: context.window,
    model,
    lastRequest: main.endedAt === null ? undefined : { at: main.endedAt },
  } as AgentLike
}

/**
 * The system prompt's sections with the request for an estimate added last, as a section of the session:
 * only in the main conversation's prompt (the one that offers the task-list tool), and once.
 */
export function withEstimateSection<S extends { id: string; text: string; scope: 'shared' | 'session' }>(
  sections: readonly S[],
  tools: readonly string[],
  section: { id: string; text: string },
): (S | { id: string; text: string; scope: 'session' })[] {
  if (!tools.includes(PLAN_TOOL) || sections.some(one => one.id === section.id)) {
    return [...sections]
  }

  return [...sections, { ...section, scope: 'session' as const }]
}
