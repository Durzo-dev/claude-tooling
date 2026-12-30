// The language Claude answers in is read from the prose of its answers: code, paths and links do not count,
// and an answer too short or too mixed to tell leaves the language found before.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerLanguage, heardLanguage, proseOf } from '../shared/answer-language.ts';

test('a French answer reads as French, an English one as English', () => {
  assert.equal(answerLanguage("C'est poussé. Le README et ses maquettes sont sur GitHub, et la branche est à jour."), 'fr');
  assert.equal(answerLanguage("J'ai trouvé deux sources fiables dans l'API des mods : le réglage et le texte des réponses."), 'fr');
  assert.equal(answerLanguage('The README and its mock-ups are on GitHub, and the branch is up to date with the remote.'), 'en');
  assert.equal(answerLanguage('I found two sources in the API: the setting, and the text of the answers that Claude gives.'), 'en');
});

test('a French answer full of English code still reads as French', () => {
  const answer = [
    "Le hook `turn.complete` donne le texte de chaque réponse, et `$.settings` lit le réglage.",
    '```ts',
    "on('turn.complete', async ($, e, next) => { const result = await next(e); return result })",
    'the and is are of to in for with that this it',
    '```',
    'Voir [the docs](https://example.com/the/and/is) et mods/agents/hooks/register.tsx.',
  ].join('\n');

  assert.equal(answerLanguage(answer), 'fr');
  assert.doesNotMatch(proseOf(answer), /next|example|register/);
});

test('a short, empty or mixed answer tells nothing', () => {
  for (const text of ['', 'OK', 'Fait.', 'Done, pushed.', '`npm test`', '```\nthe and is are of to in for\n```', 'le la les the and is', 'Le test et la build: the code is fine and the tests pass']) {
    assert.equal(answerLanguage(text), null, text);
  }
});

test('only the main conversation counts, not a subagent', () => {
  const answer = 'Le README est à jour, et les images sont refaites avec les mods tels qu’ils sont.';

  assert.equal(heardLanguage({ answer }), 'fr');
  assert.equal(heardLanguage({ answer, agentId: 'a1b2' }), null);
});
