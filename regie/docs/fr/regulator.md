[English](../en/regulator.md)

# Régulateur

`regie.exe` bride les processus que lance une conversation de Claude Code (onglet Code de l'application
Claude) selon un score de 1 à 10, et partage la machine entre les conversations qui travaillent.

## Rôle

- **CPU** : plafond dur par conversation (score × 10 % de la machine, sans plafond à 10) et priorité
  (Idle de 1 à 3, inférieure à la normale de 4 à 7, normale de 8 à 10, jamais au-dessus).
- **Partage** : seule à travailler, une conversation a son propre plafond ; à plusieurs, 80 % de la
  machine sont partagés au prorata des scores, sans dépasser le plafond propre de chacune. Une
  conversation au repos (moins de 1 % de la machine pendant 3 s) rend sa part.
- **GPU** : Windows n'a ni plafond ni priorité GPU qui marche. Un processus d'une conversation qui charge
  le GPU (au moins 10 % de son temps s'il tournait librement) n'y tourne que score × 10 % de chaque
  tranche de 500 ms, et reste gelé le reste. Rien n'est gelé à 8 et plus, ni le processus de la
  conversation elle-même.

## Fichiers

| Fichier | Rôle |
|---|---|
| `regulator/src/Policy.cs` | Toutes les décisions, en fonctions pures : échelle, partage, part de temps GPU, seuils. |
| `regulator/src/SessionFile.cs` | Le fichier d'une conversation (processus, heure de naissance, score) et sa validation. |
| `regulator/src/Store.cs` | Dossier de travail, écriture atomique, journal, noms des objets Windows partagés. |
| `regulator/src/Native.cs` | Appels Windows : jobs, arbre des processus, gel et reprise, temps GPU par processus. |
| `regulator/src/Regulator.cs` | La boucle du régulateur. |
| `regulator/src/Pauser.cs` | Les pauses cycliques, sur un fil à part. |
| `regulator/src/Guard.cs` | La garde, qui défait tout si le régulateur est arrêté brutalement. |
| `regulator/src/Program.cs` | La ligne de commande. |
| `regulator/tests/PolicyTests.cs` | Tests unitaires de `Policy` et `SessionFile`. |
| `regulator/tests/measure.ps1` | Mesures de bout en bout sur de fausses conversations. |

## Données

Dossier `data\` du dépôt (ou `--home <dossier>`), jamais `%LOCALAPPDATA%` (voir Pièges) :

- `sessions\<id de session>.json` : `{"pid":…,"score":…,"born":…}`, un par conversation, écrit par `set`.
  `born` est l'heure de création du processus : un numéro de processus repris par un autre programme
  n'est jamais pris pour la conversation.
- `status.json` : réécrit toutes les 500 ms ; par conversation, `score`, `cap` (plafond appliqué, 0 :
  aucun), `ownCap`, `active`, `cpu` (part de la machine utilisée), `gpuPaused` (processus gelés par
  intervalles). Remplacé d'un bloc : un lecteur peut tomber sur l'instant du remplacement et doit
  réessayer (`regie status` le fait).
- `paused.json` : les processus que le régulateur gèle par intervalles (numéro et heure de naissance),
  écrit avant qu'il les gèle et réduit après qu'il les a relâchés. La garde reprend ceux-là aussi, car un
  processus gelé n'est pas toujours dans un job.
- `regie.log` : journal, effacé au-delà de 256 Ko.

## Déroulé

1. `regie set <id> <pid> <score>` vérifie tout (id, processus vivant, score de 1 à 10) avant d'écrire,
   écrit le fichier de session, et lance le régulateur s'il ne tourne pas. Il le lance par WMI : ainsi
   le régulateur n'est dans le job d'aucune conversation (il s'y briderait lui-même). Il le lance détaché,
   sans console (`DETACHED_PROCESS`, fenêtre cachée) : `regie.exe` est un programme console, et un
   régulateur lancé sans ces réglages ouvrait une fenêtre de terminal qui restait tant qu'il tournait.
2. Le régulateur (un seul par dossier, verrou nommé) se met en priorité supérieure à la normale (quelques
   millisecondes de travail par tour, jamais en retard derrière les charges qu'il bride), lance la garde,
   puis toutes les 500 ms, et aussitôt qu'un fichier de session change :
   - lit les fichiers de session ; pour une nouvelle conversation, crée son job, y met son processus et
     ses descendants déjà lancés (les suivants y entrent seuls) ;
   - laisse partir une conversation dont le processus est fini ou dont le fichier manque depuis une
     seconde (un fichier qu'on remplace manque un instant) : plafond
     levé, priorité forcée levée, chaque processus rendu à sa priorité d'avant (normale pour ceux lancés
     depuis), pauses arrêtées ;
   - mesure le CPU de chaque job, en déduit qui travaille, calcule et applique les plafonds et priorités ;
   - à chaque nouvelle lecture des compteurs GPU (un fil à part les lit chaque seconde ; la première
     lecture prend plus d'une seconde), mesure le temps GPU de chaque processus des conversations sous 8 (ceux du job
     et ceux de l'arbre, car Electron refuse qu'on déplace ses processus déjà lancés) et règle les
     pauses ;
   - écrit `status.json`.
3. Sans conversation depuis 30 s (`--linger`), il défait tout et s'arrête ; la garde aussi.
4. Arrêté brutalement, il laisse peut-être des processus gelés : la garde, qui tient un handle sur
   chaque job, les reprend, lève plafonds et priorités, et l'écrit au journal.

## Construire et tester

Depuis le dossier de la Régie, dans PowerShell :

```
regulator\build.ps1
regulator\tests\measure.ps1
```

`build.ps1` compile avec le compilateur C# de Windows (.NET Framework 4, rien à installer) et lance les
tests unitaires. `measure.ps1` (2 à 3 min) charge le CPU et le GPU de fausses conversations et vérifie
plafonds, délais, partage, fin de conversation, pauses GPU, arrêt brutal et départ du régulateur ; il
utilise son propre dossier et n'approche aucune vraie conversation. Il charge ses fausses conversations avec Electron, pris dans `dictee\node_modules` (le dossier de la Dictée après `npm install`), ou dans le fichier que nomme la variable d'environnement `REGIE_ELECTRON`.

## Étendre

- Une nouvelle règle va dans `Policy` avec son test, et la boucle l'appelle.
- Un nouveau champ de session s'ajoute à `SessionFile` (validation comprise) ; ne jamais en renommer un.

## Pièges

- `build.ps1` ne peut pas remplacer `bin\regie.exe` tant qu'un régulateur tourne (fichier verrouillé) : le laisser partir (30 s sans conversation) ou l'arrêter d'abord.
- Lever un plafond jamais posé échoue (erreur 87) : `Native.SetHardCap(job, 0)` l'ignore.
- Un job nommé disparaît avec son dernier handle : le régulateur et la garde gardent les leurs.
- Des tranches de pause trop courtes ne freinent presque pas le GPU : il continue sur les images déjà
  envoyées (tranches de 100 ms : 18 % de temps GPU en moins au lieu de 50 %).
- Un processus partagé entre conversations (serveur adb, démon Gradle) est dans le job de celle qui l'a
  lancé, ou d'aucune s'il tournait avant : il suit le score de celle-là.
- **L'application Claude est empaquetée (MSIX)** : ce que ses processus (le mod, les commandes de Claude) écrivent dans `AppData` part dans une copie privée (`AppData\Local\Packages\Claude_…\LocalCache`), que le régulateur, lancé hors de l'application, ne voit pas. Le dossier de travail est donc dans le dépôt. Les mesures, qui utilisent un dossier temporaire non redirigé, ne pouvaient pas le voir.
- Mettre la conversation dans un job est définitif pour ses processus : un processus ne quitte jamais un
  job. Sans limite, cette appartenance ne change rien.
