// タイムラインの描画（U-06）。Canvas に、目盛り・小節線と拍線・クリップ（波形と立ち上がりの▼）・再生位置・吸い付きのガイドを描く。

import { peakRange, pickLevel, type Peaks } from '../../audio/analysis';
import { MIN_BEAT_PX } from '../../snap/snap';

export const RULER_H = 30;

export type View = { scrollSec: number; pxPerSec: number };
export type DrawClip = {
  id: string; row: number; startSec: number; durSec: number; onsetSec: number | null;
  name: string; locked: boolean; selected: boolean; dragging: boolean; peaks: Peaks | null;
};
export type DrawState = {
  width: number; height: number; trackH: number; rows: number;
  view: View; bpm: number; beatsPerBar: number;
  clips: DrawClip[]; playheadSec: number;
  guide: { sec: number; label: string } | null;
  dropHint: { row: number; sec: number } | null;
};

export const secToX = (v: View, sec: number) => (sec - v.scrollSec) * v.pxPerSec;
export const xToSec = (v: View, x: number) => v.scrollSec + x / v.pxPerSec;
export const rowTop = (row: number, trackH: number) => RULER_H + row * trackH;

type Colors = Record<'bg' | 'fg' | 'muted' | 'line' | 'card' | 'accent' | 'lane' | 'laneAlt' | 'bar' | 'beat' | 'clip' | 'clipSel' | 'wave' | 'onset' | 'play' | 'guide' | 'neg' | 'lock', string>;

export function readColors(el: Element): Colors {
  const cs = getComputedStyle(el);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  return {
    bg: v('--bg'), fg: v('--fg'), muted: v('--muted'), line: v('--line'), card: v('--card'), accent: v('--accent'),
    lane: v('--lane'), laneAlt: v('--lane-alt'), bar: v('--grid-bar'), beat: v('--grid-beat'),
    clip: v('--clip'), clipSel: v('--clip-sel'), wave: v('--wave'), onset: v('--onset'), play: v('--playhead'),
    guide: v('--guide'), neg: v('--neg'), lock: v('--lock'),
  };
}

/** 目盛りの数字を何小節おきに書くか（数字の間が 44px 以上） */
export function barLabelEvery(barPx: number): number {
  let n = 1;
  while (n * barPx < 44 && n < 4096) n *= 2;
  return n;
}

export function draw(ctx: CanvasRenderingContext2D, s: DrawState, c: Colors) {
  const { width: W, height: H, view: v, trackH } = s;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = c.bg; ctx.fillRect(0, 0, W, H);

  // トラックの帯
  for (let r = 0; r < s.rows; r++) {
    ctx.fillStyle = r % 2 ? c.laneAlt : c.lane;
    ctx.fillRect(0, rowTop(r, trackH), W, trackH);
  }
  // 0秒より前は薄く
  const x0 = secToX(v, 0);
  if (x0 > 0) { ctx.fillStyle = c.neg; ctx.fillRect(0, RULER_H, Math.min(W, x0), H - RULER_H); }

  // 小節線と拍線（S-01 と同じく、拍の間が 12px 未満なら拍線は描かない）
  const spb = 60 / s.bpm, barSec = spb * s.beatsPerBar;
  const beatPx = spb * v.pxPerSec, barPx = barSec * v.pxPerSec;
  const every = barLabelEvery(barPx);
  const firstBeat = Math.max(0, Math.floor(v.scrollSec / spb));
  const lastBeat = Math.ceil(xToSec(v, W) / spb);
  ctx.font = '12px system-ui, sans-serif'; ctx.textBaseline = 'middle';
  for (let k = firstBeat; k <= lastBeat; k++) {
    const isBar = k % s.beatsPerBar === 0;
    if (!isBar && beatPx < MIN_BEAT_PX) continue;
    const x = Math.round(secToX(v, k * spb)) + 0.5;
    const bar = k / s.beatsPerBar;
    if (isBar && barPx < 6 && bar % every !== 0) continue; // 縮めすぎた時は小節線も数字のある所だけ
    ctx.strokeStyle = isBar ? c.bar : c.beat; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, RULER_H); ctx.lineTo(x, H); ctx.stroke();
    // 目盛り（ruler）
    ctx.strokeStyle = c.muted;
    ctx.beginPath(); ctx.moveTo(x, isBar ? 8 : RULER_H - 6); ctx.lineTo(x, RULER_H); ctx.stroke();
    if (isBar && bar % every === 0) { ctx.fillStyle = c.fg; ctx.fillText(String(bar + 1), x + 4, 13); }
  }
  ctx.strokeStyle = c.line; ctx.beginPath(); ctx.moveTo(0, RULER_H + 0.5); ctx.lineTo(W, RULER_H + 0.5); ctx.stroke();

  // クリップ（ドラッグ中のものは最後に重ねる）
  const ordered = [...s.clips].sort((a, b) => Number(a.dragging) - Number(b.dragging) || Number(a.selected) - Number(b.selected));
  for (const cl of ordered) drawClip(ctx, s, c, cl);

  // ドロップ先の目安
  if (s.dropHint) {
    const x = secToX(v, s.dropHint.sec), y = rowTop(s.dropHint.row, trackH);
    ctx.fillStyle = c.accent; ctx.globalAlpha = 0.25; ctx.fillRect(x, y + 3, 6, trackH - 6); ctx.globalAlpha = 1;
  }

  // 吸い付きのガイド（S-04）
  if (s.guide) {
    const x = Math.round(secToX(v, s.guide.sec)) + 0.5;
    ctx.strokeStyle = c.guide; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]);
    ctx.beginPath(); ctx.moveTo(x, RULER_H); ctx.lineTo(x, H); ctx.stroke(); ctx.setLineDash([]);
    ctx.font = '600 12px system-ui, sans-serif';
    const tw = ctx.measureText(s.guide.label).width + 12;
    const lx = Math.min(W - tw - 2, Math.max(2, x - tw / 2));
    ctx.fillStyle = c.guide; roundRect(ctx, lx, RULER_H + 4, tw, 20, 6); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(s.guide.label, lx + 6, RULER_H + 14);
  }

  // 再生位置
  const px = Math.round(secToX(v, s.playheadSec)) + 0.5;
  if (px >= 0 && px <= W) {
    ctx.strokeStyle = c.play; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, H); ctx.stroke();
    ctx.fillStyle = c.play; ctx.beginPath(); ctx.moveTo(px - 6, 0); ctx.lineTo(px + 6, 0); ctx.lineTo(px, 9); ctx.closePath(); ctx.fill();
  }
}

