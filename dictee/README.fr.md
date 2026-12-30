[English](README.md)

# Dictée

Dictée vocale locale pour Windows, avec une passe de reformulation automatique. Rien ne quitte l'ordinateur.

1. Cliquez sur le bouton « Dictée » au-dessus de la zone de saisie de Claude, ou appuyez sur le raccourci (`Ctrl+Alt+D`), et parlez ; cliquez ou appuyez de nouveau pour terminer.
2. L'enregistrement est transcrit, puis reformulé : hésitations et redites retirées, texte plus court et plus clair.
3. Une fenêtre de relecture montre la dictée brute à côté du texte reformulé, que vous pouvez modifier.
4. Joignez des fichiers si besoin : choisissez-les, déposez-les sur la fenêtre, ou collez une capture d'écran.
5. Entrée colle les pièces jointes et le texte là où vous écriviez et les envoie. Échap annule.

L'outil apprend de vos modifications : un mot corrigé dans la fenêtre de relecture est retenu et corrigé dans les dictées suivantes, et vos textes validés servent d'exemples de style. Tout ce qui est appris est dans `data/learning.json`, que vous pouvez modifier.

## Fichiers

| Chemin | Rôle |
|---|---|
| `src/core/` | Logique pure : comparaison de mots, apprentissage, consigne, garde des chiffres et noms de fichiers, découpe audio, suivi de la fenêtre Claude, pièces jointes |
| `src/engines/` | Reconnaissance vocale (sherpa-onnx, Parakeet), modèle de langage (llama.cpp), collage (PowerShell) |
| `src/ui/` | Pastille d'état, fenêtre de relecture, fenêtre du banc de voix, capture du micro, jetons de design, textes (`locales/`) |
| `src/main.mjs` | Déroulé de l'application |
| `src/voice-bench-window.mjs`, `src/voice-bench-files.mjs` | La fenêtre du banc de voix et ses fichiers |
| `bench/voice-texts/fr/` | Les 20 textes lus pour le banc de voix |
| `tools/bench.mjs` | Passe des dictées d'exemple dans les moteurs, avec les temps ; le banc des dépendances |
| `tools/autostart.mjs` | Ajoute ou retire le raccourci de démarrage de Windows |
| `claude-mod/dictee-button/` | Mod Claude Code : le bouton au-dessus de la zone de saisie |
| `data/` | Vos réglages, le fichier d'apprentissage et l'historique (non versionnés) |

## Installation

`npm run setup` à la racine du dépôt fait tout : les dépendances, les moteurs et les modèles, qui ne sont
pas versionnés (`models/stt/`, `engines/llama/`, `models/llm/`), et le lancement à l'ouverture de session.
Voir le [README racine](../README.fr.md#-installation).

## Utilisation

`npm start` lance l'outil dans la zone de notification. `npm test` lance les tests. Les réglages vont dans `data/config.json` (`hotkey`, `autoSend`, `language`, `stt`, `llm`) ; les valeurs par défaut sont dans `src/config.mjs`.

## Banc

`npm run deps-bench`, à la racine du dépôt, mesure une combinaison de dépendances (Electron, sherpa-onnx, modèle de voix, llama.cpp, modèle de langage) et écrit `data/bench/report-<date>.json`, pour comparer la combinaison installée à une candidate. Le rapport contient des transcriptions de votre voix et de vos dictées : il reste dans `data/`, jamais versionné.

### Corpus de voix

« Enregistrer le banc de voix… », dans le menu de l'icône de la Dictée, ouvre une fenêtre qui montre un par un les 20 textes de `bench/voice-texts/fr/`. Lisez chacun à voix haute, une fois : la capture est celle de la dictée. Espace enregistre et arrête, Entrée passe au suivant ; « Suivant » écrit `data/bench/voice/NN.wav` (16 kHz, mono) et `NN.txt`, copie du texte lu, qui sert de référence. La fenêtre reprend au premier texte non enregistré, et un texte enregistré peut être refait. Les enregistrements ne sont jamais versionnés.

### Mesures

| Partie | Mesure |
|---|---|
| Voix | Taux d'erreur sur les mots (distance de Levenshtein sur les mots, divisée par le nombre de mots de la référence ; minuscules, sans ponctuation, une seule apostrophe et un seul tiret, chiffres tels quels), global et par texte ; facteur temps réel, médiane de 3 passages. Sans enregistrement, la partie est sautée. |
| Reformulation | Sur `data/samples/*.txt` et les entrées de l'historique qui ont un texte validé : détails techniques perdus (`src/core/guard.mjs`, 0 attendu), similarité avec le texte validé (1 − distance sur les mots / plus grande longueur), tokens par seconde et durée de l'ensemble (médiane de 3 passages), temps de chargement. Température 0, graine fixe, aucune consigne réutilisée ; l'exemple qui est le texte même en cours de reformulation est écarté. |
| Electron | Les tests de l'application exécutés par l'Electron mesuré, puis un lancement réel de l'application avec `--smoke-test`. |

Le rapport contient aussi les versions mesurées, les textes produits, la charge du processeur pendant le passage, sa priorité et le nombre d'autres serveurs de modèle de langage en cours. Le code de sortie est 1 quand une partie a échoué.

### Mesurer un candidat

Chaque composant se donne par un argument (`--speech-model`, `--llama-server`, `--language-model`, `--node-modules`, qui contient Electron et sherpa-onnx) ou par un fichier JSON (`--combination fichier.json`, clés `speechModel`, `llamaServer`, `languageModel`, `nodeModules`, chemins relatifs au fichier) ; ce qui n'est pas donné est le composant installé. `--runs` fixe le nombre de passages, `--voice` un autre dossier d'enregistrements, `--parts` les parties mesurées (`electron,speech,rewriting`, toutes par défaut ; les autres sont écrites comme sautées) et `--output` le fichier du rapport. Exemple : `npm run deps-bench -- --combination candidat.json`.

`--smoke-test` lance l'application à côté d'une autre en cours : profil à part, ni verrou, ni raccourci, ni icône, ni fichier d'état, ni moteur. Elle crée les fenêtres cachées, charge sherpa-onnx (depuis `DICTEE_NODE_MODULES` s'il est défini), écrit « ready » dans `data/app.log` et sur la sortie, puis quitte avec le code 0 ; toute erreur, ou plus de 55 s, donne le code 1.

