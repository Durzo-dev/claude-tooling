// Tous les textes que ce mod affiche, en français. en.ts a les mêmes clés.
export default {
  'view.absent': 'régulateur absent',
  'view.pending': 'réglage…',
  'view.uncapped': 'sans plafond',
  'view.target': '{cap}\u00a0%',
  'view.max': '{cap} % max',
  'view.allocated': '{cap} % alloués',
  'view.gpuSlowed': 'GPU ralenti',
  'view.label': 'Régie : {used} % de la machine utilisés',
  'toast.unidentified': 'Régie : conversation non identifiée',
  'toast.answered': 'Régie : regie.exe a répondu {code}',
  'toast.notFound': 'Régie : régulateur introuvable',
  'command.description': 'Score de 1 à 10 des ressources (CPU, GPU) de cette conversation',
  'command.argumentHint': '[1-10]',
  'command.shown': 'Régie : P{score} · {detail}',
  'command.changed': 'Régie : P{score}',
  'command.badScore': 'Régie : le score va de 1 à 10, pas « {typed} ».',
} as Record<string, string>
