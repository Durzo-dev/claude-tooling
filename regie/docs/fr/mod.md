[English](../en/mod.md)

# Mod Claude Code « regie »

Donne à chaque conversation de l'onglet Code un score de 1 à 10 (5 par défaut) que le régulateur
(`regulator/`, voir [regulator.md](regulator.md)) transforme en plafond CPU et en pauses GPU. Le compteur
lui-même est dessiné par le mod `dictee-button` (dossier `dictee/` du même dépôt), sur la rangée de son
bouton : ce mod-ci n'a pas de rangée à lui.

## Rôle

- Au démarrage d'une session : lit `CLAUDE_CODE_SESSION_ID` et `CLAUDE_PID` (`$.process.hookEnv()`)
  et lance `regie.exe set <session> <processus> <score>`. Le score est gardé dans `$.state`
  (`regie.score`), donc par conversation, et survit à un rechargement du mod.
- Chaque seconde : relit `status.json` du régulateur (dossier donné par `regie.exe home`). Si le
  régulateur ne répond plus ou a lâché la conversation, redemande son dossier et relance `set` (au plus
  toutes les 5 s).
- Ajoute `$.regie` à l'interface du moteur : `view()` (score, le score en part `target` comme « 70 % », texte, état `applied` / `pending` /
  `absent` qui colore le cadran, part de la machine utilisée `used` qui le remplit, `label` : le texte
  alternatif du cadran) et `step(+1 | -1)`. Contrat dans `types/index.d.ts`.
- Commande `/regie` : sans argument, affiche le score et ce qui est appliqué ; `/regie 7` change le
  score. Elle s'exécute aussi pendant un tour en cours.

## Réglages

| Réglage | Valeurs | Défaut |
| --- | --- | --- |
| `enabled` | allumé, éteint | allumé |
| `language` | `auto` (suit les réponses de Claude), `en`, `fr` : la langue de tous les mods | `auto` |

Éteinte, la Régie se met en veille : aucun score n’est envoyé au régulateur, pas de cadran ni de `/regie`, et les autres mods choisissent eux-mêmes leur langue.

`/claude-tooling` dans une conversation les affiche au-dessus de la saisie (rangée du mod `update`) ; un terminal les a aussi dans `/config`. Un changement s’applique tout de suite : il recharge le mod. Leurs titres et descriptions y sont en anglais (un manifeste n’a qu’une langue).

## Fichiers

| Fichier | Rôle |
|---|---|
| `claude-mod/regie/hooks/register.ts` | Les crochets : démarrage, lecture du statut, langue, `$.regie`, `/regie`. |
| `claude-mod/regie/hooks/view.ts` | Fonctions pures : lecture de `status.json`, texte du compteur, bornes du score. |
| `claude-mod/regie/hooks/i18n.ts` | Choix de la langue et fonction de traduction (une clé inconnue lève). |
| `claude-mod/regie/hooks/locales/en.ts`, `fr.ts` | Tous les textes visibles, un fichier par langue, mêmes clés. |
| `claude-mod/regie/types/index.d.ts` | Contrat de `$.regie` et de l'état `regie.score`. |
| `claude-mod/regie/tests/regie.test.ts` | Tests du mod (`claude plugin test`). |
| `../tests/regie-texts.test.mjs` (racine du dépôt) | Test-garde des textes : mêmes clés dans les deux langues, aucun texte écrit dans le code. |

## La langue

Les textes du compteur, des messages et de `/regie` sont en anglais ou en français. La langue est, dans
l'ordre :

1. celle du réglage `language` du mod (`userConfig` dans `plugin.json`), quand il vaut `en` ou `fr` ; `auto`, sa valeur
   par défaut, laisse le choix aux sources suivantes ;
