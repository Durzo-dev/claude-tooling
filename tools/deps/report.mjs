// The report of the monthly dependency check, with no file: report.json (read by the update mod), report.html
// (the table, and the side-by-side page of a new language model) and the note of the maintainer's task list.
// English and French; the language is the system's.

import { reasonText } from './reasons.mjs';

// The first candidate that failed, as the report names a failure when the run itself went to its end.
const failedLine = (run, language) => {
  const failed = run.candidates.find((item) => item.decision?.status === 'failed');
  return failed ? `${failed.name}: ${failed.decision.reasons[0] ? reasonText(failed.decision.reasons[0], language) : ''}` : null;
};

/** The markers of the note in the task list; only what lies between them is ever replaced. */
export const NOTE_START = '<!-- deps-report:start -->';
export const NOTE_END = '<!-- deps-report:end -->';

const TEXTS = {
  en: {
    title: 'Monthly dependency check',
    colon: ': ',
    noteTitle: 'Monthly dependency report (written by `deps-check`)',
    date: 'Date',
    branch: 'Branch',
    noBranch: 'no branch: nothing retained',
    component: 'Component',
    current: 'Installed',
    candidate: 'Candidate',
    status: 'Result',
    figures: 'Figures',
    statuses: { retained: 'retained', 'to-decide': 'to decide', rejected: 'rejected', 'not-measured': 'not measured', failed: 'failed', excluded: 'set apart' },
    failure: 'The check failed',
    sourceErrors: 'Sources not read',
    previous: 'Earlier branches still waiting',
    sideBySide: 'Side by side',
    sideBySideHelp: 'For each text: the validated text, the rewriting of the installed model, then the candidate\'s. The branch keeps the candidate; merge it only if you prefer its texts.',
    validated: 'Validated',
    nothing: 'No candidate this month.',
    summary: (r) => `${r.retained.length} retained, ${r.toDecide.length} to decide, ${r.rejected.length} rejected, ${r.notMeasured.length} not measured`,
    wer: 'word error rate',
    speed: 'speed',
    lost: 'details lost',
    similarity: 'similarity',
    tests: 'tests',
  },
  fr: {
    title: 'Vérification mensuelle des dépendances',
    colon: ' : ',
    noteTitle: 'Rapport mensuel des dépendances (écrit par `deps-check`)',
    date: 'Date',
    branch: 'Branche',
    noBranch: 'pas de branche : rien de retenu',
    component: 'Composant',
    current: 'Installé',
    candidate: 'Candidat',
    status: 'Résultat',
    figures: 'Mesures',
    statuses: { retained: 'retenu', 'to-decide': 'à décider', rejected: 'écarté', 'not-measured': 'non mesuré', failed: 'échec', excluded: 'mis de côté' },
    failure: 'La vérification a échoué',
    sourceErrors: 'Sources non lues',
    previous: 'Branches précédentes en attente',
    sideBySide: 'Côte à côte',
    sideBySideHelp: 'Pour chaque texte : le texte validé, la reformulation du modèle installé, puis celle du candidat. La branche garde le candidat ; ne la fusionner que si ses textes sont préférés.',
    validated: 'Validé',
    nothing: 'Aucun candidat ce mois-ci.',
    summary: (r) => `${r.retained.length} retenu(s), ${r.toDecide.length} à décider, ${r.rejected.length} écarté(s), ${r.notMeasured.length} non mesuré(s)`,
    wer: 'taux d\'erreur',
    speed: 'vitesse',
    lost: 'détails perdus',
    similarity: 'similarité',
    tests: 'tests',
  },
};

export const textsOf = (language) => TEXTS[language] ?? TEXTS.en;
export const REPORT_LANGUAGES = Object.keys(TEXTS);

/**
 * report.json, from the run (tools/deps/check.mjs keeps it in run.json): when, the branch, and every
 * candidate in one of the lists by its result. `failure` is the last line of the error that stopped the
 * run, or null. The figures come with each candidate, the reasons in `language`; no transcribed text is in it.
 */
