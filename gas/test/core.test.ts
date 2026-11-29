import { describe, expect, it } from 'vitest';
import { cleanupStale, handle, setupAdmin } from '../src/core';
import { MemoryBackend } from '../src/memoryBackend';
import { sha256Bytes, sha256Text } from '../src/sha256';

function setup() {
  const b = new MemoryBackend();
  b.setProp('APP_URL', 'https://example.github.io/chorus/');
  const admin = setupAdmin(b);
  const call = (key: string | null, action: string, args: object = {}) => handle(JSON.stringify({ action, key, ...args }), b) as any;
  return { b, adminKey: admin.key!, adminUrl: admin.inviteUrl, call };
}
const b64 = (u8: Uint8Array) => btoa(String.fromCharCode(...u8));

describe('鍵とメンバー（B-18〜B-23）', () => {
  it('setup() で船長の招待リンクができ、2回目は何もしない', () => {
    const { b, adminUrl, adminKey } = setup();
    expect(adminUrl).toBe(`https://example.github.io/chorus/#k=${adminKey}`);
    expect(adminKey.length).toBeGreaterThanOrEqual(64);
    expect(setupAdmin(b).created).toBe(false);
    // 鍵そのものはどこにも保存しない（W-06）
    expect(b.getProp('MEMBERS')).not.toContain(adminKey);
  });
  it('鍵がない・違う時は bad_key（T-04）', () => {
    const { call } = setup();
    expect(call(null, 'listProjects').error.code).toBe('bad_key');
    expect(call('x'.repeat(64), 'listProjects').error.code).toBe('bad_key');
  });
  it('ping は自分の名前と役割を返す', () => {
    const { call, adminKey } = setup();
    expect(call(adminKey, 'ping').data.me).toMatchObject({ name: '船長', role: 'admin' });
  });
  it('招待・一覧・取り消し。取り消した鍵は revoked（B-22）、メンバーは船長の操作ができない（B-19）', () => {
    const { call, adminKey } = setup();
    const inv = call(adminKey, 'createInvite', { name: 'アルト 山田' }).data;
    expect(inv.inviteUrl).toContain('#k=');
    expect(call(inv.key, 'ping').data.me).toMatchObject({ name: 'アルト 山田', role: 'member' });
    expect(call(inv.key, 'createInvite', { name: 'x' }).error.code).toBe('forbidden');
    const list = call(adminKey, 'listMembers').data.members;
    expect(list.map((m: any) => m.name)).toEqual(['船長', 'アルト 山田']);
    expect(JSON.stringify(list)).not.toContain('keyHash');
    call(adminKey, 'revokeMember', { memberId: inv.member.id });
    expect(call(inv.key, 'listProjects').error.code).toBe('revoked');
    expect(call(adminKey, 'revokeMember', { memberId: call(adminKey, 'ping').data.me.id }).error.code).toBe('bad_request');
  });
});

describe('曲と操作', () => {
  it('作成・一覧・取得・版・削除', () => {
    const { b, call, adminKey } = setup();
    const p = call(adminKey, 'createProject', { projectId: 'p_song1', title: 'ふるさと', bpm: 90, timeSig: { num: 3, den: 4 } }).data.project;
    expect([p.title, p.bpm, p.timeSig.num, p.version, p.updatedBy]).toEqual(['ふるさと', 90, 3, 1, '船長']);
    expect(call(adminKey, 'listProjects').data.projects.map((x: any) => x.id)).toEqual(['p_song1']);
    expect(call(adminKey, 'getVersion', { projectId: 'p_song1' }).data.version).toBe(1);
    expect(call(adminKey, 'createProject', { projectId: 'p_song1', title: 'x', bpm: 90, timeSig: { num: 4, den: 4 } }).error.code).toBe('bad_request');
    expect(call(adminKey, 'createProject', { projectId: 'p_bad', title: 'x', bpm: 999, timeSig: { num: 4, den: 4 } }).error.code).toBe('bad_request');
    call(adminKey, 'deleteProject', { projectId: 'p_song1' });
    expect(call(adminKey, 'listProjects').data.projects).toEqual([]);
    expect(b.trashed.some((k) => k.startsWith('projects/p_song1'))).toBe(true); // ゴミ箱へ（N-08）
  });
  it('applyOps：版が+1、updatedBy はサーバーが鍵から付ける（B-21）、古い baseVersion でも後勝ち（B-11）', () => {
    const { call, adminKey } = setup();
    const inv = call(adminKey, 'createInvite', { name: 'ソプラノ 佐藤' }).data;
    call(adminKey, 'createProject', { projectId: 'p1', title: '曲', bpm: 120, timeSig: { num: 4, den: 4 } });
    const r1 = call(inv.key, 'applyOps', { projectId: 'p1', baseVersion: 1, ops: [{ type: 'addTrack', track: { id: 't1', name: 'ソプラノ', order: 0 } }], memberName: 'なりすまし' }).data;
    expect([r1.project.version, r1.project.updatedBy]).toEqual([2, 'ソプラノ 佐藤']);
    const r2 = call(adminKey, 'applyOps', { projectId: 'p1', baseVersion: 1, ops: [{ type: 'renameTrack', trackId: 't1', name: 'S' }, { type: 'deleteClip', clipId: 'none' }] }).data;
    expect(r2.project.version).toBe(3);
    expect(r2.project.tracks[0].name).toBe('S');
    expect(r2.failed.map((f: any) => f.reason)).toEqual(['not_found']);
    // 全部失敗なら版は変わらない
    expect(call(adminKey, 'applyOps', { projectId: 'p1', baseVersion: 3, ops: [{ type: 'deleteClip', clipId: 'none' }] }).data.project.version).toBe(3);
    expect(call(adminKey, 'getVersion', { projectId: 'p1' }).data).toMatchObject({ version: 3, updatedBy: '船長' });
  });
  it('書き込み中は busy（ロック）', () => {
    const { b, call, adminKey } = setup();
    b.locked = true;
    expect(call(adminKey, 'createProject', { projectId: 'p1', title: '曲', bpm: 120, timeSig: { num: 4, den: 4 } }).error.code).toBe('busy');
    expect(call(adminKey, 'listProjects').ok).toBe(true); // 読み取りはロックを取らない
  });
});

