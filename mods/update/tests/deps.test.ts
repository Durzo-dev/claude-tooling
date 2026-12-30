import { expect, test } from 'claude-code/testing'

import { depsCounts, depsView, isLaterReport, reportFile } from '../hooks/deps'

const DATE = '2026-12-30T11:19:13.551Z'
const report = (content: Record<string, unknown> = {}) =>
  JSON.stringify({ date: DATE, retained: [], toDecide: [], rejected: [], notMeasured: [], excluded: [], failure: null, ...content })
const one = { retained: [{ status: 'retained' }] }

test('only a report later than the one put off shows: not the same one, nor an earlier one', () => {
  expect(isLaterReport(DATE, undefined)).toBe(true)
  expect(isLaterReport(DATE, null)).toBe(true)
  expect(isLaterReport(DATE, DATE)).toBe(false)
  expect(isLaterReport(DATE, '2026-12-30T11:19:13.550Z')).toBe(true)
  expect(isLaterReport(DATE, '2026-12-30T11:19:13.552Z')).toBe(false)
  // Dates are compared as instants, not as texts.
  expect(isLaterReport('2026-12-30T12:00:00+02:00', '2026-12-30T11:00:00Z')).toBe(false)
  expect(isLaterReport('not a date', undefined)).toBe(false)
  expect(depsView(report(one), DATE)).toBeNull()
  expect(depsView(report(one), '2026-11-01T03:00:00.000Z')).not.toBeNull()
})

test('what was tested, rejected and not measured is counted; a failed candidate is a failure, not a rejection', () => {
  const found = report({
    retained: [{ status: 'retained' }],
    toDecide: [{ status: 'to-decide' }],
    rejected: [{ status: 'rejected' }, { status: 'failed' }],
    notMeasured: [{ status: 'not-measured' }],
    failure: 'Gemma: first line\nllama-server does not start\n',
  })

  expect(depsView(found, undefined)).toEqual({ date: DATE, tested: 2, rejected: 1, notMeasured: 1, failure: 'llama-server does not start' })
})

test('nothing new is no row: no candidate, only archives set apart or sources not read', () => {
  expect(depsView(report(), undefined)).toBeNull()
  expect(depsView(report({ excluded: [{ name: 'x' }], sourceErrors: [{ source: 'llama', error: 'x' }], previousBranches: ['b'] }), undefined)).toBeNull()
  expect(depsView(report({ failure: 'no network' }), undefined)).not.toBeNull()
  expect(depsView(report({ notMeasured: [{}] }), undefined)).not.toBeNull()
})

test('what is not a report is no row', () => {
  for (const text of ['en', '', 'null', '{}', '[]', '{"retained":[{}]}', undefined]) {
    expect(depsView(text, undefined)).toBeNull()
  }
})

test('the title lists tested and rejected, and what was not measured only when there is nothing else', () => {
  const view = { date: DATE, tested: 0, rejected: 0, notMeasured: 0, failure: null }

  expect(depsCounts({ ...view, tested: 2, rejected: 1, notMeasured: 3 })).toEqual([{ key: 'deps.tested.many', n: 2 }, { key: 'deps.rejected.one', n: 1 }])
  expect(depsCounts({ ...view, tested: 1 })).toEqual([{ key: 'deps.tested.one', n: 1 }])
  expect(depsCounts({ ...view, rejected: 2, notMeasured: 1 })).toEqual([{ key: 'deps.rejected.many', n: 2 }])
  expect(depsCounts({ ...view, notMeasured: 1 })).toEqual([{ key: 'deps.notMeasured.one', n: 1 }])
  expect(depsCounts({ ...view, notMeasured: 2 })).toEqual([{ key: 'deps.notMeasured.many', n: 2 }])
})

test('the report is in the Dictée data of the clone', () => {
  expect(reportFile('/clone', 'report.json')).toBe('/clone/dictee/data/deps/report.json')
  expect(reportFile('D:\\clone', 'report.html')).toBe('D:\\clone\\dictee\\data\\deps\\report.html')
})
