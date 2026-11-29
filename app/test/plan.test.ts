import { describe, expect, it } from 'vitest';
import {
  barBeat, beatsInWindow, estimateBufferBytes, formatBarBeat, formatMinSec, planClip, playheadSec, songEndSec, trackGains,
} from '../src/audio/plan';

describe('planClip（E-04）', () => {
  it('終わっているクリップは予約しない（ちょうど終わりも）', () => {
    expect(planClip({ startSec: 0, durSec: 2 }, 2, 10)).toBeNull();
    expect(planClip({ startSec: -1, durSec: 0.5 }, 0, 10)).toBeNull();
  });
  it('これから始まる／途中から／負の startSec', () => {
    expect(planClip({ startSec: 1, durSec: 2 }, 0.25, 10)).toEqual({ when: 10.75, offset: 0 });
    expect(planClip({ startSec: 1, durSec: 2 }, 1.5, 10)).toEqual({ when: 10, offset: 0.5 });
    expect(planClip({ startSec: -0.3, durSec: 2 }, 0, 10)).toEqual({ when: 10, offset: 0.3 });
  });
  it('T-08：頭に0.300秒の無音がある録音を startSec=1.700 に置くと、立ち上がりは 2.000 秒に鳴る', () => {
    const t0 = 5;
    const pl = planClip({ startSec: 1.7, durSec: 3 }, 0, t0)!;
    expect(pl.when + 0.3 - pl.offset - t0).toBeCloseTo(2.0, 9);
  });
});

describe('trackGains（M-06）', () => {
  it('ソロがなければミュート以外は自分の音量', () => {
    expect(trackGains({ a: { volume: 0.8, mute: false, solo: false }, b: { volume: 1, mute: true, solo: false } })).toEqual({ a: 0.8, b: 0 });
  });
  it('ソロが1つでもあれば「ソロONかつミュートOFF」だけ', () => {
    expect(trackGains({
      a: { volume: 1, mute: false, solo: true },
      b: { volume: 1, mute: false, solo: false },
      c: { volume: 1, mute: true, solo: true },
    })).toEqual({ a: 1, b: 0, c: 0 });
  });
  it('音量は 0〜1.5 に収める', () => {
    expect(trackGains({ a: { volume: 9, mute: false, solo: false }, b: { volume: -1, mute: false, solo: false } })).toEqual({ a: 1.5, b: 0 });
  });
});

describe('beatsInWindow（E-07・T-05）', () => {
  it('120・4/4：0.5秒ごと、小節頭は 0・2・4 秒', () => {
    const b = beatsInWindow(120, 4, 0, 4.0);
    expect(b.map((x) => x.sec)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
    expect(b.filter((x) => x.accent).map((x) => x.sec)).toEqual([0, 2]);
  });
  it('窓の境目：from ちょうどの拍は入り、to ちょうどの拍は入らない（重複して鳴らさない）', () => {
    expect(beatsInWindow(120, 4, 0.5, 1.0).map((x) => x.k)).toEqual([1]);
    expect(beatsInWindow(120, 4, 1.0, 1.5).map((x) => x.k)).toEqual([2]);
  });
  it('途中から始めても k は 0 秒から数える（D-05）', () => {
    expect(beatsInWindow(90, 3, 2.1, 3.4).map((x) => [x.k, x.accent])).toEqual([[4, false], [5, false]]);
  });
});

describe('再生位置と表示', () => {
  it('playheadSec は出力の遅れの分だけ遅らせ、始まる前は p0 のまま（E-08）', () => {
    expect(playheadSec(10, 100, 101, 0.02)).toBeCloseTo(10.98, 9);
    expect(playheadSec(10, 100, 99.9, 0)).toBe(10);
  });
  it('songEndSec（E-10）', () => {
    expect(songEndSec([])).toBeNull();
    expect(songEndSec([{ startSec: -0.3, durSec: 2 }, { startSec: 1, durSec: 0.5 }])).toBe(1.7);
  });
  it('小節:拍 と 分:秒', () => {
    expect(formatBarBeat(0, 120, 4)).toBe('1:1');
    expect(formatBarBeat(2.0, 120, 4)).toBe('2:1');
    expect(formatBarBeat(3.49, 120, 4)).toBe('2:3');
    expect(barBeat(-1, 120, 4)).toEqual({ bar: 1, beat: 1 });
    expect(formatMinSec(61.0049)).toBe('1:01.005');
    expect(formatMinSec(-0.3)).toBe('-0:00.300');
  });
  it('estimateBufferBytes（Z-03）：4分×7モノラル 48kHz は約308MB', () => {
    const a = Array.from({ length: 7 }, () => ({ frames: 240 * 48000, channels: 1, sampleRate: 48000 }));
    expect(estimateBufferBytes(a, 48000) / 1048576).toBeCloseTo(307.6, 0);
  });
});
