[English](../en/deps.md)

# Vérification mensuelle des dépendances

Pour le mainteneur du dépôt : `npm run deps-check` cherche les nouvelles versions et les nouveaux modèles des
dépendances de la Dictée, mesure chacun au banc des dépendances contre la combinaison installée, et commite ceux
qui passent le seuil sur une branche `claude/deps-AAAA-MM`, dans un worktree à côté du clone. Il ne pousse jamais :
fusionner la branche, pousser et publier restent au mainteneur. `npm run deps-schedule` installe la tâche planifiée
Windows qui le lance une fois par mois quand l'ordinateur est inactif ; l'installation ne l'installe jamais.

## Fichiers

| Fichier | Rôle |
|---|---|
| `tools/deps/sources.mjs` | Lit npm, GitHub et Hugging Face, sans jeton, sous l'en-tête User-Agent `claude-tooling-deps`. |
| `tools/deps/candidates.mjs` | Les décisions, sans entrée ni sortie : ce qui est installé, les candidats, les familles, ce qui a été vu, le seuil, ce qu'un candidat retenu change dans les fichiers, son message de commit. |
| `tools/deps/check.mjs` | Le déroulé : téléchargements, worktree, banc, commits, état, rapport. |
| `tools/deps/report.mjs` | `report.json`, `report.html` et la note de la liste des tâches. |
| `tools/deps/schedule.mjs` | La tâche planifiée. |
| `tools/download.mjs` | Les téléchargements, avec reprise et vérification du sha256, partagés avec l'installation. |

## Données

Toutes dans `dictee/data/deps/`, jamais versionnées :

| Fichier | Contenu |
|---|---|
| `run.json` | L'état du passage du mois : ses candidats, le résultat de chacun, son commit. Un passage interrompu reprend à partir de lui. |
| `seen.json` | Les clés des candidats déjà mesurés (composant, version ou nom, sha256) : jamais retéléchargés ni remesurés. |
| `cache/` | Les candidats téléchargés, décompressés à côté de leur archive. Gardés : un téléchargement interrompu reprend. |
| `bench/` | Les rapports du banc pour la combinaison installée et pour chaque candidat. |
| `report.json` | Lu par le mod `update` : `date`, `branch` (null si rien n'a été commité), `retained`, `toDecide`, `rejected` (avec `status` `rejected` ou `failed`), `notMeasured`, `excluded` (mis de côté sans téléchargement), chacun avec son `name`, ses `reasons` et ses `figures` ; `failure` (la dernière ligne de l'erreur, ou null), `sourceErrors`, `previousBranches`, `note`. |
| `report.html` | Le tableau des candidats, et une page côte à côte pour un nouveau modèle de langage. |
| `check.log` | Ce qu'a fait chaque passage. |

`tools/deps/config.local.json` (ignoré par git) peut nommer la liste des tâches du mainteneur : `{ "taskList": "<chemin de TACHES.md>" }`.

## Sources et candidats

| Composant | Source | Candidat |
|---|---|---|
| Electron | npm `dist-tags` : `<majeure>-x-y` et `latest` | la dernière version de la majeure installée et la dernière majeure stable, mesurées séparément |
| sherpa-onnx-node | npm `dist-tags.latest` | une version stable plus récente |
| llama.cpp | GitHub, les dix releases les plus récentes | le build `bNNNNN` le plus récent qui a `llama-bNNNNN-bin-win-vulkan-x64.zip`, jamais les builds intermédiaires |
| Parakeet | GitHub, release `asr-models` de sherpa-onnx (nom, taille, digest de chaque archive) | l'archive installée quand son sha256 a changé (republiée sous le même nom) ; un modèle TDT ou TDT-CTC 0.6B en int8, pas d'une seule langue (le français seul conviendrait), pas plus ancien que l'installé, comme nouveau modèle |
| Gemma | Hugging Face, les modèles de Google ; puis les fichiers de chaque dépôt QAT GGUF, instruit, plus récent que l'installé | ses fichiers `*q4_0*.gguf` (pas le projecteur de vision), 20 Go au plus, avec leur sha256 LFS |

Les builds de llama.cpp sont des préversions sur GitHub : sa release « latest » est une release de version sans
l'archive Windows, d'où la lecture de la liste. Les archives hors de la famille (anglais seul, int4, int2, fp16,
fp32, versions plus anciennes) figurent au rapport comme mises de côté, jamais téléchargées.

## Déroulé

