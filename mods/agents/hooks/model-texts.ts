// What the model reads, never the person: the report tool's description, the line added to a subagent's task, and
// the reasons a report is refused (the model reads them as the call's error). English, whatever the person's
// language: models follow it best. The person's texts are in locales/.

/** Why a report is refused. */
export const REPORT_ERRORS = {
  total: 'total must be a whole number of steps, 1 to 1000',
  done: 'done must be a whole number of steps, 0 to total',
  estimate: 'estimate_minutes, when given, is the whole task in minutes, 1 to 1440',
  mainConversation: 'This tool is for subagents.',
} as const

/** The line added to a subagent's task, so that it reports. */
export const REPORT_INSTRUCTION =
  'Progress: when you start, call mcp__agents__report_progress with done 0, the total number of steps of this task and your estimate of the whole task in minutes; then call it again after each step you finish. It only shows your progress to the person, so keep going after it.'

/** What the model reads of the tool. */
export const REPORT_TOOL = {
  name: 'report_progress',
  description:
    'Tells the person watching how far you are in your task, so that they see when it will end. Call it once at the start (done: 0, total: the steps you plan, estimate_minutes: your estimate of the whole task), then after each step you finish (done: the steps finished so far, total: the steps in all, revised if your plan changed). It returns at once and changes nothing else.',
  inputSchema: {
    type: 'object',
    properties: {
      done: { type: 'integer', minimum: 0, description: 'Steps finished so far.' },
      total: { type: 'integer', minimum: 1, description: 'Steps in all, as you now see the task.' },
      estimate_minutes: { type: 'number', minimum: 1, description: 'Your estimate of the whole task, in minutes: on the first call.' },
    },
    required: ['done', 'total'],
    additionalProperties: false,
  },
} as const