2. la langue dans laquelle Claude répond : à chaque `turn.complete` de la conversation principale (le rapport
   d'un sous-agent ne compte pas), `hooks/shared/answer-language.ts` compte les mots courants de chaque langue
   dans la prose de la réponse, sans le code, les chemins ni les liens. Une réponse trop courte ou trop mêlée
   ne change rien. La dernière langue entendue est gardée dans `$.store` (clé `answerLanguage`), pour
   qu'une nouvelle session démarre dans celle-ci ;
3. celle que la Dictée garde (`dictee/data/language.txt`, écrit par le menu de langue de la Dictée),
   relue chaque seconde ;
4. la langue du système (`Get-UICulture`, demandée une seule fois), si c'est l'une des deux ;
5. l'anglais.

Un choix gardé dans `$.store` (clé `language`) par une version qui réglait la langue par une commande passe dans le
réglage au démarrage d'une session, puis est effacé ; là où le réglage ne peut pas être écrit, il reste en vigueur tant
que le réglage vaut `auto`. Un mod n'a ni DOM ni accès à la langue de l'application :
c'est pourquoi le système est interrogé par PowerShell. Le texte de description et l'indice d'argument de
`/regie` sont fixés au démarrage de la session, dans la langue d'alors.

Le cadran est dessiné par `dictee-button` avec les textes que lui donne `$.regie.view()` (`target`, `detail`,
`label`) : il n'a aucun texte de la Régie à lui. Entre `−` et `+`, il écrit `target`, le score en part de la
machine qu'il laisse à la conversation (`score × 10`, le plafond propre du régulateur ; « 100 % » au score 10,
sans plafond). Le reste (`label`, puis `detail`) est l'infobulle du cadran, pas sur la rangée : la rangée garde
sa place pour les jauges.

## Le texte du compteur

Il ne dit que ce que le régulateur a fait : « 50 % max » (plafond propre), « 32 % alloués » (part du
budget partagé, sous le plafond propre), « sans plafond » (score 10 seul), suivi de « · GPU ralenti »
quand un de ses processus est gelé par intervalles. Avant que le régulateur ait appliqué le score :
« réglage… » ; sans régulateur qui réponde depuis 5 s : « régulateur absent ». En anglais : « 50% max »,
« 32% allocated », « no cap », « GPU slowed », « applying… », « regulator absent ».

## Installer

Le dossier du mod va dans `CLAUDE_CODE_PLUGIN_DIRS` (bloc `env` de `~/.claude/settings.json`), à côté
de celui de `dictee-button`, séparé par `;`. `regulator\build.ps1` doit avoir construit
`regulator\bin\regie.exe` : le mod le trouve depuis son propre dossier (`$.plugin.root`, deux niveaux
au-dessus), sans chemin en dur.

## Étendre

- Un nouveau texte : une clé dans `en.ts` et dans `fr.ts`, appelée par `t('clé')` ; jamais de texte dans le code.
- Une nouvelle langue : un fichier dans `locales/`, son code dans `LANGUAGES` et `TEXTS` (`i18n.ts`), et
  dans le test-garde.
- Une nouvelle valeur du compteur : un champ de `RegieView` (`types/index.d.ts`), calculé dans `viewOf`.

## Tester

Depuis le dossier de la Régie :

```
claude plugin validate claude-mod\regie
claude plugin test claude-mod\regie
```

Depuis la racine du dépôt, `node --test tests/regie-texts.test.mjs` lance le test-garde des textes (`npm test` lance tout, sauf les tests des mods, que seul `claude plugin test` lance).

## Pièges

- Le validateur refuse qu'on garde `$` dans une variable : les fonctions de `$.regie` sont créées dans
  le crochet de démarrage et gardent son `$` en fermeture.
- `dictee-button` lit `$.regie` dans un `try` : sans ce mod, l'appel échoue et la rangée montre le bouton
  seul.
- Un test de mod qui lance une session doit répondre à `store.get`, `fs.read` et `process.run` (dont la
  commande `powershell` de la langue du système).
