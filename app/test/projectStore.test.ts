import { describe, expect, it } from 'vitest';
import { emptyProject, type Asset } from '@chorus/shared';
import { makeId, ProjectStore } from '../src/model/projectStore';

const asset: Asset = {
  id: 'a1', originalName: 'a.wav', sampleRate: 48000, channels: 1, frames: 48000 * 5, onsetSec: 0.3,
  sourceWasCompressed: false, sha256: '', parts: [], state: 'ready', createdAt: '', createdBy: '',
};

function store() {
  const s = new ProjectStore(emptyProject({ id: 'p', title: '曲', bpm: 120, now: '', memberName: '船長' }), '自分');
  s.addAsset(asset, { buffer: {} as AudioBuffer, peaks: { sampleRate: 48000, frames: 0, levels: [] } });
  s.edit([
    { type: 'addTrack', track: { id: 't1', name: 'ソプラノ', order: 0 } },
    { type: 'addClip', clip: { id: 'c1', trackId: 't1', assetId: 'a1', startSec: 0, locked: false, name: 'x' } },
  ]);
  return s;
}

describe('ProjectStore（U-16）', () => {
  it('元に戻す・やり直し', () => {
    const s = store();
    s.edit([{ type: 'moveClip', clipId: 'c1', startSec: 1.7 }]);
    s.edit([{ type: 'renameTrack', trackId: 't1', name: 'ソプラノ1' }]);
    s.undo();
    expect(s.getSnapshot().project.tracks[0]!.name).toBe('ソプラノ');
    s.undo();
    expect(s.getSnapshot().project.clips[0]!.startSec).toBe(0);
    s.redo();
    expect(s.getSnapshot().project.clips[0]!.startSec).toBe(1.7);
    expect(s.getSnapshot().canRedo).toBe(true);
  });
  it('新しく編集すると、やり直しは消える', () => {
    const s = store();
    s.edit([{ type: 'moveClip', clipId: 'c1', startSec: 1 }]);
    s.undo();
    s.edit([{ type: 'setTempo', bpm: 90 }]);
    expect(s.getSnapshot().canRedo).toBe(false);
  });
  it('失敗した編集（ロック中の移動）は履歴に積まない', () => {
    const fails: string[] = [];
    const s = new ProjectStore(store().getSnapshot().project, '自分', (f) => fails.push(f[0]!.reason));
    s.edit([{ type: 'setClipLock', clipId: 'c1', locked: true }]);
    s.edit([{ type: 'moveClip', clipId: 'c1', startSec: 3 }]);
    expect(fails).toEqual(['locked']);
    s.undo(); // ロックを戻す
    expect(s.getSnapshot().project.clips[0]!.locked).toBe(false);
    expect(s.getSnapshot().canUndo).toBe(false);
  });
  it('makeId は12文字以上の英数字', () => {
    expect(makeId('c_')).toMatch(/^c_[a-z0-9]{14}$/);
  });
});