Le banc lance son propre serveur de modèle de langage sur un port libre, un seul modèle à la fois. L'application en cours garde le sien en mémoire vidéo : fermez Claude pour des vitesses mesurées sans autre modèle chargé, et laissez l'ordinateur au repos.

## Le bouton dans Claude

`claude-mod/dictee-button/` est un mod Claude Code : il dessine un bouton « Dictée » au-dessus de la zone de saisie de chaque session de l'onglet Code. Un clic relance l'outil avec `--toggle` ; ce second lancement ne fait que passer la demande à l'instance en cours, puis s'arrête. Claude charge le mod parce que son dossier est nommé dans `CLAUDE_CODE_PLUGIN_DIRS`, dans le bloc `env` de `~/.claude/settings.json`. `CLAUDE_CODE_PLUGIN_DIR_WATCH=1`, dans le même bloc, fait recharger le mod par les sessions ouvertes quand ses fichiers changent ; sans lui, une session garde la version avec laquelle elle a démarré. Le mod trouve l'outil depuis son propre dossier (`$.plugin.root`, deux niveaux au-dessus) : le dossier peut déménager sans rien changer au mod.

Sur la même rangée, à droite du bouton, le mod dessine le compteur Régie (le score de la session en part de la machine qu'elle peut utiliser, `− 70 % +`, avec ce que le régulateur applique dans l'infobulle du cadran) quand le mod `regie` est chargé lui aussi : il le lit par `$.regie`, que ce mod ajoute. Son cadran est vert quand le régulateur applique le score, orange pendant qu'un nouveau score s'applique, gris quand aucun régulateur ne répond ; il est rempli de la part de toute la machine que la session utilise, et clignote pendant que Claude travaille sur un message. Sans le mod `regie`, la rangée montre le bouton seul.

Quand le mod `gauge` est chargé lui aussi, la rangée porte en plus trois jauges entre le bouton et le cadran Régie, toujours visibles, quoi qu'il y ait dans la zone de saisie : le remplissage du contexte de la conversation (`Conversation : 82 %`, puis les tokens), le quota de 5 heures (heure de remise à zéro) et le quota de la semaine. Chacune est une case qui se remplit de gauche à droite de son pourcentage, bien visible en thème clair comme sombre (la couleur de bordure du thème, un cinquième de la couleur du texte ; un ambre brun à partir de 80 %), avec les deux lignes de texte dessus (contraste de 4,5 au moins sur la partie remplie et sur la partie vide, tenu par un test). Les chiffres viennent de `$.gauge.view()` (voir [`mods/gauge/`](../mods/gauge/README.fr.md)) ; le mod ne fait que les dessiner, et sans le mod `gauge` la rangée est celle décrite plus haut, inchangée. Les trois se partagent la place qui reste : chacune reçoit d'abord sa première ligne plus 10 px de marge de chaque côté (jamais rognée), puis les cases dont la seconde ligne est plus longue reçoivent la place qui leur manque, en proportion, puis ce qui est encore libre est partagé à parts égales, 240 px au plus par case à côté du bouton Dictée et du cadran ; si l'un des deux manque (éteint, ou son mod pas chargé), il n'y a plus de limite et les jauges remplissent la place laissée (`gaugeMax`). Une seconde ligne qui ne tient toujours pas défile sur le côté, toujours vers la gauche, en boucle (une image animée ; si le système demande moins d'animations, elle est coupée par « … »). Quand même les trois premières lignes ne tiennent pas, les libellés passent en forme courte (`Conv. 82 %`) ; le cadran et `− 50 % +` restent toujours. Les cases sont mesurées avec le chiffre le plus large à chaque place, pour garder leur largeur pendant que les chiffres avancent (une ligne qui défile, redessinée, repartirait du début). La place se compte en cellules de caractère (`e.props.bodyColumns`) avec la largeur de chaque caractère dans la police de l'application, gardée dans `hooks/layout.ts` : un mod ne peut pas mesurer un texte. Sur le terminal, les jauges sont une ligne de texte courte.
Sur le bureau, la rangée reprend une partie de la place que l'application laisse au-dessus et en dessous de chaque rangée du bandeau (une marge basse négative, `ROW_MARGIN_BOTTOM` : les 18 px d'une capture sous elle sont devenus 12). La place au-dessus ne peut pas être reprise : une marge haute négative, un `top` relatif ou une marge sur une boîte intérieure ne sont pas pris en compte.

