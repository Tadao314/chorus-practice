import { describe, expect, it } from 'vitest';
import { initialCompensationSec, measureLatency, takeStartSec } from '../src/audio/latency';

describe('録音の位置（R-03）', () => {
  it('補正値ぶん前にずらす', () => {
    // 2.0 秒の位置から再生、t0=10。最初のサンプルの印は 9.95（再生より少し前から録れている）、補正 0.08 秒
    expect(takeStartSec({ p0: 2, t0: 10, firstSampleTime: 9.95, compensationSec: 0.08 })).toBeCloseTo(1.87, 9);
  });
  it('拍に合わせて歌えば、補正後に拍の位置に来る（往復の確かめ）', () => {
    const p0 = 0, t0 = 5, comp = 0.12, sr = 48000;
    const firstSampleTime = 5.02;
    // タイムライン 1.0 秒（拍）を聞くのは 5 + 1.0 + 出力遅れ、その声が録れる印は さらに入力遅れのあと＝ t0 + 1.0 + comp
    const heardAndCaptured = t0 + 1.0 + comp;
    const indexInTake = (heardAndCaptured - firstSampleTime) * sr;
    const start = takeStartSec({ p0, t0, firstSampleTime, compensationSec: comp });
    expect(start + indexInTake / sr).toBeCloseTo(1.0, 9);
  });
  it('初めの補正値は outputLatency＋baseLatency＋入力の latency（変な値は 0 とみなす）', () => {
    expect(initialCompensationSec({ outputLatency: 0.012, baseLatency: 0.003 }, 0.01)).toBeCloseTo(0.025, 9);
    expect(initialCompensationSec({ outputLatency: NaN }, undefined)).toBe(0);
    expect(initialCompensationSec({ outputLatency: 5 }, -1)).toBe(0);
  });
});

describe('遅れの測定（R-03）', () => {
  const SR = 48000;
  /** clickTimes に鳴らしたクリックが、latency 後に録れた音を作る */
  function take(latency: number, clickTimes: number[], firstSampleTime: number, opts: { noise?: number; jitter?: number[]; gain?: number } = {}) {
    const len = Math.round(6 * SR);
    const x = new Float32Array(len);
    let seed = 7;
    for (let i = 0; i < len; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; x[i] = (opts.noise ?? 0.002) * (seed / 4294967296 - 0.5); }
    clickTimes.forEach((t, k) => {
      const s0 = Math.round((t + latency + (opts.jitter?.[k] ?? 0) - firstSampleTime) * SR);
      for (let i = 0; i < 0.03 * SR; i++) if (s0 + i < len) x[s0 + i]! += (opts.gain ?? 0.5) * Math.sin((2 * Math.PI * 1000 * i) / SR + Math.PI / 2) * Math.exp(-i / (0.005 * SR));
    });
    return x;
  }
  const clicks = [10.6, 11.6, 12.6, 13.6, 14.6];
  it('遅れ 87ms を 1ms 以内で測れる', () => {
    const r = measureLatency(take(0.087, clicks, 10.2), SR, 10.2, clicks);
    expect(r.ok).toBe(true);
    if (r.ok) expect(Math.abs(r.latencySec - 0.087)).toBeLessThan(0.001);
  });
  it('聞こえていなければ quiet', () => {
    expect(measureLatency(take(0.05, clicks, 10.2, { gain: 0 }), SR, 10.2, clicks)).toMatchObject({ ok: false, reason: 'quiet' });
  });
  it('ばらつきが大きければ unstable', () => {
    expect(measureLatency(take(0.05, clicks, 10.2, { jitter: [0, 0.03, 0, 0.06, 0] }), SR, 10.2, clicks)).toMatchObject({ ok: false, reason: 'unstable' });
  });
});

describe('遅れの測定：小さいスピーカー・外れ値', () => {
  const SR = 48000;
  const clicks = [10.6, 11.6, 12.6, 13.6, 14.6];
  function take2(latency: number, gain: number, noise: number, extra?: { k: number; shift: number }) {
    const x = new Float32Array(6 * SR);
    let seed = 3;
    for (let i = 0; i < x.length; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; x[i] = noise * (seed / 4294967296 - 0.5); }
    clicks.forEach((t, k) => {
      const s0 = Math.round((t + latency + (extra?.k === k ? extra.shift : 0) - 10.2) * SR);
      for (let i = 0; i < 0.03 * SR; i++) x[s0 + i]! += gain * Math.sin((2 * Math.PI * 2000 * i) / SR + Math.PI / 2) * Math.exp(-i / (0.008 * SR));
    });
    return x;
  }
  it('−50dB くらいの小さな「ピッ」でも、雑音より大きければ拾う', () => {
    const r = measureLatency(take2(0.12, 0.004, 0.0005), SR, 10.2, clicks);
    expect(r.ok).toBe(true);
    if (r.ok) expect(Math.abs(r.latencySec - 0.12)).toBeLessThan(0.001);
  });
  it('遅れが 0.6 秒を超えても測れる（Bluetooth など）', () => {
    const r = measureLatency(take2(0.7, 0.3, 0.001), SR, 10.2, clicks);
    expect(r.ok).toBe(true);
    if (r.ok) expect(Math.abs(r.latencySec - 0.7)).toBeLessThan(0.001);
  });
  it('5回のうち1回だけ外れても、残りで測る', () => {
    const r = measureLatency(take2(0.1, 0.3, 0.001, { k: 2, shift: 0.05 }), SR, 10.2, clicks);
    expect(r.ok).toBe(true);
    if (r.ok) expect(Math.abs(r.latencySec - 0.1)).toBeLessThan(0.001);
  });
});
