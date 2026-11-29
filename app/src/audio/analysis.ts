// 取り込んだ音の解析（8章 I-05・I-06）。画面と Web Audio から切り離した純関数。

/** 複数チャンネルを平均してモノラルにする（1チャンネルならそのまま） */
export function toMono(channels: Float32Array[]): Float32Array {
  const first = channels[0];
  if (!first) return new Float32Array(0);
  if (channels.length === 1) return first;
  const out = new Float32Array(first.length);
  for (const ch of channels) for (let i = 0; i < out.length; i++) out[i]! += (ch[i] ?? 0) / channels.length;
  return out;
}

const db = (x: number) => Math.pow(10, x / 20);

/**
 * I-05 立ち上がりの検出（設計案の値）。
 * 1. モノラルにまとめ、5ms ごとの RMS を出す
 * 2. いちばん大きい区間の RMS から見て −30dB を最初に超えた区間を探す
 * 3. その区間の中で、振幅が最大振幅の −40dB を初めて超えたサンプルを立ち上がりとする
 * 4. 見つからなければ null（ほぼ無音のときも null）
 */
export function detectOnset(
  channels: Float32Array[], sampleRate: number,
  opt: { windowSec?: number; rmsDb?: number; ampDb?: number; silenceDb?: number } = {},
): number | null {
  const { windowSec = 0.005, rmsDb = -30, ampDb = -40, silenceDb = -80 } = opt;
  const x = toMono(channels);
  const n = x.length;
  if (n === 0) return null;
  const win = Math.max(1, Math.round(sampleRate * windowSec));
  const nw = Math.ceil(n / win);
  const rms = new Float64Array(nw);
  let maxRms = 0, maxAmp = 0;
  for (let w = 0; w < nw; w++) {
    let sum = 0; const a = w * win, b = Math.min(n, a + win);
    for (let i = a; i < b; i++) { const v = x[i]!; sum += v * v; const av = Math.abs(v); if (av > maxAmp) maxAmp = av; }
    rms[w] = Math.sqrt(sum / (b - a));
    if (rms[w]! > maxRms) maxRms = rms[w]!;
  }
  if (maxAmp < db(silenceDb)) return null;
  const rmsThr = maxRms * db(rmsDb);
  const ampThr = maxAmp * db(ampDb);
  for (let w = 0; w < nw; w++) {
    if (rms[w]! <= rmsThr) continue;
    const a = w * win, b = Math.min(n, a + win);
    for (let i = a; i < b; i++) if (Math.abs(x[i]!) > ampThr) return i / sampleRate;
    return a / sampleRate;
  }
  return null;
}

/** I-06 波形の縮小データ：samplesPerPeak サンプルごとの最小値・最大値 */
export type PeakLevel = { samplesPerPeak: number; min: Float32Array; max: Float32Array };
export type Peaks = { sampleRate: number; frames: number; levels: PeakLevel[] };

export function buildPeaks(channels: Float32Array[], sampleRate: number, base = 256, factor = 4, levelCount = 4): Peaks {
  const x = toMono(channels);
  const levels: PeakLevel[] = [];
  const n0 = Math.ceil(x.length / base);
  const min0 = new Float32Array(n0), max0 = new Float32Array(n0);
  for (let p = 0; p < n0; p++) {
    let lo = Infinity, hi = -Infinity;
    for (let i = p * base, e = Math.min(x.length, i + base); i < e; i++) { const v = x[i]!; if (v < lo) lo = v; if (v > hi) hi = v; }
    min0[p] = lo; max0[p] = hi;
  }
  levels.push({ samplesPerPeak: base, min: min0, max: max0 });
  for (let l = 1; l < levelCount; l++) {
    const prev = levels[l - 1]!;
    const n = Math.ceil(prev.min.length / factor);
    const min = new Float32Array(n), max = new Float32Array(n);
    for (let p = 0; p < n; p++) {
      let lo = Infinity, hi = -Infinity;
      for (let i = p * factor, e = Math.min(prev.min.length, i + factor); i < e; i++) { lo = Math.min(lo, prev.min[i]!); hi = Math.max(hi, prev.max[i]!); }
      min[p] = lo; max[p] = hi;
    }
    levels.push({ samplesPerPeak: prev.samplesPerPeak * factor, min, max });
  }
  return { sampleRate, frames: x.length, levels };
}

/** 1ピクセルあたりのサンプル数に合う段を選ぶ（それ以下でいちばん粗いもの） */
export function pickLevel(peaks: Peaks, samplesPerPixel: number): PeakLevel {
  let best = peaks.levels[0]!;
  for (const l of peaks.levels) if (l.samplesPerPeak <= samplesPerPixel) best = l;
  return best;
}

/** 音源の [fromSec, toSec) の最小・最大 */
export function peakRange(peaks: Peaks, level: PeakLevel, fromSec: number, toSec: number): [number, number] | null {
  const a = Math.max(0, Math.floor(fromSec * peaks.sampleRate / level.samplesPerPeak));
  const b = Math.min(level.min.length, Math.ceil(toSec * peaks.sampleRate / level.samplesPerPeak));
  if (b <= a) return null;
  let lo = Infinity, hi = -Infinity;
  for (let i = a; i < b; i++) { lo = Math.min(lo, level.min[i]!); hi = Math.max(hi, level.max[i]!); }
  return [lo, hi];
}
