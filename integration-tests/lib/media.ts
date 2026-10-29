/**
 * Media files the Server's jobs read and write, made and read in memory: a
 * PCM WAV of tones and noise or of recordings joined with silence, mono or
 * stereo, a small PNG, and the headers of both, so a test checks what a
 * job wrote without a decoder of its own.
 */
import { crc32, deflateSync } from 'node:zlib';

/** A PCM WAV of 16-bit samples, interleaved by channel. */
export function wav(samples: Int16Array, rate: number, channels = 1): Buffer {
  const data = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * channels * 2, 28);
  header.writeUInt16LE(channels * 2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

/** A mono recording of `seconds`: a chord of two tones under a little
 *  noise, from a fixed seed, so every run sends the same bytes. */
export function tones(seconds: number, rate: number): Int16Array {
  const samples = new Int16Array(Math.round(seconds * rate));
  let seed = 7;
  for (let i = 0; i < samples.length; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const noise = (seed / 0x7fffffff - 0.5) * 0.1;
    const t = i / rate;
    const value = 0.3 * Math.sin(2 * Math.PI * 220 * t) + 0.2 * Math.sin(2 * Math.PI * 330 * t);
    samples[i] = Math.round((value + noise) * 32767 * 0.8);
  }
  return samples;
}

/** The 16-bit samples of a PCM WAV file's audio chunk, interleaved by
 *  channel. */
export function samplesOf(bytes: Buffer): Int16Array {
  let at = 12;
  while (at + 8 <= bytes.length) {
    const size = bytes.readUInt32LE(at + 4);
    if (bytes.toString('ascii', at, at + 4) === 'data') {
      const data = bytes.subarray(at + 8, at + 8 + size);
      return new Int16Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.length));
    }
    at += 8 + size + (size % 2);
  }
  throw new Error('the WAV file has no audio');
}

/** A recording of `parts` one after another, each followed by `gap`
 *  seconds of silence. */
export function joined(parts: Int16Array[], rate: number, gap: number): Int16Array {
  const quiet = Math.round(gap * rate);
  const out = new Int16Array(parts.reduce((sum, part) => sum + part.length + quiet, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length + quiet;
  }
  return out;
}

/** A stereo recording of a mono one, the same on both channels. */
export function stereo(samples: Int16Array): Int16Array {
  const out = new Int16Array(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    out[2 * i] = samples[i]!;
    out[2 * i + 1] = samples[i]!;
  }
  return out;
}

export interface WavHeader {
  format: number;
  channels: number;
  rate: number;
  bits: number;
  /** The length of the audio. */
  seconds: number;
}

/** What a RIFF WAVE file's format and audio chunks state. */
export function readWav(bytes: Buffer): WavHeader {
  if (
    bytes.length < 44 ||
    bytes.toString('ascii', 0, 4) !== 'RIFF' ||
    bytes.toString('ascii', 8, 12) !== 'WAVE'
  ) {
    throw new Error('not a RIFF WAVE file');
  }
  let at = 12;
  let header: (Omit<WavHeader, 'seconds'> & { byteRate: number }) | undefined;
  let data: number | undefined;
  while (at + 8 <= bytes.length) {
    const id = bytes.toString('ascii', at, at + 4);
    const size = bytes.readUInt32LE(at + 4);
    if (id === 'fmt ') {
      header = {
        format: bytes.readUInt16LE(at + 8),
        channels: bytes.readUInt16LE(at + 10),
        rate: bytes.readUInt32LE(at + 12),
        byteRate: bytes.readUInt32LE(at + 16),
        bits: bytes.readUInt16LE(at + 22),
      };
    }
    if (id === 'data') data = Math.min(size, bytes.length - at - 8);
    at += 8 + size + (size % 2);
  }
  if (!header || data === undefined) throw new Error('the WAV file has no format or no audio');
  const { byteRate, ...rest } = header;
  return { ...rest, seconds: data / byteRate };
}

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
  return Buffer.concat([head, data, crc]);
}

/** An RGB PNG of a diagonal gradient with a dark square, enough detail for
 *  an upscaler to have edges to keep. */
export function png(width: number, height: number): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const rows = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    const row = y * (1 + width * 3);
    for (let x = 0; x < width; x++) {
      const inside = x > width / 4 && x < (3 * width) / 4 && y > height / 4 && y < (3 * height) / 4;
      const at = row + 1 + x * 3;
      rows[at] = inside ? 20 : Math.round((255 * x) / width);
      rows[at + 1] = inside ? 20 : Math.round((255 * y) / height);
      rows[at + 2] = inside ? 60 : 160;
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** A PNG's width and height, as its header states them. */
export function pngSize(bytes: Buffer): { width: number; height: number } {
  if (
    bytes.length < 24 ||
    bytes.readUInt32BE(0) !== 0x89504e47 ||
    bytes.toString('ascii', 12, 16) !== 'IHDR'
  ) {
    throw new Error('not a PNG file');
  }
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}
