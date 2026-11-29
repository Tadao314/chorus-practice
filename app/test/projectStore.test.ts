import { describe, expect, it } from 'vitest';
import { emptyProject, type Asset } from '@chorus/shared';
import { makeId, ProjectStore } from '../src/model/projectStore';

const asset: Asset = {
  id: 'a1', originalName: 'a.wav', sampleRate: 48000, channels: 1, frames: 48000 * 5, onsetSec: 0.3,
  sourceWasCompressed: false, sha256: '', parts: [], state: 'ready', createdAt: '', createdBy: '',
};

function store() {
  const s = new ProjectStore(emptyProject({ id: 'p', title: '曲', bpm: 120, now: '', memberName: '船長' }), '自分');
  s.addLocalAsset(asset, { buffer: {} as AudioBuffer, peaks: { sampleRate: 48000, frames: 0, levels: [] } });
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

describe('サーバーとの同期（B-11〜B-15・N-07）', () => {
  /** 操作を受け取るたびに版を+1する、にせのサーバー */
  function fakeServer(start: import('@chorus/shared').Project) {
    let server = start;
    const calls: number[] = [];
    let failNext = false;
    let hold: (() => void) | null = null;
    const sender = async (ops: import('@chorus/shared').Op[], base: number) => {
      calls.push(base);
      if (hold) await new Promise<void>((r) => { const h = hold!; hold = () => { h(); r(); }; });
      if (failNext) { failNext = false; return { ok: false as const, error: { code: 'network' as const, message: 'x' } }; }
      const { applyOps } = await import('@chorus/shared');
      const r = applyOps(server, ops, { memberName: '自分', now: 'n' });
      server = { ...r.project, version: server.version + 1 };
      return { ok: true as const, project: server, failed: r.failed };
    };
    return { sender, calls, get server() { return server; }, set server(p) { server = p; }, failOnce() { failNext = true; } };
  }
  const flush = () => new Promise((r) => setTimeout(r, 0));

  it('手元ですぐ変わり、返ってきた正式な版で上書きされる', async () => {
    const base = store().getSnapshot().project;
    const srv = fakeServer({ ...base, version: 5 });
    const s = new ProjectStore({ ...base, version: 5 }, '自分', undefined, srv.sender);
    s.edit([{ type: 'moveClip', clipId: 'c1', startSec: 1 }]);
    expect(s.getSnapshot().project.clips[0]!.startSec).toBe(1); // 送る前に手元で
    expect(s.getSnapshot().unsent).toBe(1);
    await flush(); await flush();
    expect(s.getSnapshot().project.version).toBe(6);
    expect(s.getSnapshot().unsent).toBe(0);
    expect(srv.calls).toEqual([5]);
  });

  it('送信に失敗したら止まり、再送で届く（N-07）', async () => {
    const base = store().getSnapshot().project;
    const srv = fakeServer(base);
    const s = new ProjectStore(base, '自分', undefined, srv.sender);
    srv.failOnce();
    s.edit([{ type: 'moveClip', clipId: 'c1', startSec: 2 }]);
    await flush(); await flush();
    expect(s.getSnapshot().sendState).toBe('error');
    expect(s.getSnapshot().project.clips[0]!.startSec).toBe(2); // 画面は変わったまま
    s.retry();
    await flush(); await flush();
    expect(s.getSnapshot().sendState).toBe('idle');
    expect(srv.server.clips[0]!.startSec).toBe(2);
  });

  it('他の人の変更を取り込んでも、未送信の自分の操作は消えない', async () => {
    const base = store().getSnapshot().project;
    const srv = fakeServer(base);
    const s = new ProjectStore(base, '自分', undefined, srv.sender);
    srv.failOnce();
    s.edit([{ type: 'moveClip', clipId: 'c1', startSec: 3 }]);
    await flush(); await flush();
    // 他の人がテンポを変えた版が届く
    const remote = { ...base, bpm: 90, version: base.version + 1 };
    expect(s.setRemote(remote)).toBe(true);
    expect(s.getSnapshot().project.bpm).toBe(90);
    expect(s.getSnapshot().project.clips[0]!.startSec).toBe(3);
    expect(s.setRemote({ ...remote, bpm: 60 })).toBe(false); // 同じ版は取り込まない
  });

  it('元に戻すも普通の操作として送る（T-12）', async () => {
    const base = store().getSnapshot().project;
    const srv = fakeServer(base);
    const s = new ProjectStore(base, '自分', undefined, srv.sender);
    s.edit([{ type: 'moveClip', clipId: 'c1', startSec: 9 }]);
    await flush(); await flush();
    s.undo();
    await flush(); await flush();
    expect(srv.server.clips[0]!.startSec).toBe(0);
  });
});
