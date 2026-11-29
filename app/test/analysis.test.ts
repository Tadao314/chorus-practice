import { describe, expect, it } from 'vitest';
import { buildPeaks, detectOnset, peakRange, pickLevel, toMono } from '../src/audio/analysis';

const SR = 48000;
/** 頭 silenceSec の無音（＋小さな雑音）のあと、減衰する音 */
function voice(silenceSec: number, totalSec = 2, noiseDb = -70, f = 440) {
  const x = new Float32Array(Math.round(totalSec * SR));
  const noise = Math.pow(10, noiseDb / 20);
  let seed = 12345;
  for (let i = 0; i < x.length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    x[i] = noise * (seed / 4294967296 - 0.5) * 2;
  }
  const s0 = Math.round(silenceSec * SR);
  for (let i = s0; i < x.length; i++) {
    const t = (i - s0) / SR;
    x[i]! += 0.5 * Math.sin(2 * Math.PI * f * t) * Math.min(1, t / 0.01) * Math.exp(-t / 1.5);
  }
  return x;
}

describe('detectOnset（I-05）', () => {
  it('頭0.300秒の無音のあと歌い出す録音 → 0.300秒前後（T-08 の前提、1ms 以内）', () => {
    const s = detectOnset([voice(0.3)], SR)!;
    expect(Math.abs(s - 0.3)).toBeLessThan(0.001);
  });
  it('頭から鳴っている → ほぼ0', () => {
    expect(detectOnset([voice(0)], SR)!).toBeLessThan(0.001);
  });
  it('雑音が −50dB あっても歌い出しを拾う', () => {
    const s = detectOnset([voice(1.0, 3, -50)], SR)!;
    expect(Math.abs(s - 1.0)).toBeLessThan(0.002);
  });
  it('無音・空は null', () => {
    expect(detectOnset([new Float32Array(SR)], SR)).toBeNull();
    expect(detectOnset([new Float32Array(0)], SR)).toBeNull();
  });
  it('ステレオは平均してから探す', () => {
    const l = voice(0.5), r = voice(0.5);
    expect(Math.abs(detectOnset([l, r], SR)! - 0.5)).toBeLessThan(0.001);
  });
});

describe('波形の縮小データ（I-06）', () => {
  it('256 サンプルごとの最小・最大と、4倍ずつ粗い段', () => {
    const x = new Float32Array(256 * 32);
    x[300] = 0.9; x[5000] = -0.7;
    const p = buildPeaks([x], SR);
    expect(p.levels.map((l) => l.samplesPerPeak)).toEqual([256, 1024, 4096, 16384]);
    expect(p.levels[0]!.max[1]).toBeCloseTo(0.9);
    expect(p.levels[1]!.min[4]).toBeCloseTo(-0.7);
    expect(p.levels[3]!.max[0]).toBeCloseTo(0.9);
  });
  it('pickLevel と peakRange', () => {
    const x = new Float32Array(SR); x[24000] = 0.5;
    const p = buildPeaks([x], SR);
    expect(pickLevel(p, 100).samplesPerPeak).toBe(256);
    expect(pickLevel(p, 5000).samplesPerPeak).toBe(4096);
    const lv = pickLevel(p, 300);
    expect(peakRange(p, lv, 0.49, 0.51)![1]).toBeCloseTo(0.5);
    expect(peakRange(p, lv, 0.1, 0.2)![1]).toBe(0);
    expect(peakRange(p, lv, 2, 3)).toBeNull();
  });
  it('toMono', () => {
    expect(Array.from(toMono([new Float32Array([1, 0]), new Float32Array([0, 1])]))).toEqual([0.5, 0.5]);
  });
});
