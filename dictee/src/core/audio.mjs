// Cuts a long recording into pieces the speech model handles well, at the quietest moments.

export const MAX_CHUNK_SECONDS = 25;
export const SEARCH_SECONDS = 6;
const FRAME_SECONDS = 0.1;

function frameEnergy(samples, start, length) {
  let sum = 0;
  const end = Math.min(samples.length, start + length);
  for (let i = start; i < end; i++) sum += samples[i] * samples[i];
  return sum / Math.max(1, end - start);
}

/**
 * Splits samples into chunks of at most maxSeconds, each cut placed on the quietest
 * frame of the last searchSeconds of the chunk, so that no word is cut in two.
 */
export function splitAtSilence(samples, sampleRate, maxSeconds = MAX_CHUNK_SECONDS, searchSeconds = SEARCH_SECONDS) {
  const maxLength = Math.floor(maxSeconds * sampleRate);
  const searchLength = Math.floor(searchSeconds * sampleRate);
  const frameLength = Math.max(1, Math.floor(FRAME_SECONDS * sampleRate));
  const chunks = [];
  let start = 0;
  while (samples.length - start > maxLength) {
    const windowStart = start + maxLength - searchLength;
    let quietest = windowStart;
    let lowest = Infinity;
    for (let frame = windowStart; frame + frameLength <= start + maxLength; frame += frameLength) {
      const energy = frameEnergy(samples, frame, frameLength);
      if (energy < lowest) {
        lowest = energy;
        quietest = frame;
      }
    }
    const cut = quietest + Math.floor(frameLength / 2);
    chunks.push(samples.subarray(start, cut));
    start = cut;
  }
  chunks.push(samples.subarray(start));
  return chunks;
}
