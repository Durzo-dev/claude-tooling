[English](README.md)

# gauge

Un mod Claude Code qui donne les chiffres de trois jauges, pour qu'un autre mod puisse les dessiner avant l'envoi d'un message : le remplissage du contexte de la conversation, et la part utilisée du quota de 5 heures et du quota de la semaine.

Le mod ne dessine rien lui-même. Il ajoute `$.gauge` au moteur ; le mod `dictee-button` le lit et dessine les jauges sur sa rangée, entre le bouton Dictée et le cadran Régie (une rangée toujours visible, ce que ne serait pas un affichage lié au brouillon, puisque la Dictée colle et envoie aussitôt). Sans ce mod, cette rangée est exactement celle d'une rangée sans jauges.

## Rôle

Trois jauges, chacune sur deux lignes de texte, en français ou en anglais :

| Jauge | Première ligne | Seconde ligne |
|---|---|---|
| Contexte | `Conversation : 82 %` | `164k / 200k tokens` (pas de seuil du résumé automatique : la ligne défilerait) |
| Quota de 5 heures | `Quota 5 h : 41 %` | `remis à zéro à 14 h`, ou `remis à zéro lundi à 9 h` un autre jour |
| Quota de la semaine | `Semaine : 18 %` | `lundi à 9 h` (jour et heure de la remise à zéro ; `remis à zéro à 14 h` si c'est aujourd'hui) |

