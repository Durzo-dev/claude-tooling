// What the model reads, never the person: the report tool's description, the line added to a subagent's task, and
// the reasons a report is refused (the model reads them as the call's error). English, whatever the person's
// language: models follow it best. The person's texts are in locales/.

/** What a report's call answers: the model reads it as the tool's result. */
export const reportNoted = (done: number, total: number): string => `noted: ${done}/${total}`

/** Why a report is refused. */
export const REPORT_ERRORS = {
  total: 'total must be a whole number of steps, 1 to 1000',
  done: 'done must be a whole number of steps, 0 to total',
  estimate: 'estimate_minutes, when given, is the whole task in minutes, 1 to 1440',
  steps: 'steps, when given, names every step in order: as many names as total, each a few words (1 to 120 characters)',
  mainConversation: 'No request is under way to report on.',
} as const

/**
 * The line added to a subagent's task, so that it reports. Its first words make it a no-op for an agent with a
 * fixed set of tools (a guide, a search agent): the tool is not among them, and such an agent was seen to say so.
 */
export const REPORT_INSTRUCTION =
  'Progress: if you have the tool mcp__agents__report_progress (an agent with a fixed set of tools may not; then skip this), call it when you start, with done 0, the total number of steps of this task, their names (steps, a few words each) and your estimate of the whole task in minutes; then again after each step you finish (with steps again if your plan changed). It only shows your progress to the person, so keep going after it.'

/** What the model reads of the tool. */
export const REPORT_TOOL = {
  name: 'report_progress',
  description:
    'Tells the person watching how far you are in your task, so that they see when it will end. Call it once at the start (done: 0, total: the steps you plan, steps: their names, estimate_minutes: your estimate of the whole task), then after each step you finish (done: the steps finished so far, total: the steps in all, revised if your plan changed, with steps again then). It returns at once and changes nothing else.',
  inputSchema: {
    type: 'object',
    properties: {
      done: { type: 'integer', minimum: 0, description: 'Steps finished so far.' },
      total: { type: 'integer', minimum: 1, description: 'Steps in all, as you now see the task.' },
      estimate_minutes: { type: 'number', minimum: 1, description: 'Your estimate of the whole task, in minutes: on the first call.' },
      steps: { type: 'array', items: { type: 'string' }, description: 'The names of all the steps, in order, a few words each: on the first call, and again when the plan changes.' },
    },
    required: ['done', 'total'],
    additionalProperties: false,
  },
} as const

/** The section added to the main conversation's system prompt: one report, for its own estimate; its task list gives the steps. */
export const MAIN_INSTRUCTION =
  'Progress: if you have the tool mcp__agents__report_progress, then when you start on a request that is work (more than a short answer), call it once, with done 0, total the steps of your task list and estimate_minutes your estimate of the whole request. Your task list then reports each step: no need to call it again.'
/** The id of that section. */
export const MAIN_SECTION_ID = 'agents:progress'
