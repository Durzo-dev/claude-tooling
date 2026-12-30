// The /claude-tooling row (mods/update/hooks/settings.ts) and the mods' manifests say the same settings: each field of a
// userConfig is in the row, with the same kind, choices and bounds, and the row shows no field a manifest lacks.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const ROOT = join(import.meta.dirname, '..');
const { MODS, settingKeys, SWITCH_FIELD } = await import(pathToFileURL(join(ROOT, 'mods', 'update', 'hooks', 'settings.ts')).href);

const FOLDERS = {
  regie: 'regie/claude-mod/regie',
  gauge: 'mods/gauge',
  agents: 'mods/agents',
  highlights: 'mods/highlights',
  'dictee-button': 'dictee/claude-mod/dictee-button',
  update: 'mods/update',
};
const manifest = (mod) => JSON.parse(readFileSync(join(ROOT, ...FOLDERS[mod].split('/'), '.claude-plugin', 'plugin.json'), 'utf8'));

test('the row lists the six mods under the names of their manifests', () => {
  assert.deepEqual(MODS.map((mod) => mod.mod).sort(), Object.keys(FOLDERS).sort());
  for (const mod of Object.keys(FOLDERS)) assert.equal(manifest(mod).name, mod);
});

test('every field of every manifest is in the row, and no other', () => {
  const declared = Object.keys(FOLDERS).flatMap((mod) => Object.keys(manifest(mod).userConfig).map((field) => `${mod}.${field}`));

  assert.deepEqual(settingKeys().sort(), declared.sort());
});

test('kinds, choices and bounds are those of the manifests', () => {
  for (const { mod, hasSwitch, lines } of MODS) {
    const fields = manifest(mod).userConfig;

    if (hasSwitch) assert.deepEqual([fields[SWITCH_FIELD].type, fields[SWITCH_FIELD].default], ['boolean', true], mod);

    for (const line of lines) {
      if (line.kind === 'boxes') {
        for (const { field } of line.boxes) assert.equal(fields[field].type, 'boolean', field);
      } else if (line.kind === 'number') {
        const { type, min, max } = fields[line.field];
        assert.deepEqual([type, min, max], ['number', line.min, line.max], line.field);
      } else {
        const { type, options } = fields[line.field];
        const values = line.choices.map((choice) => choice.value);
        if (type === 'boolean') assert.deepEqual(values, [true, false], line.field);
        else assert.deepEqual([type, [...options].sort()], ['string', [...values].sort()], line.field);
      }
    }
  }
});
