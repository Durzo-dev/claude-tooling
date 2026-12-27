[English](README.md)

# claude-tooling

Des outils locaux autour de l'onglet Code de l'application Claude, pour Windows. Rien ne quitte l'ordinateur.

| Outil | Ce qu'il fait | Dossier |
|---|---|---|
| Dictée | Dictée vocale locale avec une passe de réécriture automatique et une fenêtre de relecture ; un bouton « Dictée » au-dessus du prompt dans Claude. | [`dictee/`](dictee/README.fr.md) |
| Régie | Un régulateur de ressources : un score de 1 à 10 par conversation, transformé en plafonds CPU et en pauses GPU, avec un compteur au-dessus du prompt. | [`regie/`](regie/README.fr.md) |
| Agents | Un bandeau au-dessus de la saisie qui suit les sous-agents de la session : état, tâche, modèle, dernière action, durée et remplissage du contexte. | [`mods/agents/`](mods/agents/README.fr.md) |
| Highlights | Sur une réponse longue, un encart en tête liste jusqu'à 5 phrases à regarder (échecs, travail non vérifié, questions ouvertes) et ces phrases passent en gras dans le texte. | [`mods/highlights/`](mods/highlights/README.fr.md) |
| Jauge | Trois jauges avant l'envoi d'un message, sur la rangée du bouton Dictée : le remplissage du contexte, le quota de 5 heures et le quota de la semaine. | [`mods/gauge/`](mods/gauge/README.fr.md) |

Chaque outil a un mod Claude Code (`claude-mod/`) qui dessine sa part de l'interface dans l'onglet Code.

## Installation

Il faut Windows 11, un Node.js récent (le 24 a servi), et l'application Claude de bureau.

1. Cloner le dépôt.
2. Dictée : lancer `npm install` dans `dictee/`, puis placer les moteurs et les modèles, qui ne sont pas dans le dépôt (voir [`dictee/README.fr.md`](dictee/README.fr.md)) :
   - `dictee/models/stt/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/` : le modèle de reconnaissance vocale Parakeet TDT 0.6B V3, de la publication `asr-models` de sherpa-onnx ;
   - `dictee/engines/llama/` : une publication `bin-win-vulkan-x64` de llama.cpp ;
   - `dictee/models/llm/gemma-4-12b-it-qat-q4_0.gguf` : le modèle Gemma, du dépôt de Google sur Hugging Face.
3. Régie : lancer `regie\regulator\build.ps1` dans PowerShell (le compilateur C# de Windows, rien à installer).
4. Charger les mods : dans `~/.claude/settings.json`, nommer leurs dossiers dans `CLAUDE_CODE_PLUGIN_DIRS`, séparés par `;`, dans le bloc `env` :

   ```json
   {
     "env": {
       "CLAUDE_CODE_PLUGIN_DIRS": "<clone>\\dictee\\claude-mod\\dictee-button;<clone>\\regie\\claude-mod\\regie;<clone>\\mods\\agents;<clone>\\mods\\highlights;<clone>\\mods\\gauge",
       "CLAUDE_CODE_PLUGIN_DIR_WATCH": "1"
     }
   }
   ```

   (remplacer `<clone>` par le dossier du clone).

5. Lancer la Dictée avec `npm start` dans `dictee/` (ou `npm run autostart` pour qu'elle démarre à l'ouverture de session).

`npm test` à la racine lance les tests du dépôt et ceux de la Dictée ; les tests propres à chaque mod se lancent avec `claude plugin test <dossier du mod>`.

## Licences

Le code de ce dépôt est sous [licence MIT](LICENSE).

Ce que le dépôt ne fournit pas, et que l'on télécharge soi-même, a sa propre licence :

| Composant | Licence |
|---|---|
| [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (moteur de reconnaissance vocale, `sherpa-onnx-node`) | Apache 2.0 |
| Parakeet TDT 0.6B V3 (modèle vocal, NVIDIA, dans sa forme int8 de sherpa-onnx) | CC-BY-4.0, d'après les fichiers du modèle lui-même ; voir la page du modèle |
| [llama.cpp](https://github.com/ggml-org/llama.cpp) (moteur du modèle de langage) | MIT |
| Gemma (modèle de langage, Google) | La licence Gemma de la version du modèle ; voir la page du modèle et la licence vers laquelle le fichier du modèle renvoie |

Vérifier la licence de chaque téléchargement avant de l'utiliser ou de le redistribuer.
