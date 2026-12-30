[Français](README.fr.md)

# highlights

A Claude Code mod: on a long reply, a box at the top lists the sentences worth a look, and those sentences are bold in the text.

## Role

For a block of a reply that has 15 lines or more, the mod looks for sentences that hold a listed word (failure, error, regression, "not verified", "set aside", "to validate", "question for you", and their French forms). If there is at least one:

- a box with a warning-coloured border is drawn above the block, open from the start (nothing to click): "N points to check", then up to 5 sentences, each cut to 100 characters with `…`; beyond 5, one line "+ N more";
- every found sentence (not only the 5 listed) is in bold in the text.

What is stored in the conversation does not change: the mod only changes what is drawn. A reply is made of several blocks (between tool calls); the box sits on the block where the sentences are, in practice the final summary. Blocks under 15 lines, summaries (`isSummary`) and blocks with no found sentence are left to the engine as they are, with no analysis for the short ones.

The text is drawn by the engine's own Markdown (the mod hands it the text with its bold), so links, tables, lists and code keep their native look. The box is plain `Box` and `Text`, the same on the terminal and the desktop; its colour is the theme's `warning`.

## Settings

| Setting | Values | Default |
| --- | --- | --- |
| `enabled` | on, off | on |
| `max_items` | 1 to 10: the sentences listed before "+ N more" | 5 |

Off, the mod sleeps: replies are left as they are and nothing is read.

`/claude-tooling` in a conversation shows them above the prompt (row of the `update` mod); a terminal has them in `/config` too. A change applies right away: it reloads the mod. Their titles and descriptions there are in English (a manifest holds one language).

## Files

| File | What it is |
|---|---|
| `.claude-plugin/plugin.json` | Manifest. |
| `words.json` | The listed words: the file to edit. |
| `hooks/register.tsx` | The hooks: `session.start` and `prompt.submit` read `words.json` and the language, `ui.render` on `AssistantMessage` draws the box. |
| `hooks/highlights.ts` | Pure functions: `findHighlights(text, matcher)` gives `{ items, more, text }`; `compileWords`, `parseWords`, `tokenize`. |
| `hooks/i18n.ts`, `hooks/locales/en.ts`, `hooks/locales/fr.ts` | Language choice and the texts, one file per language. |
| `types/index.d.ts` | Empty contract: the mod keeps nothing in `$.state`. |
| `tests/render.test.tsx` | The hook on the terminal and desktop surfaces (`claude plugin test`). |

The pure functions are tested from the repository root, in `tests/highlights.test.mjs` (spotting, structure, speed), and the texts in `tests/highlights-texts.test.mjs`.

## Data

`words.json`: `{ "words": ["failed", "non vérifié", ...] }`. Nothing else is read, nothing is written, nothing leaves the computer.

Edit it with any editor. The file is read when a session starts, when the mod reloads, and at every prompt you send: an edit counts from your next prompt (no restart). A file that is unreadable or not valid keeps the previous words and logs one line.

Rules for the words:

- Case is ignored; spaces inside a phrase match any run of spaces.
- A word matches as a whole word only: `error` does not match `terror`, `error_code` or `src/error.ts`. Punctuation and hyphens are boundaries (`error:`, `(error)`, `non-error` match).
- Accents are letters (`échec` does not match `échecté`).
- No plural is guessed: `errors` does not match `error` unless `errors` is listed too. The file lists the plurals of `échec`, `erreur`, `error`, `régression`, `regression`, and the four forms of `échoué`. Add the forms you want (for instance `échouent`, `failure`).

## How it runs

1. A block of fewer than 15 lines (blank lines at its edges are not counted), or a summary, goes through untouched.
2. Else the text is read once, line by line. Fenced code (``` or `~~~`, an unclosed fence runs to the end), indented code and link definitions are skipped.
3. In each line (without its list, quote or heading mark) or table cell, the plain text and "atoms" are told apart: inline code, links `[x](y)` and `[x]`, images, HTML tags, bare URLs, existing emphasis. Words in code or addresses do not count; words in a link's text or an existing emphasis do.
4. A sentence is what lies between `.`, `!`, `?` or `…` followed by a space, within one line, list item or table cell. A sentence with a found word is listed once, however many words it has.
5. Bold is put on the plain-text pieces of the found sentence only, never across an atom: `The run failed in `x` again.` becomes `**The run failed in** `x` **again.**`. A sentence made only of atoms is listed but not bold. The marks stay off spaces and off punctuation glued to a word, so Markdown still reads them as bold. Table cells are bolded cell by cell, never across a `|`.
6. The last 64 results are kept by text, so a message drawn again is not read again. A line over 20,000 characters is skipped.

Language: the one the `regie` mod settled on (`$.regie.language()`), else the language Claude answers in (read by the mod itself, `hooks/shared/answer-language.ts`), else the Dictée's `data/language.txt`, else the system's. A mod folder must work alone, so `hooks/i18n.ts` repeats the Régie's picking code; `tests/highlights-texts.test.mjs` fails if the two drift apart.

## Load it

`npm run setup` at the root of the repository loads it (see the [main README](../../README.md#-install)), then open a new session. By hand: add the folder to `CLAUDE_CODE_PLUGIN_DIRS`.

## Extend it

- Words: `words.json`.
- Limits: `MIN_LINES`, `MAX_ITEMS` (the default of `max_items`), `MAX_ITEM_CHARS` in `hooks/highlights.ts`.
- Another language: add `hooks/locales/<code>.ts` with the same keys and list it in `hooks/i18n.ts`.
- Another kind of atom the bold must not cross: `tokenize` in `hooks/highlights.ts`, and a case in `tests/highlights.test.mjs`.

## Test it

```
npm test                          # at the repository root: spotting, structure, speed, texts, personal-data guard
claude plugin validate mods/highlights
claude plugin test mods/highlights   # the hook on both surfaces
```

## Pitfalls

- The block's `text` is Markdown as the surface draws it; a sentence that runs over two lines is cut at the line end.
- Reading is done on every draw of a long block (also while the reply streams): it is about a millisecond for 300 lines, and cached by text.
- A fence opened in a previous block is unknown to the next one (each block is read alone).
- The result of a block already bold in the original keeps its marks: only the plain text around is added in bold.
- Indented code is recognised after a blank line, outside a list; a nested list item is not taken for code.
- The sentence cut is simple: abbreviations such as `e.g.` end a sentence for it.
- `words.json` edited while a block is already drawn changes that block only when it is drawn again.
