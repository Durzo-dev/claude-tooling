<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/readme/hero.fr.dark.png">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/hero.fr.light.png">
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/hero.fr.dark.anim.png">
    <img src="docs/readme/hero.fr.light.anim.png" alt="L'onglet Code de Claude avec les mods : un encart de points à voir sur une réponse, le bandeau des sous-agents, puis la rangée Dictée avec ses trois jauges et le cadran Régie" width="100%">
  </picture>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Windows-11-0078d6?style=for-the-badge&logo=windows11&logoColor=white" alt="Windows 11">
  <img src="https://img.shields.io/badge/Claude_Code-mods-d97757?style=for-the-badge&logo=claude&logoColor=white" alt="Mods Claude Code">
  <img src="https://img.shields.io/badge/Electron-45-47848f?style=for-the-badge&logo=electron&logoColor=white" alt="Electron 45">
  <img src="https://img.shields.io/badge/100%25-local-3fb950?style=for-the-badge" alt="100 % local">
  <img src="https://img.shields.io/badge/licence-MIT-2f3a63?style=for-the-badge" alt="Licence MIT">
</p>

<p align="center">
  <a href="#-dictée">Dictée</a> ·
  <a href="#-régie">Régie</a> ·
  <a href="#-agents">Agents</a> ·
  <a href="#-points-à-voir">Points à voir</a> ·
  <a href="#-jauges">Jauges</a> ·
  <a href="#-installation">Installation</a> ·
  <a href="#-sous-le-capot">Sous le capot</a>
</p>

<p align="center">🇬🇧 <a href="README.md">English version</a></p>

> **Des outils locaux autour de l'onglet Code de l'application Claude, sous Windows.** Parler au lieu de taper,
> garder un PC utilisable pendant que Claude compile, voir ce que font les sous-agents, ne plus rater la phrase
> qui compte dans une longue réponse, et savoir où en sont la conversation et les quotas. Rien ne sort du PC.

## ✦ En bref

