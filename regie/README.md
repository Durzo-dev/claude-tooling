[Français](README.fr.md)

# Régie

Gives each conversation of the Code tab of the Claude app a resource score from 1 to 10, and throttles the processes it starts accordingly (CPU cap, GPU pauses), sharing the machine between the conversations that work. A meter on the row above the prompt shows what is applied, and `/regie 7` changes the score.

| Part | Folder | Documentation |
|---|---|---|
| The regulator, `regie.exe` | `regulator/` | [regulator.md](docs/en/regulator.md) |
| The Claude Code mod, `/regie` | `claude-mod/regie/` | [mod.md](docs/en/mod.md) |
| The experiments behind the choices | `experiments/` | [experiments.md](docs/en/experiments.md) |

The texts are in English and French (the `language` setting of the mod; by default the language Claude answers in, then the Dictée's choice, then the system language). The meter is drawn by the `dictee-button` mod of the Dictée.
