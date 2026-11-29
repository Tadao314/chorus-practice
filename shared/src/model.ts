import type { Asset, Clip, Project, TimeSig } from './types';

export function emptyProject(args: { id: string; title: string; bpm: number; timeSig?: TimeSig; now: string; memberName: string }): Project {
  return {
    id: args.id, title: args.title, version: 1, bpm: args.bpm,
    timeSig: args.timeSig ?? { num: 4, den: 4 },
    tracks: [], clips: [], assets: [],
    updatedAt: args.now, updatedBy: args.memberName,
  };
}

export function assetDurationSec(a: Pick<Asset, 'frames' | 'sampleRate'>): number {
  return a.frames / a.sampleRate;
}

/** クリップの終わり（タイムライン上の秒）。音源が見つからなければ null */
export function clipEndSec(p: Pick<Project, 'assets'>, c: Pick<Clip, 'assetId' | 'startSec'>): number | null {
  const a = p.assets.find((x) => x.id === c.assetId);
  return a ? c.startSec + assetDurationSec(a) : null;
}
