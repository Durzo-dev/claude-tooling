# update

[English version](README.md)

## Rôle

Dit qu'une nouvelle version de claude-tooling est sortie, et l'installe en un clic : une rangée au-dessus de la
saisie, dans l'onglet Code, en anglais ou en français. Tant qu'elle est là, les rangées des autres mods de
claude-tooling (le bandeau des agents, la rangée Dictée) ne sont pas dessinées ; celles des autres plugins
restent.

| État | La rangée | Boutons |
| --- | --- | --- |
| disponible | « claude-tooling 1.3.0 disponible » (obligatoire : « … requis », orange) | Nouveautés, Plus tard (pas si obligatoire), Mettre à jour |
| en cours | « Mise à jour vers 1.3.0… », l'étape, une barre, « 3/5 » | aucun |
| faite | « claude-tooling 1.3.0 installé » | OK, qui se remplit en 5 s puis s'appuie seul |
| refusée | « Fichiers modifiés par l'utilisateur » | Instructions, Plus tard (pas si obligatoire) |
| échouée | « La mise à jour a échoué · dernière ligne d'erreur » | Fermer (pas si obligatoire), Réessayer |

La rangée ne disparaît que par OK, Plus tard ou Fermer. Plus tard garde la version écartée : la suivante, ou une
obligatoire, est annoncée. Fermer la cache jusqu'à la vérification suivante.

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
| `hooks/update.ts` | les décisions, sans moteur : versions, marque obligatoire, vérification quotidienne, ce qui est proposé, les lignes d'étape de l'installation |
| `hooks/locales/en.ts`, `fr.ts` | les textes |
| `hooks/i18n.ts` | la langue, choisie comme les autres mods |
| `types/index.d.ts` | la valeur gardée dans `$.state` |

## Données

- Une requête à `api.github.com/repos/Durzo-dev/claude-tooling/releases`, au plus une fois par jour, sans
  en-tête ni donnée personnelle.
- La version locale est la dernière étiquette `v*` que `HEAD` atteint (`git describe`). Un clone sans étiquette
  n'annonce rien.
- `$.store` : `check` (heure de la dernière vérification et Release trouvée), `dismissed` (la version écartée),
  `unfinished` (la version dont l'installation n'est pas finie).
- `.install.json` à la racine du clone, écrit par `tools/setup.mjs` et ignoré par git : légère ou complète,
  lancement à l'ouverture de session, version de la dernière installation réussie.
- Une Release est obligatoire quand ses notes contiennent `<!-- required -->`.
  Le mod lit la liste des 30 dernières Releases (brouillons et préversions écartés) : la plus récente est proposée,
  et elle est obligatoire aussi quand une des versions entre celle du clone et elle l'est ; une 1.4.0 obligatoire
  suivie d'une 1.5.0 facultative ne peut donc pas être écartée depuis la 1.3.0.
- Une mise à jour obligatoire refusée (fichiers modifiés) garde la rangée et cache les autres jusqu'à la correction
  à la main : c'est le sens d'« obligatoire ».

## Déroulé

1. `session.start` : GitHub est interrogé si la dernière vérification a un jour ; la Release gardée est proposée
   quand elle est plus récente que l'étiquette du clone (ou tirée et pas installée).
2. Mettre à jour : `git status --porcelain --untracked-files=no` (non vide : refus), `git pull --ff-only`,
   l'étiquette doit alors être là, puis `node tools/setup.mjs --yes` avec `--light` et `--no-autostart` comme
   l'installation, ses lignes « [n/total] étape » menant la barre.
3. Les conversations déjà ouvertes gardent leurs mods ; les nouvelles chargent la nouvelle version.

## Étendre

Un nouvel état est une phase de `View`, un titre `title.<phase>` dans les deux langues et ses boutons. Un nouveau
mod du dépôt qui dessine une rangée s'ajoute à `HIDDEN_ROWS`. Une nouvelle étape d'installation s'ajoute à
`stepsFor` (`tools/setup-lib.mjs`) avec son libellé dans les deux langues : le mod l'affiche telle qu'écrite.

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
- GitHub permet 60 requêtes par heure sans jeton ; une erreur réseau ne montre rien.
