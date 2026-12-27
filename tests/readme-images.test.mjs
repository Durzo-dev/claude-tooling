// Keeps the README pages and their images together: every image a page shows exists, every image of
// docs/readme is shown, each page shows its own language, and each picture offers its dark and light
// image of the same scene. The images are mock-ups (drawn by tools/readme-mockups.cjs): both pages say so.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const ROOT = join(import.meta.dirname, '..');
const IMAGES = join(ROOT, 'docs', 'readme');
const PAGES = { en: 'README.md', fr: 'README.fr.md' };
const IMAGE = /docs\/readme\/([a-z-]+)\.([a-z]+)\.(dark|light)\.png/g;

const read = (page) => readFileSync(join(ROOT, page), 'utf8');
const shown = (text) => [...text.matchAll(IMAGE)].map(([path, scene, lang, theme]) => ({ path, scene, lang, theme }));

test('every image a README shows exists, in its own language', () => {
  for (const [lang, page] of Object.entries(PAGES)) {
    const images = shown(read(page));

    assert.ok(images.length > 0, `${page} shows no image`);
    for (const image of images) {
      assert.ok(existsSync(join(ROOT, image.path)), `${page}: ${image.path} is missing`);
      assert.equal(image.lang, lang, `${page} shows ${image.path}, of the other language`);
    }
  }
});

test('each picture offers the dark and the light image of one scene', () => {
  for (const page of Object.values(PAGES)) {
    const pictures = [...read(page).matchAll(/<picture>([\s\S]*?)<\/picture>/g)].map((match) => shown(match[1]));

    assert.ok(pictures.length > 0, `${page} has no picture`);
    for (const images of pictures) {
      assert.deepEqual(images.map((image) => image.theme).sort(), ['dark', 'light'], `${page}: a picture without its two themes`);
      assert.equal(new Set(images.map((image) => image.scene)).size, 1, `${page}: a picture mixes two scenes`);
    }
  }
});

test('no image of docs/readme is left unshown, and each scene has its four images', () => {
  const files = readdirSync(IMAGES).filter((file) => file.endsWith('.png'));
  const used = new Set(Object.values(PAGES).flatMap((page) => shown(read(page)).map((image) => image.path.split('/').pop())));
  const scenes = new Set(files.map((file) => file.split('.')[0]));

  for (const file of files) assert.ok(used.has(file), `docs/readme/${file} is shown by no README`);
  for (const scene of scenes) {
    for (const name of ['en.dark', 'en.light', 'fr.dark', 'fr.light']) {
      assert.ok(files.includes(`${scene}.${name}.png`), `docs/readme/${scene}.${name}.png is missing`);
    }
  }
});

test('both pages say the images are mock-ups', () => {
  assert.match(read(PAGES.en), /images above are mock-ups/);
  assert.match(read(PAGES.fr), /images de cette page sont des maquettes/);
});
