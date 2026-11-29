// 秒と「小節・拍・ミリ秒」の換算（U-13）。拍の長さは bpm で決まる（拍子の分母の音符＝1拍）。

export type BarBeatMs = { bar: number; beat: number; ms: number };

/** 0 秒より前は「1小節1拍 から −ms」で表す */
export function secToBarBeatMs(sec: number, bpm: number, beatsPerBar: number): BarBeatMs {
  const spb = 60 / bpm;
  if (sec < 0) return { bar: 1, beat: 1, ms: round3(sec * 1000) };
  const k = Math.floor(sec / spb + 1e-9);
  return { bar: Math.floor(k / beatsPerBar) + 1, beat: (k % beatsPerBar) + 1, ms: round3((sec - k * spb) * 1000) };
}

export function barBeatMsToSec(v: BarBeatMs, bpm: number, beatsPerBar: number): number {
  const spb = 60 / bpm;
  return ((v.bar - 1) * beatsPerBar + (v.beat - 1)) * spb + v.ms / 1000;
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;