export function reportOf(run, date, language = 'en') {
  const say = (reasons) => reasons.map((reason) => reasonText(reason, language));
  const entry = (item) => ({
    status: item.decision?.status ?? 'not-measured',
    key: item.key, component: item.component, kind: item.kind, name: item.name, from: item.from ?? null, version: item.version ?? null,
    reasons: say(item.decision?.reasons ?? []), figures: item.decision?.figures ?? {}, commit: item.commit ?? null,
  });
  const by = (status) => run.candidates.filter((item) => item.decision?.status === status).map(entry);
  return {
    date,
    language,
    month: run.month,
    branch: run.candidates.some((item) => item.commit) ? run.branch : null,
    worktree: run.worktree ?? null,
    retained: by('retained'),
    toDecide: by('to-decide'),
    rejected: [...by('rejected'), ...by('failed')],
    notMeasured: [...by('not-measured'), ...run.candidates.filter((item) => !item.decision).map((item) => ({ ...entry(item), reasons: say([item.waiting ?? { code: 'notYet' }]) }))],
    excluded: (run.excluded ?? []).map((item) => ({ ...item, reason: reasonText(item.reason, language) })),
    sourceErrors: run.sourceErrors ?? [],
    previousBranches: run.previousBranches ?? [],
    failure: run.failure ?? failedLine(run, language),
    note: run.note ?? null,
  };
}

const escape = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const percent = (value) => (Number.isFinite(value) ? `${(value * 100).toFixed(1)} %` : 'n/a');

function figuresText(figures, t) {
  const parts = [];
  if (figures.tests) parts.push(`${t.tests} ${figures.tests.passed}/${figures.tests.passed + figures.tests.failed}`);
  if (figures.speech) parts.push(`${t.wer} ${percent(figures.speech.werBefore)} → ${percent(figures.speech.werAfter)}, ${t.speed} ${Math.round(figures.speech.speed * 100)} %`);
  if (figures.rewriting) {
    const r = figures.rewriting;
    parts.push(`${t.lost} ${r.missingTokens}, ${t.similarity} ${percent(r.similarityBefore)} → ${percent(r.similarityAfter)}, ${t.speed} ${Math.round(r.speed * 100)} %`);
  }
  return parts.join(' · ');
}

/**
 * report.html: the table of the candidates, then, for each new language model measured, its side-by-side
 * page (`sideBySide`: [{ name, texts: [{ name, final, current, candidate }] }]). Everything is escaped.
 */
