// 各自の端末だけの設定（5章 LocalSettings の perProject 部分、D-02）。
// localStorage の読み書きは失敗しても動く（M-08：初期値に戻るだけ）。

import type { TrackMix } from '../audio/plan';
import type { SnapToggles } from '../snap/snap';

export type ProjectLocal = {
  master: number;
  click: { on: boolean; volume: number };
  tracks: Record<string, TrackMix>;
  snap: SnapToggles;
  view: { zoom: number; scrollSec: number; playheadSec: number };
};

export const DEFAULT_LOCAL: ProjectLocal = {
  master: 1,
  click: { on: true, volume: 0.6 },
  tracks: {},
  snap: { beat: true, onset: true, edge: true },
  view: { zoom: 80, scrollSec: -0.5, playheadSec: 0 },
};
export const DEFAULT_TRACK_MIX: TrackMix = { volume: 1, mute: false, solo: false };

const KEY = 'chorus.local.v1';

export function loadLocal(projectId: string): ProjectLocal {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { perProject?: Record<string, Partial<ProjectLocal>> };
    const p = all.perProject?.[projectId] ?? {};
    return {
      ...DEFAULT_LOCAL, ...p,
      click: { ...DEFAULT_LOCAL.click, ...p.click },
      snap: { ...DEFAULT_LOCAL.snap, ...p.snap },
      view: { ...DEFAULT_LOCAL.view, ...p.view },
      tracks: { ...p.tracks },
    };
  } catch {
    return structuredClone(DEFAULT_LOCAL);
  }
}

export function saveLocal(projectId: string, v: ProjectLocal) {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { perProject?: Record<string, ProjectLocal> };
    all.perProject = { ...all.perProject, [projectId]: v };
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch { /* M-08 */ }
}

export function onceFlag(name: string): boolean {
  try {
    const k = 'chorus.once.' + name;
    if (localStorage.getItem(k)) return false;
    localStorage.setItem(k, '1');
    return true;
  } catch { return false; }
}
