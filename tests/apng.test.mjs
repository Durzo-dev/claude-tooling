// The APNG writer of tools/apng.cjs, read back chunk by chunk: checksums (against Node's own crc32),
// frame count, regions, delays, and every pixel after undoing the PNG filters.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import zlib from 'node:zlib';

const require = createRequire(import.meta.url);
const { encodeApng, crc32 } = require('../tools/apng.cjs');

function chunks(file) {
  assert.deepEqual([...file.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const found = [];
  for (let at = 8; at < file.length; ) {
    const length = file.readUInt32BE(at);
    const type = file.toString('ascii', at + 4, at + 8);
    const data = file.subarray(at + 8, at + 8 + length);
    assert.equal(file.readUInt32BE(at + 8 + length), zlib.crc32(file.subarray(at + 4, at + 8 + length)), `${type}: bad checksum`);
    found.push({ type, data });
    at += 12 + length;
  }
  return found;
}

function unfilter(raw, w, h) {
  const stride = w * 4;
  const out = Buffer.alloc(w * h * 4);
  for (let r = 0; r < h; r++) {
    const type = raw[r * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const value = raw[r * (stride + 1) + 1 + i];
      const a = i >= 4 ? out[r * stride + i - 4] : 0;
      const b = r > 0 ? out[(r - 1) * stride + i] : 0;
      const c = r > 0 && i >= 4 ? out[(r - 1) * stride + i - 4] : 0;
      const p = a + b - c;
      const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      const predicted = [0, a, b, (a + b) >> 1, paeth][type];
      out[r * stride + i] = (value + predicted) & 0xff;
    }
  }
  return out;
}

const W = 5;
const H = 4;
const frame = (paint) => {
  const rgba = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) rgba.set(paint(x, y), (y * W + x) * 4);
  return rgba;
};
const first = frame((x, y) => [x * 40, y * 60, 200, 255]);
const second = frame((x, y) => (x === 3 && y === 2 ? [255, 0, 0, 255] : [x * 40, y * 60, 200, 255]));

test('the writer gives a valid APNG: checksums, one IHDR, acTL then fcTL / IDAT / fdAT in sequence', () => {
  const file = encodeApng([{ rgba: first, delayMs: 100 }, { rgba: second, delayMs: 50 }], W, H);
  const types = chunks(file).map((c) => c.type);

  assert.deepEqual(types, ['IHDR', 'acTL', 'fcTL', 'IDAT', 'fcTL', 'fdAT', 'IEND']);
  assert.equal(crc32([Buffer.from('IEND')]), zlib.crc32(Buffer.from('IEND')));
});

test('a frame keeps only what changed, a repeated frame only lengthens the one before', () => {
  const file = encodeApng([{ rgba: first, delayMs: 100 }, { rgba: first, delayMs: 30 }, { rgba: second, delayMs: 50 }], W, H);
  const found = chunks(file);
  const actl = found.find((c) => c.type === 'acTL').data;
  const controls = found.filter((c) => c.type === 'fcTL').map(({ data }) => ({
    seq: data.readUInt32BE(0), w: data.readUInt32BE(4), h: data.readUInt32BE(8), x: data.readUInt32BE(12), y: data.readUInt32BE(16),
    delay: data.readUInt16BE(20) / data.readUInt16BE(22),
  }));

  assert.equal(actl.readUInt32BE(0), 2, 'the repeated frame is merged');
  assert.equal(actl.readUInt32BE(4), 0, 'it loops forever');
  assert.deepEqual(controls[0], { seq: 0, w: W, h: H, x: 0, y: 0, delay: 0.13 });
  assert.deepEqual(controls[1], { seq: 1, w: 1, h: 1, x: 3, y: 2, delay: 0.05 });
  assert.equal(found.find((c) => c.type === 'fdAT').data.readUInt32BE(0), 2, 'fdAT follows its fcTL in the sequence');
});

test('every pixel reads back as written', () => {
  const file = encodeApng([{ rgba: first, delayMs: 100 }, { rgba: second, delayMs: 50 }], W, H);
  const found = chunks(file);
  const whole = unfilter(zlib.inflateSync(found.find((c) => c.type === 'IDAT').data), W, H);
  const patch = unfilter(zlib.inflateSync(found.find((c) => c.type === 'fdAT').data.subarray(4)), 1, 1);

  assert.deepEqual(whole, first);
  assert.deepEqual([...patch], [255, 0, 0, 255]);
});

test('a frame of the wrong size is refused, and so is an empty animation', () => {
  assert.throws(() => encodeApng([{ rgba: Buffer.alloc(3), delayMs: 10 }], W, H), /wrong size/);
  assert.throws(() => encodeApng([], W, H), /at least one frame/);
});
