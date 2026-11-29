import { describe, expect, it } from 'vitest';
import { applyOps, emptyProject, invertOp, invertOps, sortTracks, type Asset, type Op, type Project } from '../src';

const A = { memberName: 'ソプラノ 佐藤', now: '2026-11-29T10:00:00.000Z' };
const B = { memberName: 'アルト 山田', now: '2026-11-29T10:00:05.000Z' };

function asset(id: string, sec = 10, state: Asset['state'] = 'ready'): Asset {
  return {
    id, originalName: id + '.wav', sampleRate: 48000, channels: 1, frames: sec * 48000, onsetSec: 0.3,
    sourceWasCompressed: false, sha256: 'x', parts: [], state, createdAt: A.now, createdBy: A.memberName,
  };
}
function base(): Project {
  const p = emptyProject({ id: 'p_test', title: '練習曲', bpm: 120, now: A.now, memberName: '船長' });
  p.assets.push(asset('a1'), asset('a2', 5), asset('up', 5, 'uploading'));
  return applyOps(p, [
    { type: 'addTrack', track: { id: 't1', name: 'ソプラノ', order: 0 } },
    { type: 'addTrack', track: { id: 't2', name: 'アルト', order: 1 } },
    { type: 'addClip', clip: { id: 'c1', trackId: 't1', assetId: 'a1', startSec: 1.7, locked: false, name: 'テイク1' } },
    { type: 'addClip', clip: { id: 'c2', trackId: 't2', assetId: 'a2', startSec: 0, locked: true, name: 'テイク2' } },
  ], A).project;
}
const one = (p: Project, op: Op, ctx = A) => applyOps(p, [op], ctx);

