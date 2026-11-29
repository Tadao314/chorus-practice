// 操作の適用（B-10〜B-13）。フロントは送る前に手元で、GAS は受け取った時に、同じこの関数を使う（B-12）。
// - 操作は1つずつ適用する。baseVersion が古くても、対象が残っていれば適用する（後から来た方が勝つ）。
// - 対象が消えていた・値がおかしい操作だけを失敗として返し、残りは続ける。
// - version は触らない（サーバーが +1 する）。

import {
  BPM_MAX, BPM_MIN, TIME_SIG_NUM_MAX, TIME_SIG_NUM_MIN,
  type ApplyContext, type ApplyResult, type Clip, type Op, type OpFailReason, type OpFailure, type Project,
} from './types';

const NAME_MAX = 100;

class OpError extends Error {
  constructor(public reason: OpFailReason, message: string) { super(message); }
}
const fail = (reason: OpFailReason, message: string): never => { throw new OpError(reason, message); };

function cleanName(name: unknown): string {
  if (typeof name !== 'string') return fail('invalid', '名前が文字ではありません');
  const t = name.trim();
  if (!t) return fail('invalid', '名前が空です');
  if (t.length > NAME_MAX) return fail('invalid', `名前は${NAME_MAX}文字までです`);
  return t;
}
function finite(x: unknown, what: string): number {
  if (typeof x !== 'number' || !Number.isFinite(x)) return fail('invalid', `${what}が数ではありません`);
  return x;
}
function validId(id: unknown, what: string): string {
  if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id)) return fail('invalid', `${what}のidが不正です`);
  return id;
}

function findClip(p: Project, clipId: string): Clip {
  return p.clips.find((c) => c.id === clipId) ?? fail('not_found', `クリップ ${clipId} がありません`);
}
function requireTrack(p: Project, trackId: string) {
  return p.tracks.find((t) => t.id === trackId) ?? fail('not_found', `トラック ${trackId} がありません`);
}

