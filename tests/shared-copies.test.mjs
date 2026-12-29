// The code the mods share lives once, in shared/; each mod that uses it holds a copy (a mod loads only its own
// folder). Every copy must equal its source, byte for byte: edit shared/, then run `npm run sync-shared`.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { SHARED, sharedFiles, USERS } from '../tools/sync-shared.mjs';

const ROOT = join(import.meta.dirname, '..');

test('each mod that uses shared/ holds an exact copy of every shared module', () => {
  assert.ok(sharedFiles().length > 0);
  for (const user of USERS) {
    for (const file of sharedFiles()) {
      const copy = join(ROOT, ...user.split('/'), 'hooks', 'shared', file);
      assert.ok(existsSync(copy), `${user}/hooks/shared/${file} is missing: run npm run sync-shared`);
      assert.equal(readFileSync(copy, 'utf8'), readFileSync(join(SHARED, file), 'utf8'), `${user}/hooks/shared/${file} differs from shared/${file}: run npm run sync-shared`);
    }
  }
});
