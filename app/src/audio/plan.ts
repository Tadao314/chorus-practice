// 再生エンジンの計算部分（画面と Web Audio から切り離した純関数）。単体テストの対象（T-18）。

/** E-04：クリップを再生位置 p から鳴らす時の start(when, offset)。終わっていれば null */
export function planClip(clip: { startSec: number; durSec: number }, p: number, t0: number): { when: number; offset: number } | null {
  if (clip.startSec + clip.durSec <= p) return null;
  return { when: t0 + Math.max(0, clip.startSec - p), offset: Math.max(0, p - clip.startSec) };
}

export type TrackMix = { volume: number; mute: boolean; solo: boolean };

/** M-06：ソロが1つでも ON なら「ソロ ON かつミュート OFF」だけ鳴る。戻り値はトラックの実際の音量 */
export function trackGain(mix: TrackMix, anySolo: boolean): number {
  if (mix.mute) return 0;
  if (anySolo && !mix.solo) return 0;
  return clampVolume(mix.volume);
}
export function trackGains(tracks: Record<string, TrackMix>): Record<string, number> {
  const anySolo = Object.values(tracks).some((t) => t.solo);
  const out: Record<string, number> = {};
  for (const [id, m] of Object.entries(tracks)) out[id] = trackGain(m, anySolo);
  return out;
}
export function clampVolume(v: number, max = 1.5): number {
  return Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : 1;
}

export const secPerBeat = (bpm: number) => 60 / bpm;

/** E-07：タイムライン上の [from, to) に入る拍。k は 0 から、小節頭は k が拍子の分子の倍数 */
export function beatsInWindow(bpm: number, beatsPerBar: number, from: number, to: number): { k: number; sec: number; accent: boolean }[] {
  const spb = secPerBeat(bpm);
  const out = [];
  const k0 = Math.max(0, Math.ceil(from / spb - 1e-9));
  for (let k = k0; k * spb < to - 1e-12; k++) out.push({ k, sec: k * spb, accent: k % beatsPerBar === 0 });
  return out;
}

/**
 * E-08：画面に出す再生位置（タイムライン秒）。
 * p0 から t0（オーディオ時計）に鳴らし始め、いま now。outputLatency の分だけ線を遅らせる。
 */
export function playheadSec(p0: number, t0: number, now: number, outputLatency = 0): number {
  return p0 + Math.max(0, now - t0 - (Number.isFinite(outputLatency) ? outputLatency : 0));
}

/** E-10：最後のクリップの終わり。クリップがなければ null（自動では止めない） */
export function songEndSec(clips: { startSec: number; durSec: number }[]): number | null {
  if (clips.length === 0) return null;
  return Math.max(...clips.map((c) => c.startSec + c.durSec));
}

/** 「小節:拍」（1始まり）。拍の長さは bpm で決まる（拍子の分母の音符＝1拍） */
export function barBeat(sec: number, bpm: number, beatsPerBar: number): { bar: number; beat: number } {
  const k = Math.floor(Math.max(0, sec) / secPerBeat(bpm) + 1e-9);
  return { bar: Math.floor(k / beatsPerBar) + 1, beat: (k % beatsPerBar) + 1 };
}
export function formatBarBeat(sec: number, bpm: number, beatsPerBar: number): string {
  const { bar, beat } = barBeat(sec, bpm, beatsPerBar);
  return `${bar}:${beat}`;
}
/** 「分:秒.ミリ秒」。負は「-」を付ける */
export function formatMinSec(sec: number): string {
  const neg = sec < 0; let ms = Math.round(Math.abs(sec) * 1000);
  const m = Math.floor(ms / 60000); ms -= m * 60000;
  const s = Math.floor(ms / 1000); ms -= s * 1000;
  return `${neg ? '-' : ''}${m}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

/** Z-03：AudioBuffer に載せた時のおおよその大きさ（バイト） */
export function estimateBufferBytes(assets: { frames: number; channels: number; sampleRate: number }[], ctxRate: number): number {
  return assets.reduce((sum, a) => sum + Math.ceil(a.frames * ctxRate / a.sampleRate) * a.channels * 4, 0);
}
export const PHONE_BUFFER_WARN_BYTES = 800 * 1024 * 1024;
