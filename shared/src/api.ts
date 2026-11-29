// 共有 API の型（10章）。GAS とフロントの両方から使う。
// 呼び方（B-05〜B-07）：POST、本文は JSON 文字列 { action, key, ...引数 }、
// 返事は { ok: true, data } か { ok: false, error: { code, message } }。

import type { Asset, Op, OpFailure, Project, TimeSig } from './types';

export type Role = 'admin' | 'member';

export type ErrorCode =
  | 'bad_key' // 鍵がない・違う（やり直さない）
  | 'revoked' // 取り消された鍵（B-22。やり直さない）
  | 'forbidden' // 船長だけの操作（B-19）
  | 'not_found'
  | 'bad_request'
  | 'incomplete' // パーツがそろっていない
  | 'too_large'
  | 'busy' // ロックが取れなかった（一時的。やり直す）
  | 'server'; // そのほかのサーバーの失敗（一時的とみなしてやり直す）

export const RETRYABLE: ReadonlySet<string> = new Set(['busy', 'server', 'network', 'http', 'not_json']);

export type ApiError = { code: ErrorCode | 'network' | 'http' | 'not_json'; message: string };
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

export type ProjectSummary = Pick<Project, 'id' | 'title' | 'version' | 'updatedAt' | 'updatedBy'>;
export type MemberInfo = { id: string; name: string; role: Role; createdAt: string; revoked: boolean };

/** beginAsset で送る音源の情報 */
export type AssetMeta = Pick<Asset, 'originalName' | 'channels' | 'frames' | 'onsetSec' | 'sourceWasCompressed' | 'sha256' | 'source'> & {
  bytes: number; // 変換後 WAV の大きさ
  partCount: number;
};
/** commitAsset で一緒に作るクリップ */
export type CommitClip = { clipId: string; trackId: string; startSec: number; name: string };

/** action ごとの引数と返り値 */
export type Api = {
  ping: { args: Record<string, never>; result: { serverTime: string; me: { id: string; name: string; role: Role } } };
  listProjects: { args: Record<string, never>; result: { projects: ProjectSummary[] } };
  createProject: { args: { projectId: string; title: string; bpm: number; timeSig: TimeSig }; result: { project: Project } };
  getProject: { args: { projectId: string }; result: { project: Project } };
  getVersion: { args: { projectId: string }; result: { version: number; updatedAt: string; updatedBy: string } };
  applyOps: { args: { projectId: string; baseVersion: number; ops: Op[] }; result: { project: Project; failed: OpFailure[] } };
  deleteProject: { args: { projectId: string }; result: Record<string, never> };
  beginAsset: { args: { projectId: string; meta: AssetMeta }; result: { assetId: string; existing: boolean } };
  putPart: { args: { projectId: string; assetId: string; index: number; base64: string; sha256: string }; result: { bytes: number; skipped: boolean } };
  commitAsset: { args: { projectId: string; assetId: string; clip: CommitClip | null }; result: { project: Project } };
  getPart: { args: { projectId: string; assetId: string; index: number }; result: { base64: string } };
  createInvite: { args: { name: string }; result: { member: MemberInfo; key: string; inviteUrl: string | null } };
  listMembers: { args: Record<string, never>; result: { members: MemberInfo[] } };
  revokeMember: { args: { memberId: string }; result: Record<string, never> };
  /** P1-16：Drive の共有リンクのファイルを、船長の権限で読む */
  driveInfo: { args: { fileId: string; resourceKey: string | null }; result: { name: string; size: number; mimeType: string; chunkCount: number } };
  driveChunk: { args: { fileId: string; resourceKey: string | null; index: number }; result: { base64: string } };
};
export type Action = keyof Api;
export type ApiRequest<A extends Action = Action> = { action: A; key: string } & Api[A]['args'];

/** 書き込み（ロックを取る）操作（B-14） */
export const WRITE_ACTIONS: ReadonlySet<Action> = new Set(['applyOps', 'createProject', 'commitAsset', 'deleteProject', 'beginAsset', 'createInvite', 'revokeMember']);
export const ADMIN_ACTIONS: ReadonlySet<Action> = new Set(['createInvite', 'listMembers', 'revokeMember']);
