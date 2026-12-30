// Why a candidate is set apart, not measured, rejected or failed: a code and its figures, written in English or
// French where it is shown (log, report, note). A raw error line is kept as it is.

const TEXTS = {
  en: {
    notTdt06b: () => 'not a Parakeet TDT 0.6B model',
    oneLanguage: () => 'one language only',
    olderVersion: () => 'older version than the installed one',
    notInt8: () => 'not int8: the voice engine loads int8 files',
    tooHeavy: ({ gb }) => `too heavy for 16 GB of video memory (${gb} GB)`,
    testsFailed: ({ failed }) => `the app's tests failed (${failed})`,
    smokeFailed: () => 'the app did not start (--smoke-test)',
    testsNotRun: () => 'the app\'s tests were not run',
    noVoice: () => 'no recorded voice corpus',
    skipped: ({ part, why }) => `${part}: ${why}`,
    werHigher: ({ points, most }) => `word error rate ${points} points higher (at most ${most})`,
    werNotLower: ({ points, least }) => `word error rate ${points} points lower (at least ${least})`,
    slower: ({ part, percent, least }) => `${part === 'speech' ? 'voice' : 'rewriting'} at ${percent} % of the current speed (at least ${least} %)`,
    detailsLost: ({ count }) => `${count} technical details lost (0 allowed)`,
    similarityLower: ({ points, most }) => `similarity ${points} points lower (at most ${most})`,
    sameFile: () => 'the same file as the installed one',
    noServer: () => 'the archive holds no llama-server.exe',
    missingFiles: ({ files }) => `the archive does not hold ${files} (the voice engine would need an adaptation)`,
    videoMemoryBusy: ({ used, total }) => `video memory in use (${used} of ${total} GB): measured at a later run`,
    videoMemoryUnknown: () => 'video memory unknown: measured at a later run',
    notYet: () => 'not measured yet',
    error: ({ who, part, line }) => (part ? `${who} ${part}: ${line}` : line),
  },
  fr: {
    notTdt06b: () => 'pas un modèle Parakeet TDT 0.6B',
    oneLanguage: () => 'une seule langue',
    olderVersion: () => 'version plus ancienne que l\'installée',
    notInt8: () => 'pas en int8 : le moteur de voix charge des fichiers int8',
    tooHeavy: ({ gb }) => `trop lourd pour 16 Go de mémoire vidéo (${gb} Go)`,
    testsFailed: ({ failed }) => `les tests de l'application ont échoué (${failed})`,
    smokeFailed: () => 'l\'application n\'a pas démarré (--smoke-test)',
    testsNotRun: () => 'les tests de l\'application n\'ont pas tourné',
    noVoice: () => 'pas de corpus de voix enregistré',
    skipped: ({ part, why }) => `${part} : ${why}`,
    werHigher: ({ points, most }) => `taux d'erreur ${points} points plus haut (au plus ${most})`,
    werNotLower: ({ points, least }) => `taux d'erreur ${points} points plus bas (au moins ${least})`,
    slower: ({ part, percent, least }) => `${part === 'speech' ? 'voix' : 'reformulation'} à ${percent} % de la vitesse actuelle (au moins ${least} %)`,
    detailsLost: ({ count }) => `${count} détails techniques perdus (0 permis)`,
    similarityLower: ({ points, most }) => `similarité ${points} points plus basse (au plus ${most})`,
    sameFile: () => 'le même fichier que l\'installé',
    noServer: () => 'l\'archive ne contient pas de llama-server.exe',
    missingFiles: ({ files }) => `l'archive ne contient pas ${files} (le moteur de voix demanderait une adaptation)`,
    videoMemoryBusy: ({ used, total }) => `mémoire vidéo occupée (${used} sur ${total} Go) : mesuré à un passage suivant`,
    videoMemoryUnknown: () => 'mémoire vidéo inconnue : mesuré à un passage suivant',
    notYet: () => 'pas encore mesuré',
    error: ({ who, part, line }) => (part ? `${who === 'current' ? 'installé' : 'candidat'}, ${part} : ${line}` : line),
  },
};

export const REASON_TEXTS = TEXTS;

/** A reason as text, in English (`en`) or French; a code nobody wrote is an error. */
export function reasonText(reason, language = 'en') {
  if (typeof reason === 'string') return reason;
  const text = (TEXTS[language] ?? TEXTS.en)[reason?.code];
  if (!text) throw new Error(`no text for the reason ${JSON.stringify(reason)}`);
  return text(reason);
}
