// A small APNG (animated PNG) writer, with no dependency: frames of RGBA pixels in, one .png file out
// that browsers and GitHub play as an animation, in full colour (a GIF has 256).
//
// Each frame after the first keeps only the rectangle that changed since the frame before (an APNG
// frame may be a region of the picture), and a frame identical to the one before only lengthens it:
// a row of text where one figure moves weighs almost nothing.
const zlib = require('zlib')

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buffers) {
  let c = 0xffffffff
  for (const buffer of buffers) for (let i = 0; i < buffer.length; i++) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const head = Buffer.alloc(8)
  head.writeUInt32BE(data.length, 0)
  head.write(type, 4, 'ascii')
  const name = head.subarray(4, 8)
  const tail = Buffer.alloc(4)
  tail.writeUInt32BE(crc32([name, data]), 0)
  return Buffer.concat([head, data, tail])
}

const paeth = (a, b, c) => {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c
}

/** The rows of a region, each filtered with the PNG filter that leaves the smallest sum, then deflated. */
function compress(rgba, width, x, y, w, h) {
  const stride = w * 4
  const out = Buffer.alloc(h * (stride + 1))
  const row = (r) => rgba.subarray(((y + r) * width + x) * 4, ((y + r) * width + x) * 4 + stride)
  const candidate = Buffer.alloc(stride)
  for (let r = 0; r < h; r++) {
    const line = row(r)
    const above = r > 0 ? row(r - 1) : null
    let best = null
    let bestType = 0
    let bestScore = Infinity
    for (let type = 0; type <= 4; type++) {
      let score = 0
      for (let i = 0; i < stride; i++) {
        const a = i >= 4 ? line[i - 4] : 0
        const b = above ? above[i] : 0
        const c = above && i >= 4 ? above[i - 4] : 0
        const predicted = type === 0 ? 0 : type === 1 ? a : type === 2 ? b : type === 3 ? (a + b) >> 1 : paeth(a, b, c)
        const value = (line[i] - predicted) & 0xff
        candidate[i] = value
        score += value < 128 ? value : 256 - value
      }
      if (score < bestScore) {
        bestScore = score
        bestType = type
        best = Buffer.from(candidate)
      }
    }
    out[r * (stride + 1)] = bestType
    best.copy(out, r * (stride + 1) + 1)
  }
  return zlib.deflateSync(out, { level: 9 })
}

/** The smallest rectangle where two frames differ, or null when they are the same. */
function changed(previous, next, width, height) {
  let x0 = width
  let y0 = height
  let x1 = -1
  let y1 = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      if (previous[i] !== next[i] || previous[i + 1] !== next[i + 1] || previous[i + 2] !== next[i + 2] || previous[i + 3] !== next[i + 3]) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}

/**
 * Encodes frames ({ rgba, delayMs }), all `width` × `height`, as an APNG that loops forever.
 * Returns the file's bytes.
 */
function encodeApng(frames, width, height) {
  if (frames.length === 0) throw new Error('an animation needs at least one frame')
  // Frames that change nothing lengthen the one before.
  const kept = []
  let previous = null
  for (const frame of frames) {
    if (frame.rgba.length !== width * height * 4) throw new Error('a frame has the wrong size')
    const region = previous === null ? { x: 0, y: 0, w: width, h: height } : changed(previous, frame.rgba, width, height)
    if (region === null) {
      kept[kept.length - 1].delayMs += frame.delayMs
      continue
    }
    kept.push({ rgba: frame.rgba, region, delayMs: frame.delayMs })
    previous = frame.rgba
  }

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bits per channel
  ihdr[9] = 6 // RGBA
  const actl = Buffer.alloc(8)
  actl.writeUInt32BE(kept.length, 0)
  actl.writeUInt32BE(0, 4) // loop forever

  const parts = [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('acTL', actl)]
  let sequence = 0
  kept.forEach((frame, index) => {
    const { x, y, w, h } = frame.region
    const fctl = Buffer.alloc(26)
    fctl.writeUInt32BE(sequence++, 0)
    fctl.writeUInt32BE(w, 4)
    fctl.writeUInt32BE(h, 8)
    fctl.writeUInt32BE(x, 12)
    fctl.writeUInt32BE(y, 16)
    fctl.writeUInt16BE(Math.max(1, Math.min(65535, Math.round(frame.delayMs))), 20)
    fctl.writeUInt16BE(1000, 22)
    fctl[24] = 0 // dispose: leave the frame as it is
    fctl[25] = 0 // blend: the region replaces what was there
    parts.push(chunk('fcTL', fctl))
    const data = compress(frame.rgba, width, x, y, w, h)
    if (index === 0) {
      parts.push(chunk('IDAT', data))
    } else {
      const seq = Buffer.alloc(4)
      seq.writeUInt32BE(sequence++, 0)
      parts.push(chunk('fdAT', Buffer.concat([seq, data])))
    }
  })
  parts.push(chunk('IEND', Buffer.alloc(0)))
  return Buffer.concat(parts)
}

module.exports = { encodeApng, crc32 }
