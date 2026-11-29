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

export type Measure = { ok: true; latencySec: number; spreadSec: number; found: number } | { ok: false; reason: 'quiet' | 'unstable' };

/**
 * 測定ボタン（R-03）：スピーカーから鳴らしたクリックをマイクで録り、鳴らした時刻との差を測る。
 * samples：録れた音（モノラル）、firstSampleTime：その最初のサンプルのオーディオ時計の秒、clickTimes：クリックを鳴らした時刻。
 * それぞれのクリックについて、鳴らした時刻から maxSec の間で、最初に音が大きくなった所を探し、差の中央値を返す。
 */
export function measureLatency(samples: Float32Array, sampleRate: number, firstSampleTime: number, clickTimes: number[], maxSec = 0.4): Measure {
  // 雑音の大きさ：最初のクリックより前の部分
  const pre = Math.max(0, Math.min(samples.length, Math.floor((clickTimes[0]! - firstSampleTime) * sampleRate)));
  let noise = 0;
  for (let i = 0; i < pre; i++) noise = Math.max(noise, Math.abs(samples[i]!));
  const delays: number[] = [];
  for (const t of clickTimes) {
    const a = Math.max(0, Math.floor((t - firstSampleTime) * sampleRate));
    const b = Math.min(samples.length, a + Math.floor(maxSec * sampleRate));
    let peak = 0;
    for (let i = a; i < b; i++) peak = Math.max(peak, Math.abs(samples[i]!));
    if (peak < Math.max(0.01, noise * 4)) continue; // 聞こえていない
    const thr = Math.max(noise * 3, peak * 0.3);
    for (let i = a; i < b; i++) {
      if (Math.abs(samples[i]!) > thr) { delays.push((i - a) / sampleRate + (a / sampleRate - (t - firstSampleTime))); break; }
    }
  }
  if (delays.length < Math.ceil(clickTimes.length / 2)) return { ok: false, reason: 'quiet' };
  const sorted = [...delays].sort((x, y) => x - y);
  const median = sorted[Math.floor(sorted.length / 2)]!;
  const spread = sorted[sorted.length - 1]! - sorted[0]!;
  if (spread > 0.01) return { ok: false, reason: 'unstable' }; // 10ms 以上ばらつく時は信用しない
  return { ok: true, latencySec: median, spreadSec: spread, found: delays.length };
}
