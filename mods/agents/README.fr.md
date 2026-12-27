[English](README.md)

# agents

Un mod Claude Code : un bandeau au-dessus de la saisie qui suit les sous-agents de la session, une ligne chacun.

## Rôle

Tant qu'un sous-agent tourne, et pendant une minute après sa fin, le bandeau montre une ligne par agent :

- une icône d'état (en cours, terminé, échoué, arrêté) ;
- la description de la tâche (coupée à 40 caractères) ;
- le modèle en court (Sonnet, Haiku, Opus) ;
- la dernière action : le dernier outil et fichier appelés par l'agent, sinon son propre résumé d'avancement s'il apprend quelque chose ;
- la durée écoulée ;
- une barre de remplissage de la fenêtre de contexte (`tokenCount` / `contextWindowSize`) et son pourcentage ;
- les tokens en milliers.

Pas de coût (l'offre est un abonnement) ni de pourcentage d'avancement (le moteur n'en a pas). Les agents lancés par un autre agent sont marqués `↳` ; les agents de fond apparaissent comme les autres. Quatre agents au plus sont montrés, les agents en cours d'abord (du plus ancien au plus récent), puis les terminés (le plus récent d'abord) ; le reste tient en une ligne « + N autres agents ». Sans agent à montrer, le mod ne dessine rien et la bande du moteur reste telle quelle.

En terminal chaque ligne est du texte simple (`● tâche · Haiku · Read src/a.ts · 12s · ▰▰▱▱▱▱▱▱ 25% · 50k`) ; sur le bureau elle est mise en page avec une barre colorée.

Le bandeau est dessiné en premier : la rangée du mod `dictee-button` (bouton Dictée et cadran Régie), quand il est chargé, reste en dessous. Le mod s'en charge lui-même, par un hook `AbovePromptList` qui met sa rangée en tête : cela ne dépend pas de l'ordre des dossiers dans `CLAUDE_CODE_PLUGIN_DIRS`.

## Fichiers

| Fichier | Rôle |
|---|---|
| `.claude-plugin/plugin.json` | Manifeste. |
| `hooks/register.tsx` | Les hooks : `agent.spawn` et `tool.call` réveillent la relecture, `ui.render` dessine le bandeau (`AbovePrompt`) et le met en tête (`AbovePromptList`). |
| `hooks/rows.ts` | Fonctions pures : agents et dernières actions en entrée, lignes en sortie (ordre, limite, troncature, modèle, pourcentage, tokens, fin d'un agent). |
| `hooks/i18n.ts`, `hooks/locales/en.ts`, `hooks/locales/fr.ts` | Choix de la langue et textes, un fichier par langue. |
| `types/index.d.ts` | Contrat des valeurs gardées dans `$.state`. |
| `tests/` | `rows.test.ts` (fonctions pures), `band.test.tsx` (hooks, horloge, rendu). |

## Données

Gardées dans `$.state` (une recharge du mod les conserve) : le bandeau affiché, la dernière action de chaque agent, et le moment où chaque agent a été vu terminé. Elles sont vidées quand le bandeau se vide. Rien n'est écrit sur le disque et rien ne quitte l'ordinateur.

## Déroulé

1. Rien ne se passe dans une session sans agent : ni minuteur, ni lecture de `$.agent.list()`.
2. Quand un agent démarre (`agent.spawn`) ou appelle un outil (`tool.call` portant un `agentId`), une horloge démarre. Les appels d'outils de la conversation principale sont ignorés.
3. Toutes les 2 secondes l'horloge relit `$.agent.list()`, note les agents terminés (la fin est la première lecture qui trouve l'agent arrêté), construit les lignes et les range ; le dessin ne fait que lire ce rangement.
4. Quand plus aucune ligne ne reste (tous les agents ont fini depuis plus de 60 secondes), l'horloge s'arrête et les valeurs rangées sont vidées.

Langue : celle sur laquelle le mod `regie` s'est arrêté (`$.regie.language()` : `/regie lang`, sinon le choix enregistré de la Dictée, sinon la langue du système). Sans le mod `regie`, on lit `data/language.txt` de la Dictée, puis la langue du système. Un dossier de mod doit fonctionner seul : `hooks/i18n.ts` reprend donc le code de choix de la Régie ; `tests/agents-texts.test.mjs` échoue si les deux divergent.

## Le charger

`npm run setup` à la racine du dépôt le charge (voir le [README principal](../../README.fr.md#-installation)), puis ouvrir une nouvelle session. À la main : ajouter le dossier à `CLAUDE_CODE_PLUGIN_DIRS`.

## L'étendre

- Limites et délais : `MAX_LINES`, `LINGER_MS`, `MAX_TEXT` dans `hooks/rows.ts` ; `READ_EVERY_MS` dans `hooks/register.tsx`.
- Une autre langue : ajouter `hooks/locales/<code>.ts` avec les mêmes clés et la déclarer dans `hooks/i18n.ts`.
- Une autre colonne : ajouter un champ à `Line` (`types/index.d.ts`), le remplir dans `buildBanner`, le dessiner dans `register.tsx` (`textLine` pour le terminal).

## Le tester

```
npm test                         # à la racine du dépôt : textes et langue, garde des données personnelles
claude plugin validate mods/agents
claude plugin test mods/agents   # fonctions pures, hooks, minuteur absent sans agent
```

## Pièges

- Le `label` d'un agent est un texte de modèle : longueur et retours à la ligne quelconques. Il est aplati et coupé.
- Le moteur ne donne pas d'heure de fin : la minute se compte depuis la première lecture qui voit l'agent terminé, jusqu'à 2 secondes de retard. Un agent vu terminé d'emblée (mod chargé après) se compte depuis sa dernière requête.
- Une recharge du mod efface les variables du module : ce qui doit durer est dans `$.state`, et l'horloge ne redémarre à `session.start` que si le bandeau avait des lignes.
- Un coéquipier entre deux tours compte comme terminé ; un agent en attente compte comme en cours.
- L'ordre des rangées de plusieurs mods est celui du moteur (`AbovePromptList`) ; le mod ne fait que mettre sa rangée en tête.
