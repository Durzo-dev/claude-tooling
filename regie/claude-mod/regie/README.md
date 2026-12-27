# Mod Claude Code « regie »

Donne à chaque conversation de l'onglet Code un score de 1 à 10 (5 par défaut) que le régulateur
(`regulator/`) transforme en plafond CPU et en pauses GPU. Le compteur lui-même est dessiné par le mod
`dictee-button` (dossier `dictee/` du même dépôt), sur la rangée de son bouton : ce mod-ci n'a pas de rangée à lui.

## Rôle

- Au démarrage d'une session : lit `CLAUDE_CODE_SESSION_ID` et `CLAUDE_PID` (`$.process.hookEnv()`)
  et lance `regie.exe set <session> <processus> <score>`. Le score est gardé dans `$.state`
  (`regie.score`), donc par conversation, et survit à un rechargement du mod.
- Chaque seconde : relit `status.json` du régulateur (dossier donné par `regie.exe home`). Si le
  régulateur ne répond plus ou a lâché la conversation, redemande son dossier et relance `set` (au plus toutes les 5 s).
- Ajoute `$.regie` à l'interface du moteur : `view()` (score, texte, état `applied` / `pending` /
  `absent` qui colore le cadran, part de la machine utilisée `used` qui le remplit) et
  `step(+1 | -1)`. Contrat dans `types/index.d.ts`.
- Commande `/regie` : sans argument, affiche le score et ce qui est appliqué ; `/regie 7` change le
  score. Elle s'exécute aussi pendant un tour en cours.

## Fichiers

| Fichier | Rôle |
|---|---|
| `hooks/register.ts` | Les crochets : démarrage, lecture du statut, `$.regie`, `/regie`. |
| `hooks/view.ts` | Fonctions pures : lecture de `status.json`, texte du compteur, bornes du score. |
| `types/index.d.ts` | Contrat de `$.regie` et de l'état `regie.score`. |
| `tests/regie.test.ts` | Tests (`claude plugin test`). |

## Le texte du compteur

Il ne dit que ce que le régulateur a fait : « 50 % max » (plafond propre), « 32 % alloués » (part du
budget partagé, sous le plafond propre), « sans plafond » (score 10 seul), suivi de « · GPU ralenti »
quand un de ses processus est gelé par intervalles. Avant que le régulateur ait appliqué le score :
« réglage… » ; sans régulateur qui réponde depuis 5 s : « régulateur absent ».

## Installer

Le dossier du mod va dans `CLAUDE_CODE_PLUGIN_DIRS` (bloc `env` de `~/.claude/settings.json`), à côté
de celui de `dictee-button`, séparé par `;`. `regulator\build.ps1` doit avoir construit
`regulator\bin\regie.exe` : le mod le trouve depuis son propre dossier (`$.plugin.root`, deux niveaux
au-dessus), sans chemin en dur.

## Tester

```
claude plugin validate claude-mod\regie
claude plugin test claude-mod\regie
```

## Pièges

- Le validateur refuse qu'on garde `$` dans une variable : les fonctions de `$.regie` sont créées dans
  le crochet de démarrage et gardent son `$` en fermeture.
- `dictee-button` lit `$.regie` dans un `try` : sans ce mod, l'appel échoue et la rangée montre le bouton
  seul.
