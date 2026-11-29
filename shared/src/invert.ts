// 「元に戻す」のための逆操作（P1-15・U-16）。
// 操作を適用する「前」の状態 before から、その操作を打ち消す操作の列を作る。
// 自分の操作だけを戻すので、他の人がその後に変えた所は、逆操作でも後勝ちで上書きされる（B-11 と同じ扱い）。

import type { Clip, NewClip, Op, Project } from './types';
import { sortTracks } from './applyOps';

const asNewClip = (c: Clip): NewClip => ({
  id: c.id, trackId: c.trackId, assetId: c.assetId, startSec: c.startSec, locked: c.locked, name: c.name,
});

/** 戻せない（対象がもう無い）時は null */
export function invertOp(before: Project, op: Op): Op[] | null {
  const clip = (id: string) => before.clips.find((c) => c.id === id);
  const track = (id: string) => before.tracks.find((t) => t.id === id);
  switch (op.type) {
    case 'addTrack': return [{ type: 'deleteTrack', trackId: op.track.id }];
    case 'renameTrack': { const t = track(op.trackId); return t ? [{ type: 'renameTrack', trackId: t.id, name: t.name }] : null; }
    case 'reorderTracks': return [{ type: 'reorderTracks', trackIds: sortTracks(before.tracks).map((t) => t.id) }];
    case 'deleteTrack': {
      const t = track(op.trackId);
      if (!t) return null;
      // トラックを戻してから、中にあったクリップを（ロックの状態も含めて）戻す
      const clips = before.clips.filter((c) => c.trackId === t.id);
      return [{ type: 'addTrack', track: { ...t } }, ...clips.map((c): Op => ({ type: 'addClip', clip: asNewClip(c) }))];
    }
    case 'addClip': return [{ type: 'deleteClip', clipId: op.clip.id }];
    case 'moveClip': {
      const c = clip(op.clipId);
      return c ? [{ type: 'moveClip', clipId: c.id, startSec: c.startSec, trackId: c.trackId }] : null;
    }
    case 'setClipLock': { const c = clip(op.clipId); return c ? [{ type: 'setClipLock', clipId: c.id, locked: c.locked }] : null; }
    case 'renameClip': { const c = clip(op.clipId); return c ? [{ type: 'renameClip', clipId: c.id, name: c.name }] : null; }
    case 'deleteClip': { const c = clip(op.clipId); return c ? [{ type: 'addClip', clip: asNewClip(c) }] : null; }
    case 'setTempo': return [{ type: 'setTempo', bpm: before.bpm }];
    case 'setTimeSig': return [{ type: 'setTimeSig', timeSig: { ...before.timeSig } }];
    case 'renameProject': return [{ type: 'renameProject', title: before.title }];
    case 'setOnset': {
      const a = before.assets.find((x) => x.id === op.assetId);
      return a ? [{ type: 'setOnset', assetId: a.id, onsetSec: a.onsetSec }] : null;
    }
  }
}

/** 複数の操作をまとめて戻す逆操作（後ろの操作から順に打ち消す） */
export function invertOps(before: Project, ops: Op[], apply: (p: Project, op: Op) => Project): Op[] | null {
  const inverses: Op[][] = [];
  let state = before;
  for (const op of ops) {
    const inv = invertOp(state, op);
    if (!inv) return null;
    inverses.push(inv);
    state = apply(state, op);
  }
  return inverses.reverse().flat();
}
