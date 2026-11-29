// 15章 録音の「遅れの補正」の計算（R-03）。画面と Web Audio から切り離した純関数。
//
// 歌う人は、タイムラインの位置 x を、オーディオの時計で t0 + (x − p0) + 出力の遅れ のときに聞く。
// その時に歌った声は、入力の遅れのあとでマイクから届き、オーディオの時計 T の印がついて録れる。
// なので、録れたサンプル（印 T）が表すタイムラインの位置は  x = p0 + (T − t0) − 補正値（＝出力の遅れ＋入力の遅れ）。

/** 録音の最初のサンプルを置くタイムライン上の秒（＝取り込んだクリップの startSec） */
export function takeStartSec(args: { p0: number; t0: number; firstSampleTime: number; compensationSec: number }): number {
  return args.p0 + (args.firstSampleTime - args.t0) - args.compensationSec;
}

/** 補正値の初めの値：outputLatency＋baseLatency＋（取れれば）マイクの latency（R-03） */
export function initialCompensationSec(ctx: { outputLatency?: number; baseLatency?: number }, inputLatency?: number): number {
  const f = (x: number | undefined) => (typeof x === 'number' && Number.isFinite(x) && x > 0 && x < 1 ? x : 0);
  return f(ctx.outputLatency) + f(ctx.baseLatency) + f(inputLatency);
}

export type MeasureInfo = { noise: number; peaks: number[] };
export type Measure =
  | { ok: true; latencySec: number; spreadSec: number; found: number; info: MeasureInfo }
  | { ok: false; reason: 'quiet' | 'unstable'; info: MeasureInfo };

/** クリックの間隔（秒）。探す範囲がとなりのクリックにかからないよう、遅れの上限より長くする */
export const CLICK_GAP_SEC = 1.0;

/**
 * 測定ボタン（R-03）：スピーカーから鳴らしたクリックをマイクで録り、鳴らした時刻との差を測る。
 * samples：録れた音（モノラル）、firstSampleTime：その最初のサンプルのオーディオ時計の秒、clickTimes：クリックを鳴らした時刻。
 * それぞれのクリックについて、鳴らした時刻から maxSec の間で、最初に音が大きくなった所を探し、差の中央値を返す。
 * 小さいスピーカー・遠いマイクでも拾えるよう、絶対の下限は低め（−54dBFS）にし、雑音との比で見る。
 */
export function measureLatency(samples: Float32Array, sampleRate: number, firstSampleTime: number, clickTimes: number[], maxSec = 0.9): Measure {
  // 雑音の大きさ：最初のクリックより前の部分の、上から1%の値（一瞬のポップ音に引っぱられないように）
  const pre = Math.max(0, Math.min(samples.length, Math.floor((clickTimes[0]! - firstSampleTime) * sampleRate)));
  const abs = Array.from(samples.subarray(0, pre), (v) => Math.abs(v)).sort((x, y) => x - y);
  const noise = abs.length ? abs[Math.min(abs.length - 1, Math.floor(abs.length * 0.99))]! : 0;
  const delays: number[] = [];
  const peaks: number[] = [];
  for (const t of clickTimes) {
    const a = Math.max(0, Math.floor((t - firstSampleTime) * sampleRate));
    const b = Math.min(samples.length, a + Math.floor(maxSec * sampleRate));
    let peak = 0;
    for (let i = a; i < b; i++) peak = Math.max(peak, Math.abs(samples[i]!));
    peaks.push(peak);
    if (peak < Math.max(0.002, noise * 3)) continue; // 聞こえていない
    const thr = Math.max(noise * 2, peak * 0.3);
    for (let i = a; i < b; i++) {
      if (Math.abs(samples[i]!) > thr) { delays.push((i - a) / sampleRate + (a / sampleRate - (t - firstSampleTime))); break; }
    }
  }
  const info = { noise, peaks };
  if (delays.length < Math.ceil(clickTimes.length / 2)) return { ok: false, reason: 'quiet', info };
  const sorted = [...delays].sort((x, y) => x - y);
  // いちばん外れた値を1つずつ落としてから、ばらつきを見る（5回のうち1回の聞き違いは許す）
  const core = sorted.length >= 4 ? sorted.slice(1, -1) : sorted;
  const median = sorted[Math.floor(sorted.length / 2)]!;
  const spread = core[core.length - 1]! - core[0]!;
  if (spread > 0.01) return { ok: false, reason: 'unstable', info }; // 10ms 以上ばらつく時は信用しない
  return { ok: true, latencySec: median, spreadSec: spread, found: delays.length, info };
}

/** 測定がうまく行かなかった時に出す、音の大きさ（dBFS） */
export const dbfs = (x: number) => (x > 0 ? Math.round(20 * Math.log10(x)) : -Infinity);
