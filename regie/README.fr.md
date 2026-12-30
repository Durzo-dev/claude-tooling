[English](README.md)

# Régie

Donne à chaque conversation de l'onglet Code de l'application Claude un score de ressources de 1 à 10 et bride en conséquence les processus qu'elle lance (plafond CPU, pauses GPU), en partageant la machine entre les conversations qui travaillent. Un compteur sur la rangée au-dessus du prompt montre ce qui est appliqué, et `/regie 7` change le score.

| Partie | Dossier | Documentation |
|---|---|---|
| Le régulateur, `regie.exe` | `regulator/` | [regulator.md](docs/fr/regulator.md) |
| Le mod Claude Code, `/regie` | `claude-mod/regie/` | [mod.md](docs/fr/mod.md) |
| Les essais derrière les choix | `experiments/` | [experiments.md](docs/fr/experiments.md) |

Les textes sont en anglais et en français (le réglage `language` du mod ; par défaut la langue dans laquelle Claude répond, puis le choix de la Dictée, puis la langue du système). Le compteur est dessiné par le mod `dictee-button` de la Dictée.