function drawClip(ctx: CanvasRenderingContext2D, s: DrawState, c: Colors, cl: DrawClip) {
  const v = s.view;
  const x = secToX(v, cl.startSec), w = cl.durSec * v.pxPerSec;
  const y = rowTop(cl.row, s.trackH) + 3, h = s.trackH - 6;
  if (x + w < 0 || x > s.width) return;
  ctx.save();
  ctx.globalAlpha = cl.dragging ? 0.85 : 1;
  ctx.fillStyle = cl.selected ? c.clipSel : c.clip;
  roundRect(ctx, x, y, w, h, 6); ctx.fill();
  ctx.strokeStyle = cl.selected ? c.accent : c.line; ctx.lineWidth = cl.selected ? 2 : 1; ctx.stroke();
  ctx.clip();
  // 波形（見えている所だけ）
  if (cl.peaks && cl.peaks.levels.length) {
    const spp = cl.peaks.sampleRate / v.pxPerSec;
    const lv = pickLevel(cl.peaks, spp);
    const mid = y + h / 2 + 7, amp = (h - 18) / 2;
    ctx.fillStyle = c.wave;
    const from = Math.max(0, Math.floor(x)), to = Math.min(s.width, Math.ceil(x + w));
    for (let px = from; px < to; px++) {
      const a = (px - x) / v.pxPerSec, b = (px + 1 - x) / v.pxPerSec;
      const r = peakRange(cl.peaks, lv, a, b);
      if (!r) continue;
      const top = mid - Math.max(0, r[1]) * amp, bot = mid - Math.min(0, r[0]) * amp;
      ctx.fillRect(px, top, 1, Math.max(1, bot - top));
    }
  }
  // 名前
  ctx.fillStyle = c.fg; ctx.font = '12px system-ui, sans-serif'; ctx.textBaseline = 'top';
  ctx.fillText((cl.locked ? '🔒 ' : '') + cl.name, Math.max(x, 0) + 6, y + 3);
  ctx.restore();
  // 立ち上がりの▼（クリップの上端）
  if (cl.onsetSec !== null) {
    const ox = secToX(v, cl.startSec + cl.onsetSec);
    if (ox >= x - 1 && ox <= x + w + 1) {
      ctx.fillStyle = c.onset;
      ctx.beginPath(); ctx.moveTo(ox - 6, y); ctx.lineTo(ox + 6, y); ctx.lineTo(ox, y + 9); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = c.onset; ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.moveTo(ox + 0.5, y + 9); ctx.lineTo(ox + 0.5, y + h); ctx.stroke(); ctx.globalAlpha = 1;
    }
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y); ctx.arcTo(x + w, y, x + w, y + h, rr); ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr); ctx.arcTo(x, y, x + w, y, rr); ctx.closePath();
}

/** 当たり判定：▼（立ち上がり）→ クリップ の順。上に描いたものを先に見る */
export function hitTest(s: Pick<DrawState, 'clips' | 'view' | 'trackH'>, x: number, y: number):
  { kind: 'onset' | 'clip'; clipId: string } | null {
  const v = s.view;
  const list = [...s.clips].sort((a, b) => Number(b.selected) - Number(a.selected));
  for (const cl of list) {
    const top = rowTop(cl.row, s.trackH) + 3;
    if (cl.onsetSec !== null && y >= top - 2 && y <= top + 14) {
      const ox = secToX(v, cl.startSec + cl.onsetSec);
      if (Math.abs(x - ox) <= 8) return { kind: 'onset', clipId: cl.id };
    }
  }
  for (const cl of list) {
    const cx = secToX(v, cl.startSec), cw = cl.durSec * v.pxPerSec, top = rowTop(cl.row, s.trackH) + 3;
    if (x >= cx && x <= cx + cw && y >= top && y <= top + s.trackH - 6) return { kind: 'clip', clipId: cl.id };
  }
  return null;
}
