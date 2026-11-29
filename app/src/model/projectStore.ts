// 手元の曲データ（共有データ Project）と「元に戻す／やり直し」（P1-15・U-16）。
// いまはサーバーにつながず、この端末の中だけで持つ。作業順 6 で GAS とのやりとりをここに足す。
// 編集はすべて shared の Op を通す（B-12）ので、あとでそのままサーバーへ送れる。

import { applyOps, invertOps, type Asset, type Op, type OpFailure, type Project } from '@chorus/shared';
import type { Peaks } from '../audio/analysis';

type Entry = { forward: Op[]; inverse: Op[] };
/** 端末の中だけに持つ音のデータ。wav は変換後の WAV（作業順 6 で送り、7 で端末に保存する） */
export type Media = { buffer: AudioBuffer; peaks: Peaks; wav?: Uint8Array };

export class ProjectStore {
  private project: Project;
  private undoStack: Entry[] = [];
  private redoStack: Entry[] = [];
  private listeners = new Set<() => void>();
  readonly media = new Map<string, Media>();
  private snapshot: { project: Project; canUndo: boolean; canRedo: boolean };

  constructor(initial: Project, private memberName: string, private onFail?: (f: OpFailure[]) => void) {
    this.project = initial;
    this.snapshot = this.makeSnapshot();
  }

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getSnapshot = () => this.snapshot;

  private ctx() { return { memberName: this.memberName, now: new Date().toISOString() }; }
  private makeSnapshot() { return { project: this.project, canUndo: this.undoStack.length > 0, canRedo: this.redoStack.length > 0 }; }
  private emit() { this.snapshot = this.makeSnapshot(); for (const l of this.listeners) l(); }

  /** 自分の編集。元に戻せるよう逆操作を一緒に覚える */
  edit(ops: Op[]): OpFailure[] {
    if (ops.length === 0) return [];
    const before = this.project;
    const inverse = invertOps(before, ops, (p, op) => applyOps(p, [op], this.ctx()).project);
    const r = applyOps(before, ops, this.ctx());
    if (r.failed.length) this.onFail?.(r.failed);
    if (r.applied === 0) return r.failed;
    this.project = r.project;
    if (inverse && r.failed.length === 0) {
      this.undoStack.push({ forward: ops, inverse });
      if (this.undoStack.length > 200) this.undoStack.shift();
      this.redoStack = [];
    }
    this.emit();
    return r.failed;
  }

  undo() { this.step(this.undoStack, this.redoStack, 'inverse'); }
  redo() { this.step(this.redoStack, this.undoStack, 'forward'); }

  private step(from: Entry[], to: Entry[], dir: 'inverse' | 'forward') {
    const e = from.pop();
    if (!e) return;
    const r = applyOps(this.project, e[dir], this.ctx());
    if (r.failed.length) this.onFail?.(r.failed);
    this.project = r.project;
    to.push(e);
    this.emit();
  }

  /** 取り込んだ音源を登録する（サーバーでは commitAsset が行う。元に戻す対象ではない） */
  addAsset(asset: Asset, media: Media) {
    this.media.set(asset.id, media);
    this.project = { ...this.project, assets: [...this.project.assets, asset] };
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
