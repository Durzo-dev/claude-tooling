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
  <a href="#-mise-à-jour">Mise à jour</a> ·
  <a href="#-réglages">Réglages</a> ·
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
| 🤖 **[Agents](#-agents)** | Un bandeau au-dessus de la saisie qui suit les sous-agents : état, tâche, modèle, dernière action, durée, avancement par étape. |
| 🔎 **[Points à voir](#-points-à-voir)** | Sur une longue réponse, un encart liste les phrases à regarder (un échec, un travail non vérifié, une question) et les passe en gras. |
| 📊 **[Jauges](#-jauges)** | Trois cases qui se remplissent comme des jauges : la conversation, le quota de 5 heures et celui de la semaine. |
| 🆕 **[Mise à jour](#-mise-à-jour)** | Une rangée au-dessus de la saisie quand une nouvelle version sort, installée en un clic. |
| 🔧 **[Réglages](#-réglages)** | `/claude-tooling` : les réglages de tous les mods au-dessus de la saisie, et un interrupteur pour éteindre ceux dont tu ne veux pas. |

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

**Réglages** (`/claude-tooling`) : l’onde pendant une dictée et le cadran de la Régie sur la rangée, ou le bouton éteint (les jauges et le cadran restent).

Détails : [`dictee/`](dictee/README.fr.md).

## 🚦 Régie

Un cadran de 1 à 10 à côté du bouton Dictée, pour chaque conversation : à 10 elle tourne librement ; plus bas,
chaque processus qu'elle lance sur le PC (et ceux de ses sous-agents) reçoit moins de la machine.

- **Plafonds et poids de processeur** par les Job Objects de Windows, modifiés pendant que les processus
  tournent.
- **Pauses de la carte graphique** pour les rendus et les émulateurs, qu'un plafond de processeur ne ralentit
  pas.
- **Un budget commun** : quand plusieurs conversations travaillent, leurs scores se partagent la machine.
- **Le score en part de la machine** : entre − et +, la part qu'il laisse à la conversation (70 % pour 7, 100 %
  à 10) ; ce que le régulateur applique est dans l'infobulle du cadran.
- **`/regie 1-10`** règle le score depuis la saisie.
- **La langue de la conversation** : tous les mods parlent la langue dans laquelle Claude répond, français ou
  anglais, et démarrent la session suivante dans celle-ci ; le réglage de langue en fixe une à la main.
- **Réglages** (`/claude-tooling`) : la langue des mods, ou la Régie éteinte.

Détails : [`regie/`](regie/README.fr.md).

## 🤖 Agents

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/readme/agents.fr.dark.png">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/agents.fr.light.png">
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/agents.fr.dark.anim.png">
    <img src="docs/readme/agents.fr.light.anim.png" alt="Le bandeau des agents dans une bordure arrondie : la conversation principale et les sous-agents, une ligne chacun avec son état, sa tâche, son modèle, sa dernière action, sa durée, une barre de ses étapes (celles faites en vert, celle en cours en bleu) et ses tokens, alignés en tableau ; la souris sur la barre d'un sous-agent montre l'étape en cours à la place de son nom, « fin dans 9 min » en petit au-dessus de ses étapes et la part faite de l'étape, puis sur son nom la carte de ses étapes, puis un clic sur « + 2 autres agents » les déplie" width="100%">
  </picture>
</p>

Tant que la conversation principale travaille sur une demande ou qu'un sous-agent tourne, un bandeau au-dessus
de la saisie lui donne une ligne, qui disparaît une minute après la fin.

- **Ce qu'il fait** : le nom de sa tâche (l'étape en cours s'affiche au survol), son
  modèle, sa dernière action ; chacune sur une ligne, qui défile quand elle dépasse sa place.
- **Depuis quand et où il en est** : sa durée, et sa tâche en barre de ses étapes, chacune aussi longue que son temps :
  celles faites en vert, celle en cours en bleu, remplie de la part faite (estimée d'après le temps que prennent ses
  étapes), avec la part faite du temps de la tâche. Un agent qui ne donne pas ses étapes a une barre en pointillés. Ses tokens passent à l'orange quand son
  contexte est plein à 70 %, au rouge à 90 %.
- **Quand il aura fini** : souris sur la barre, le temps restant pour toute la tâche, « fin dans 12 min », en petit
  au-dessus de la barre, dont le bleu s'éclaire ; la part faite de l'étape en cours à la place de celle de la tâche,
  et l'étape en cours à la place du nom de la tâche, toutes deux en bleu. Souris sur le nom, une carte à droite des noms
  liste toutes ses étapes, celle en cours en bleu. Les agents rendent compte de leurs étapes, et les nomment, par l'outil du mod
  (celles de la conversation principale viennent de sa liste de tâches), et l'estimation apprend, d'une session à
  l'autre, de combien les estimations des agents se trompaient.
- **Un tableau dans une bordure** : chaque colonne alignée d'une ligne à l'autre, un trait fin entre deux lignes,
  la bordure d'un bord du panneau à l'autre.
- **Quatre lignes au plus**, celles en cours d'abord (celle qui finira le plus tôt en tête), puis « + 2 autres
  agents » : un clic les déplie (jusqu'à cinq de plus), **Réduire** les replie.

**Réglages** (`/claude-tooling`) : le nombre de lignes visibles, la ligne de la conversation principale, ou le bandeau éteint.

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

**Réglages** (`/claude-tooling`) : le nombre de phrases dans l’encart, ou le mod éteint.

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
| Conversation | à quel point la conversation est pleine | ses tokens |
| Quota 5 h | la part de la fenêtre de 5 heures utilisée | quand elle est remise à zéro |
| Semaine | la part du quota de la semaine utilisée | quand il est remis à zéro |

- **Orange dès 80 %** : le moment d'ouvrir une nouvelle conversation ou de lever le pied.
- **Chaque case prend la place que son texte demande** ; une seconde ligne qui ne tient toujours pas défile,
  dans un seul sens, en boucle (coupée par « … » si le système demande moins d'animations).
- **Sur une fenêtre étroite**, les libellés passent en version courte.

**Réglages** (`/claude-tooling`) : chacune des trois jauges affichée ou non, ou le mod éteint.

Détails : [`mods/gauge/`](mods/gauge/README.fr.md).

<sub>Les images de cette page sont des maquettes : les mods ne se dessinent que dans l'application Claude. Leurs textes,
icônes, couleurs et mise en page viennent du code des mods, les chiffres sont un exemple. Elles bougent (PNG animés), et
restent fixes quand le système demande moins d'animations ; `npm run readme-mockups` les redessine.</sub>

---

## 🆕 Mise à jour

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/readme/update.fr.dark.png">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/update.fr.light.png">
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/update.fr.dark.anim.png">
    <img src="docs/readme/update.fr.light.anim.png" alt="La rangée de mise à jour seule au-dessus de la saisie : « claude-tooling 1.1.0 disponible » avec Nouveautés, Plus tard et Mettre à jour, puis la mise à jour en cours avec son étape et sa barre, puis « installé » et OK qui se remplit" width="100%">
  </picture>
</p>

Quand une nouvelle version de claude-tooling est publiée, une rangée au-dessus de la saisie le dit :
**Nouveautés** ouvre sa Release, **Mettre à jour** l'installe (`git pull --ff-only`, puis l'installation telle que
tu l'avais faite) et montre l'étape en cours. **Plus tard** la cache jusqu'à la version suivante ; une version
obligatoire n'a pas de **Plus tard**. Tant que la rangée est là, celles des autres mods de claude-tooling
s'effacent. La mise à jour refuse de se faire si tu as modifié des fichiers du clone, et n'écrase rien. La
dernière Release est demandée à GitHub au plus une fois par jour (par semaine si tu le règles ainsi), sans rien envoyer sur toi. Les mods d'une
conversation ouverte restent ce qu'ils sont : la nouvelle version se charge dans les suivantes.

**Réglages** ([`/claude-tooling`](#-réglages)) : la fréquence de sa vérification (chaque jour, chaque semaine, ou les seules
versions obligatoires).

Détails : [`mods/update/`](mods/update/README.fr.md).

<sub>Une maquette elle aussi, dessinée par `npm run readme-mockups`.</sub>

---

## 🔧 Réglages

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/readme/settings.fr.dark.png">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/settings.fr.light.png">
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/settings.fr.dark.anim.png">
    <img src="docs/readme/settings.fr.light.anim.png" alt="La rangée /claude-tooling au-dessus de la saisie : un tableau des mods, un interrupteur pour chacun, leurs réglages avec la valeur choisie en bleu ; le mod Points à vérifier est éteint, les lignes visibles des agents passent de 4 à 5, et la vérification des versions passe à chaque semaine" width="100%">
  </picture>
</p>

Tape **`/claude-tooling`** dans une conversation : une rangée au-dessus de la saisie affiche les réglages de tous les mods
de claude-tooling installés, et `/claude-tooling` à nouveau, ou **Fermer**, la retire.

- **Un interrupteur par mod**, pour éteindre ceux dont tu ne veux pas : éteint, un mod ne dessine rien et ne fait rien,
  et se rallume d'ici aussitôt. La Dictée éteinte ne retire que son bouton : les jauges et le cadran de la Régie
  restent.
- **Les réglages de chaque mod** : la langue des mods (auto suit les réponses de Claude), les jauges affichées, les
  lignes visibles des agents et la ligne de la conversation principale, le nombre de points à voir, l'onde et le
  cadran de la Dictée, la fréquence de vérification des nouvelles versions.
- **Un changement s'applique tout de suite** : le mod se recharge avec, dans la conversation ouverte. Les autres
  rangées restent sous les réglages, où un changement se voit (tant que le bandeau au-dessus de la saisie a la place).
- Les valeurs sont les réglages de plugin de Claude Code eux-mêmes : un terminal les a aussi dans `/config`, sous des
  titres en anglais (un manifeste n’a qu’une langue). La commande porte le nom du dépôt, car les noms de commande
  sont communs à tous les plugins.

Détails : [`mods/update/`](mods/update/README.fr.md#claude-tooling).

<sub>Une maquette elle aussi, dessinée par `npm run readme-mockups`.</sub>

## 🧰 Installation

Il faut Windows 11, [Node.js](https://nodejs.org) 22 ou plus récent, [Git](https://git-scm.com) et l'application
Claude de bureau. Puis, dans PowerShell :

```powershell
git clone https://github.com/Durzo-dev/claude-tooling.git
cd claude-tooling
npm run setup
```

L'installation dit ce qu'elle va faire et pose une seule question. Ouvre ensuite une **nouvelle conversation**
dans l'onglet Code de Claude : les mods s'y chargent.

Ce qu'elle fait, et ce qu'elle garde d'un passage à l'autre :

- installe les dépendances de l'application Dictée ;
- télécharge ce dont la Dictée a besoin et que le dépôt ne contient pas (ci-dessous), en sautant ce qui est déjà
  là, en reprenant un téléchargement interrompu et en refusant un fichier dont le sha256 n'est pas celui attendu ;
- compile le régulateur de la Régie avec le compilateur C# de Windows (rien à installer) ;
- nomme les six mods dans `~/.claude/settings.json`, sans toucher à tes autres réglages ni à tes autres mods,
  et garde l'ancien fichier à côté ;
- lance la Dictée, tout de suite et à chaque ouverture de session.

| Téléchargé par l'installation | Taille | Licence |
|---|---|---|
| [Parakeet TDT 0.6B V3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3), reconnaissance vocale (NVIDIA, int8 par sherpa-onnx) | 488 Mo | CC-BY-4.0 |
| [llama.cpp](https://github.com/ggml-org/llama.cpp) b12864, version Vulkan pour Windows | 39 Mo | MIT |
| [Gemma 4 12B QAT Q4_0](https://huggingface.co/google/gemma-4-12B-it-qat-q4_0-gguf), modèle de langage (Google) | 7,0 Go | Apache 2.0 |

| Commande | Ce qu'elle fait |
|---|---|
| `npm run setup -- --light` | Seulement **Agents**, **Points à voir** et **Mise à jour**, les mods qui ne demandent rien sur le PC : aucun téléchargement. |
| `npm run setup -- --remove` | Retire les mods de Claude et ne lance plus la Dictée à l'ouverture de session ; les fichiers restent. |
| `--yes`, `--no-autostart`, `--dry-run` | Aucune question ; ne pas toucher au lancement à l'ouverture de session ; montrer le plan sans rien changer. |

`npm test` lance les tests du dépôt et ceux de la Dictée ; les tests propres à chaque mod se lancent avec
`claude plugin test <dossier du mod>`.

Pour les mainteneurs : `npm run deps-check` vérifie les dépendances une fois par mois, mesure chaque nouvelle version au banc et prépare une branche, jamais poussée, et `npm run deps-schedule` installe sa tâche planifiée ([fonctionnement](docs/fr/deps.md)).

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
│   ├── gauge/               # les chiffres des trois jauges
│   └── update/              # la rangée d'une nouvelle version
├── tests/                   # gardes du dépôt : textes dans les deux langues, aucune donnée privée, images du README
├── tools/                   # setup.mjs (npm run setup), deps/ (npm run deps-check) ; readme-mockups.cjs et apng.cjs, les images de cette page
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

## 👤 Auteur

**Durzo**, [@Durzo-dev](https://github.com/Durzo-dev). Si ces outils te sont utiles et que tu veux dire merci, un
petit don est toujours apprécié !

[![Faire un don via PayPal](https://img.shields.io/badge/Faire_un_don-PayPal-0070ba?style=for-the-badge&logo=paypal&logoColor=white)](https://www.paypal.me/valentinP34)
