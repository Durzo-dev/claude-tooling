// The decisions of the dependencies row, with no engine. The monthly check (tools/deps, run by the maintainer
// only) writes dictee/data/deps/report.json: without that file there is no row.
import type { DepsView } from '../types'
import { inClone } from './update'

/** A file of the check in the clone; the only folder the row reads or opens. */
export const reportFile = (root: string, name: 'report.json' | 'report.html'): string => inClone(root, 'dictee', 'data', 'deps', name)

/** Whether a report is later than the one put off (nothing put off: it is); a report without a date is not. */
export function isLaterReport(date: string, dismissed: unknown): boolean {
  const written = Date.parse(date)
  const putOff = typeof dismissed === 'string' ? Date.parse(dismissed) : Number.NaN

  return !Number.isNaN(written) && (Number.isNaN(putOff) || written > putOff)
}

/**
 * The row of a report (the text of report.json), or null: not a report, not later than the one put off, or nothing
 * new in it (no candidate and no failure; what was set apart without a download is no candidate).
 */
export function depsView(text: unknown, dismissed: unknown): DepsView | null {
  let report: { date?: unknown; retained?: unknown; toDecide?: unknown; rejected?: unknown; notMeasured?: unknown; failure?: unknown }

  try {
    report = JSON.parse(String(text)) ?? {}
  } catch {
    return null
  }

  const { date, failure } = report

  if (typeof date !== 'string' || !isLaterReport(date, dismissed)) {
    return null
  }

  const list = (value: unknown): { status?: unknown }[] => (Array.isArray(value) ? value : [])
  const view: DepsView = {
    date,
    tested: list(report.retained).length + list(report.toDecide).length,
    // The failed ones are listed there too: they are told by `failure`.
    rejected: list(report.rejected).filter(item => item?.status !== 'failed').length,
    notMeasured: list(report.notMeasured).length,
    failure: typeof failure === 'string' ? (failure.trim().split(/\r?\n/).at(-1) || null) : null,
  }

  return view.failure !== null || view.tested + view.rejected + view.notMeasured > 0 ? view : null
}

/** The counts the row's title lists, as text keys; what was not measured is said only when there is nothing else. */
export function depsCounts({ tested, rejected, notMeasured }: DepsView): { key: string; n: number }[] {
  const counts = [
    { key: tested === 1 ? 'deps.tested.one' : 'deps.tested.many', n: tested },
    { key: rejected === 1 ? 'deps.rejected.one' : 'deps.rejected.many', n: rejected },
  ].filter(count => count.n > 0)

  return counts.length > 0 ? counts : [{ key: notMeasured === 1 ? 'deps.notMeasured.one' : 'deps.notMeasured.many', n: notMeasured }]
}
