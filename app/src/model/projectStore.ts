// 曲データ（共有データ Project）と「元に戻す／やり直し」（P1-15・U-16）、サーバーとの同期（B-11〜B-15）。
//
// - confirmed：サーバーが返した正式な版
// - pending  ：まだサーバーが受け取っていない自分の操作（順に1つずつ送る）
// - project  ：画面に出す版 ＝ confirmed に pending を当てたもの（B-12：送る前に手元でも適用して画面をすぐ変える）
// 返ってきた正式な版で上書きし、残りの pending を当て直す。他の人の変更（setRemote）も同じ扱い。

import { applyOps, invertOps, type ApiError, type Asset, type Op, type OpFailure, type Project } from '@chorus/shared';
import type { Peaks } from '../audio/analysis';

type Entry = { forward: Op[]; inverse: Op[] };
/** 端末の中だけに持つ音のデータ。wav は変換後の WAV（作業順 7 で端末に保存する） */
export type Media = { buffer: AudioBuffer; peaks: Peaks; wav?: Uint8Array };

/** 操作をサーバーへ送る。null ならサーバーなし（この端末だけ） */
export type Sender = (ops: Op[], baseVersion: number) => Promise<{ ok: true; project: Project; failed: OpFailure[] } | { ok: false; error: ApiError }>;

export type SendState = 'idle' | 'sending' | 'error';
export type Snapshot = { project: Project; canUndo: boolean; canRedo: boolean; sendState: SendState; unsent: number; mediaVersion: number; sendError: ApiError | null };

export class ProjectStore {
  private confirmed: Project;
  private pending: Op[][] = [];
  private project: Project;
  private undoStack: Entry[] = [];
  private redoStack: Entry[] = [];
  private listeners = new Set<() => void>();
  readonly media = new Map<string, Media>();
  private mediaVersion = 0;
  private sendState: SendState = 'idle';
  private sendError: ApiError | null = null;
  private snapshot: Snapshot;

  /** onReadOnly を渡すと読むだけ（C-06：通信できない時）。編集しようとすると呼ばれる */
  constructor(initial: Project, private memberName: string, private onFail?: (f: OpFailure[]) => void, private sender: Sender | null = null, private onReadOnly?: () => void) {
    this.confirmed = initial;
    this.project = initial;
    this.snapshot = this.makeSnapshot();
  }

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getSnapshot = () => this.snapshot;
  get confirmedVersion() { return this.confirmed.version; }
  get busy() { return this.pending.length > 0; }

  private ctx() { return { memberName: this.memberName, now: new Date().toISOString() }; }
  private makeSnapshot(): Snapshot {
    return {
      project: this.project, canUndo: this.undoStack.length > 0, canRedo: this.redoStack.length > 0,
      sendState: this.sendState, unsent: this.pending.length, mediaVersion: this.mediaVersion, sendError: this.sendError,
    };
  }
  private emit() { this.snapshot = this.makeSnapshot(); for (const l of this.listeners) l(); }

  /** 自分の編集。元に戻せるよう逆操作を一緒に覚える */
  edit(ops: Op[]): OpFailure[] {
    if (ops.length === 0) return [];
    if (this.onReadOnly) { this.onReadOnly(); return []; }
    const before = this.project;
    const inverse = invertOps(before, ops, (p, op) => applyOps(p, [op], this.ctx()).project);
    const failed = this.apply(ops);
    if (failed === null) return [];
    if (inverse && failed.length === 0) {
      this.undoStack.push({ forward: ops, inverse });
      if (this.undoStack.length > 200) this.undoStack.shift();
      this.redoStack = [];
    }
    this.emit();
    return failed;
  }

  undo() { this.step(this.undoStack, this.redoStack, 'inverse'); }
  redo() { this.step(this.redoStack, this.undoStack, 'forward'); }

  private step(from: Entry[], to: Entry[], dir: 'inverse' | 'forward') {
    if (this.onReadOnly) { this.onReadOnly(); return; }
    const e = from.pop();
    if (!e) return;
    this.apply(e[dir]);
    to.push(e);
    this.emit();
  }

  /** 手元で当てて、送る列に積む。1つも当たらなければ null */
  private apply(ops: Op[]): OpFailure[] | null {
    const r = applyOps(this.project, ops, this.ctx());
    if (r.failed.length) this.onFail?.(r.failed);
    if (r.applied === 0) return null;
    this.project = r.project;
    if (this.sender) { this.pending.push(ops); void this.pump(); }
    else this.confirmed = this.project;
    return r.failed;
  }

  /** pending を先頭から1つずつ送る（N-07：失敗したら止めて「再送」を待つ） */
  private async pump() {
    if (!this.sender || this.sendState !== 'idle' || this.pending.length === 0) return;
    this.sendState = 'sending';
    this.emit();
    const ops = this.pending[0]!;
    const r = await this.sender(ops, this.confirmed.version);
    if (!r.ok) {
      this.sendState = 'error';
      this.sendError = r.error;
      this.emit();
      return;
    }
    this.pending.shift();
    if (r.failed.length) this.onFail?.(r.failed);
    this.adopt(r.project);
    this.sendState = 'idle';
    this.sendError = null;
    this.emit();
    void this.pump();
  }

  /** 未送信の操作をもう一度送る */
  retry() {
    if (this.sendState !== 'error') return;
    this.sendState = 'idle';
    void this.pump();
  }

  /** サーバーの版を取り込む（他の人の変更・音源の確定）。新しい時だけ true */
  setRemote(p: Project): boolean {
    if (p.version <= this.confirmed.version) return false;
    this.adopt(p);
    this.emit();
    return true;
  }

  /** 新しい方の正式な版を採り、残りの pending を当て直す（レスポンスの順が前後しても古い版で戻さない） */
  private adopt(p: Project) {
    if (p.version > this.confirmed.version) this.confirmed = p;
    this.project = this.pending.length ? applyOps(this.confirmed, this.pending.flat(), this.ctx()).project : this.confirmed;
  }

  /** 端末の中に音のデータを持つ（受け取った・取り込んだ音源） */
  setMedia(assetId: string, media: Media) {
    this.media.set(assetId, media);
    this.mediaVersion++;
    this.emit();
  }

  /** サーバーなしの時だけ使う：取り込んだ音源を曲に足す（サーバーでは commitAsset が行う） */
  addLocalAsset(asset: Asset, media: Media) {
    this.media.set(asset.id, media);
    this.mediaVersion++;
    this.project = { ...this.project, assets: [...this.project.assets, asset] };
    this.confirmed = this.project;
    this.emit();
  }
}

/** M-05：クライアントで作る id（ランダム英数12文字以上） */
export function makeId(prefix = ''): string {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const r = new Uint8Array(14);
  crypto.getRandomValues(r);
  return prefix + Array.from(r, (b) => abc[b % abc.length]).join('');
}
