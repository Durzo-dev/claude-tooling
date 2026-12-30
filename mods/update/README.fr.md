# update

[English version](README.md)

## Rôle

Dit qu'une nouvelle version de claude-tooling est sortie, et l'installe en un clic : une rangée au-dessus de la
saisie, dans l'onglet Code, en anglais ou en français. Tant qu'elle est là, les rangées des autres mods de
claude-tooling (le bandeau des agents, la rangée Dictée) ne sont pas dessinées ; celles des autres plugins
restent.

Ce mod porte aussi `/claude-tooling`, la rangée des réglages de tous les mods de claude-tooling (plus bas).

| État | La rangée | Boutons |
| --- | --- | --- |
| disponible | « claude-tooling 1.3.0 disponible » (obligatoire : « … requis », orange) | Nouveautés, Plus tard (pas si obligatoire), Mettre à jour |
| en cours | « Mise à jour vers 1.3.0… », l'étape, une barre, « 3/5 » | aucun |
| faite | « claude-tooling 1.3.0 installé » | OK, qui se remplit en 5 s puis s'appuie seul |
| refusée | « Fichiers modifiés par l'utilisateur » | Instructions, Plus tard (pas si obligatoire) |
| échouée | « La mise à jour a échoué · dernière ligne d'erreur » | Fermer (pas si obligatoire), Réessayer |

La rangée ne disparaît que par OK, Plus tard ou Fermer. Plus tard garde la version écartée : la suivante, ou une
obligatoire, est annoncée. Fermer la cache jusqu'à la vérification suivante.

## Rangée des dépendances

Pour le mainteneur du dépôt seulement : elle demande `dictee/data/deps/report.json`, écrit par la
[vérification mensuelle des dépendances](../../docs/fr/deps.md). Sans ce fichier, rien ne paraît.

| Rapport | La rangée |
| --- | --- |
| candidats mesurés | « ⟳ Dépendances : 2 mises à jour testées · 1 écartée » |
| la vérification ou un candidat a échoué | « ⚠ Dépendances : le banc a échoué · dernière ligne d'erreur » (couleur d'avertissement) |

« Testées » compte les candidats retenus ou à décider. Les non mesurés ne sont comptés que lorsque rien n'a été
testé ni écarté. Un rapport sans candidat et sans échec ne montre pas de rangée, quoi qu'il ait mis de côté ou pas
pu lire.

**Rapport** ouvre `dictee/data/deps/report.html`, et **Plus tard** garde la date du rapport : la rangée disparaît
jusqu'à un rapport plus récent. Il est lu une fois, au début d'une session. Elle cède la place à la rangée de mise à
jour, se place sous la rangée des réglages quand celle-ci est ouverte, et comme la rangée de mise à jour elle cache
les rangées des autres mods de claude-tooling.

## /claude-tooling

La commande porte le nom du dépôt : les noms de commande sont communs à tous les plugins, et un nom déclaré à nouveau
remplace le précédent, donc un mot courant (un « réglages » d'un autre mod) prendrait sa place sans prévenir.

`/claude-tooling` ouvre une rangée au-dessus de la saisie, et la ferme (comme son bouton **Fermer**) : un tableau des mods,
de leurs réglages et d’un bouton par valeur, en anglais ou en français. Le bouton choisi et le nom d’un mod allumé sont
dans la couleur d’accent ; un nombre se règle par − et +. Chaque mod sauf celui-ci a un interrupteur : éteint, le mod se
met en veille, et la rangée ne montre que son interrupteur et « désactivé » (la Dictée garde la ligne du cadran de la Régie, que sa rangée
dessine encore). Les boutons sont des pastilles bordées d’une ligne : le bureau ajoute à une boîte bordée environ une
demi-ligne au-dessus et en dessous si elle ne fixe pas `paddingY`, ce qui rendait la rangée plus haute que le bandeau.
Un mod absent (une installation légère n’a
ni Régie ni Dictée) n’a pas de ligne. Les autres rangées restent en dessous, pour qu’un changement se voie tout de
suite. Un appui écrit le réglage de `/config` (`$.config.set`), que le terminal voit donc aussi ; un changement
refusé est dit dans un avis.

## Réglages

| Réglage | Valeurs | Défaut |
| --- | --- | --- |
| `check` | `daily`, `weekly`, `never` | `daily` |

À quelle fréquence GitHub est interrogé sur une nouvelle version. Avec `never`, il l’est toujours une fois par jour, mais seule une version obligatoire est montrée.

`/claude-tooling` dans une conversation les affiche au-dessus de la saisie (rangée du mod `update`) ; un terminal les a aussi dans `/config`. Un changement s’applique tout de suite : il recharge le mod. Leurs titres et descriptions y sont en anglais (un manifeste n’a qu’une langue).

## Mise à jour à la main

Ce qu'ouvre le bouton **Instructions**. Dans le dossier du clone, dans PowerShell :

```powershell
git pull
npm run setup
```

Ce qui est là reste ; ajoute `-- --light` si tu as installé ainsi. Si `git pull` refuse parce que tu as modifié
des fichiers du clone, mets d'abord tes changements de côté (commite-les, ou copie-les ailleurs puis
`git restore <fichier>`). Une installation plus ancienne que la rangée de mise à jour la reçoit ainsi, une fois.

