[English](README.md)

# highlights

Un mod Claude Code : sur une réponse longue, un encart en tête liste les phrases à regarder, et ces phrases passent en gras dans le texte.

## Rôle

Pour un bloc de réponse de 15 lignes et plus, le mod cherche les phrases qui contiennent un mot repéré (échec, erreur, régression, « non vérifié », « mis de côté », « à valider », « question pour toi », et leurs formes anglaises). S'il y en a au moins une :

- un encart à bordure de couleur `warning` est dessiné au-dessus du bloc, ouvert dès l'affichage (rien à cliquer) : « N points à voir », puis jusqu'à 5 phrases, chacune coupée à 100 caractères avec `…` ; au-delà de 5, une ligne « + N autres » ;
- toutes les phrases trouvées (pas seulement les 5 listées) sont en gras dans le texte.

Ce qui est enregistré dans la conversation ne change pas : le mod ne change que le dessin. Une réponse est faite de plusieurs blocs (entre les appels d'outils) ; l'encart se pose sur le bloc où sont les phrases, en pratique le bilan final. Les blocs de moins de 15 lignes, les résumés (`isSummary`) et les blocs sans phrase trouvée sont laissés au moteur tels quels, sans analyse pour les courts.

Le texte est dessiné par le Markdown natif du moteur (le mod lui donne le texte avec son gras) : liens, tableaux, listes et code gardent leur rendu. L'encart est un simple `Box` avec des `Text`, identique en terminal et sur le bureau ; sa couleur est le `warning` du thème.

## Réglages

| Réglage | Valeurs | Défaut |
| --- | --- | --- |
| `enabled` | allumé, éteint | allumé |
| `max_items` | 1 à 10 : les phrases listées avant « + N autres » | 5 |

Éteint, le mod se met en veille : les réponses restent telles quelles et rien n’est lu.

`/claude-tooling` dans une conversation les affiche au-dessus de la saisie (rangée du mod `update`) ; un terminal les a aussi dans `/config`. Un changement s’applique tout de suite : il recharge le mod. Leurs titres et descriptions y sont en anglais (un manifeste n’a qu’une langue).

## Fichiers

| Fichier | Rôle |
|---|---|
| `.claude-plugin/plugin.json` | Manifeste. |
| `words.json` | Les mots repérés : le fichier à modifier. |
| `hooks/register.tsx` | Les hooks : `session.start` et `prompt.submit` lisent `words.json` et la langue, `ui.render` sur `AssistantMessage` dessine l'encart. |
| `hooks/highlights.ts` | Fonctions pures : `findHighlights(text, matcher)` rend `{ items, more, text }` ; `compileWords`, `parseWords`, `tokenize`. |
| `hooks/i18n.ts`, `hooks/locales/en.ts`, `hooks/locales/fr.ts` | Choix de la langue et textes, un fichier par langue. |
| `types/index.d.ts` | Contrat vide : le mod ne garde rien dans `$.state`. |
| `tests/render.test.tsx` | Le hook sur les surfaces terminal et bureau (`claude plugin test`). |

Les fonctions pures sont testées depuis la racine du dépôt, dans `tests/highlights.test.mjs` (repérage, structure, vitesse), et les textes dans `tests/highlights-texts.test.mjs`.

## Données

`words.json` : `{ "words": ["failed", "non vérifié", ...] }`. Rien d'autre n'est lu, rien n'est écrit, rien ne quitte l'ordinateur.

On le modifie avec n'importe quel éditeur. Le fichier est lu au début d'une session, au rechargement du mod, et à chaque prompt envoyé : une modification compte dès le prompt suivant (sans redémarrer). Un fichier illisible ou invalide garde les mots précédents et écrit une ligne de journal.

Règles des mots :

- La casse est ignorée ; une espace dans une expression accepte n'importe quelle suite d'espaces.
- Un mot ne compte qu'entier : `error` ne correspond pas à `terror`, `error_code` ni `src/error.ts`. La ponctuation et le trait d'union sont des frontières (`error:`, `(error)`, `non-error` correspondent).
- Les accents sont des lettres (`échec` ne correspond pas à `échecté`).
- Aucun pluriel n'est deviné : `errors` ne correspond pas à `error` sauf si `errors` est listé aussi. Le fichier liste les pluriels de `échec`, `erreur`, `error`, `régression`, `regression`, et les quatre formes de `échoué`. Ajoutez les formes voulues (par exemple `échouent`, `failure`).

## Déroulé

1. Un bloc de moins de 15 lignes (les lignes vides de ses bords ne comptent pas), ou un résumé, passe sans changement.
2. Sinon le texte est lu une fois, ligne par ligne. Le code clôturé (``` ou `~~~`, une clôture non fermée court jusqu'à la fin), le code indenté et les définitions de liens sont sautés.
3. Dans chaque ligne (sans sa marque de liste, de citation ou de titre) ou cellule de tableau, on distingue le texte simple et les « atomes » : code en ligne, liens `[x](y)` et `[x]`, images, balises HTML, URL nues, emphases existantes. Les mots dans le code ou les adresses ne comptent pas ; ceux du texte d'un lien ou d'une emphase existante comptent.
4. Une phrase va d'un `.`, `!`, `?` ou `…` suivi d'une espace au suivant, au sein d'une ligne, d'un élément de liste ou d'une cellule. Une phrase qui contient un mot trouvé est listée une fois, quel que soit le nombre de mots.
5. Le gras ne se pose que sur les morceaux de texte simple de la phrase trouvée, jamais à travers un atome : « The run failed in `x` again. » devient `**The run failed in** `x` **again.**`. Une phrase faite seulement d'atomes est listée mais pas en gras. Les marques restent hors des espaces et de la ponctuation collée à un mot, pour que Markdown les lise comme du gras. Les cellules de tableau sont mises en gras cellule par cellule, jamais à travers un `|`.
6. Les 64 derniers résultats sont gardés par texte : un message redessiné n'est pas relu. Une ligne de plus de 20 000 caractères est sautée.

Langue : celle que le mod `regie` a retenue (`$.regie.language()`), sinon la langue dans laquelle Claude répond (lue par le mod lui-même, `hooks/shared/answer-language.ts`), sinon le `data/language.txt` de la Dictée, sinon celle du système. Un dossier de mod doit marcher seul : `hooks/i18n.ts` reprend le code de choix de la Régie, et `tests/highlights-texts.test.mjs` échoue si les deux divergent.

## Le charger

`npm run setup` à la racine du dépôt le charge (voir le [README principal](../../README.fr.md#-installation)), puis ouvrir une nouvelle session. À la main : ajouter le dossier à `CLAUDE_CODE_PLUGIN_DIRS`.

## Étendre

- Les mots : `words.json`.
- Les seuils : `MIN_LINES`, `MAX_ITEMS` (le défaut de `max_items`), `MAX_ITEM_CHARS` dans `hooks/highlights.ts`.
- Une autre langue : ajouter `hooks/locales/<code>.ts` avec les mêmes clés et le déclarer dans `hooks/i18n.ts`.
- Un autre atome que le gras ne doit pas traverser : `tokenize` dans `hooks/highlights.ts`, et un cas dans `tests/highlights.test.mjs`.

## Tester

```
npm test                          # à la racine : repérage, structure, vitesse, textes, garde de données personnelles
claude plugin validate mods/highlights
claude plugin test mods/highlights   # le hook sur les deux surfaces
```

## Pièges

- Le `text` du bloc est du Markdown tel que la surface le dessine ; une phrase sur deux lignes est coupée en fin de ligne.
- La lecture se refait à chaque dessin d'un bloc long (aussi pendant que la réponse arrive) : environ une milliseconde pour 300 lignes, et mise en cache par texte.
- Une clôture ouverte dans un bloc précédent est inconnue du suivant (chaque bloc est lu seul).
- Le gras déjà présent est gardé : seul le texte simple autour est ajouté en gras.
- Le code indenté est reconnu après une ligne vide, hors liste ; un élément de liste imbriqué n'est pas pris pour du code.
- Le découpage en phrases est simple : une abréviation comme `e.g.` termine une phrase pour lui.
- Un `words.json` modifié ne change un bloc déjà dessiné que quand il est redessiné.
