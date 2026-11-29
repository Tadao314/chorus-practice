import { describe, expect, it } from 'vitest';
import { encodeWav16, parseWav16 } from '../src/audio/wav';
import { downmixToStereo, looksCompressed, MAX_WAV_BYTES, PART_BYTES, sha256Hex, shapeChannels, splitParts, wavBytesFor } from '../src/audio/ingest';

describe('WAV の書き出しと読み込み（T-18）', () => {
  it('往復で値がほぼ戻る（16bit の量子化誤差以内）、ヘッダが正しい', () => {
    const l = new Float32Array([0, 0.5, -0.5, 0.999, -1]);
    const r = new Float32Array([0.25, -0.25, 0.1, -0.1, 0]);
    const bytes = encodeWav16([l, r], 48000);
    expect(bytes.length).toBe(44 + 5 * 2 * 2);
    const w = parseWav16(bytes);
    expect(w.sampleRate).toBe(48000);
    expect(w.frames).toBe(5);
    for (let i = 0; i < 5; i++) {
      expect(Math.abs(w.channels[0]![i]! - l[i]!)).toBeLessThan(1 / 32767);
      expect(Math.abs(w.channels[1]![i]! - r[i]!)).toBeLessThan(1 / 32767);
    }
  });
  it('−1.0〜1.0 を超える値は切り詰める（I-02）', () => {
    const w = parseWav16(encodeWav16([new Float32Array([1.7, -3, 1, -1])], 48000));
    expect(Array.from(w.channels[0]!)).toEqual([1, -1, 1, -1]);
  });
  it('WAV でないものは読めない', () => {
    expect(() => parseWav16(new Uint8Array(20))).toThrow();
  });
  it('同じ PCM からは同じバイト列（全員が同じ音を聴く前提）', async () => {
    const x = new Float32Array(1000).map((_, i) => Math.sin(i / 7));
    expect(await sha256Hex(encodeWav16([x], 48000))).toBe(await sha256Hex(encodeWav16([x.slice()], 48000)));
  });
});

describe('チャンネルを整える（I-03）', () => {
  const tone = (n: number, f = 0.01, a = 0.5) => new Float32Array(n).map((_, i) => a * Math.sin(i * f));
  it('左右が同じステレオはモノラルにする', () => {
    const x = tone(4800);
    const r = shapeChannels([x, x.slice()]);
    expect(r.madeMono).toBe(true);
    expect(r.channels.length).toBe(1);
    expect(r.channels[0]![100]).toBeCloseTo(x[100]!, 6);
  });
  it('−60dB 未満の差ならモノラル、それより大きい差ならステレオのまま', () => {
    const x = tone(4800);
    const tiny = x.map((v, i) => v + 0.0002 * Math.sin(i * 0.3)); // 差 ≒ −70dB
    const big = x.map((v, i) => v + 0.01 * Math.sin(i * 0.3)); // 差 ≒ −40dB
    expect(shapeChannels([x, tiny]).madeMono).toBe(true);
    expect(shapeChannels([x, big]).madeMono).toBe(false);
  });
  it('無音のステレオはモノラル', () => {
    expect(shapeChannels([new Float32Array(10), new Float32Array(10)]).madeMono).toBe(true);
  });
  it('モノラルはそのまま', () => {
    const x = tone(10);
    const r = shapeChannels([x]);
    expect(r.channels[0]).toBe(x);
    expect(r.madeMono).toBe(false);
  });
  it('3チャンネル以上は2チャンネルに（5.1 は中央とサラウンドを 0.707 で混ぜる）', () => {
    const one = (v: number) => new Float32Array([v]);
    const [L, R] = downmixToStereo([one(0.1), one(0.2), one(0.4), one(0.9), one(0.3), one(0)]);
    expect(L![0]).toBeCloseTo(0.1 + Math.SQRT1_2 * (0.4 + 0.3), 6);
    expect(R![0]).toBeCloseTo(0.2 + Math.SQRT1_2 * 0.4, 6);
    const [l3, r3] = downmixToStereo([one(0.2), one(0.4), one(0.6)]);
    expect([l3![0], r3![0]]).toEqual([expect.closeTo(0.4, 6), expect.closeTo(0.4, 6)]);
    expect(shapeChannels([one(0.2), one(0.4), one(0.6)]).downmixed).toBe(true);
  });
});

describe('SHA-256・分割・大きさ', () => {
  it('SHA-256（"abc" の既知の値）', async () => {
    expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  it('8MB ずつに分け、つなぐと元に戻る（I-08）', () => {
    expect(PART_BYTES).toBe(8 * 1024 * 1024);
    const size = 1000; // 本物の 8MB で比べると遅いので、同じ関数を小さい単位で確かめる
    const b = new Uint8Array(size * 2 + 123).map((_, i) => i & 255);
    const parts = splitParts(b, size);
    expect(parts.map((p) => p.length)).toEqual([size, size, 123]);
    const joined = new Uint8Array(b.length);
    let o = 0; for (const p of parts) { joined.set(p, o); o += p.length; }
    expect(joined).toEqual(b);
    expect(splitParts(new Uint8Array(0))).toEqual([]);
  });
  it('200MB の上限：モノラル約34分、ステレオ約17分（I-07）', () => {
    expect(wavBytesFor(48000 * 60 * 34, 1)).toBeLessThan(MAX_WAV_BYTES);
    expect(wavBytesFor(48000 * 60 * 35, 1)).toBeGreaterThan(MAX_WAV_BYTES);
    expect(wavBytesFor(48000 * 60 * 17, 2)).toBeLessThan(MAX_WAV_BYTES);
    expect(wavBytesFor(48000 * 60 * 18, 2)).toBeGreaterThan(MAX_WAV_BYTES);
  });
  it('圧縮形式の見分け', () => {
    expect(looksCompressed('a.mp3', 'audio/mpeg')).toBe(true);
    expect(looksCompressed('a.WAV', '')).toBe(false);
    expect(looksCompressed('a', 'audio/mp4')).toBe(true);
  });
});
