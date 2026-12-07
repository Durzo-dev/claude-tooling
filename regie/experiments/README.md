# Essais

Scripts d'essai qui ont fixé les choix du régulateur. Chacun se lance depuis la racine du dépôt, dans
PowerShell, et nettoie derrière lui (processus de charge arrêtés, profils effacés).

| Script | Ce qu'il mesure |
|---|---|
| `cpu-cap.ps1` | Plafond CPU dur d'un job changé à chaud (aussi depuis un autre processus qui rouvre le job par son nom), et entrée d'un processus enfant dans le job. |
| `nested-weights.ps1` | Un job parent qui porte le budget machine et deux jobs enfants qui se le partagent par poids. |
| `emulator.ps1` | L'émulateur Android dans un job : priorité GPU, pauses cycliques, plafond CPU, et adb qui garde l'appareil. Lance l'AVD `Pixel_10_Pro_XL` sans fenêtre, sur le port 5580. |
| `gpu-priority.ps1` | Deux charges 3D identiques en concurrence : effet de la priorité GPU, puis des pauses cycliques, sur l'une d'elles. |
| `pause-slices.ps1` | Une charge 3D seule, gelée la moitié du temps, avec des tranches de 100 ms à 1 s : effet sur son temps GPU. |
| `session-holder.ps1` | Met une conversation (`claude.exe`) dans un job sans limite et note chaque seconde les processus qu'il contient. |

Outils communs :

- `JobControl.cs` : appels Windows (Job Object, priorité GPU, gel et reprise d'un processus), chargé par
  `Add-Type`.
- `burner.js` : charge CPU, `node burner.js <threads> <secondes> [threads de l'enfant]`.
- `gpu-load.html` et `gpu-load-main.js` : charge GPU dans une fenêtre Electron cachée.

## Pièges

- Lever un plafond jamais posé échoue (`ERROR_INVALID_PARAMETER`, 87).
- Un job nommé disparaît avec son dernier handle, même s'il contient encore des processus : celui qui le
  règle doit garder son handle ouvert.
- Mettre un processus dans un job n'y met pas ses enfants déjà lancés : seuls les suivants y entrent.
- Une charge CPU qui lit l'horloge à chaque tour de boucle ne dépasse pas trois cœurs sous Windows
  (contention sur l'horloge) : `burner.js` ne la lit qu'une fois par million de tours.