|  |  |
| --- | --- |
| 🎤 **[Dictée](#-dictée)** | Dictée vocale locale : la voix est transcrite, un modèle de langage local retire les hésitations, tu relis, Entrée l'envoie à Claude. |
| 🚦 **[Régie](#-régie)** | Un score de 1 à 10 par conversation, traduit en plafonds de processeur et en pauses de carte graphique pour tout ce qu'elle lance : builds, tests, émulateurs, rendus 3D. |
| 🤖 **[Agents](#-agents)** | Un bandeau au-dessus de la saisie qui suit les sous-agents : état, tâche, modèle, dernière action, durée, remplissage du contexte. |
| 🔎 **[Points à voir](#-points-à-voir)** | Sur une longue réponse, un encart liste les phrases à regarder (un échec, un travail non vérifié, une question) et les passe en gras. |
| 📊 **[Jauges](#-jauges)** | Trois cases qui se remplissent comme des jauges : la conversation, le quota de 5 heures et celui de la semaine. |

Chaque outil a son **mod Claude Code**, qui dessine sa part de l'interface dans l'onglet Code : rien à ouvrir à
côté de Claude.

---

## 🎤 Dictée

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/readme/dictation.fr.dark.png">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/dictation.fr.light.png">
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/dictation.fr.dark.anim.png">
    <img src="docs/readme/dictation.fr.light.anim.png" alt="La rangée Dictée pendant l'enregistrement : le bouton stop, l'onde sonore verte, les jauges et le cadran Régie" width="100%">
  </picture>
</p>

Un bouton **Dictée** au-dessus de la saisie lance et arrête le micro ; l'onde sonore montre qu'il t'entend.

- **Deux passes, toutes deux locales** : la voix est transcrite par Parakeet TDT sur le processeur, puis Gemma,
  par llama.cpp sur la carte graphique, retire les hésitations et les redites et raccourcit.
- **Une fenêtre de relecture** montre le texte brut à côté du texte reformulé, modifiable ; Entrée le colle
  dans Claude et l'envoie, pièces jointes comprises.
- **Elle apprend de tes corrections** : un remplacement court devient une entrée du glossaire des dictées
  suivantes.
- **Les chiffres sont gardés** : un nombre, un nom de fichier ou un identifiant dicté mais absent du texte
  reformulé est signalé en rouge.

Détails : [`dictee/`](dictee/README.fr.md).

## 🚦 Régie

Un cadran de 1 à 10 à côté du bouton Dictée, pour chaque conversation : à 10 elle tourne librement ; plus bas,
chaque processus qu'elle lance sur le PC (et ceux de ses sous-agents) reçoit moins de la machine.

- **Plafonds et poids de processeur** par les Job Objects de Windows, modifiés pendant que les processus
  tournent.
- **Pauses de la carte graphique** pour les rendus et les émulateurs, qu'un plafond de processeur ne ralentit
  pas.
- **Un budget commun** : quand plusieurs conversations travaillent, leurs scores se partagent la machine.
- **`/regie 1-10`** règle le score depuis la saisie, `/regie lang` sa langue.

Détails : [`regie/`](regie/README.fr.md).

## 🤖 Agents

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/readme/agents.fr.dark.png">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/agents.fr.light.png">
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/agents.fr.dark.anim.png">
    <img src="docs/readme/agents.fr.light.anim.png" alt="Le bandeau des agents : une ligne par sous-agent avec son état, sa tâche, son modèle, sa dernière action, sa durée, sa barre de contexte et ses tokens" width="100%">
  </picture>
</p>

Tant qu'un sous-agent tourne, un bandeau au-dessus de la saisie lui donne une ligne ; le bandeau disparaît une
minute après la fin du dernier.

- **Ce qu'il fait** : sa tâche, son modèle en court, et sa dernière action (l'outil et le fichier).
- **Depuis quand et à quel point il est plein** : sa durée, et le remplissage de son contexte en barre, orange
  à 70 % et rouge à 90 %, avec ses tokens.
- **Pas d'avancement inventé** : Claude Code ne donne aucun « pourcentage fait » pour un agent, le bandeau n'en
  montre donc pas.
- **Quatre lignes au plus**, les agents en cours d'abord, puis « + 2 autres agents ».

Détails : [`mods/agents/`](mods/agents/README.fr.md).

## 🔎 Points à voir

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/highlights.fr.dark.png">
    <img src="docs/readme/highlights.fr.light.png" alt="Une longue réponse avec, au-dessus, un encart de deux points à voir, et ces deux phrases en gras dans le texte" width="100%">
  </picture>
</p>

Un long bilan cache son seul test en échec au quatrième paragraphe. Sur une réponse de 15 lignes et plus, un
encart en tête liste les phrases qui portent un mot à regarder (*échec*, *échoue*, *non vérifié*, *mis de côté*,
*erreur*, *régression*…), cinq au plus, et ces phrases passent en gras dans le texte.

- **Déterministe** : une liste de mots dans un fichier modifiable, en français et en anglais ; aucun modèle.
- **Seul l'affichage change** : le message enregistré reste tel que Claude l'a écrit. Liens, tableaux, listes
  et code restent intacts.

Détails : [`mods/highlights/`](mods/highlights/README.fr.md).

## 📊 Jauges

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/readme/gauges.fr.dark.png">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/gauges.fr.light.png">
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/gauges.fr.dark.anim.png">
    <img src="docs/readme/gauges.fr.light.anim.png" alt="Trois jauges sur la rangée Dictée : Conversation 82 % en orange, Quota 5 h 41 %, Semaine 18 %" width="100%">
  </picture>
</p>

Trois cases sur la rangée Dictée, toujours là, qui se remplissent chacune de gauche à droite comme une jauge :

| Case | Première ligne | Seconde ligne |
| --- | --- | --- |
| Conversation | à quel point la conversation est pleine | ses tokens, et quand Claude la résume (si le moteur le dit) |
| Quota 5 h | la part de la fenêtre de 5 heures utilisée | quand elle est remise à zéro |
| Semaine | la part du quota de la semaine utilisée | quand il est remis à zéro |

- **Orange dès 80 %** : le moment d'ouvrir une nouvelle conversation ou de lever le pied.
- **Chaque case prend la place que son texte demande** ; une seconde ligne qui ne tient toujours pas défile,
  dans un seul sens, en boucle (coupée par « … » si le système demande moins d'animations).
- **Sur une fenêtre étroite**, la Régie retire d'abord son texte, puis les libellés passent en version courte.

Détails : [`mods/gauge/`](mods/gauge/README.fr.md).

<sub>Les images de cette page sont des maquettes : les mods ne se dessinent que dans l'application Claude. Leurs textes,
icônes, couleurs et mise en page viennent du code des mods, les chiffres sont un exemple. Elles bougent (PNG animés), et
restent fixes quand le système demande moins d'animations ; `npm run readme-mockups` les redessine.</sub>

---

## 🧰 Installation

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

   (remplacer `<clone>` par le dossier du clone). Les mods se chargent dans les conversations ouvertes ensuite.

5. Lancer la Dictée avec `npm start` dans `dictee/` (ou `npm run autostart` pour qu'elle démarre à l'ouverture de session).

`npm test` à la racine lance les tests du dépôt et ceux de la Dictée ; les tests propres à chaque mod se lancent
avec `claude plugin test <dossier du mod>`.

## 📂 Sous le capot

```
claude-tooling/
├── dictee/                  # Dictée : l'application Electron (src/), ses tests et son mod
│   └── claude-mod/dictee-button/   # le bouton, l'onde sonore, les jauges et le cadran Régie
├── regie/                   # Régie : le régulateur (C#, Job Objects), son mod, ses essais
│   └── claude-mod/regie/    # le score par conversation, /regie
├── mods/
│   ├── agents/              # le bandeau des sous-agents
│   ├── highlights/          # l'encart des points à voir
│   └── gauge/               # les chiffres des trois jauges
├── tests/                   # gardes du dépôt : textes dans les deux langues, aucune donnée privée, images du README
├── tools/                   # readme-mockups.cjs, qui dessine les images de cette page ; apng.cjs, leur encodeur
└── docs/readme/             # ces images, fixes et animées, en anglais et en français, sombres et claires
```

| Technologie | Rôle |
|---|---|
| Mods Claude Code (TypeScript) | Les parties de l'interface dessinées dans l'onglet Code |
| [Electron](https://www.electronjs.org/) 45 | L'application Dictée et sa fenêtre de relecture |
| [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) + Parakeet TDT | La reconnaissance vocale, sur le processeur |
| [llama.cpp](https://github.com/ggml-org/llama.cpp) (Vulkan) + Gemma | La passe de reformulation, sur la carte graphique |
| C# et Job Objects de Windows | Les plafonds, poids et pauses de la Régie |
| `node:test`, `claude plugin test` | Les tests, sans framework |

## 📄 Licences

Le code de ce dépôt est sous [licence MIT](LICENSE).

Ce que le dépôt ne fournit pas, et que l'on télécharge soi-même, a sa propre licence :

| Composant | Licence |
|---|---|
| [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (moteur de reconnaissance vocale, `sherpa-onnx-node`) | Apache 2.0 |
| Parakeet TDT 0.6B V3 (modèle vocal, NVIDIA, dans sa forme int8 de sherpa-onnx) | CC-BY-4.0, d'après les fichiers du modèle lui-même ; voir la page du modèle |
| [llama.cpp](https://github.com/ggml-org/llama.cpp) (moteur du modèle de langage) | MIT |
| Gemma (modèle de langage, Google) | La licence Gemma de la version du modèle ; voir la page du modèle et la licence vers laquelle le fichier du modèle renvoie |

Vérifier la licence de chaque téléchargement avant de l'utiliser ou de le redistribuer.

## 👤 Auteur

**Durzo**, [@Durzo-dev](https://github.com/Durzo-dev)
