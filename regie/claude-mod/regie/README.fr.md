[English](README.md)

# Mod Claude Code « regie »

Donne à chaque conversation de l’onglet Code un score de ressources de 1 à 10, le passe au régulateur et ajoute `/regie`. `npm run setup` à la racine du dépôt le charge (à la main : son dossier va dans `CLAUDE_CODE_PLUGIN_DIRS`).

Documentation : [mod.md](../../docs/fr/mod.md).

## Réglages

| Réglage | Valeurs | Défaut |
| --- | --- | --- |
| `enabled` | allumé, éteint | allumé |
| `language` | `auto` (suit les réponses de Claude), `en`, `fr` : la langue de tous les mods | `auto` |

Éteinte, la Régie se met en veille : aucun score n’est envoyé au régulateur, pas de cadran ni de `/regie`, et les autres mods choisissent eux-mêmes leur langue.

`/claude-tooling` dans une conversation les affiche au-dessus de la saisie (rangée du mod `update`) ; un terminal les a aussi dans `/config`. Un changement s’applique tout de suite : il recharge le mod. Leurs titres et descriptions y sont en anglais (un manifeste n’a qu’une langue).
