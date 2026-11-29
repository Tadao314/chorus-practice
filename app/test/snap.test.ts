import { describe, expect, it } from 'vitest';
import { buildTargets, clipAnchors, findSnap, onsetToNearestBeat, priority, type Anchor, type Target } from '../src/snap/snap';
import { barBeatMsToSec, secToBarBeatMs } from '../src/audio/musicTime';

const ALL = { beat: true, onset: true, edge: true };

describe('findSnap（S-03・S-10）', () => {
  const beat = (sec: number): Target => ({ kind: 'beat', sec, label: `${sec}` });
  it('しきい値の外なら null、ちょうどしきい値なら吸い付く', () => {
    const a: Anchor[] = [{ kind: 'start', sec: 1.0 }];
    expect(findSnap(a, [beat(1.09)], 100, 8)).toBeNull(); // 9px
    expect(findSnap(a, [beat(1.08)], 100, 8)!.deltaSec).toBeCloseTo(0.08); // 8px ちょうど
  });
  it('いちばん近い組に合わせる', () => {
    const a: Anchor[] = [{ kind: 'start', sec: 1.0 }, { kind: 'end', sec: 3.0 }];
    const r = findSnap(a, [beat(1.05), beat(2.98)], 100, 8)!;
    expect(r.anchor.kind).toBe('end');
    expect(r.deltaSec).toBeCloseTo(-0.02);
  });
  it('1px 以内の同着は ①立ち上がり→拍 が勝つ', () => {
    const a: Anchor[] = [{ kind: 'start', sec: 1.0 }, { kind: 'onset', sec: 2.0 }];
    const t: Target[] = [{ kind: 'clipEnd', sec: 1.03, label: '終わり' }, beat(2.035)];
    const r = findSnap(a, t, 100, 8)!; // 端→端 3px、立ち上がり→拍 3.5px
    expect([r.anchor.kind, r.target.kind]).toEqual(['onset', 'beat']);
  });
  it('1px より離れていれば、優先順より近さ', () => {
    const a: Anchor[] = [{ kind: 'start', sec: 1.0 }, { kind: 'onset', sec: 2.0 }];
    const t: Target[] = [{ kind: 'clipEnd', sec: 1.01, label: '終わり' }, beat(2.05)];
    expect(findSnap(a, t, 100, 8)!.anchor.kind).toBe('start');
  });
  it('優先順の表：①＜②＜③＜④', () => {
    expect(priority('onset', 'bar')).toBe(1);
    expect(priority('end', 'clipStart')).toBe(2);
    expect(priority('start', 'zero')).toBe(2);
    expect(priority('onset', 'clipOnset')).toBe(3);
    expect(priority('start', 'beat')).toBe(4);
    expect(priority('start', 'clipOnset')).toBe(5);
  });
  it('ラベル（S-04）', () => {
    const r = findSnap([{ kind: 'onset', sec: 2.01 }], [{ kind: 'bar', sec: 2, label: '2小節1拍' }], 100, 8)!;
    expect(r.label).toBe('立ち上がり → 2小節1拍');
  });
});

describe('buildTargets と clipAnchors', () => {
  it('T-08：120・4/4、頭0.300秒の無音の録音を 2.000 秒の近くに落とすと startSec=1.700', () => {
    const dropStart = 1.68; // 立ち上がりは 1.98 秒（2小節1拍の 2px 手前）
    const anchors = clipAnchors(dropStart, 5, 0.3, ALL);
    const targets = buildTargets({ bpm: 120, beatsPerBar: 4, pxPerSec: 100, toggles: ALL, others: [], near: anchors.map((a) => a.sec) });
    const r = findSnap(anchors, targets, 100, 8)!;
    expect(r.label).toBe('立ち上がり → 2小節1拍');
    expect(Math.abs(dropStart + r.deltaSec - 1.7)).toBeLessThan(1e-9);
  });
  it('T-09：クリップの頭が、別のクリップの終わりに吸い付く', () => {
    const others = [{ startSec: 0, endSec: 4.123, onsetSec: null, name: 'A' }];
    const anchors = clipAnchors(4.15, 3, null, ALL);
    const targets = buildTargets({ bpm: 120, beatsPerBar: 4, pxPerSec: 100, toggles: ALL, others, near: anchors.map((a) => a.sec) });
    const r = findSnap(anchors, targets, 100, 8)!;
    expect(r.label).toBe('頭 → 「A」の終わり');
    expect(4.15 + r.deltaSec).toBeCloseTo(4.123, 9);
  });
  it('拍の線が 12px 未満なら小節線だけ（S-01）', () => {
    const t = buildTargets({ bpm: 120, beatsPerBar: 4, pxPerSec: 20, toggles: { beat: true, onset: false, edge: false }, others: [], near: [3.1] });
    expect(t.map((x) => [x.sec, x.label])).toEqual([[2, '2小節1拍'], [4, '3小節1拍']]);
  });
  it('種類ごとの OFF（S-06）', () => {
    const others = [{ startSec: 1, endSec: 2, onsetSec: 0.1, name: 'A' }];
    const t = buildTargets({ bpm: 120, beatsPerBar: 4, pxPerSec: 100, toggles: { beat: false, onset: true, edge: false }, others, near: [1] });
    expect(t.map((x) => x.kind)).toEqual(['clipOnset']);
    expect(clipAnchors(0, 1, 0.2, { beat: true, onset: false, edge: true }).map((a) => a.kind)).toEqual(['start', 'end']);
  });
  it('S-07「立ち上がりを近くの拍へ」', () => {
    expect(onsetToNearestBeat(1.68, 0.3, 120)).toBeCloseTo(1.7, 9);
    expect(onsetToNearestBeat(-0.25, 0.3, 120)).toBeCloseTo(-0.3, 9); // 0.05 → 0秒の拍
    expect(onsetToNearestBeat(1, null, 120)).toBeNull();
  });
});

describe('小節・拍・ミリ秒（U-13）', () => {
  it('往復', () => {
    expect(secToBarBeatMs(2.75, 120, 4)).toEqual({ bar: 2, beat: 2, ms: 250 });
    expect(barBeatMsToSec({ bar: 2, beat: 2, ms: 250 }, 120, 4)).toBeCloseTo(2.75, 9);
    expect(secToBarBeatMs(-0.3, 120, 4)).toEqual({ bar: 1, beat: 1, ms: -300 });
    expect(barBeatMsToSec({ bar: 1, beat: 1, ms: -300 }, 120, 4)).toBeCloseTo(-0.3, 9);
  });
});
