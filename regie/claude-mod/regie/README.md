[Français](README.fr.md)

# Claude Code mod "regie"

Gives each conversation of the Code tab a resource score from 1 to 10, passes it to the regulator and adds `/regie`. `npm run setup` at the root of the repository loads it (by hand: add its folder to `CLAUDE_CODE_PLUGIN_DIRS`).

Documentation: [mod.md](../../docs/en/mod.md).

## Settings

| Setting | Values | Default |
| --- | --- | --- |
| `enabled` | on, off | on |
| `language` | `auto` (follows Claude’s answers), `en`, `fr`: the language of every mod | `auto` |

Off, the Régie sleeps: no score is sent to the regulator, there is no dial and no `/regie`, and the other mods choose their language themselves.

`/claude-tooling` in a conversation shows them above the prompt (row of the `update` mod); a terminal has them in `/config` too. A change applies right away: it reloads the mod. Their titles and descriptions there are in English (a manifest holds one language).