describe('音源のアップロード（I-09〜I-11）', () => {
  const wav = new Uint8Array(20000).map((_, i) => (i * 7) & 255);
  const PART = 8 * 1024 * 1024;
  function prepare() {
    const s = setup();
    s.call(s.adminKey, 'createProject', { projectId: 'p1', title: '曲', bpm: 120, timeSig: { num: 4, den: 4 } });
    s.call(s.adminKey, 'applyOps', { projectId: 'p1', baseVersion: 1, ops: [{ type: 'addTrack', track: { id: 't1', name: 'ソプラノ', order: 0 } }] });
    const meta = { originalName: 'a.wav', channels: 1, frames: 9978, onsetSec: 0.3, sourceWasCompressed: false, sha256: sha256Bytes(wav), bytes: wav.length, partCount: 1 };
    return { ...s, meta };
  }
  it('begin → put → commit で音源とクリップができ、確定まで他の人には見えない', () => {
    const { call, adminKey, meta } = prepare();
    const { assetId, existing } = call(adminKey, 'beginAsset', { projectId: 'p1', meta }).data;
    expect(existing).toBe(false);
    expect(call(adminKey, 'getProject', { projectId: 'p1' }).data.project.assets).toEqual([]);
    expect(call(adminKey, 'commitAsset', { projectId: 'p1', assetId, clip: null }).error.code).toBe('incomplete');
    const put = call(adminKey, 'putPart', { projectId: 'p1', assetId, index: 0, base64: b64(wav), sha256: sha256Bytes(wav) }).data;
    expect(put).toEqual({ bytes: wav.length, skipped: false });
    // Z-07：同じパーツを送り直しても保存し直さない
    expect(call(adminKey, 'putPart', { projectId: 'p1', assetId, index: 0, base64: b64(wav), sha256: sha256Bytes(wav) }).data.skipped).toBe(true);
    const p = call(adminKey, 'commitAsset', { projectId: 'p1', assetId, clip: { clipId: 'c1', trackId: 't1', startSec: 1.7, name: 'テイク' } }).data.project;
    expect(p.assets[0]).toMatchObject({ id: assetId, state: 'ready', sha256: meta.sha256, onsetSec: 0.3, parts: [{ index: 0, bytes: wav.length }] });
    expect(p.clips[0]).toMatchObject({ id: 'c1', assetId, startSec: 1.7, updatedBy: '船長' });
    expect(atob(call(adminKey, 'getPart', { projectId: 'p1', assetId, index: 0 }).data.base64).length).toBe(wav.length);
    // I-10：同じ SHA-256 なら既存を返す
    expect(call(adminKey, 'beginAsset', { projectId: 'p1', meta }).data).toEqual({ assetId, existing: true });
  });
  it('中身が壊れたパーツ・範囲外・大きすぎは断る', () => {
    const { call, adminKey, meta } = prepare();
    const { assetId } = call(adminKey, 'beginAsset', { projectId: 'p1', meta }).data;
    expect(call(adminKey, 'putPart', { projectId: 'p1', assetId, index: 0, base64: b64(wav), sha256: '0'.repeat(64) }).error.code).toBe('bad_request');
    expect(call(adminKey, 'putPart', { projectId: 'p1', assetId, index: 1, base64: b64(wav), sha256: sha256Bytes(wav) }).error.code).toBe('bad_request');
    expect(call(adminKey, 'beginAsset', { projectId: 'p1', meta: { ...meta, bytes: 300e6, partCount: Math.ceil(300e6 / PART) } }).error.code).toBe('too_large');
    expect(call(adminKey, 'beginAsset', { projectId: 'p1', meta: { ...meta, partCount: 2 } }).error.code).toBe('bad_request');
  });
  it('確定しないまま24時間たったものはゴミ箱へ（I-11）', () => {
    const { b, call, adminKey, meta } = prepare();
    let now = Date.parse('2026-12-01T00:00:00Z');
    b.clock = () => new Date(now).toISOString();
    const { assetId } = call(adminKey, 'beginAsset', { projectId: 'p1', meta }).data;
    now += 23 * 3600e3;
    expect(cleanupStale(b)).toBe(0);
    now += 2 * 3600e3;
    expect(cleanupStale(b)).toBe(1);
    expect(b.trashed.some((k) => k.includes(assetId))).toBe(true);
  });
});

