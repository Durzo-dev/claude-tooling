[English](README.md)

# Dictée

Dictée vocale locale pour Windows, avec une passe de reformulation automatique. Rien ne quitte l'ordinateur.

1. Appuyez sur le raccourci (`Ctrl+Alt+Espace`) et parlez ; appuyez de nouveau pour terminer.
2. L'enregistrement est transcrit, puis reformulé : hésitations et redites retirées, texte plus court et plus clair.
3. Une fenêtre de relecture montre la dictée brute à côté du texte reformulé, que vous pouvez modifier.
4. Entrée colle le texte là où vous écriviez et l'envoie. Échap annule.

L'outil apprend de vos modifications : un mot corrigé dans la fenêtre de relecture est retenu et corrigé dans les dictées suivantes, et vos textes validés servent d'exemples de style. Tout ce qui est appris est dans `data/learning.json`, que vous pouvez modifier.

## Fichiers

| Chemin | Rôle |
|---|---|
| `src/core/` | Logique pure : comparaison de mots, apprentissage, consigne, garde des chiffres et noms de fichiers, découpe audio |
| `src/engines/` | Reconnaissance vocale (sherpa-onnx, Parakeet), modèle de langage (llama.cpp), collage (PowerShell) |
| `src/ui/` | Pastille d'état, fenêtre de relecture, jetons de design, textes (`locales/`) |
| `src/main.mjs` | Déroulé de l'application |
| `tools/bench.mjs` | Passe des dictées d'exemple dans les moteurs, avec les temps |
| `data/` | Vos réglages, le fichier d'apprentissage et l'historique (non versionnés) |

## Installation

`npm install`, puis placer les moteurs, qui ne sont pas versionnés :

- `models/stt/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/` depuis la release `asr-models` de sherpa-onnx ;
- `engines/llama/` depuis une release `bin-win-vulkan-x64` de llama.cpp ;
- `models/llm/gemma-4-12b-it-qat-q4_0.gguf` depuis le dépôt Google sur Hugging Face.

## Utilisation

`npm start` lance l'outil dans la zone de notification. `npm test` lance les tests. Les réglages vont dans `data/config.json` (`hotkey`, `autoSend`, `language`, `stt`, `llm`) ; les valeurs par défaut sont dans `src/config.mjs`.

## Pièges

- Le modèle de langage reste chargé tant que l'outil tourne et occupe environ 7 Go de mémoire vidéo.
- Le collage vise la fenêtre qui avait le focus au début de l'enregistrement.