export function reportHtml(report, language, sideBySide = []) {
  const t = textsOf(language);
  const rows = [
    ...report.retained.map((item) => ['retained', item]),
    ...report.toDecide.map((item) => ['to-decide', item]),
    ...report.rejected.map((item) => [item.status, item]),
    ...report.notMeasured.map((item) => ['not-measured', item]),
    ...report.excluded.map((item) => ['excluded', { ...item, reasons: [item.reason], figures: {} }]),
  ];
  const table = rows.length
    ? `<table><thead><tr><th>${t.component}</th><th>${t.current}</th><th>${t.candidate}</th><th>${t.status}</th><th>${t.figures}</th></tr></thead><tbody>${rows.map(([status, item]) => `
<tr class="${status}"><td>${escape(item.component)}</td><td>${escape(item.from ?? '')}</td><td>${escape(item.name)}</td><td>${escape(t.statuses[status])}${item.reasons.length ? `<br><small>${item.reasons.map(escape).join('<br>')}</small>` : ''}</td><td>${escape(figuresText(item.figures ?? {}, t))}</td></tr>`).join('')}
</tbody></table>`
    : `<p>${t.nothing}</p>`;
  const failure = report.failure ? `<p class="failure"><strong>${t.failure}</strong>${t.colon}${escape(report.failure)}</p>` : '';
  const sources = report.sourceErrors.length ? `<h2>${t.sourceErrors}</h2><ul>${report.sourceErrors.map((e) => `<li>${escape(e.source)}: ${escape(e.error)}</li>`).join('')}</ul>` : '';
  const previous = report.previousBranches.length ? `<h2>${t.previous}</h2><ul>${report.previousBranches.map((b) => `<li><code>${escape(b)}</code></li>`).join('')}</ul>` : '';
  const pages = sideBySide.map((model) => `
<h2>${t.sideBySide}${t.colon}${escape(model.name)}</h2>
<p>${t.sideBySideHelp}</p>
${model.texts.map((text) => `<section><h3>${escape(text.name)}</h3><div class="columns">
<div><h4>${t.validated}</h4><p>${escape(text.final ?? '—')}</p></div>
<div><h4>${t.current}</h4><p>${escape(text.current)}</p></div>
<div><h4>${t.candidate}</h4><p>${escape(text.candidate)}</p></div></div></section>`).join('\n')}`).join('\n');
  return `<!DOCTYPE html>
<html lang="${language}">
<head>
<meta charset="utf-8">
<title>${t.title}</title>
<style>
:root { color-scheme: light dark; font-family: system-ui, sans-serif; }
body { margin: 2rem; max-width: 80rem; }
table { border-collapse: collapse; width: 100%; }
th, td { border: 1px solid #8884; padding: .4rem .6rem; text-align: left; vertical-align: top; }
tr.retained td:nth-child(4), tr.to-decide td:nth-child(4) { font-weight: 600; }
.failure { border-left: 4px solid #c60; padding-left: .8rem; }
.columns { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1rem; }
.columns p { white-space: pre-wrap; }
</style>
</head>
<body>
<h1>${t.title}</h1>
<p>${t.date}${t.colon}${escape(report.date)} · ${t.branch}${t.colon}${report.branch ? `<code>${escape(report.branch)}</code>` : escape(t.noBranch)}</p>
<p>${escape(t.summary(report))}</p>
${failure}
${table}
${sources}
${previous}
${pages}
</body>
</html>
`;
}

/** The note of the task list: what was found and where, in a few lines, between its markers. */
export function noteOf(report, language, reportPath) {
  const t = textsOf(language);
  const c = t.colon;
  const lines = [`- ${t.date}${c}${report.date.slice(0, 10)} · ${t.summary(report)}.`];
  lines.push(`- ${t.branch}${c}${report.branch ? `\`${report.branch}\` (worktree \`${report.worktree}\`)` : t.noBranch}.`);
  for (const item of report.retained) lines.push(`  - ${t.statuses.retained}${c}${item.name}${item.from ? ` (${item.from})` : ''}.`);
  for (const item of report.toDecide) lines.push(`  - ${t.statuses['to-decide']}${c}${item.name}.`);
  for (const item of report.rejected) lines.push(`  - ${t.statuses[item.status]}${c}${item.name}${c}${item.reasons.join(' ; ')}.`);
  for (const item of report.notMeasured) lines.push(`  - ${t.statuses['not-measured']}${c}${item.name}${c}${item.reasons.join(' ; ')}.`);
  if (report.failure) lines.push(`- ${t.failure}${c}${report.failure}`);
  if (report.previousBranches.length) lines.push(`- ${t.previous}${c}${report.previousBranches.map((b) => `\`${b}\``).join(', ')}.`);
  lines.push(`- ${t.figures}${c}\`${reportPath}\`.`);
  return lines.join('\n');
}

/**
 * The task list with the note in place: only the text between the markers changes; without the markers, a
 * section under its title is added at the end. Everything else is kept byte for byte.
 */
export function withNote(text, note, language) {
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const body = note.split('\n').join(newline);
  const start = text.indexOf(NOTE_START);
  const end = text.indexOf(NOTE_END);
  if (start >= 0 && end > start) return `${text.slice(0, start + NOTE_START.length)}${newline}${body}${newline}${text.slice(end)}`;
  if (start >= 0 || end >= 0) throw new Error('the task list holds one marker of the note without the other: nothing written');
  const gap = text.endsWith(newline) ? newline : `${newline}${newline}`;
  return `${text}${gap}### ${textsOf(language).noteTitle}${newline}${newline}${NOTE_START}${newline}${body}${newline}${NOTE_END}${newline}`;
}