describe('sha256（同期版）', () => {
  it('既知の値', () => {
    expect(sha256Text('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256Text('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Bytes(new Uint8Array(1000).fill(97))).toBe('41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3');
  });
});

describe('Drive の共有リンクから取り込む（P1-16）', () => {
  const ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz012345';
  const CHUNK = 8 * 1024 * 1024;
  it('情報とチャンク（8MB ずつ）を返す。つなぐと元に戻る', () => {
    const { b, call, adminKey } = setup();
    const inv = call(adminKey, 'createInvite', { name: 'アルト' }).data; // メンバーも使える
    const bytes = new Uint8Array(CHUNK + 1000).map((_, i) => (i * 13) & 255);
    b.driveFiles.set(ID, { name: '伴奏.mp3', mimeType: 'audio/mpeg', bytes });
    const info = call(inv.key, 'driveInfo', { fileId: ID, resourceKey: null }).data;
    expect(info).toEqual({ name: '伴奏.mp3', size: bytes.length, mimeType: 'audio/mpeg', chunkCount: 2 });
    const c0 = atob(call(inv.key, 'driveChunk', { fileId: ID, resourceKey: null, index: 0 }).data.base64);
    const c1 = atob(call(inv.key, 'driveChunk', { fileId: ID, resourceKey: null, index: 1 }).data.base64);
    expect([c0.length, c1.length]).toEqual([CHUNK, 1000]);
    expect(c1.charCodeAt(999)).toBe(bytes[CHUNK + 999]);
  });
  it('見られない・フォルダ・ドキュメント・空・大きすぎ・ID が変', () => {
    const { b, call, adminKey } = setup();
    expect(call(adminKey, 'driveInfo', { fileId: ID, resourceKey: null }).error.code).toBe('not_found');
    b.driveFiles.set(ID, { name: 'x', mimeType: 'audio/wav', bytes: new Uint8Array(10), needsKey: '0-abc' });
    expect(call(adminKey, 'driveInfo', { fileId: ID, resourceKey: null }).error.code).toBe('not_found');
    expect(call(adminKey, 'driveInfo', { fileId: ID, resourceKey: '0-abc' }).ok).toBe(true);
    b.driveFiles.set(ID, { name: 'x', mimeType: 'application/vnd.google-apps.folder', bytes: new Uint8Array(0) });
    expect(call(adminKey, 'driveInfo', { fileId: ID, resourceKey: null }).error.code).toBe('bad_request');
    b.driveFiles.set(ID, { name: 'x', mimeType: 'application/vnd.google-apps.document', bytes: new Uint8Array(5) });
    expect(call(adminKey, 'driveInfo', { fileId: ID, resourceKey: null }).error.code).toBe('bad_request');
    b.driveFiles.set(ID, { name: 'x', mimeType: 'audio/wav', bytes: new Uint8Array(0) });
    expect(call(adminKey, 'driveInfo', { fileId: ID, resourceKey: null }).error.code).toBe('bad_request');
    expect(call(adminKey, 'driveInfo', { fileId: 'short', resourceKey: null }).error.code).toBe('bad_request');
    expect(call(adminKey, 'driveChunk', { fileId: ID, resourceKey: null, index: -1 }).error.code).toBe('bad_request');
    expect(call(null, 'driveInfo', { fileId: ID, resourceKey: null }).error.code).toBe('bad_key');
  });
});
