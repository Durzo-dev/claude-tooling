// Every text this mod shows, in English. fr.ts holds the same keys.
export default {
  'view.absent': 'regulator absent',
  'view.pending': 'applying…',
  'view.uncapped': 'no cap',
  'view.target': '{cap}%',
  'view.max': '{cap}% max',
  'view.allocated': '{cap}% allocated',
  'view.gpuSlowed': 'GPU slowed',
  'view.label': 'Régie: {used}% of the machine in use',
  'toast.unidentified': 'Régie: conversation not identified',
  'toast.answered': 'Régie: regie.exe answered {code}',
  'toast.notFound': 'Régie: regulator not found',
  'command.description': 'Score from 1 to 10 for the resources (CPU, GPU) of this conversation',
  'command.argumentHint': '[1-10]',
  'command.shown': 'Régie: P{score} · {detail}',
  'command.changed': 'Régie: P{score}',
  'command.badScore': 'Régie: the score goes from 1 to 10, not "{typed}".',
} as Record<string, string>
