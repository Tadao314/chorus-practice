// ブラウザが読めない PCM ファイルを自前で読む（I-01 の補い）。
// 例：Chrome・Firefox は AIFF を読めない、ブラウザによっては 24bit・32bit 浮動小数点・WAVE_FORMAT_EXTENSIBLE を読めない。
// 対応：WAV（PCM 8/16/24/32bit 整数、32/64bit 浮動小数点、EXTENSIBLE）、AIFF・AIFF-C（none/sowt/fl32、8/16/24/32bit）。

export type RawPcm = { sampleRate: number; channels: Float32Array[] };

export function parsePcmFile(bytes: Uint8Array): RawPcm {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o: number) => (o + 4 <= bytes.length ? String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3)) : '');
  if (tag(0) === 'RIFF' && tag(8) === 'WAVE') return parseWav(v, tag);
  if (tag(0) === 'FORM' && (tag(8) === 'AIFF' || tag(8) === 'AIFC')) return parseAiff(v, tag, tag(8) === 'AIFC');
  throw new Error('WAV・AIFF ではありません');
}

type Fmt = { nch: number; bits: number; float: boolean; little: boolean };

function readSamples(v: DataView, start: number, len: number, f: Fmt): Float32Array[] {
  const bps = f.bits / 8;
  const frames = Math.floor(len / (bps * f.nch));
  const out = Array.from({ length: f.nch }, () => new Float32Array(frames));
  let p = start;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < f.nch; c++, p += bps) out[c]![i] = sample(v, p, f);
  }
  return out;
}

function sample(v: DataView, p: number, f: Fmt): number {
  const le = f.little;
  if (f.float) return f.bits === 64 ? v.getFloat64(p, le) : v.getFloat32(p, le);
  switch (f.bits) {
    case 8: return le ? (v.getUint8(p) - 128) / 128 : v.getInt8(p) / 128; // WAV の 8bit は符号なし、AIFF は符号付き
    case 16: return v.getInt16(p, le) / 32768;
    case 24: {
      const b0 = v.getUint8(p), b1 = v.getUint8(p + 1), b2 = v.getUint8(p + 2);
      let x = le ? b0 | (b1 << 8) | (b2 << 16) : b2 | (b1 << 8) | (b0 << 16);
      if (x & 0x800000) x -= 0x1000000;
      return x / 8388608;
    }
    case 32: return v.getInt32(p, le) / 2147483648;
    default: throw new Error(`${f.bits}bit には対応していません`);
  }
}

function parseWav(v: DataView, tag: (o: number) => string): RawPcm {
  let o = 12, fmt: Fmt | null = null, sr = 0;
  while (o + 8 <= v.byteLength) {
    const id = tag(o), size = v.getUint32(o + 4, true), body = o + 8;
    if (id === 'fmt ') {
      let format = v.getUint16(body, true);
      const nch = v.getUint16(body + 2, true);
      sr = v.getUint32(body + 4, true);
      const bits = v.getUint16(body + 14, true);
      if (format === 0xfffe && size >= 26) format = v.getUint16(body + 24, true); // EXTENSIBLE：SubFormat の先頭
      if (format !== 1 && format !== 3) throw new Error('圧縮された WAV には対応していません');
      fmt = { nch, bits, float: format === 3, little: true };
    } else if (id === 'data') {
      if (!fmt || fmt.nch === 0) throw new Error('fmt がありません');
      return { sampleRate: sr, channels: readSamples(v, body, Math.min(size, v.byteLength - body), fmt) };
    }
    o = body + size + (size & 1);
  }
  throw new Error('音のデータが見つかりません');
}

/** AIFF のサンプルレートは 80bit の拡張精度浮動小数点 */
function readExtended(v: DataView, p: number): number {
  const exp = v.getUint16(p) & 0x7fff;
  const hi = v.getUint32(p + 2), lo = v.getUint32(p + 6);
  if (exp === 0 && hi === 0 && lo === 0) return 0;
  return (hi * 2 ** 32 + lo) * 2 ** (exp - 16383 - 63);
}

function parseAiff(v: DataView, tag: (o: number) => string, isAifc: boolean): RawPcm {
  let o = 12, fmt: Fmt | null = null, sr = 0;
  while (o + 8 <= v.byteLength) {
    const id = tag(o), size = v.getUint32(o + 4), body = o + 8;
    if (id === 'COMM') {
      const nch = v.getUint16(body), bits = v.getUint16(body + 6);
      sr = readExtended(v, body + 8);
      let little = false, float = false;
      if (isAifc) {
        const comp = tag(body + 18);
        if (comp === 'sowt') little = true;
        else if (comp === 'fl32' || comp === 'FL32') float = true;
        else if (comp !== 'NONE' && comp !== 'none') throw new Error(`AIFF-C の ${comp} には対応していません`);
      }
      fmt = { nch, bits: float ? 32 : bits, float, little };
    } else if (id === 'SSND') {
      if (!fmt) throw new Error('COMM がありません');
      const offset = v.getUint32(body);
      const start = body + 8 + offset;
      return { sampleRate: sr, channels: readSamples(v, start, Math.min(size - 8 - offset, v.byteLength - start), fmt) };
    }
    o = body + size + (size & 1);
  }
  throw new Error('音のデータが見つかりません');
}