/** 1つの操作を draft に直接適用する。失敗したら OpError を投げる（draft は変えない） */
function applyOne(p: Project, op: Op, ctx: ApplyContext): void {
  const touch = (c: Clip) => { c.updatedAt = ctx.now; c.updatedBy = ctx.memberName; };
  switch (op.type) {
    case 'addTrack': {
      const id = validId(op.track?.id, 'トラック');
      if (p.tracks.some((t) => t.id === id)) fail('duplicate_id', `トラック ${id} はもうあります`);
      const name = cleanName(op.track.name);
      const order = finite(op.track.order, '並び順');
      p.tracks.push({ id, name, order });
      return;
    }
    case 'renameTrack': {
      const name = cleanName(op.name);
      requireTrack(p, op.trackId).name = name;
      return;
    }
    case 'reorderTracks': {
      if (!Array.isArray(op.trackIds)) fail('invalid', 'trackIds が配列ではありません');
      const known = op.trackIds.filter((id, i) => p.tracks.some((t) => t.id === id) && op.trackIds.indexOf(id) === i);
      if (known.length === 0) fail('not_found', '並べ替えるトラックがありません');
      // 指定されたものを先に、指定されなかったもの（他の人が足した等）は元の順で後ろへ
      const rest = sortTracks(p.tracks).filter((t) => !known.includes(t.id)).map((t) => t.id);
      [...known, ...rest].forEach((id, i) => { requireTrack(p, id).order = i; });
      return;
    }
    case 'deleteTrack': {
      requireTrack(p, op.trackId);
      p.tracks = p.tracks.filter((t) => t.id !== op.trackId);
      p.clips = p.clips.filter((c) => c.trackId !== op.trackId); // B-13：音源は残す
      return;
    }
    case 'addClip': {
      const c = op.clip;
      const id = validId(c?.id, 'クリップ');
      if (p.clips.some((x) => x.id === id)) fail('duplicate_id', `クリップ ${id} はもうあります`);
      requireTrack(p, c.trackId);
      const asset = p.assets.find((a) => a.id === c.assetId) ?? fail('not_found', `音源 ${c.assetId} がありません`);
      if (asset.state !== 'ready') fail('invalid', '音源のアップロードが終わっていません');
      const clip: Clip = {
        id, trackId: c.trackId, assetId: c.assetId,
        startSec: finite(c.startSec, '開始位置'),
        locked: !!c.locked,
        name: cleanName(c.name),
        updatedAt: ctx.now, updatedBy: ctx.memberName,
      };
      p.clips.push(clip);
      return;
    }
    case 'moveClip': {
      const startSec = finite(op.startSec, '開始位置');
      const c = findClip(p, op.clipId);
      if (c.locked) fail('locked', 'ロック中のクリップは動かせません');
      if (op.trackId !== undefined) requireTrack(p, op.trackId);
      c.startSec = startSec;
      if (op.trackId !== undefined) c.trackId = op.trackId;
      touch(c);
      return;
    }
    case 'setClipLock': {
      const c = findClip(p, op.clipId);
      c.locked = !!op.locked;
      touch(c);
      return;
    }
    case 'renameClip': {
      const name = cleanName(op.name);
      const c = findClip(p, op.clipId);
      c.name = name;
      touch(c);
      return;
    }
    case 'deleteClip': {
      findClip(p, op.clipId);
      p.clips = p.clips.filter((c) => c.id !== op.clipId);
      return;
    }
    case 'setTempo': {
      const bpm = finite(op.bpm, 'テンポ');
      if (bpm < BPM_MIN || bpm > BPM_MAX) fail('invalid', `テンポは${BPM_MIN}〜${BPM_MAX}です`);
      p.bpm = bpm;
      return;
    }
    case 'setTimeSig': {
      const num = op.timeSig?.num, den = op.timeSig?.den;
      if (!Number.isInteger(num) || num < TIME_SIG_NUM_MIN || num > TIME_SIG_NUM_MAX) fail('invalid', `拍子の分子は${TIME_SIG_NUM_MIN}〜${TIME_SIG_NUM_MAX}の整数です`);
      if (den !== 2 && den !== 4 && den !== 8) fail('invalid', '拍子の分母は2・4・8です');
      p.timeSig = { num, den };
      return;
    }
    case 'renameProject': {
      p.title = cleanName(op.title);
      return;
    }
    case 'setOnset': {
      const a = p.assets.find((x) => x.id === op.assetId) ?? fail('not_found', `音源 ${op.assetId} がありません`);
      if (op.onsetSec !== null) {
        const s = finite(op.onsetSec, '立ち上がり');
        if (s < 0 || s > a.frames / a.sampleRate) fail('invalid', '立ち上がりが音源の外です');
      }
      a.onsetSec = op.onsetSec; // M-04：parts は変えず onsetSec だけ（S-09）
      return;
    }
    default: {
      const t: never = op;
      fail('invalid', `知らない操作です: ${(t as { type?: unknown }).type}`);
    }
  }
}

/** JSON で持つデータなので JSON で複製する（GAS には structuredClone がない） */
export function cloneProject(p: Project): Project {
  return JSON.parse(JSON.stringify(p)) as Project;
}

export function applyOps(project: Project, ops: Op[], ctx: ApplyContext): ApplyResult {
  let draft = cloneProject(project);
  const failed: OpFailure[] = [];
  let applied = 0;
  ops.forEach((op, index) => {
    // 1つの操作が途中まで書き換えて失敗しても残らないよう、操作ごとに写しで試す
    const trial = cloneProject(draft);
    try {
      applyOne(trial, op, ctx);
      draft = trial;
      applied++;
    } catch (e) {
      if (e instanceof OpError) failed.push({ index, op, reason: e.reason, message: e.message });
      else failed.push({ index, op, reason: 'invalid', message: String(e) });
    }
  });
  if (applied > 0) { draft.updatedAt = ctx.now; draft.updatedBy = ctx.memberName; }
  return { project: draft, failed, applied };
}

export function sortTracks<T extends { order: number; id: string }>(tracks: T[]): T[] {
  return [...tracks].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
