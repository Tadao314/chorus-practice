import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { emptyProject } from '@chorus/shared';
import * as cache from '../src/storage/cache';
import { sha256Hex } from '../src/audio/ingest';

beforeEach(async () => {
  await cache._resetForTest();
  await new Promise<void>((r) => { const d = indexedDB.deleteDatabase('chorus-cache'); d.onsuccess = d.onerror = d.onblocked = () => r(); });
});

const bytes = (n: number, seed = 1) => new Uint8Array(n).map((_, i) => (i * seed + 7) & 255);
const proj = (id: string) => emptyProject({ id, title: id, bpm: 120, now: '', memberName: 'x' });

describe('端末内キャッシュ（11章）', () => {
  it('保存した音源を読める（C-01）', async () => {
    const w = bytes(1000);
    const sha = await sha256Hex(w);
    expect(await cache.putAsset('a1', sha, w, 'p1')).toBe(true);
    expect(await cache.getAsset('a1', sha)).toEqual(w);
    expect(await cache.getAsset('none', sha)).toBeNull();
  });
  it('SHA-256 が合わなければ捨てて null（取り直してもらう）', async () => {
    const w = bytes(1000);
    await cache.putAsset('a1', 'f'.repeat(64), w, 'p1'); // 間違ったハッシュで保存されていた
    expect(await cache.getAsset('a1', 'f'.repeat(64))).toBeNull();
    expect((await cache.usage()).assetCount).toBe(0);
  });
  it('波形と曲も保存できる（C-06・C-07）', async () => {
    const peaks = { sampleRate: 48000, frames: 10, levels: [{ samplesPerPeak: 256, min: new Float32Array([-0.5]), max: new Float32Array([0.5]) }] };
    await cache.putPeaks('a1', peaks);
    expect((await cache.getPeaks('a1'))!.levels[0]!.max[0]).toBeCloseTo(0.5);
    await cache.saveProject(proj('p1'));
    expect((await cache.loadProject('p1'))!.title).toBe('p1');
    expect((await cache.listSavedProjects()).map((x) => x.project.id)).toEqual(['p1']);
  });
  it('保存した音源を消す（T-15 の前提）', async () => {
    const w = bytes(500);
    await cache.putAsset('a1', await sha256Hex(w), w, 'p1');
    await cache.putPeaks('a1', { sampleRate: 48000, frames: 0, levels: [] });
    expect((await cache.usage()).assetsBytes).toBe(500);
    await cache.clearAssets();
    expect((await cache.usage()).assetCount).toBe(0);
    expect(await cache.getPeaks('a1')).toBeNull();
  });
  it('空きが足りなければ、最後に開いた日が古い曲の音源から消す（C-05）', async () => {
    const w = bytes(100);
    const sha = await sha256Hex(w);
    await cache.saveProject(proj('old'));
    await new Promise((r) => setTimeout(r, 5));
    await cache.saveProject(proj('new'));
    await new Promise((r) => setTimeout(r, 5));
    await cache.saveProject(proj('open'));
    await cache.putAsset('a_old', sha, w, 'old');
    await cache.putAsset('a_new', sha, w, 'new');
    await cache.putAsset('a_open', sha, w, 'open');
    const MB = 1024 * 1024;
    // 空きが 50MB の余裕＋ 0 しかない。100 バイト入れたい → 古い曲の音源を1つ消せば足りる
    const removed = await cache.ensureSpace(100, 'open', async () => ({ quota: 1000 * MB, usage: 950 * MB - 50 }));
    expect(removed).toBe(1);
    expect(await cache.getAsset('a_old', sha)).toBeNull();
    expect(await cache.getAsset('a_new', sha)).not.toBeNull();
    // どれだけ足りなくても、いま開いている曲の音源は消さない
    await cache.ensureSpace(10 * MB, 'open', async () => ({ quota: 1000 * MB, usage: 999 * MB }));
    expect(await cache.getAsset('a_open', sha)).not.toBeNull();
    expect(await cache.getAsset('a_new', sha)).toBeNull();
  });
  it('同じ音源を別の曲でも使うと、どちらの曲の分かも覚える', async () => {
    const w = bytes(100);
    const sha = await sha256Hex(w);
    await cache.putAsset('a1', sha, w, 'p1');
    await cache.putAsset('a1', sha, w, 'p2');
    await cache.saveProject(proj('p2'));
    // p1 を開いている間に掃除しても、p1 でも使っている音源は消えない
    await cache.ensureSpace(10 * 1024 * 1024, 'p1', async () => ({ quota: 100 * 1024 * 1024, usage: 99 * 1024 * 1024 }));
    expect(await cache.getAsset('a1', sha)).not.toBeNull();
  });
});