1. Lire les sources ; retirer les candidats de `seen.json` ; ordre : paquets npm, llama.cpp, modèles de voix, modèles de langage.
2. Pour chaque candidat :
   - sans le corpus de voix enregistré (`dictee/data/bench/voice/*.wav`), sherpa-onnx-node et Parakeet sont « non mesurés », sans téléchargement ;
   - llama.cpp et un modèle de langage attendent (mesurés à un passage suivant) tant que la mémoire vidéo laisse moins que le modèle plus 1,5 Go : une carte pleine fait déborder le banc en mémoire partagée ;
   - paquets npm : leur version est écrite dans le `dictee/package.json` du worktree et `npm install` y tourne (son verrou suit), et le binaire d'Electron est récupéré ; le banc tourne depuis le clone avec les `node_modules` du worktree ;
   - les autres : téléchargés dans le cache, vérifiés par leur sha256 (calculé quand la source n'en donne pas), décompressés ; le banc tourne depuis le clone avec le chemin du candidat ;
   - la combinaison installée est mesurée dans le même passage, sur les mêmes parties, par le même banc.
3. Les parties du banc : toujours les tests de l'application et `--smoke-test` ; la voix là où le candidat agit sur elle (Electron, sherpa-onnx-node, Parakeet) si le corpus est là ; la reformulation pour llama.cpp et un modèle de langage. Un modèle de langage tourne sur le llama.cpp retenu dans le même passage, sinon sur l'installé.
4. Le seuil, une fois les tests et le lancement de l'application réussis :
   - une **version** (Electron, sherpa-onnx-node, llama.cpp, une archive republiée) : pas pire ; taux d'erreur sur les mots au plus 0,5 point au-dessus de l'installé, 0 détail technique perdu, vitesse au moins 90 % (facteur temps réel pour la voix, tokens par seconde pour la reformulation) ;
   - un **nouveau modèle de voix** : mieux ; au moins 1 point de taux d'erreur en moins, vitesse au moins 80 % ;
   - un **nouveau modèle de langage** : 0 détail perdu, similarité au moins celle de l'installé moins 2 points, vitesse au moins 80 % ; puis « à décider » : le mainteneur lit la page côte à côte.
5. Un candidat retenu ou à décider : un commit sur `claude/deps-AAAA-MM` dans le worktree (`../claude-tooling-deps`, créé depuis `main` s'il manque), sous le `user.name` et le `user.email` de la configuration git propre au clone, avec les mesures dans le message et aucun texte transcrit. Paquets npm : `dictee/package.json` et son verrou. Les autres : leur entrée de `tools/setup-lib.mjs` avec son sha256, le chemin par défaut de `dictee/src/config.mjs` pour un nouveau modèle, le build dans les tableaux des README pour llama.cpp. Un candidat non retenu remet en place les fichiers du worktree.
6. `report.json`, `report.html`, puis la note : entre `<!-- deps-report:start -->` et `<!-- deps-report:end -->` de la liste des tâches nommée dans `config.local.json` (une section sous son titre est ajoutée s'ils manquent). Rien n'est écrit pendant un rebase en cours dans ce dossier (`rebase-merge` ou `rebase-apply`) : le rapport le dit, et le passage suivant l'écrit.

Un candidat qui échoue (un banc sans rapport, une archive qui ne se décompresse pas) est « en échec » avec la dernière ligne de son erreur ; les autres sont mesurés quand même, et il est retenté le mois suivant. Un mois déjà fait ne repasse pas : `npm run deps-check -- --force` relit les sources et garde ce que le mois a déjà mesuré ou commité.

## Tâche planifiée

`npm run deps-schedule` enregistre « claude-tooling deps-check » : le 1er de chaque mois à 03 h, démarrée seulement
après 10 minutes d'inactivité de l'ordinateur, en attendant cette inactivité jusqu'à 7 jours, arrêtée quand
l'ordinateur n'est plus inactif et relancée à l'inactivité suivante (le passage reprend à partir de `run.json`),
lancée dès que possible si un démarrage a été manqué. Priorité inférieure à la normale, 12 heures au plus, par
`conhost.exe --headless` (aucune fenêtre). `-- --show` relit ses conditions dans le Planificateur de tâches,
`-- --remove` la retire, `-- --name <nom>` agit sur une tâche d'un autre nom, `-- --dry-run` affiche son XML.

## Étendre

Une nouvelle source : un lecteur dans `sources.mjs`, sa décision dans `candidates.mjs` (avec une réponse enregistrée
dans `tests/fixtures/deps/`), sa place dans `inOrder`, `partsFor`, `decide` et `retainedEdits`.

## Tester

`npm test` lance, sans réseau : les décisions aux bornes du seuil (`tests/deps-candidates.test.mjs`), les sources sur
des réponses enregistrées (`deps-sources`), le rapport et la note (`deps-report`), un passage entier dans un dépôt
jetable et son worktree, avec des remplaçants du banc et de npm (`deps-check`), les téléchargements contre un serveur
local (`download`), et le XML de la tâche (`deps-schedule`). `DEPS_SCHEDULE_TRIAL=1` y ajoute une vraie tâche d'un nom
à elle, créée, relue puis retirée.

## Pièges

- La Dictée tient ses `node_modules` et son `llama-server.exe` : tout candidat vit dans le cache ou le worktree, jamais à la place d'un fichier en service. `npm install` ne tourne jamais dans le clone.
- Le worktree a besoin de son propre `npm install` ; ses `node_modules` suivent le dernier candidat mesuré.
- Une branche d'un mois précédent non fusionnée dans `main` n'est jamais supprimée : le rapport la cite.
- Les tests ne créent jamais la vraie tâche et n'écrivent jamais dans une vraie liste de tâches : un nom et un dossier à eux.
- Un nouveau Gemma peut demander un llama.cpp plus récent : llama.cpp est mesuré d'abord, le modèle tourne ensuite sur celui retenu.
