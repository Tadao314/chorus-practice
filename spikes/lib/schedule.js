// E-04 再生予約の計算（本実装の /app/src/audio に移す予定の純関数）。
// p: 再生を始めるタイムライン上の秒, t0: その瞬間に対応するオーディオ時計の秒。
// 戻り値 null は「予約しない（もう終わっている）」。

/** @param {{startSec:number, durSec:number}} clip */
export function planClip(clip, p, t0) {
  if (clip.startSec + clip.durSec <= p) return null;
  return {
    when: t0 + Math.max(0, clip.startSec - p),
    offset: Math.max(0, p - clip.startSec),
  };
}

/** E-07 クリックの拍時刻。from〜to（タイムライン秒）に入る拍を返す。 */
export function beatsBetween(bpm, num, from, to) {
  const spb = 60 / bpm;
  const out = [];
  for (let k = Math.max(0, Math.ceil(from / spb - 1e-9)); k * spb < to; k++) {
    out.push({ k, sec: k * spb, accent: k % num === 0 });
  }
  return out;
}
