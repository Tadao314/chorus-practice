// 9章 吸い付き（スナップ）。画面から切り離した純関数（S-10）。

export type AnchorKind = 'start' | 'end' | 'onset';
export type TargetKind = 'beat' | 'bar' | 'zero' | 'clipStart' | 'clipEnd' | 'clipOnset';

/** 動かしているクリップの点（いま置こうとしている位置での秒） */
export type Anchor = { kind: AnchorKind; sec: number };
/** 吸い付く相手 */
export type Target = { kind: TargetKind; sec: number; label: string };
export type SnapResult = { deltaSec: number; anchor: Anchor; target: Target; label: string; distPx: number };

const ANCHOR_NAME: Record<AnchorKind, string> = { start: '頭', end: '終わり', onset: '立ち上がり' };

type Cls = 'onset' | 'edge' | 'beat';
const anchorCls = (k: AnchorKind): Cls => (k === 'onset' ? 'onset' : 'edge');
const targetCls = (k: TargetKind): Cls => (k === 'beat' || k === 'bar' ? 'beat' : k === 'clipOnset' ? 'onset' : 'edge');

/**
 * S-03 の同着（差 1px 以内）での優先順。小さいほど先。
 * ①立ち上がり→拍 ②端→端 ③立ち上がり→立ち上がり ④端→拍。表にない組はその後ろ。
 */
export function priority(a: AnchorKind, t: TargetKind): number {
  const ac = anchorCls(a), tc = targetCls(t);
  if (ac === 'onset' && tc === 'beat') return 1;
  if (ac === 'edge' && tc === 'edge') return 2;
  if (ac === 'onset' && tc === 'onset') return 3;
  if (ac === 'edge' && tc === 'beat') return 4;
  return 5;
}

/**
 * S-03：すべての「アンカー × ターゲット」の組で画面上の距離を出し、しきい値以内（ちょうども含む）で
 * いちばん近い組に合わせる。差 1px 以内の同着は priority の順。それでも並べば近い方、先に来た方。
 */
export function findSnap(anchors: Anchor[], targets: Target[], pxPerSec: number, thresholdPx: number): SnapResult | null {
  const cands: SnapResult[] = [];
  for (const anchor of anchors) {
    for (const target of targets) {
      const distPx = Math.abs(target.sec - anchor.sec) * pxPerSec;
      if (distPx <= thresholdPx + 1e-9) {
        cands.push({ deltaSec: target.sec - anchor.sec, anchor, target, distPx, label: `${ANCHOR_NAME[anchor.kind]} → ${target.label}` });
      }
    }
  }
  if (cands.length === 0) return null;
  const best = Math.min(...cands.map((c) => c.distPx));
  const near = cands.filter((c) => c.distPx <= best + 1 + 1e-9);
  near.sort((x, y) => priority(x.anchor.kind, x.target.kind) - priority(y.anchor.kind, y.target.kind) || x.distPx - y.distPx);
  return near[0]!;
}

export type SnapToggles = { beat: boolean; onset: boolean; edge: boolean };
export type OtherClip = { startSec: number; endSec: number; onsetSec: number | null; name: string };

/** 拍の線の間隔が 12px 未満になるほど縮めた時は、小節線だけに間引く（S-01） */
export const MIN_BEAT_PX = 12;

/**
 * 吸い付く相手を作る。拍の線は、アンカーの近く（前後の1本ずつ）だけを作って数を抑える。
 * 種類の ON/OFF（S-06）：拍＝拍と小節の線、端＝他クリップの頭・終わりと 0 秒、立ち上がり＝他クリップの立ち上がりと自分の立ち上がり。
 */
export function buildTargets(args: {
  bpm: number; beatsPerBar: number; pxPerSec: number; toggles: SnapToggles; others: OtherClip[]; near: number[];
}): Target[] {
  const { bpm, beatsPerBar, pxPerSec, toggles, others, near } = args;
  const out: Target[] = [];
  if (toggles.beat) {
    const spb = 60 / bpm;
    const barsOnly = spb * pxPerSec < MIN_BEAT_PX;
    const step = barsOnly ? spb * beatsPerBar : spb;
    const seen = new Set<number>();
    for (const s of near) {
      const k0 = Math.floor(s / step);
      for (const k of [k0, k0 + 1]) {
        if (k < 0 || seen.has(k)) continue;
        seen.add(k);
        const beatIndex = barsOnly ? k * beatsPerBar : k;
        out.push({ kind: beatIndex % beatsPerBar === 0 ? 'bar' : 'beat', sec: k * step, label: beatLabel(beatIndex, beatsPerBar) });
      }
    }
  }
  if (toggles.edge) {
    out.push({ kind: 'zero', sec: 0, label: '0秒' });
    for (const c of others) {
      out.push({ kind: 'clipStart', sec: c.startSec, label: `「${c.name}」の頭` });
      out.push({ kind: 'clipEnd', sec: c.endSec, label: `「${c.name}」の終わり` });
    }
  }
  if (toggles.onset) {
    for (const c of others) if (c.onsetSec !== null) out.push({ kind: 'clipOnset', sec: c.startSec + c.onsetSec, label: `「${c.name}」の立ち上がり` });
  }
  return out;
}

export function beatLabel(beatIndex: number, beatsPerBar: number): string {
  return `${Math.floor(beatIndex / beatsPerBar) + 1}小節${(beatIndex % beatsPerBar) + 1}拍`;
}

/** 動かしているクリップのアンカー（立ち上がりは ON の時だけ） */
export function clipAnchors(startSec: number, durSec: number, onsetSec: number | null, toggles: SnapToggles): Anchor[] {
  const a: Anchor[] = [{ kind: 'start', sec: startSec }, { kind: 'end', sec: startSec + durSec }];
  if (toggles.onset && onsetSec !== null) a.push({ kind: 'onset', sec: startSec + onsetSec });
  return a;
}

/** S-07「立ち上がりを近くの拍へ」：立ち上がりがいちばん近い拍の線に来る startSec。立ち上がりが無ければ null */
export function onsetToNearestBeat(startSec: number, onsetSec: number | null, bpm: number): number | null {
  if (onsetSec === null) return null;
  const spb = 60 / bpm;
  const at = startSec + onsetSec;
  const k = Math.max(0, Math.round(at / spb));
  return k * spb - onsetSec;
}
