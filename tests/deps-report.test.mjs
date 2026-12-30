// The report of the dependency check (tools/deps/report.mjs): report.json as the update mod reads it, the
// page with its side-by-side texts, and the note that replaces its own section of the task list only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOTE_END, NOTE_START, noteOf, REPORT_LANGUAGES, reportHtml, reportOf, textsOf, withNote } from '../tools/deps/report.mjs';

const RUN = {
  month: '2027-01',
  branch: 'claude/deps-2027-01',
  worktree: '../claude-tooling-deps',
  candidates: [
    { key: 'electron|45.8.3', component: 'electron', kind: 'version', name: 'Electron 45.8.3', from: '45.5.0', version: '45.8.3', commit: 'abc', decision: { status: 'retained', reasons: [], figures: { tests: { passed: 120, failed: 0 }, smokeTest: true } } },
    { key: 'llama|b13815', component: 'llama', kind: 'version', name: 'llama.cpp b13815', from: 'b12864', decision: { status: 'rejected', reasons: ['rewriting at 80 % of the current speed (at least 90 %)'], figures: {} } },
    { key: 'speech|x', component: 'speech', kind: 'model', name: 'parakeet ultra', decision: { status: 'not-measured', reasons: ['no recorded voice corpus'], figures: {} } },
    { key: 'language|g', component: 'language', kind: 'model', name: 'gemma <5>', waiting: 'video memory in use' },
    { key: 'llama|b2', component: 'llama', kind: 'version', name: 'llama.cpp b2', decision: { status: 'failed', reasons: ['llama-server does not start'], figures: {} } },
  ],
  excluded: [{ key: 'speech|en', component: 'speech', name: 'unified-en', reason: 'one language only' }],
};

test('report.json: each candidate in the list of its result, the branch only when something was committed, the failure\'s last line', () => {
  const report = reportOf(RUN, '2027-01-02T03:00:00.000Z');
  assert.equal(report.date, '2027-01-02T03:00:00.000Z');
  assert.equal(report.branch, 'claude/deps-2027-01');
  assert.deepEqual(report.retained.map((c) => c.name), ['Electron 45.8.3']);
  assert.deepEqual(report.rejected.map((c) => [c.name, c.status]), [['llama.cpp b13815', 'rejected'], ['llama.cpp b2', 'failed']]);
  assert.deepEqual(report.notMeasured.map((c) => [c.name, c.reasons[0]]), [['parakeet ultra', 'no recorded voice corpus'], ['gemma <5>', 'video memory in use']]);
  assert.equal(report.failure, 'llama.cpp b2: llama-server does not start');
  assert.equal(reportOf({ ...RUN, candidates: RUN.candidates.map((c) => ({ ...c, commit: undefined })) }, 'x').branch, null);
  assert.equal(reportOf({ ...RUN, candidates: [] }, 'x').failure, null);
  // Nothing transcribed: only names, reasons and figures.
  assert.doesNotMatch(JSON.stringify(report), /rewritten|"final"/);
});

test('report.html: every result shown, everything escaped, the side-by-side texts of a language model', () => {
  for (const language of REPORT_LANGUAGES) {
    const html = reportHtml(reportOf(RUN, '2027-01-02'), language, [{ name: 'gemma <5>', texts: [{ name: 'history 1', final: 'validé <b>', current: 'actuel', candidate: 'candidat & co' }] }]);
    assert.match(html, /^<!DOCTYPE html>/);
    assert.ok(html.includes('gemma &lt;5&gt;') && !html.includes('gemma <5>'), language);
    assert.ok(html.includes('validé &lt;b&gt;') && html.includes('candidat &amp; co'), language);
    for (const status of ['retained', 'rejected', 'failed', 'not-measured', 'excluded']) assert.ok(html.includes(`class="${status}"`), `${language}: ${status}`);
    assert.ok(html.includes(textsOf(language).sideBySide));
  }
  assert.match(reportHtml(reportOf({ ...RUN, candidates: [], excluded: [] }, 'x'), 'fr'), /Aucun candidat ce mois-ci/);
});

test('the texts: the same keys in English and French', () => {
  assert.deepEqual(Object.keys(textsOf('fr')).sort(), Object.keys(textsOf('en')).sort());
  assert.deepEqual(Object.keys(textsOf('fr').statuses).sort(), Object.keys(textsOf('en').statuses).sort());
  assert.equal(textsOf('de'), textsOf('en'));
});

test('the note: only its section between the markers changes, newlines kept', () => {
  const before = `# Tasks\r\n\r\n### After\r\n\r\n- one\r\n\r\n${NOTE_START}\r\nold\r\nlines\r\n${NOTE_END}\r\n\r\n## Questions\r\n`;
  const note = noteOf(reportOf(RUN, '2027-01-02T03:00:00.000Z'), 'fr', 'dictee/data/deps/report.html');
  const after = withNote(before, note, 'fr');
  assert.equal(after.slice(0, after.indexOf(NOTE_START)), before.slice(0, before.indexOf(NOTE_START)));
  assert.equal(after.slice(after.indexOf(NOTE_END)), before.slice(before.indexOf(NOTE_END)));
  assert.doesNotMatch(after, /old/);
  assert.doesNotMatch(after.replace(/\r\n/g, ''), /\n/, 'no lone newline in a CRLF file');
  assert.match(after, /1 retenu\(s\), 0 à décider, 2 écarté\(s\), 2 non mesuré\(s\)/);
  assert.match(after, /`claude\/deps-2027-01`/);
  assert.match(after, /`dictee\/data\/deps\/report\.html`/);
  // Written twice, the same text.
  assert.equal(withNote(after, note, 'fr'), after);
});

test('the note: a task list without the section gets it at the end, under its title; one marker alone is refused', () => {
  const after = withNote('# Tasks\n\n- one\n', 'the note', 'fr');
  assert.equal(after, `# Tasks\n\n- one\n\n### Rapport mensuel des dépendances (écrit par \`deps-check\`)\n\n${NOTE_START}\nthe note\n${NOTE_END}\n`);
  assert.throws(() => withNote(`# Tasks\n${NOTE_START}\n`, 'x', 'en'), /one marker/);
  assert.throws(() => withNote(`${NOTE_END}\n${NOTE_START}\n`, 'x', 'en'), /one marker/);
});