- Les chiffres du contexte sont ceux de `/context` (sa ventilation, mesurée contre la fenêtre qu'il prend : une fenêtre de compactage plus petite s'il y en a une) ; sans ventilation, ceux de la ligne d'état. Le pourcentage est calculé à partir des tokens et de la fenêtre écrits sur la seconde ligne (`164k / 200k`, donc 82 %), jamais repris du moteur, pour que les deux lignes ne se contredisent pas ; c'est le rapport du moteur à un point près environ (l'arrondi de ce qui est affiché).
- Avant la première réponse d'une conversation, rien n'a été relevé : le pourcentage est `—`, pas 0.
- Hors abonnement, le moteur ne donne aucun quota : les deux jauges de quota n'existent pas, seule celle de la conversation reste.
- Un quota dont l'heure de remise à zéro est passée montre `—` et « pas de relevé récent » jusqu'à ce que le moteur le mesure de nouveau.
- À partir de 80 %, une jauge est en `warning` ; c'est un champ des chiffres (`level`), le dessin choisit les couleurs.
- `/gauge` écrit les mêmes jauges en texte, une par ligne.
- Chaque jauge existe aussi en forme courte (`Conv. 82 %`, `5 h 41 %`, `Sem. 18 %`) pour une rangée étroite, et les trois forment une ligne courte pour le terminal.

## Réglages

| Réglage | Valeurs | Défaut |
| --- | --- | --- |
| `enabled` | allumé, éteint | allumé |
| `show_context` | la jauge du contexte, affichée ou non | affichée |
| `show_five_hour` | la jauge du quota de 5 heures, affichée ou non | affichée |
| `show_seven_day` | la jauge de la semaine, affichée ou non | affichée |

Une jauge décochée est absente de `$.gauge.view()`, donc de la rangée Dictée et de `/gauge`. Les trois décochées, la rangée garde le bouton et le cadran de la Régie à leur place. Éteint (`enabled`), le mod se met en veille : rien n’est lu, et `$.gauge` n’existe pas.

`/claude-tooling` dans une conversation les affiche au-dessus de la saisie (rangée du mod `update`) ; un terminal les a aussi dans `/config`. Un changement s’applique tout de suite : il recharge le mod. Leurs titres et descriptions y sont en anglais (un manifeste n’a qu’une langue).

## Fichiers

| Fichier | Rôle |
|---|---|
| `.claude-plugin/plugin.json` | Manifeste. |
| `hooks/register.tsx` | Les hooks : `engine.create` ajoute `$.gauge`, `session.start` déclare `/gauge`, `session.measure` garde les chiffres. |
| `hooks/gauge.ts` | Fonctions pures : chiffres en entrée, jauges en sortie (pourcentages, niveaux, remplissage, nombre de tokens, heure de remise à zéro, textes). |
| `hooks/i18n.ts`, `hooks/locales/en.ts`, `hooks/locales/fr.ts` | Choix de la langue et textes, un fichier par langue. |
| `types/index.d.ts` | Contrat : ce que rend `$.gauge.view()`, et les chiffres gardés dans `$.state`. |
| `tests/` | `gauge.test.ts` (fonctions pures), `hook.test.ts` (hooks, moment où l'usage est relu). |

## Données

Ce que rend `$.gauge.view()` :

```ts
{ cells: Cell[], line: string }
// Cell: { kind: 'context' | 'five_hour' | 'seven_day', percent: number | null, fill: number,
//         level: 'normal' | 'warning', long: string, short: string, detail: string }
```

`percent` est entier et peut dépasser 100 ; `fill` en est la version bornée entre 0 et 100 (0 sans relevé) ; `long`, `short` et `detail` sont les textes, déjà dans la langue de l'utilisateur. Les chiffres du dernier relevé sont gardés dans `$.state` (`gauge.snapshot`), pour qu'un rechargement du mod ne les efface pas. Rien n'est écrit sur disque et rien ne quitte l'ordinateur.

## Déroulé

1. Le moteur mesure la session après chaque message, et quand un quota bouge d'un point entier : il lève `session.measure`. C'est le seul moment où l'usage est relu ; le mod n'interroge jamais `$.session.usage()` en boucle.
2. Quand le contexte a bougé, le mod demande aussi `$.session.usage({ breakdown: 'summary' })` (une estimation locale, rien n'est envoyé) pour les chiffres de `/context`.
3. Les chiffres sont stockés. `$.gauge.view()` construit les jauges à partir d'eux à chaque appel, sans rien coûter ni rien relire au moteur : la langue et les heures de remise à zéro s'appliquent à ce moment-là.

Langue : celle sur laquelle le mod `regie` s'est mis d'accord (`$.regie.language()` : son réglage `language`, sinon la langue dans laquelle Claude répond, sinon le choix enregistré par la Dictée, sinon celle du système). Sans le mod `regie`, le mod lit lui-même les réponses de Claude (`hooks/shared/answer-language.ts`, la dernière langue entendue gardée dans `$.store`), puis le `data/language.txt` de la Dictée, puis la langue du système. Un dossier de mod doit marcher seul, donc `hooks/i18n.ts` répète le code de choix de la Régie ; `tests/gauge-texts.test.mjs`, à la racine du dépôt, échoue si les deux divergent.

## Le charger

`npm run setup` à la racine du dépôt le charge (voir le [README principal](../../README.fr.md#-installation)), puis ouvrir une nouvelle session. À la main : ajouter le dossier à `CLAUDE_CODE_PLUGIN_DIRS`. Le mod `dictee-button` n'a rien à changer dans les réglages : il demande `$.gauge` et ne montre aucune jauge quand il est absent.

## L'étendre

- Un autre seuil que 80 % : `WARNING_PERCENT` dans `hooks/gauge.ts`.
- Une autre jauge : ajouter son type à `Kind` (`types/index.d.ts`), la construire dans `buildView` et ajouter ses textes (`cell.<kind>`, `cell.<kind>.short`) aux deux fichiers de langue. Le dessin, dans `dictee-button`, partage la place entre autant de jauges qu'on lui en donne.
- Une autre langue : ajouter `hooks/locales/<code>.ts` avec les mêmes clés et la déclarer dans `hooks/i18n.ts`.

## Le tester

```
npm test                         # à la racine du dépôt : textes et langue, garde des données personnelles
claude plugin validate mods/gauge
claude plugin test mods/gauge    # fonctions pures, hooks, moment où l'usage est relu
```

## Pièges

- `rateLimits` est vide hors abonnement et avant la première réponse : ce n'est pas « 0 % », et aucune jauge de quota n'en est faite.
- Le pourcentage de contexte de la ligne d'état (`context.percent`) se mesure contre la fenêtre du modèle ; `/context` mesure contre la fenêtre de compactage, qui peut être plus petite. Le mod suit `/context` quand il le peut, et ne montre qu'un pourcentage qui s'accorde avec les tokens écrits à côté.
- Un rechargement du mod efface les variables du module : ce qui doit durer est dans `$.state`.
- Le mod ne mesure aucun texte et ne dispose rien : les largeurs sont l'affaire du dessin (`dictee-button`).