Les textes que le bouton dessine lui-même (son libellé, l'avis quand l'outil ne répond pas, les textes alternatifs des images) sont en français et en anglais, dans `hooks/locales/` ; la langue est celle sur laquelle le mod `regie` s'est mis d'accord (`$.regie.language()` : son réglage `language`, sinon la langue dans laquelle Claude répond, sinon le choix enregistré par la Dictée dans `data/language.txt`, sinon celle du système ; sans le mod `regie`, le bouton lit lui-même les réponses de Claude), redemandée toutes les quelques secondes. `tests/dictee-button-texts.test.mjs` échoue si un texte manque dans une langue ou s'il est écrit dans le code.

## Réglages du bouton

| Réglage | Valeurs | Défaut |
| --- | --- | --- |
| `enabled` | allumé, éteint | allumé |
| `show_wave` | l’onde pendant une dictée, affichée ou non | affichée |
| `show_regie` | le compteur Régie sur la rangée, affiché ou non | affiché |

Ce sont les réglages du mod `dictee-button`. Éteint, le bouton Dictée et son onde disparaissent et l’état de l’outil n’est plus suivi ; la rangée reste pour les jauges et le cadran de la Régie, qui ont leur propre interrupteur, et ne disparaît que s’il n’en reste rien. L’application Dictée continue de tourner.

`/claude-tooling` dans une conversation les affiche au-dessus de la saisie (rangée du mod `update`) ; un terminal les a aussi dans `/config`. Un changement s’applique tout de suite : il recharge le mod. Leurs titres et descriptions y sont en anglais (un manifeste n’a qu’une langue).

## Suivre Claude

L'outil publie son état dans `data/state.json` : phase, niveaux récents du micro (0 à 8), un court message dans la langue de l'interface, et la session qui a demandé la dictée (`--owner=<id>` à côté de `--toggle`). Le bouton dans Claude le lit et affiche, à sa droite et seulement dans la session qui a demandé, une onde sonore pendant que vous parlez et le message (écoute, transcription, envoi des pièces jointes, erreurs). Aucune fenêtre ne s'ouvre pour cela ; `"statusWindow": true` dans `data/config.json` ramène une petite fenêtre d'état, dans le coin bas droit de la fenêtre Claude. Avec `"micButton": true` dans `data/config.json`, une tuile micro flottante s'ajoute à la fenêtre de l'application Claude : elle se place à un décalage fixe du coin bas droit de cette fenêtre, sur l'écran où elle se trouve, et ne s'affiche que lorsqu'elle est au premier plan (ou pendant une dictée). Réduisez ou fermez Claude et le bouton disparaît. Faites glisser le bouton pour changer le décalage.

`npm run autostart` ajoute un raccourci de démarrage de Windows (`npm run autostart -- --remove` le retire). L'outil démarre alors à l'ouverture de session et attend, au repos : le modèle vocal et le modèle de langage se chargent au lancement de Claude, et le modèle de langage est libéré à sa fermeture.

## Pièges

- Avec des pièces jointes, le texte est collé d'abord, puis les fichiers, puis l'outil attend (1,5 s plus 0,7 s par fichier) avant d'appuyer sur Entrée : une application plus lente à accepter un fichier peut ne pas envoyer.

- Le modèle de langage reste chargé tant que Claude tourne, même dans la zone de notification, et occupe environ 7 Go de mémoire vidéo.
- Le collage vise la fenêtre qui avait le focus au début de l'enregistrement.
