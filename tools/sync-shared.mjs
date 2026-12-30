// Copies the modules of shared/ into each mod that uses them (hooks/shared/): a mod loads only files of its own
// folder, so the code two mods share is copied, never imported across. tests/shared-copies.test.mjs fails when a
// copy differs from its source: edit shared/, then run `npm run sync-shared`.
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
export const SHARED = join(ROOT, 'shared');
export const sharedFiles = () => readdirSync(SHARED).filter((file) => file.endsWith('.ts'));

/** Every mod, as a folder from the root: each follows the language Claude answers in. */
const EVERY_MOD = ['dictee/claude-mod/dictee-button', 'regie/claude-mod/regie', 'mods/agents', 'mods/gauge', 'mods/highlights', 'mods/update'];
/** The mods that draw text in a measured width. */
const MEASURING = ['dictee/claude-mod/dictee-button', 'mods/agents'];
/** The mods that size a column to its texts. */
const SIZING = [...MEASURING, 'mods/update'];

/** The mods that use each shared module, as folders from the root. */
export const USERS = {
  'answer-language.ts': EVERY_MOD,
  'marquee.ts': MEASURING,
  'text-width.ts': SIZING,
};

if (import.meta.main) {
  for (const file of sharedFiles()) {
    for (const user of USERS[file]) {
      const into = join(ROOT, ...user.split('/'), 'hooks', 'shared');
      mkdirSync(into, { recursive: true });
      copyFileSync(join(SHARED, file), join(into, file));
    }
    process.stdout.write(`${file}: ${USERS[file].join(', ')}\n`);
  }
}
