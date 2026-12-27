// Keeps the README pages and their images together: every image a page shows exists, every image of
// docs/readme is shown, each page shows its own language, and each picture offers the dark and light
// image of one scene, still and, when the scene moves, animated (shown unless less motion is asked).
// The images are mock-ups (drawn by tools/readme-mockups.cjs): both pages say so.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const ROOT = join(import.meta.dirname, '..');
const IMAGES = join(ROOT, 'docs', 'readme');
const PAGES = { en: 'README.md', fr: 'README.fr.md' };
const IMAGE = /docs\/readme\/([a-z-]+)\.([a-z]+)\.(dark|light)(\.anim)?\.png/g;

const read = (page) => readFileSync(join(ROOT, page), 'utf8');
const shown = (text) =>
  [...text.matchAll(IMAGE)].map(([path, scene, lang, theme, anim]) => ({ path, scene, lang, theme, animated: anim !== undefined }));

/** The chunk types of a PNG file, in order. */
function chunkTypes(file) {
  const types = [];
  for (let at = 8; at < file.length; at += 12 + file.readUInt32BE(at)) types.push(file.toString('ascii', at + 4, at + 8));
  return types;
}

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

test('each picture offers one scene, dark and light, and its animation only where less motion is not asked', () => {
  for (const page of Object.values(PAGES)) {
    const pictures = [...read(page).matchAll(/<picture>([\s\S]*?)<\/picture>/g)].map((match) => match[1]);

    assert.ok(pictures.length > 0, `${page} has no picture`);
    for (const picture of pictures) {
      const images = shown(picture);
      const animated = images.some((image) => image.animated);
      const expected = animated ? ['dark', 'dark.anim', 'light', 'light.anim'] : ['dark', 'light'];

      assert.deepEqual(images.map((image) => image.theme + (image.animated ? '.anim' : '')).sort(), expected, `${page}: a picture without its themes`);
      assert.equal(new Set(images.map((image) => image.scene)).size, 1, `${page}: a picture mixes two scenes`);
      if (animated) {
        // The stills answer "less motion" first; the animations are the default.
        for (const line of picture.split('\n').filter((l) => l.includes('prefers-reduced-motion'))) assert.doesNotMatch(line, /\.anim\.png/, `${page}: an animation shown to "less motion"`);
        assert.match(picture, /<img src="docs\/readme\/[a-z-]+\.[a-z]+\.light\.anim\.png"/, `${page}: the default image is not the light animation`);
      }
    }
  }
});

test('no image of docs/readme is left unshown, each scene has its four stills, an animated one its four animations', () => {
  const files = readdirSync(IMAGES).filter((file) => file.endsWith('.png'));
  const used = new Set(Object.values(PAGES).flatMap((page) => shown(read(page)).map((image) => image.path.split('/').pop())));
  const scenes = new Set(files.map((file) => file.split('.')[0]));

  for (const file of files) assert.ok(used.has(file), `docs/readme/${file} is shown by no README`);
  for (const scene of scenes) {
    const animated = files.some((file) => file.startsWith(`${scene}.`) && file.endsWith('.anim.png'));
    for (const name of ['en.dark', 'en.light', 'fr.dark', 'fr.light']) {
      assert.ok(files.includes(`${scene}.${name}.png`), `docs/readme/${scene}.${name}.png is missing`);
      if (animated) assert.ok(files.includes(`${scene}.${name}.anim.png`), `docs/readme/${scene}.${name}.anim.png is missing`);
    }
  }
});

test('an .anim.png moves (acTL before IDAT, more than one frame) and a still does not', () => {
  for (const file of readdirSync(IMAGES).filter((name) => name.endsWith('.png'))) {
    const bytes = readFileSync(join(IMAGES, file));
    const types = chunkTypes(bytes);

    if (file.endsWith('.anim.png')) {
      assert.ok(types.indexOf('acTL') >= 0 && types.indexOf('acTL') < types.indexOf('IDAT'), `${file} is not an APNG`);
      const at = 8 + 12 + bytes.readUInt32BE(8);
      assert.ok(bytes.readUInt32BE(at + 8) > 1, `${file} has a single frame`);
    } else {
      assert.ok(!types.includes('acTL'), `${file} is animated but named as a still`);
    }
  }
});

test('both pages say the images are mock-ups', () => {
  assert.match(read(PAGES.en), /images above are mock-ups/);
  assert.match(read(PAGES.fr), /images de cette page sont des maquettes/);
});
