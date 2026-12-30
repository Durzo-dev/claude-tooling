// Mono 16-bit PCM WAV files, the form of the recordings of the voice bench.

const HEADER_BYTES = 44;

/** The bytes of a WAV file holding the samples (-1 to 1). */
export function encodeWav(samples, sampleRate) {
  const file = Buffer.alloc(HEADER_BYTES + samples.length * 2);
  file.write('RIFF', 0, 'ascii');
  file.writeUInt32LE(file.length - 8, 4);
  file.write('WAVEfmt ', 8, 'ascii');
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20); // PCM
  file.writeUInt16LE(1, 22); // mono
  file.writeUInt32LE(sampleRate, 24);
  file.writeUInt32LE(sampleRate * 2, 28);
  file.writeUInt16LE(2, 32);
  file.writeUInt16LE(16, 34);
  file.write('data', 36, 'ascii');
  file.writeUInt32LE(samples.length * 2, 40);
  for (let index = 0; index < samples.length; index++) {
    const value = Math.max(-1, Math.min(1, samples[index]));
    file.writeInt16LE(Math.round(value * 32767), HEADER_BYTES + index * 2);
  }
  return file;
}

/** The samples of a file written by encodeWav; any other form is refused. */
export function decodeWav(file) {
  const isOurs = file.length >= HEADER_BYTES && file.toString('ascii', 0, 4) === 'RIFF'
    && file.toString('ascii', 36, 40) === 'data' && file.readUInt16LE(22) === 1 && file.readUInt16LE(34) === 16;
  if (!isOurs) throw new Error('not a mono 16-bit WAV file of the voice bench');
  const samples = new Float32Array(Math.floor((file.length - HEADER_BYTES) / 2));
  for (let index = 0; index < samples.length; index++) samples[index] = file.readInt16LE(HEADER_BYTES + index * 2) / 32767;
  return { samples, sampleRate: file.readUInt32LE(24) };
}
