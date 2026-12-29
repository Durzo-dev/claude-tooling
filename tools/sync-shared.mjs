// Copies the modules of shared/ into each mod that uses them (hooks/shared/): a mod loads only files of its own
// folder, so the code two mods share is copied, never imported across. tests/shared-copies.test.mjs fails when a
// copy differs from its source: edit shared/, then run `npm run sync-shared`.
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
export const SHARED = join(ROOT, 'shared');
/** The mods that use shared/, as folders from the root. */
export const USERS = ['dictee/claude-mod/dictee-button', 'mods/agents'];

export const sharedFiles = () => readdirSync(SHARED).filter((file) => file.endsWith('.ts'));

if (import.meta.main) {
  for (const user of USERS) {
    const into = join(ROOT, ...user.split('/'), 'hooks', 'shared');
    mkdirSync(into, { recursive: true });
    for (const file of sharedFiles()) copyFileSync(join(SHARED, file), join(into, file));
    process.stdout.write(`${user}/hooks/shared: ${sharedFiles().join(', ')}\n`);
  }
}
