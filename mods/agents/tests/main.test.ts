import { expect, test } from 'claude-code/testing'

import { MAIN_ID, mainAgent, nextPlan, PLAN_TOOL, planProgress, planSteps, reportsAfterPlan, withEstimateSection } from '../hooks/main'
import type { PlanItem } from '../hooks/main'
import { MAIN_INSTRUCTION, MAIN_SECTION_ID } from '../hooks/model-texts'

const items = (statuses: PlanItem['status'][]): PlanItem[] => statuses.map((status, index) => ({ content: `step ${index + 1}`, status }))

test('the task list follows the app: items replace it, advance moves on, done and start set steps', () => {
  const plan = nextPlan([], { items: [{ content: 'a', status: 'in_progress' }, { content: 'b', status: 'pending' }, { content: 'c', status: 'weird' }, { nope: 1 }] })
  expect(plan).toEqual([{ content: 'a', status: 'in_progress' }, { content: 'b', status: 'pending' }, { content: 'c', status: 'pending' }])
  expect(nextPlan(plan, { advance: true }).map(item => item.status)).toEqual(['completed', 'in_progress', 'pending'])
  expect(nextPlan(plan, { done: [1, 2], start: 3 }).map(item => item.status)).toEqual(['completed', 'completed', 'in_progress'])
  // A call it cannot read leaves the list, and the list given is not changed.
  expect(nextPlan(plan, { done: [9], start: 0 })).toEqual(plan)
  expect(plan[0]!.status).toBe('in_progress')
})

test('progress: steps done and in all, the step at hand (in progress, else the next pending)', () => {
  expect(planProgress(items(['completed', 'in_progress', 'pending']))).toEqual({ done: 1, total: 3, step: 'step 2' })
  expect(planProgress(items(['completed', 'pending']))).toEqual({ done: 1, total: 2, step: 'step 2' })
  expect(planProgress(items(['completed']))).toEqual({ done: 1, total: 1, step: null })
  expect(planProgress([])).toEqual({ done: 0, total: 0, step: null })
})

test('a change of the counts is one report; a list with the same counts, or none, is none', () => {
  const once = reportsAfterPlan([], items(['in_progress', 'pending']), 10)
  expect(once).toEqual([{ at: 10, done: 0, total: 2 }])
  expect(reportsAfterPlan(once, items(['in_progress', 'pending']), 20)).toEqual(once)
  expect(reportsAfterPlan(once, items(['completed', 'in_progress']), 30).at(-1)).toEqual({ at: 30, done: 1, total: 2 })
  expect(reportsAfterPlan([], [], 40)).toEqual([])
})

test('the main conversation as an agent: its step after its label, running until its turn ends', () => {
  const running = mainAgent({ turnId: 't', startTime: 5, endedAt: null, plan: items(['in_progress']) }, { tokens: 1000, window: 200_000 }, 'Main conversation', 'claude-opus-5-5')
  expect(running).toMatchObject({ id: MAIN_ID, description: 'Main conversation · step 1', status: 'running', taskStatus: 'running', startTime: 5, tokenCount: 1000, contextWindowSize: 200_000, model: 'claude-opus-5-5' })
  const ended = mainAgent({ turnId: 't', startTime: 5, endedAt: 9, plan: [] }, { tokens: 0, window: undefined }, 'Main conversation', undefined)
  expect(ended).toMatchObject({ description: 'Main conversation', status: 'completed', lastRequest: { at: 9 } })
})

test('the estimate is asked of the main conversation once, in its own prompt only', () => {
  const base = [{ id: 'engine', text: 'You are Claude.', scope: 'shared' as const }]
  const section = { id: MAIN_SECTION_ID, text: MAIN_INSTRUCTION }
  const main = withEstimateSection(base, ['Bash', PLAN_TOOL], section)
  expect(main.map(one => one.id)).toEqual(['engine', MAIN_SECTION_ID])
  expect(main.at(-1)).toEqual({ id: MAIN_SECTION_ID, text: MAIN_INSTRUCTION, scope: 'session' })
  expect(withEstimateSection(main, ['Bash', PLAN_TOOL], section)).toHaveLength(2)
  expect(withEstimateSection(base, ['Bash'], section).map(one => one.id)).toEqual(['engine'])
})

test('the main conversation\'s steps by name: its task list, the one at hand in progress, else the next pending', () => {
  expect(planSteps(items(['completed', 'in_progress', 'pending']))).toEqual({ names: ['step 1', 'step 2', 'step 3'], current: 1 })
  expect(planSteps(items(['completed', 'pending']))).toEqual({ names: ['step 1', 'step 2'], current: 1 })
  expect(planSteps(items(['completed', 'completed']))).toEqual({ names: ['step 1', 'step 2'], current: 2 })
  expect(planSteps([])).toBeNull()
})