describe('applyOps（B-10〜B-13）', () => {
  it('元のプロジェクトは書き換えない', () => {
    const p = base(); const snap = JSON.stringify(p);
    one(p, { type: 'renameProject', title: '新しい名前' });
    expect(JSON.stringify(p)).toBe(snap);
  });

  it('version は触らず、updatedAt / updatedBy を付ける', () => {
    const r = one(base(), { type: 'setTempo', bpm: 90 }, B);
    expect(r.project.version).toBe(1);
    expect(r.project.bpm).toBe(90);
    expect(r.project.updatedBy).toBe('アルト 山田');
    expect(r.project.updatedAt).toBe(B.now);
  });

  it('1つも適用されなければ updatedBy は変わらない', () => {
    const p = base();
    const r = one(p, { type: 'deleteClip', clipId: 'nope' }, B);
    expect(r.applied).toBe(0);
    expect(r.project.updatedBy).toBe(p.updatedBy);
  });

  it('対象が消えた操作だけ失敗し、残りは適用する（B-11）', () => {
    const r = applyOps(base(), [
      { type: 'moveClip', clipId: 'gone', startSec: 3 },
      { type: 'renameClip', clipId: 'c1', name: 'テイク1改' },
      { type: 'renameTrack', trackId: 'gone', name: 'x' },
    ], B);
    expect(r.applied).toBe(1);
    expect(r.failed.map((f) => [f.index, f.reason])).toEqual([[0, 'not_found'], [2, 'not_found']]);
    expect(r.project.clips.find((c) => c.id === 'c1')!.name).toBe('テイク1改');
  });

  it('moveClip：位置とトラックを変え、変えた人を記録する', () => {
    const r = one(base(), { type: 'moveClip', clipId: 'c1', startSec: -0.25, trackId: 't2' }, B);
    const c = r.project.clips.find((x) => x.id === 'c1')!;
    expect([c.startSec, c.trackId, c.updatedBy]).toEqual([-0.25, 't2', 'アルト 山田']);
  });

  it('moveClip：ロック中は動かない（T-11）', () => {
    const r = one(base(), { type: 'moveClip', clipId: 'c2', startSec: 1 });
    expect(r.failed[0]!.reason).toBe('locked');
    expect(r.project.clips.find((x) => x.id === 'c2')!.startSec).toBe(0);
  });

  it('moveClip：無いトラックへは移せず、位置も変わらない', () => {
    const r = one(base(), { type: 'moveClip', clipId: 'c1', startSec: 5, trackId: 'zz' });
    expect(r.failed[0]!.reason).toBe('not_found');
    expect(r.project.clips.find((x) => x.id === 'c1')!.startSec).toBe(1.7);
  });

  it('値の確認：NaN・範囲外・空の名前', () => {
    const bad: Op[] = [
      { type: 'moveClip', clipId: 'c1', startSec: NaN },
      { type: 'setTempo', bpm: 19 },
      { type: 'setTempo', bpm: 301 },
      { type: 'setTimeSig', timeSig: { num: 0, den: 4 } },
      { type: 'setTimeSig', timeSig: { num: 3, den: 16 as 4 } },
      { type: 'renameTrack', trackId: 't1', name: '   ' },
      { type: 'setOnset', assetId: 'a1', onsetSec: 11 },
      { type: 'setOnset', assetId: 'a1', onsetSec: -0.1 },
    ];
    const r = applyOps(base(), bad, A);
    expect(r.applied).toBe(0);
    expect(r.failed.every((f) => f.reason === 'invalid')).toBe(true);
  });
  it('境界の値は通る（20・300・3/8・onset=長さちょうど・null）', () => {
    const r = applyOps(base(), [
      { type: 'setTempo', bpm: 20 }, { type: 'setTempo', bpm: 300 },
      { type: 'setTimeSig', timeSig: { num: 3, den: 8 } },
      { type: 'setOnset', assetId: 'a1', onsetSec: 10 }, { type: 'setOnset', assetId: 'a2', onsetSec: null },
    ], A);
    expect(r.failed).toEqual([]);
    expect(r.project.timeSig).toEqual({ num: 3, den: 8 });
  });

  it('addClip：重複id・無い音源・アップロード中の音源は失敗', () => {
    const r = applyOps(base(), [
      { type: 'addClip', clip: { id: 'c1', trackId: 't1', assetId: 'a1', startSec: 0, locked: false, name: 'x' } },
      { type: 'addClip', clip: { id: 'c9', trackId: 't1', assetId: 'nope', startSec: 0, locked: false, name: 'x' } },
      { type: 'addClip', clip: { id: 'c8', trackId: 't1', assetId: 'up', startSec: 0, locked: false, name: 'x' } },
    ], A);
    expect(r.failed.map((f) => f.reason)).toEqual(['duplicate_id', 'not_found', 'invalid']);
  });

  it('deleteTrack は中のクリップも消し、音源は残す（B-13）', () => {
    const r = one(base(), { type: 'deleteTrack', trackId: 't1' });
    expect(r.project.tracks.map((t) => t.id)).toEqual(['t2']);
    expect(r.project.clips.map((c) => c.id)).toEqual(['c2']);
    expect(r.project.assets.map((a) => a.id)).toContain('a1');
  });

  it('reorderTracks：指定外のトラックは元の順で後ろへ', () => {
    let p = one(base(), { type: 'addTrack', track: { id: 't3', name: 'テノール', order: 2 } }).project;
    p = one(p, { type: 'reorderTracks', trackIds: ['t2', 'zz', 't2'] }).project;
    expect(sortTracks(p.tracks).map((t) => t.id)).toEqual(['t2', 't1', 't3']);
    expect(sortTracks(p.tracks).map((t) => t.order)).toEqual([0, 1, 2]);
  });

  it('setOnset は parts を変えず onsetSec だけ変える（M-04・S-09）', () => {
    const p = base();
    const r = one(p, { type: 'setOnset', assetId: 'a1', onsetSec: 0.42 });
    const a = r.project.assets.find((x) => x.id === 'a1')!;
    expect(a.onsetSec).toBe(0.42);
    expect(a.parts).toEqual(p.assets.find((x) => x.id === 'a1')!.parts);
  });

  it('同じ操作列を同じ状態に当てると、フロントとサーバーで同じ結果になる（B-12）', () => {
    const ops: Op[] = [{ type: 'moveClip', clipId: 'c1', startSec: 2 }, { type: 'setTempo', bpm: 96 }];
    expect(applyOps(base(), ops, B).project).toEqual(applyOps(base(), ops, B).project);
  });
});

