// 受付窓口の中身（10章）。Google 固有の呼び出しは Backend を通すので、Node の単体テストで確かめられる（W-03）。

import {
  ADMIN_ACTIONS, applyOps, emptyProject, WRITE_ACTIONS,
  type Action, type Api, type ApiResult, type Asset, type ErrorCode, type MemberInfo, type Project, type ProjectSummary, type Role,
} from '@chorus/shared';
import { BusyError, type Backend, type Path } from './backend';
import { DRIVE_CHUNK_BYTES, DRIVE_MAX_BYTES } from '@chorus/shared';

type Member = MemberInfo & { keyHash: string };
type Me = { id: string; name: string; role: Role };

class ApiFail extends Error {
  constructor(public code: ErrorCode, message: string) { super(message); }
}
const fail = (code: ErrorCode, message: string): never => { throw new ApiFail(code, message); };

const MEMBERS = 'MEMBERS';
const SUMMARY = (id: string) => 'P_' + id;
const MAX_WAV_BYTES = 200 * 1000 * 1000; // I-07
const PART_BYTES = 8 * 1024 * 1024; // I-08
const STALE_MS = 24 * 60 * 60 * 1000; // I-11

const projectDir = (id: string): Path => ['projects', id];
const projectFile = (id: string): Path => ['projects', id, 'project.json'];
const assetDir = (pid: string, aid: string): Path => ['projects', pid, 'assets', aid];
const partName = (i: number) => `part-${String(i).padStart(3, '0')}.bin`;

const ID_RE = /^[\w-]{1,64}$/;
function id(x: unknown, what: string): string {
  if (typeof x !== 'string' || !ID_RE.test(x)) fail('bad_request', `${what} が不正です`);
  return x as string;
}

// ---- メンバー（B-18〜B-23） ----

export function loadMembers(b: Backend): Member[] {
  try { return JSON.parse(b.getProp(MEMBERS) ?? '[]') as Member[]; } catch { return []; }
}
function saveMembers(b: Backend, ms: Member[]) { b.setProp(MEMBERS, JSON.stringify(ms)); }

