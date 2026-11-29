import { describe, expect, it } from 'vitest';
import { parsePcmFile } from '../src/audio/pcmFile';

/** テスト用に WAV を組み立てる */
function wav(opts: { format: number; bits: number; nch: number; sr: number; samples: number[]; extensible?: boolean }): Uint8Array {
  const { bits, nch, sr, samples } = opts;
  const bps = bits / 8;
  const fmtSize = opts.extensible ? 40 : 16;
  const data = samples.length * bps;
  const b = new Uint8Array(12 + 8 + fmtSize + 8 + data);
  const v = new DataView(b.buffer);
  const s = (o: number, t: string) => { for (let i = 0; i < 4; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  s(0, 'RIFF'); v.setUint32(4, b.length - 8, true); s(8, 'WAVE');
  s(12, 'fmt '); v.setUint32(16, fmtSize, true);
  v.setUint16(20, opts.extensible ? 0xfffe : opts.format, true); v.setUint16(22, nch, true); v.setUint32(24, sr, true);
  v.setUint32(28, sr * nch * bps, true); v.setUint16(32, nch * bps, true); v.setUint16(34, bits, true);
  if (opts.extensible) { v.setUint16(36, 22, true); v.setUint16(38, bits, true); v.setUint32(40, 3, true); v.setUint16(44, opts.format, true); }
  const d = 20 + fmtSize;
  s(d, 'data'); v.setUint32(d + 4, data, true);
  samples.forEach((x, i) => {
    const p = d + 8 + i * bps;
    if (opts.format === 3) v.setFloat32(p, x, true);
    else if (bits === 24) { let n = Math.round(x * 8388607); if (n < 0) n += 0x1000000; v.setUint8(p, n & 255); v.setUint8(p + 1, (n >> 8) & 255); v.setUint8(p + 2, (n >> 16) & 255); }
    else if (bits === 16) v.setInt16(p, Math.round(x * 32767), true);
    else if (bits === 8) v.setUint8(p, Math.round(x * 127) + 128);
  });
  return b;
}

/** 16bit の AIFF（ビッグエンディアン、44100Hz） */
function aiff(samples: number[], nch: number): Uint8Array {
  const data = samples.length * 2;
  const b = new Uint8Array(12 + 26 + 16 + data);
  const v = new DataView(b.buffer);
  const s = (o: number, t: string) => { for (let i = 0; i < 4; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  s(0, 'FORM'); v.setUint32(4, b.length - 8); s(8, 'AIFF');
  s(12, 'COMM'); v.setUint32(16, 18); v.setUint16(20, nch); v.setUint32(22, samples.length / nch); v.setUint16(26, 16);
  // 44100 の 80bit 拡張精度：0x400E AC44000000000000
  v.setUint16(28, 0x400e); v.setUint32(30, 0xac440000); v.setUint32(34, 0);
  s(38, 'SSND'); v.setUint32(42, 8 + data); v.setUint32(46, 0); v.setUint32(50, 0);
  samples.forEach((x, i) => v.setInt16(54 + i * 2, Math.round(x * 32767)));
  return b;
}

const close = (a: Float32Array, b: number[], tol: number) => b.forEach((x, i) => expect(Math.abs(a[i]! - x)).toBeLessThan(tol));

describe('parsePcmFile（ブラウザが読めない PCM の補い）', () => {
  it('44.1kHz・16bit のステレオ WAV', () => {
    const r = parsePcmFile(wav({ format: 1, bits: 16, nch: 2, sr: 44100, samples: [0.5, -0.5, 0.25, -0.25] }));
    expect(r.sampleRate).toBe(44100);
    close(r.channels[0]!, [0.5, 0.25], 1e-4);
    close(r.channels[1]!, [-0.5, -0.25], 1e-4);
  });
  it('24bit・96kHz', () => {
    const r = parsePcmFile(wav({ format: 1, bits: 24, nch: 1, sr: 96000, samples: [0.123456, -0.654321, 0.999] }));
    expect(r.sampleRate).toBe(96000);
    close(r.channels[0]!, [0.123456, -0.654321, 0.999], 1e-6);
  });
  it('32bit 浮動小数点（EXTENSIBLE）', () => {
    const r = parsePcmFile(wav({ format: 3, bits: 32, nch: 1, sr: 48000, samples: [0.1, -1.5], extensible: true }));
    close(r.channels[0]!, [0.1, -1.5], 1e-7);
  });
  it('8bit（符号なし）', () => {
    const r = parsePcmFile(wav({ format: 1, bits: 8, nch: 1, sr: 22050, samples: [0, 0.5, -0.5] }));
    close(r.channels[0]!, [0, 0.5, -0.5], 0.01);
  });
  it('AIFF（16bit・44.1kHz・ステレオ）', () => {
    const r = parsePcmFile(aiff([0.5, -0.5, 0.1, -0.1], 2));
    expect(r.sampleRate).toBe(44100);
    close(r.channels[0]!, [0.5, 0.1], 1e-4);
    close(r.channels[1]!, [-0.5, -0.1], 1e-4);
  });
  it('MP3 などは読まない（ブラウザに任せる）', () => {
    expect(() => parsePcmFile(new Uint8Array([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0, 0, 0]))).toThrow();
  });
});
