[English](README.md)

# agents

Un mod Claude Code : un bandeau au-dessus de la saisie qui suit le travail de la session, une ligne pour la demande
de la conversation principale et une par sous-agent, chacune avec l'heure à laquelle elle devrait finir.

## Rôle

Tant que la conversation principale travaille sur une demande ou qu'un sous-agent tourne, et une minute après la
fin, le bandeau montre une ligne pour chacun :

- une icône d'état (en cours, fini, échoué, arrêté) ;
- la tâche : pour un sous-agent sa description, pour la conversation principale « Conversation principale » ;
  l'étape en cours ne s'affiche qu'au survol (plus bas) ;
- le modèle en court (Sonnet, Haiku, Opus) ;
- la dernière action : le dernier outil et fichier appelés, sinon le résumé d'avancement de l'agent quand il dit
  quelque chose de neuf ;
- la durée, une barre des étapes de la tâche (16 cellules, elle ne rétrécit jamais : la place va au nom de la tâche ; quand elle partage la place avec l'action, la tâche en garde au moins les deux tiers, `TASK_SHARE`), la part faite du temps de la tâche, les tokens, en couleur d'alerte quand le contexte est plein à 70 %, d'erreur à 90 % (le contexte n'a pas de barre).

Le bandeau est disposé en tableau : chaque colonne (icône, tâche, modèle, action, puis durée, barre, pourcentage,
tokens) a la largeur de son texte le plus long parmi les lignes, pour que toutes s'alignent d'une ligne à l'autre ;
la place qui reste va entre l'action et les chiffres, alignés à droite. Une colonne de texte (tâche, modèle, action)
centre ses libellés quand leurs largeurs varient beaucoup : le plus court sous 60 % du plus large et au moins 4
cellules d'écart (`CENTER_BELOW`, `CENTER_MIN_GAP` dans `hooks/fit.ts`) ; sinon, ils commencent à sa gauche. La tâche et l'action restent chacune sur une
ligne : quand leurs colonnes ne peuvent pas toutes deux tenir leur texte le plus long, elles se partagent la place
(la tâche au moins la moitié), et une ligne plus longue que sa colonne défile, dans un seul sens, en boucle (coupée
par « … » si le système demande moins d'animations), comme les lignes longues des jauges.

**La barre.** Une case par étape (`MAX_SEGMENTS`, 20 ; au-delà, une seule barre), aussi longue que le temps de l'étape
(`stepTimes` : celles faites comme elles ont duré, celle en cours le temps d'une étape ou, au-delà, le temps qu'elle a
pris, celles à venir le temps d'une étape ; `MIN_SEGMENT_CELLS` au moins) : celles faites en vert, celle en
cours dans l'accent, remplie de sa part faite, celles à venir de la couleur de la piste. La part faite de l'étape en
cours est le temps depuis la dernière étape finie sur le temps que prend une étape (le rythme de l'agent, sinon sa
propre estimation partagée entre ses étapes), 99 % au plus tant que l'agent n'a pas dit l'étape finie. Un agent qui a
bien fini a toutes ses cases faites ; un agent qui n'a pas donné d'étapes a une piste en pointillés et « – » comme part. La part est celle du temps de la tâche (`taskPercent`), sous 100 % tant
que toutes les étapes ne sont pas faites ; celle des étapes quand aucun temps n'est connu.

**La tâche, au survol.** Souris sur la barre ou la part (un même groupe de survol), la barre laisse sa place à la fin
estimée, qui vaut pour toute la tâche de l'agent, dans la forme la plus longue qui y tient (« fin ≈ 14 h 32 · dans
12 min », sinon le temps restant seul, « fin dans 12 min », sinon l'heure seule), en petit (`caption`), centrée et
remontée au-dessus d'une copie plus fine de la barre, dont l'étape en cours s'éclaire (`permissionShimmer`, le
remplissage de survol de l'accent dans l'app). La part laisse sa place à celle de l'étape en cours, en bleu ; et le nom
de la tâche à l'étape en cours, en bleu, quand l'agent a nommé ses étapes. « fin pas encore estimée » avant le premier
compte rendu ; « terminé à 14 h 20 » une fois fini. La durée et les tokens restent en place. Ce qui laisse sa place sort
du bandeau (qui le coupe) et la tâche entre : rien n'est dessiné par-dessus rien, et aucun hook ne tourne. La boîte de
l'estimation est dans le flux de la ligne, cachée jusqu'au survol, de la largeur de la barre : une boîte flottante
révélée au survol est dessinée par l'application comme une carte au-dessus du bandeau, pas dans la rangée.

**Les étapes, sur la tâche.** Souris sur le nom de la tâche d'un agent qui a nommé ses étapes, une carte s'ouvre à
droite de la colonne des noms, son bas au niveau du bas de sa ligne (son haut, quand il n'y a de la place qu'en dessous) (sur les noms,
passer d'un nom à l'autre laissait deux cartes ouvertes) : le nom entier de la tâche, puis chaque étape, celles faites cochées et grisées, celle en cours marquée `›`
en bleu et en gras, celles à venir grisées (noms coupés à 60 caractères, carte de 60 cellules au plus). Elle remplace
l'info-bulle de la tâche qui défile, dont le nom entier est en tête. Les étapes de la conversation principale sont
celles de sa liste de tâches.

Aucun coût (l'offre est un abonnement). Les agents lancés par un autre agent sont marqués `↳` ; les agents de fond
apparaissent comme les autres. 4 lignes au plus (le réglage `max_lines`), celles en cours d'abord (celle qui finira le plus tôt en tête, d'après son estimation ; celles qui n'en ont pas encore ensuite, la plus ancienne en tête), puis les finies
(la plus récente en tête) ; le reste tient en une ligne, « + N autres agents ». Sans rien à montrer, le mod ne
dessine rien.

En terminal, chaque ligne est du texte simple (`● tâche · Haiku · Read src/a.ts · 12s · ▰▰▱▱▱▱▱▱ 25% · 50k`, la barre
étant celle de la tâche ; `· contexte 80 %` à la fin dès que le contexte est plein à 70 %), sans
estimation (pas de survol).

Le bandeau passe en premier : la rangée du mod `dictee-button` (bouton Dictée et cadran Régie) reste en dessous, par
un hook `AbovePromptList` qui met la rangée du bandeau en tête.

## Réglages

| Réglage | Valeurs | Défaut |
| --- | --- | --- |
| `enabled` | allumé, éteint | allumé |
| `max_lines` | 1 à 8 : les lignes visibles avant « + N autres agents » | 4 |
| `show_main` | la ligne de la conversation principale, affichée ou non | affichée |

Éteint, le mod se met en veille : pas de bandeau, pas d’outil de compte rendu, rien de demandé aux agents, rien de lu. Sans la ligne de la conversation principale, son modèle n’est pas non plus sollicité pour une estimation. Au-delà de 4 lignes, moins de lignes sont gardées derrière le compte, pour que le bandeau déplié en tienne 9 au plus.

`/claude-tooling` dans une conversation les affiche au-dessus de la saisie (rangée du mod `update`) ; un terminal les a aussi dans `/config`. Un changement s’applique tout de suite : il recharge le mod. Leurs titres et descriptions y sont en anglais (un manifeste n’a qu’une langue).

## Comment la fin et la part de l'étape sont estimées

- **Les agents rendent compte.** Le mod déclare un outil, `mcp__agents__report_progress` (`done`, `total`, au
  premier appel `estimate_minutes`, et `steps`, les noms de toutes les étapes, au premier appel et quand le plan change), qui répond aussitôt, sans demande de permission. Une ligne ajoutée à la consigne
  de chaque nouveau sous-agent lui demande de l'appeler au départ puis après chaque étape ; un agent aux outils fixes
  qui ne l'a pas saute la ligne. Une reprise ou un agent de flux de travail n'est pas sollicité.
- **La conversation principale** est suivie par ses tours (`turn.start`, `turn.complete`) et par sa liste de tâches
  (l'outil `update_plan` de l'application) : chaque changement du nombre d'étapes faites est un compte rendu, sans
  appel de sa part. Une section de son prompt système (seulement celui qui propose `update_plan`) lui demande un
  appel au départ, pour sa propre estimation.
- **L'estimation** (`hooks/progress.ts`) : le rythme des dernières étapes (chaque étape plus ancienne pèse 0,6 de la
  suivante) fois les étapes restantes, compté depuis le dernier compte rendu, mêlé à l'estimation de l'agent ; le
  rythme pèse autant que la part de la tâche faite, un quart au moins dès qu'une étape est faite. Jamais moins que
  les étapes après celle en cours, au temps que prend une étape, plus 30 s à partir de maintenant tant que ça tourne :
  une étape qui dure ne ramène pas la fin à maintenant.
- **L'étape en cours** (`hooks/progress.ts`, `stepShare`) : le temps depuis la dernière étape finie (`stepStart`) sur le
  temps que prend une étape (le rythme, sinon sa propre estimation partagée entre ses étapes), 99 % au plus
  (`MAX_STEP_SHARE`) tant que l'agent n'a pas dit l'étape finie. Elle remplit la case de l'étape et, au survol, prend la
  place de la part.
- **Il apprend.** Quand un agent qui avait donné son estimation finit, sa durée réelle rapportée à cette estimation
  est gardée (les 30 dernières, dans `$.store`, d'une session à l'autre) ; la médiane de ces rapports corrige les
  estimations des agents suivants.

## Fichiers

| Fichier | Ce que c'est |
|---|---|
| `.claude-plugin/plugin.json` | Manifeste. |
| `hooks/register.tsx` | Les hooks : l'outil et ses comptes rendus, les tours, la liste de tâches, la section du prompt système, la lecture, le dessin. |
| `hooks/rows.ts` | Pur : agents et dernières actions en entrée, lignes en sortie (ordre, limite, modèle, pourcentage, tokens, fin d'un agent). |
| `hooks/progress.ts` | Pur : comptes rendus vérifiés (noms des étapes compris), rythme, estimation, part de l'étape en cours, barre de la tâche (`taskBar`), étapes nommées tirées des comptes rendus, rapports appris, textes de l'estimation. |
| `hooks/main.ts` | Pur : la liste de tâches de la conversation principale, ses comptes rendus, ses étapes nommées (`planSteps`), sa ligne, sa section de prompt. |
| `hooks/fit.ts` | Pur : les colonnes du bandeau (`fitBand`), la place de chaque partie, et ce qui défile. |
| `hooks/model-texts.ts` | Ce que lit le modèle et jamais la personne (description de l'outil, ligne de consigne, refus) : en anglais. |
| `hooks/shared/` | Copies du `shared/` du dépôt (largeurs des textes, ligne qui défile, langue des réponses) : modifier `shared/`, puis `npm run sync-shared`. |
| `hooks/i18n.ts`, `hooks/locales/` | Choix de la langue et textes, un fichier par langue. |
| `types/index.d.ts` | Contrat des valeurs gardées dans `$.state`. |
| `tests/` | `rows`, `progress`, `main`, `fit` (fonctions pures), `band.test.tsx` (hooks, horloge, outil, tours, dessin). |

## Données

Dans `$.state` (une recharge les garde) : le bandeau, la dernière action, les comptes rendus et la fin de chaque
agent, la demande et la liste de tâches de la conversation principale. Vidés quand le bandeau se vide. Dans
`$.store` (d'une session à l'autre) : les rapports appris, des nombres seulement. Rien ne sort du PC.

## Déroulé

1. Rien ne se passe dans une session sans travail : ni horloge, ni lecture.
2. Un tour de la conversation principale, un agent qui démarre, un appel d'outil ou un compte rendu lance une horloge.
3. Toutes les 2 secondes, elle lit `$.agent.list()` et le contexte de la session, ajoute la ligne de la conversation
   principale, note les agents finis, estime la fin de chacun, apprend de ceux qui ont fini, et range les lignes ;
   le dessin ne lit que ce qui est rangé.
4. Quand il ne reste aucune ligne (tous finis depuis plus de 60 secondes), l'horloge s'arrête et tout est vidé.

Langue : celle retenue par le mod `regie` (`$.regie.language()`), sinon la langue dans laquelle Claude répond (lue par le mod lui-même,
`hooks/shared/answer-language.ts`), sinon le choix enregistré de la Dictée, sinon celle
du système ; `hooks/i18n.ts` reprend le code de choix de la Régie, tenu au même par `tests/agents-texts.test.mjs`.

## Le charger

`npm run setup` à la racine du dépôt le charge (voir le [README principal](../../README.fr.md#-installation)), puis
ouvrir une nouvelle session. À la main : ajouter le dossier à `CLAUDE_CODE_PLUGIN_DIRS`.

## L'étendre

- Limites et délais : `MAX_LINES` (le défaut de `max_lines`), `LINGER_MS`, `MAX_TEXT` dans `hooks/rows.ts` ; `READ_EVERY_MS` dans
  `hooks/register.tsx` ; `PACE_DECAY`, `FLOOR_MS`, `KEPT_RATIOS`, `MAX_STEP_SHARE`, `MAX_STEP_NAME` dans
  `hooks/progress.ts` ; `BAR_CELLS` dans `hooks/fit.ts` ; `MAX_SEGMENTS`, `SEGMENT_GAP`, `DOTS` pour la barre et
  `MAX_CARD_NAME`, `MAX_CARD_CELLS` pour la carte dans `hooks/register.tsx`.
- Une autre langue : ajouter `hooks/locales/<code>.ts` avec les mêmes clés et la déclarer dans `hooks/i18n.ts`.

## Le tester

```
npm test                         # à la racine du dépôt : textes, copies partagées, garde des données personnelles
claude plugin validate mods/agents
claude plugin test mods/agents
```

## Pièges

- Un mod ne peut pas mesurer un texte : les largeurs viennent des avances de la police de l'application
  (`shared/text-width.ts`), avec une marge.
- Le kit de test ne déclenche pas le hook `prompt.compose` : sa décision est une fonction pure (`withEstimateSection`),
  testée seule ; le hook lui-même se vérifie dans l'application.
- La largeur de la barre est en cellules : elle en demandait autrefois 80 et rétrécissait, ce qui mettait la tâche
  sur trois lignes.
- Une image qui défile dont la source change est redessinée et repart du début (elle clignotait à chaque lecture,
  le temps qui avançait décalant les colonnes). Les chiffres gardent une place stable (`stableCells` : le chiffre
  le plus large à chaque place, « 100% » pour un pourcentage), une action en partage compte par paliers de
  8 cellules (`ACTION_STEP`), et l'image a une clé fixe : elle ne repart que si son propre texte ou la fenêtre
  change, ou qu'un chiffre gagne une position.
- Un texte qui défile porte son texte entier en infobulle (un `<title>` dans l'image, dessinée interactive) :
  l'application l'affiche au survol. Une boîte flottante révélée au survol le ferait aussi, mais comme une carte
  au-dessus du bandeau.
- Une boîte flottante (`position: "absolute"`, `display: "none"`, révélée au survol) est un popover de l'application :
  il s'ouvre quand le pointeur entre dans la Box clé qui le porte et se ferme 150 ms après sa sortie, le dernier ouvert
  devant. Il est dans cette Box : le pointeur sur la carte compte comme sur son ancre. L'application le place elle-même,
  au bord gauche de l'ancre, en dessous s'il y a la place, sinon au-dessus, quels que soient les décalages demandés.
  L'ancre de la carte des étapes est donc une mince Box (`ANCHOR_CELLS` sur `ANCHOR_ROWS`) à droite de la colonne des
  noms, au pied de la ligne (`ANCHOR_TOP` : le trait sous la ligne, plus la marge de la carte, `--cds-gap-xs`), la tâche dessinée dedans, décalée : la carte s'ouvre à droite des noms, bord à bord avec le bas de
  la ligne, jamais sur le nom d'une autre ligne (sur
  eux, passer d'un nom à l'autre laissait deux cartes ouvertes, vu). Une Box flottante révélée au survol est toujours
  une telle carte : une révélation sur place reste dans le flux.
- Les couleurs sont des clés de thème que l'application traduit : `suggestion`, `permission`, `remember`, `ide` donnent
  toutes la couleur de texte de l'accent ; `permissionShimmer` son remplissage de survol (`STEPS_LIT`). Une clé inconnue
  est dessinée dans la couleur du texte.
- L'écart entre les enfants d'une ligne est un nombre de cellules (`GAP_CELLS`), pas un nom de pas : le bureau
  dimensionne `"sm"` à sa façon (1,7 cellule là où 1,1 était compté), et la ligne débordait à droite, les tokens
  coupés au bord.
- Une infobulle montre le texte entier : chaque ligne garde `titles` (la tâche, et l'action avec sa cible telle que
  l'appel l'a donnée, le chemin ou la commande complets, jusqu'à `MAX_TITLE`), à part des textes coupés pour la ligne
  (une cible de 32 caractères).
- La ligne de l'application entre deux rangées du bandeau est pâle (46 sur un fond de 37, sur 255) : le bandeau
  dessine une bordure arrondie autour de ses lignes, dans la couleur de bordure des jauges, d'un bord du panneau à
  l'autre (`RULE_BLEED` au-delà du corps de chaque côté ; dedans, les lignes gardent leur place, alignées sur les
  rangées du dessous), à `RULE_GAP` d'elles. L'application laisse environ 18 px au-dessus et en dessous de la rangée
  du bandeau, qu'aucune marge verticale ne reprend : la rangée garde une boîte plus courte que les lignes de
  `BAND_LIFT` et `BAND_DROP` rangs (`bandRows`, une ligne comptée `LINE_ROWS`, mesurée), et les lignes flottent
  par-dessus, remontées de `BAND_LIFT`, sur cette place. Entre deux lignes, un trait plus fin de la même couleur
  (`LINE_RULE_ROWS`) ; les agents laissés de côté sont comptés sur une ligne à eux après un tel trait, centrée,
  un bouton sans cadre : un clic déplie leurs lignes (jusqu'à `MAX_HIDDEN`, 5 : le bandeau prend au plus la moitié de
  la fenêtre environ) avant lui, qui devient « Réduire » et les replie. L'état est celui du mod (`unfolded`, replié de
  lui-même quand plus aucun n'est laissé de côté) : un groupe de survol de la surface les révélait bien, mais chaque
  redessin du bandeau (toutes les 2 s) le remettait à zéro sous un pointeur immobile. La rangée grandit avec elles, et
  les rangées du dessous descendent. Les
  coins de la bordure sont ceux de l'application, tous arrondis (aucun rayon ne se donne, ni un
  coin laissé carré : une boîte qui coupait le pied de la bordure n'a rien coupé, vu).
- Dans une Box flottante, une révélation sur place (`display: "none"` puis `"flex"`) demande une marge verticale pour
  tomber au niveau, et l'application ne compte pas les marges verticales en lignes : l'étape en cours tombait d'une
  demi-ligne et poussait la ligne. Ce qui doit entrer au survol dans une Box flottante y est déplacé (`left: 1000`, puis
  sa place), comme la barre en est sortie.
- Le `label` d'un agent est un texte de modèle : longueur quelconque, retours à la ligne. Il est aplati et borné (`MAX_TEXT`).
- L'engine ne donne pas d'heure de fin : la minute compte depuis la première lecture qui voit l'agent fini, 2 s de
  retard au plus.
- Une recharge du mod efface ses variables : ce qui doit durer est dans `$.state` ou `$.store`.