/** 一致する文字数に関係なく同じ手順で比べる（B-18） */
function sameText(a: string, c: string): boolean {
  if (a.length !== c.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ c.charCodeAt(i);
  return d === 0;
}

function authenticate(b: Backend, key: unknown): Me {
  if (typeof key !== 'string' || key.length < 32) fail('bad_key', '招待リンクから開いてください');
  const h = b.sha256Hex(key as string);
  let found: Member | null = null;
  for (const m of loadMembers(b)) if (sameText(m.keyHash, h)) found = m; // 全員と比べる
  if (!found) return fail('bad_key', 'このリンクは使えません');
  if (found.revoked) fail('revoked', 'このリンクは使えなくなりました。船長に新しいリンクをもらってください');
  return { id: found.id, name: found.name, role: found.role };
}

export function newMember(b: Backend, name: string, role: Role): { member: MemberInfo; key: string } {
  const key = (b.randomId() + b.randomId()).replace(/-/g, '');
  const m: Member = { id: 'm_' + b.randomId().replace(/-/g, '').slice(0, 12), name, role, createdAt: b.now(), revoked: false, keyHash: b.sha256Hex(key) };
  const ms = loadMembers(b);
  ms.push(m);
  saveMembers(b, ms);
  const { keyHash: _k, ...info } = m;
  void _k;
  return { member: info, key };
}

export function inviteUrl(b: Backend, key: string): string | null {
  const app = b.getProp('APP_URL');
  return app ? `${app.replace(/#.*$/, '')}#k=${key}` : null; // B-20
}

// ---- 曲 ----

function readProject(b: Backend, pid: string): Project {
  const t = b.readText(projectFile(pid));
  if (!t) return fail('not_found', 'この曲はありません');
  return JSON.parse(t) as Project;
}
function writeProject(b: Backend, p: Project) {
  b.writeText(projectFile(p.id), JSON.stringify(p));
  const s: ProjectSummary = { id: p.id, title: p.title, version: p.version, updatedAt: p.updatedAt, updatedBy: p.updatedBy };
  b.setProp(SUMMARY(p.id), JSON.stringify(s));
}
function summaries(b: Backend): ProjectSummary[] {
  return b.propKeys().filter((k) => k.startsWith('P_')).flatMap((k) => {
    try { return [JSON.parse(b.getProp(k)!) as ProjectSummary]; } catch { return []; }
  }).sort((x, y) => (x.updatedAt < y.updatedAt ? 1 : -1));
}
function bump(p: Project, me: Me, now: string): Project {
  return { ...p, version: p.version + 1, updatedAt: now, updatedBy: me.name };
}

/** 確定前の音源の情報（project.json には入れない＝他の人には見えない。I-09） */
type Pending = { meta: Api['beginAsset']['args']['meta']; createdAt: string; createdBy: string };

// ---- 本体 ----

type Handlers = { [A in Action]: (args: Api[A]['args'], me: Me, b: Backend) => Api[A]['result'] };

const handlers: Handlers = {
  ping: (_a, me, b) => ({ serverTime: b.now(), me }),

  listProjects: (_a, _me, b) => ({ projects: summaries(b) }),

  createProject: (a, me, b) => {
    const pid = id(a.projectId, 'projectId');
    if (b.readText(projectFile(pid))) fail('bad_request', '同じ id の曲があります');
    const base = emptyProject({ id: pid, title: 'x', bpm: 120, now: b.now(), memberName: me.name });
    const r = applyOps(base, [
      { type: 'renameProject', title: a.title }, { type: 'setTempo', bpm: a.bpm }, { type: 'setTimeSig', timeSig: a.timeSig },
    ], { memberName: me.name, now: b.now() });
    if (r.failed.length) fail('bad_request', r.failed[0]!.message);
    const p = { ...r.project, version: 1 };
    writeProject(b, p);
    return { project: p };
  },

  getProject: (a, _me, b) => ({ project: readProject(b, id(a.projectId, 'projectId')) }),

  getVersion: (a, _me, b) => {
    const raw = b.getProp(SUMMARY(id(a.projectId, 'projectId')));
    if (!raw) return fail('not_found', 'この曲はありません');
    const s = JSON.parse(raw) as ProjectSummary;
    return { version: s.version, updatedAt: s.updatedAt, updatedBy: s.updatedBy };
  },

  applyOps: (a, me, b) => {
    if (!Array.isArray(a.ops)) fail('bad_request', 'ops がありません');
    const p = readProject(b, id(a.projectId, 'projectId'));
    const now = b.now();
    const r = applyOps(p, a.ops, { memberName: me.name, now }); // B-11：古い baseVersion でも対象があれば適用
    if (r.applied === 0) return { project: p, failed: r.failed };
    const next = bump(r.project, me, now);
    writeProject(b, next);
    return { project: next, failed: r.failed };
  },

  deleteProject: (a, _me, b) => {
    const pid = id(a.projectId, 'projectId');
    readProject(b, pid);
    b.trash(projectDir(pid)); // ゴミ箱へ（U-03・N-08）
    b.deleteProp(SUMMARY(pid));
    return {};
  },

  beginAsset: (a, me, b) => {
    const pid = id(a.projectId, 'projectId');
    const p = readProject(b, pid);
    const m = a.meta;
    if (!m || typeof m.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(m.sha256)) fail('bad_request', 'sha256 が不正です');
    if (!(m.bytes > 0) || m.bytes > MAX_WAV_BYTES) fail('too_large', '変換後の大きさは200MBまでです');
    if (m.partCount !== Math.ceil(m.bytes / PART_BYTES)) fail('bad_request', 'partCount が合いません');
    if (m.channels !== 1 && m.channels !== 2) fail('bad_request', 'channels が不正です');
    // I-10：同じ曲に同じ SHA-256 があればそれを使う
    const same = p.assets.find((x) => x.sha256 === m.sha256 && x.state === 'ready');
    if (same) return { assetId: same.id, existing: true };
    const aid = 'a_' + b.randomId().replace(/-/g, '').slice(0, 16);
    const pending: Pending = { meta: m, createdAt: b.now(), createdBy: me.name };
    b.writeText([...assetDir(pid, aid), 'meta.json'], JSON.stringify(pending));
    return { assetId: aid, existing: false };
  },

  putPart: (a, _me, b) => {
    const pid = id(a.projectId, 'projectId'), aid = id(a.assetId, 'assetId');
    const pending = readPending(b, pid, aid);
    if (!Number.isInteger(a.index) || a.index < 0 || a.index >= pending.meta.partCount) fail('bad_request', 'index が範囲外です');
    if (typeof a.base64 !== 'string') fail('bad_request', 'base64 がありません');
    const path = [...assetDir(pid, aid), partName(a.index)];
    // Z-07：同じパーツがもう保存されていれば保存し直さない（ゴミ箱を増やさない）
    const have = b.blobInfo(path);
    if (have && have.sha256 === a.sha256) return { bytes: have.size, skipped: true };
    const saved = b.putBase64(path, a.base64);
    if (saved.sha256 !== a.sha256) fail('bad_request', 'パーツの中身が途中で変わりました。もう一度送ってください');
    return { bytes: saved.size, skipped: false };
  },

  commitAsset: (a, me, b) => {
    const pid = id(a.projectId, 'projectId'), aid = id(a.assetId, 'assetId');
    const p = readProject(b, pid);
    let asset = p.assets.find((x) => x.id === aid) ?? null;
    if (!asset) {
      const pending = readPending(b, pid, aid);
      const parts: Asset['parts'] = [];
      let total = 0;
      for (let i = 0; i < pending.meta.partCount; i++) {
        const info = b.blobInfo([...assetDir(pid, aid), partName(i)]);
        if (!info) return fail('incomplete', `パーツ ${i} がまだ届いていません`);
        parts.push({ index: i, driveFileId: info.id, bytes: info.size });
        total += info.size;
      }
      if (total !== pending.meta.bytes) fail('incomplete', '大きさが合いません');
      const m = pending.meta;
      asset = {
        id: aid, originalName: String(m.originalName).slice(0, 200), sampleRate: 48000, channels: m.channels, frames: m.frames,
        onsetSec: m.onsetSec, sourceWasCompressed: !!m.sourceWasCompressed, sha256: m.sha256, parts, state: 'ready',
        source: m.source === 'recording' ? 'recording' : 'upload',
        createdAt: pending.createdAt, createdBy: pending.createdBy,
      };
    }
    const now = b.now();
    let next: Project = p.assets.some((x) => x.id === aid) ? p : { ...p, assets: [...p.assets, asset] };
    if (a.clip) {
      const r = applyOps(next, [{ type: 'addClip', clip: { id: a.clip.clipId, trackId: a.clip.trackId, assetId: aid, startSec: a.clip.startSec, locked: false, name: a.clip.name } }], { memberName: me.name, now });
      if (r.failed.length) fail('bad_request', r.failed[0]!.message);
      next = r.project;
    }
    next = bump(next, me, now);
    writeProject(b, next);
    b.trash([...assetDir(pid, aid), 'meta.json']); // 確定したので「途中」の印を外す
    return { project: next };
  },

  getPart: (a, _me, b) => {
    const pid = id(a.projectId, 'projectId'), aid = id(a.assetId, 'assetId');
    if (!Number.isInteger(a.index) || a.index < 0) fail('bad_request', 'index が不正です');
    const s = b.getBase64([...assetDir(pid, aid), partName(a.index)]);
    if (s === null) return fail('not_found', 'パーツがありません');
    return { base64: s };
  },

  createInvite: (a, _me, b) => {
    const name = typeof a.name === 'string' ? a.name.trim() : '';
    if (!name || name.length > 40) fail('bad_request', '名前は1〜40文字です');
    const r = newMember(b, name, 'member');
    return { ...r, inviteUrl: inviteUrl(b, r.key) }; // 鍵はこの時だけ返す（U-24）
  },

  listMembers: (_a, _me, b) => ({ members: loadMembers(b).map(({ keyHash: _k, ...m }) => (void _k, m)) }),

  driveInfo: (a, _me, b) => {
    const fileId = driveId(a.fileId), rk = driveKey(a.resourceKey);
    const m = b.driveMeta(fileId, rk);
    if (m.status === 'not_found' || m.status === 'no_access') {
      return fail('not_found', 'ファイルを開けませんでした。Drive の「共有」で「リンクを知っている全員」にするか、船長のアカウントに共有してください。');
    }
    if (m.status !== 'ok') return fail('server', `Drive を読めませんでした（${m.message}）`);
    if (m.mimeType === 'application/vnd.google-apps.folder') fail('bad_request', 'フォルダのリンクです。音声ファイルのリンクを貼ってください。');
    if (m.mimeType.startsWith('application/vnd.google-apps.')) fail('bad_request', 'ドキュメントなどのリンクです。音声ファイルのリンクを貼ってください。');
    if (!(m.size > 0)) fail('bad_request', 'ファイルが空です。');
    if (m.size > DRIVE_MAX_BYTES) fail('too_large', 'ファイルが大きすぎます（300MB まで）。');
    return { name: m.name, size: m.size, mimeType: m.mimeType, chunkCount: Math.ceil(m.size / DRIVE_CHUNK_BYTES) };
  },

  driveChunk: (a, _me, b) => {
    const fileId = driveId(a.fileId), rk = driveKey(a.resourceKey);
    if (!Number.isInteger(a.index) || a.index < 0 || a.index * DRIVE_CHUNK_BYTES >= DRIVE_MAX_BYTES) fail('bad_request', 'index が不正です');
    const start = a.index * DRIVE_CHUNK_BYTES;
    return { base64: b.driveRange(fileId, rk, start, start + DRIVE_CHUNK_BYTES - 1) };
  },

  revokeMember: (a, me, b) => {
    const mid = id(a.memberId, 'memberId');
    if (mid === me.id) fail('bad_request', '自分自身は取り消せません');
    const ms = loadMembers(b);
    const m = ms.find((x) => x.id === mid) ?? fail('not_found', 'そのメンバーはいません');
    m.revoked = true;
    saveMembers(b, ms);
    return {};
  },
};

function driveId(x: unknown): string {
  if (typeof x !== 'string' || !/^[\w-]{20,200}$/.test(x)) fail('bad_request', 'Drive のファイルの ID が不正です');
  return x as string;
}
function driveKey(x: unknown): string | null {
  if (x === null || x === undefined || x === '') return null;
  if (typeof x !== 'string' || !/^[\w-]{1,200}$/.test(x)) fail('bad_request', 'resourcekey が不正です');
  return x as string;
}

function readPending(b: Backend, pid: string, aid: string): Pending {
  const t = b.readText([...assetDir(pid, aid), 'meta.json']);
  if (!t) return fail('not_found', 'アップロードが見つかりません。最初からやり直してください');
  return JSON.parse(t) as Pending;
}

/** 1つのリクエストを処理する。例外は返事の形にして返す */
export function handle(body: string, b: Backend): ApiResult<unknown> {
  let req: { action?: unknown; key?: unknown } & Record<string, unknown>;
  try { req = JSON.parse(body); } catch { return { ok: false, error: { code: 'bad_request', message: 'JSON ではありません' } }; }
  try {
    const action = req.action as Action;
    if (typeof action !== 'string' || !(action in handlers)) fail('bad_request', `知らない操作です: ${String(action)}`);
    const me = authenticate(b, req.key);
    if (ADMIN_ACTIONS.has(action) && me.role !== 'admin') fail('forbidden', '船長だけができる操作です');
    const run = () => (handlers[action] as (a: unknown, me: Me, b: Backend) => unknown)(req, me, b);
    const data = WRITE_ACTIONS.has(action) ? b.withLock(run) : run();
    return { ok: true, data };
  } catch (e) {
    if (e instanceof ApiFail) return { ok: false, error: { code: e.code, message: e.message } };
    if (e instanceof BusyError) return { ok: false, error: { code: 'busy', message: '混み合っています' } };
    return { ok: false, error: { code: 'server', message: String((e as Error)?.message ?? e) } };
  }
}

/** I-11：確定しないまま24時間たった音源をゴミ箱へ（毎日1回のトリガーから呼ぶ） */
export function cleanupStale(b: Backend): number {
  let n = 0;
  const nowMs = Date.parse(b.now());
  for (const p of b.list(['projects'])) {
    if (!p.isFolder) continue;
    for (const a of b.list(['projects', p.name, 'assets'])) {
      if (!a.isFolder) continue;
      const t = b.readText(['projects', p.name, 'assets', a.name, 'meta.json']);
      if (!t) continue; // 確定済み
      try {
        const pending = JSON.parse(t) as Pending;
        if (nowMs - Date.parse(pending.createdAt) > STALE_MS) { b.trash(['projects', p.name, 'assets', a.name]); n++; }
      } catch { /* 壊れた印は残す */ }
    }
  }
  return n;
}

/**
 * setup()（W-10 ⑥）：最初の船長を作り、招待リンクを返す。
 * すでに船長がいる時は、force でなければ何もしない（リンクをなくした時は force で新しい船長を足す）。
 */
export function setupAdmin(b: Backend, name = '船長', force = false): { created: boolean; inviteUrl: string | null; key: string | null } {
  const hasAdmin = loadMembers(b).some((m) => m.role === 'admin' && !m.revoked);
  if (hasAdmin && !force) return { created: false, inviteUrl: null, key: null };
  const r = newMember(b, name, 'admin');
  return { created: true, inviteUrl: inviteUrl(b, r.key), key: r.key };
}