describe('元に戻す（P1-15）', () => {
  const apply = (p: Project, op: Op) => one(p, op).project;
  /** 適用して逆操作を当てると、内容（updatedAt などを除く）が元に戻る */
  function roundTrip(op: Op) {
    const before = base();
    const inv = invertOp(before, op);
    expect(inv).not.toBeNull();
    const after = apply(before, op);
    const back = applyOps(after, inv!, B).project;
    const strip = (p: Project) => ({
      ...p, updatedAt: '', updatedBy: '',
      tracks: sortTracks(p.tracks),
      clips: [...p.clips].sort((a, b) => a.id.localeCompare(b.id)).map((c) => ({ ...c, updatedAt: '', updatedBy: '' })),
    });
    expect(strip(back)).toEqual(strip(before));
  }

  const cases: Op[] = [
    { type: 'addTrack', track: { id: 't9', name: 'バス', order: 5 } },
    { type: 'renameTrack', trackId: 't1', name: 'ソプラノ1' },
    { type: 'reorderTracks', trackIds: ['t2', 't1'] },
    { type: 'deleteTrack', trackId: 't2' },
    { type: 'addClip', clip: { id: 'c9', trackId: 't1', assetId: 'a2', startSec: 3, locked: false, name: 'x' } },
    { type: 'moveClip', clipId: 'c1', startSec: 4, trackId: 't2' },
    { type: 'setClipLock', clipId: 'c1', locked: true },
    { type: 'renameClip', clipId: 'c1', name: '新' },
    { type: 'deleteClip', clipId: 'c2' },
    { type: 'setTempo', bpm: 72 },
    { type: 'setTimeSig', timeSig: { num: 6, den: 8 } },
    { type: 'renameProject', title: '本番用' },
    { type: 'setOnset', assetId: 'a1', onsetSec: 1.25 },
  ];
  for (const op of cases) it(`${op.type} を戻せる`, () => roundTrip(op));

  it('対象がもう無ければ null', () => {
    expect(invertOp(base(), { type: 'moveClip', clipId: 'gone', startSec: 1 })).toBeNull();
  });

  it('複数の操作をまとめて戻す（後ろから打ち消す）', () => {
    const before = base();
    const ops: Op[] = [
      { type: 'moveClip', clipId: 'c1', startSec: 3 },
      { type: 'moveClip', clipId: 'c1', startSec: 5, trackId: 't2' },
      { type: 'renameClip', clipId: 'c1', name: '後' },
    ];
    const inv = invertOps(before, ops, apply)!;
    const after = applyOps(before, ops, A).project;
    const c = applyOps(after, inv, A).project.clips.find((x) => x.id === 'c1')!;
    expect([c.startSec, c.trackId, c.name]).toEqual([1.7, 't1', 'テイク1']);
  });

  it('T-12：移動を戻すと、他の端末にも戻った位置が届く（逆操作も普通の操作として送るため）', () => {
    const before = base();
    const op: Op = { type: 'moveClip', clipId: 'c1', startSec: 9 };
    const inv = invertOp(before, op)!;
    // サーバー側：移動を適用したあと、逆操作を適用
    const server1 = applyOps(before, [op], A).project;
    const server2 = applyOps(server1, inv, A).project;
    expect(server2.clips.find((x) => x.id === 'c1')!.startSec).toBe(1.7);
  });
});