## Fichiers

| Fichier | Contient |
| --- | --- |
| `hooks/register.tsx` | la vérification, la rangée, la mise à jour elle-même |
| `hooks/update.ts` | les décisions, sans moteur : versions, marque obligatoire, vérification, ce qui est proposé, les lignes d'étape de l'installation |
| `hooks/deps.ts` | ce que dit la rangée des dépendances, sans moteur |
| `hooks/settings.ts` | ce que montre la rangée `/claude-tooling` et ce que fixe un appui, sans moteur |
| `hooks/settings-row.tsx`, `icons.ts` | le dessin de cette rangée, son interrupteur et son icône |
| `hooks/locales/en.ts`, `fr.ts` | les textes |
| `hooks/i18n.ts` | la langue, choisie comme les autres mods |
| `types/index.d.ts` | les valeurs gardées dans `$.state` |

## Données

- Une requête à `api.github.com/repos/Durzo-dev/claude-tooling/releases`, au plus une fois par jour (par semaine avec `check` à `weekly`), sans
  en-tête ni donnée personnelle.
- La version locale est la dernière étiquette `v*` que `HEAD` atteint (`git describe`). Un clone sans étiquette
  n'annonce rien.
- `$.store` : `check` (heure de la dernière vérification et Release trouvée), `dismissed` (la version écartée),
  `unfinished` (la version dont l'installation n'est pas finie), `depsDismissed` (la date du rapport des
  dépendances écarté).
- `dictee/data/deps/report.json`, quand la vérification du mainteneur l'a écrit.
- `.install.json` à la racine du clone, écrit par `tools/setup.mjs` et ignoré par git : légère ou complète,
  lancement à l'ouverture de session, version de la dernière installation réussie.
- Une Release est obligatoire quand ses notes contiennent `<!-- required -->`.
  Le mod lit la liste des 30 dernières Releases (brouillons et préversions écartés) : la plus récente est proposée,
  et elle est obligatoire aussi quand une des versions entre celle du clone et elle l'est ; une 1.4.0 obligatoire
  suivie d'une 1.5.0 facultative ne peut donc pas être écartée depuis la 1.3.0.
- Une mise à jour obligatoire refusée (fichiers modifiés) garde la rangée et cache les autres jusqu'à la correction
  à la main : c'est le sens d'« obligatoire ».

## Déroulé

1. `session.start` : GitHub est interrogé si la dernière vérification a un jour (une semaine, selon le réglage) ; la Release gardée est proposée
   quand elle est plus récente que l'étiquette du clone (ou tirée et pas installée).
2. Le rapport des dépendances, s'il existe, donne sa rangée (plus haut).
3. Mettre à jour : `git status --porcelain --untracked-files=no` (non vide : refus), `git pull --ff-only`,
   l'étiquette doit alors être là, puis `node tools/setup.mjs --yes` avec `--light` et `--no-autostart` comme
   l'installation, ses lignes « [n/total] étape » menant la barre.
4. Les conversations déjà ouvertes gardent leurs mods ; les nouvelles chargent la nouvelle version.

## Étendre

Un nouvel état est une phase de `View`, un titre `title.<phase>` dans les deux langues et ses boutons. Un nouveau
mod du dépôt qui dessine une rangée s'ajoute à `HIDDEN_ROWS`. Une nouvelle étape d'installation s'ajoute à
`stepsFor` (`tools/setup-lib.mjs`) avec son libellé dans les deux langues : le mod l'affiche telle qu'écrite. Un nouveau réglage s'ajoute au manifeste de
son mod et à `MODS` (`hooks/settings.ts`), avec ses textes dans les deux langues : `tests/settings-catalog.test.mjs`
tient les deux ensemble.

## Tester

`claude plugin test mods/update` (décisions et rangée, avec GitHub, git, installation et horloge simulés), et
`npm test` à la racine (textes, étapes d'installation).

## Pièges

- Le processus lancé par `$.process.spawn` meurt quand le mod se recharge, ce qui arrive là où le dossier du
  plugin est surveillé et que le tirage a changé ce mod : la mise à jour repart au rechargement (l'installation
  peut être relancée sans risque).
- L'installation est lancée par `node` et non par `npm run setup` : `$.process.spawn` n'a pas de shell, et `npm`
  est un script.
- Le libellé d'un bouton est un `Text` de taille `caption` ; la jauge de OK est une boîte derrière un bouton
  `plain`.
- Les couleurs de la rangée sont des clés de thème (`suggestion`, `background`, `promptBorder`) : l'application
  dessine un nom de couleur qu'elle ne connaît pas, `bg-accent` ou `text-accent` aussi, dans la couleur du texte.
  L'interrupteur et l'icône sont des images qui portent leurs couleurs.
- GitHub permet 60 requêtes par heure sans jeton ; une erreur réseau ne montre rien.
