// 右側のタイムライン（U-06・U-07・U-11・S-01〜S-09）。Canvas 1枚に描き、ポインタ操作を受ける。
// ブラウザのスクロールバーは使わず、ホイール・ドラッグで横に動かす。

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { assetDurationSec, type Project, type Track } from '@chorus/shared';
import { buildTargets, clipAnchors, findSnap, type SnapToggles } from '../snap/snap';
import { draw, hitTest, readColors, RULER_H, rowTop, xToSec, type DrawClip, type View } from './timeline/draw';
import type { Media } from '../model/projectStore';

type Props = {
  project: Project;
  bpm: number;
  tracks: Track[]; // 表示順
  media: Map<string, Media>;
  trackH: number;
  view: View;
  setView: (f: (v: View) => View) => void;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  snap: SnapToggles;
  getPlayhead: () => number;
  playing: boolean;
  onSeek: (sec: number) => void;
  onMoveClip: (clipId: string, startSec: number, trackId: string) => void;
  onSetOnset: (assetId: string, onsetSec: number) => void;
  onDropFiles: (files: File[], trackId: string, sec: number) => void;
  onLockedDrag: () => void;
};

type Drag =
  | { mode: 'clip'; clipId: string; pointerId: number; x0: number; y0: number; origStart: number; origRow: number; moved: boolean; touch: boolean }
  | { mode: 'onset'; clipId: string; assetId: string; pointerId: number; moved: boolean }
  | { mode: 'pan'; pointerId: number; x0: number; scroll0: number; moved: boolean }
  | { mode: 'seek'; pointerId: number };

type Preview = { clipId: string; startSec: number; row: number } | { clipId: string; onsetSec: number } | null;

export function Timeline(p: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 600, h: 300 });
  const [preview, setPreview] = useState<Preview>(null);
  const [guide, setGuide] = useState<{ sec: number; label: string } | null>(null);
  const [dropHint, setDropHint] = useState<{ row: number; sec: number } | null>(null);
  const drag = useRef<Drag | null>(null);
  const latest = useRef(p);
  latest.current = p;

  // 大きさに合わせる
  useLayoutEffect(() => {
    const el = wrapRef.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const rowOf = (trackId: string) => p.tracks.findIndex((t) => t.id === trackId);

  /** 描くもの */
  const drawClips = (): DrawClip[] => p.project.clips.flatMap((c) => {
    const asset = p.project.assets.find((a) => a.id === c.assetId);
    const row = rowOf(c.trackId);
    if (!asset || row < 0) return [];
    let startSec = c.startSec, r = row, onsetSec = asset.onsetSec;
    if (preview && preview.clipId === c.id) {
      if ('startSec' in preview) { startSec = preview.startSec; r = preview.row; }
      else onsetSec = preview.onsetSec;
    }
    // 立ち上がりを手直し中は、同じ音源を使う他のクリップの▼も一緒に動かす（S-09）
    if (preview && 'onsetSec' in preview) {
      const pc = p.project.clips.find((x) => x.id === preview.clipId);
      if (pc && pc.assetId === c.assetId) onsetSec = preview.onsetSec;
    }
    return [{
      id: c.id, row: r, startSec, durSec: assetDurationSec(asset), onsetSec, name: c.name, locked: c.locked,
      selected: c.id === p.selectedId, dragging: !!preview && preview.clipId === c.id,
      peaks: p.media.get(asset.id)?.peaks ?? null,
    }];
  });

  const paint = () => {
    const cv = canvasRef.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    const W = Math.max(1, size.w), H = Math.max(1, size.h);
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const ctx = cv.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(ctx, {
      width: W, height: H, trackH: p.trackH, rows: p.tracks.length, view: p.view,
      bpm: p.bpm, beatsPerBar: p.project.timeSig.num,
      clips: drawClips(), playheadSec: p.getPlayhead(), guide, dropHint,
    }, readColors(cv));
  };
  const paintRef = useRef(paint);
  paintRef.current = paint;
  useEffect(() => paint());

  // 再生中は毎フレーム描き直し、再生位置が右端に近づいたら画面を送る
  useEffect(() => {
    if (!p.playing) return;
    let raf = 0;
    const loop = () => {
      const L = latest.current;
      const ph = L.getPlayhead();
      const visible = size.w / L.view.pxPerSec;
      if (!drag.current && (ph > L.view.scrollSec + visible * 0.92 || ph < L.view.scrollSec)) {
        L.setView((v) => ({ ...v, scrollSec: ph - visible * 0.1 }));
      }
      paintRef.current();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [p.playing, size.w]);

  // ホイール：横スクロール、Ctrl（⌘）＋ホイールでズーム（カーソル位置を中心に）
  useEffect(() => {
    const cv = canvasRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const L = latest.current;
      const rect = cv.getBoundingClientRect();
      const x = e.clientX - rect.left;
      if (e.ctrlKey || e.metaKey) {
        const f = Math.exp(-e.deltaY * 0.0015);
        L.setView((v) => {
          const at = xToSec(v, x);
          const pxPerSec = clampZoom(v.pxPerSec * f);
          return { pxPerSec, scrollSec: at - x / pxPerSec };
        });
      } else {
        const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        L.setView((v) => ({ ...v, scrollSec: v.scrollSec + d / v.pxPerSec }));
      }
    };
    cv.addEventListener('wheel', onWheel, { passive: false });
    return () => cv.removeEventListener('wheel', onWheel);
  }, []);

  const local = (e: { clientX: number; clientY: number }) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const rowAtY = (y: number) => Math.min(p.tracks.length - 1, Math.max(0, Math.floor((y - RULER_H) / p.trackH)));

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const { x, y } = local(e);
    canvasRef.current!.setPointerCapture(e.pointerId);
    if (y < RULER_H) {
      drag.current = { mode: 'seek', pointerId: e.pointerId };
      p.onSeek(Math.max(0, xToSec(p.view, x)));
      return;
    }
    const hit = hitTest({ clips: drawClips(), view: p.view, trackH: p.trackH }, x, y);
    if (hit) {
      const clip = p.project.clips.find((c) => c.id === hit.clipId)!;
      p.onSelect(clip.id);
      if (hit.kind === 'onset') {
        drag.current = { mode: 'onset', clipId: clip.id, assetId: clip.assetId, pointerId: e.pointerId, moved: false };
      } else {
        drag.current = { mode: 'clip', clipId: clip.id, pointerId: e.pointerId, x0: x, y0: y, origStart: clip.startSec, origRow: rowOf(clip.trackId), moved: false, touch: e.pointerType === 'touch' };
      }
      return;
    }
    drag.current = { mode: 'pan', pointerId: e.pointerId, x0: x, scroll0: p.view.scrollSec, moved: false };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const { x, y } = local(e);
    if (d.mode === 'seek') { p.onSeek(Math.max(0, xToSec(p.view, x))); return; }
    if (d.mode === 'pan') {
      if (Math.abs(x - d.x0) > 3) d.moved = true;
      p.setView((v) => ({ ...v, scrollSec: d.scroll0 - (x - d.x0) / v.pxPerSec }));
      return;
    }
    const clip = p.project.clips.find((c) => c.id === d.clipId);
    const asset = clip && p.project.assets.find((a) => a.id === clip.assetId);
    if (!clip || !asset) return;
    const dur = assetDurationSec(asset);
    if (d.mode === 'onset') {
      d.moved = true;
      const s = Math.min(dur, Math.max(0, xToSec(p.view, x) - clip.startSec));
      setPreview({ clipId: clip.id, onsetSec: s });
      setGuide({ sec: clip.startSec + s, label: `立ち上がり ${(s * 1000).toFixed(0)}ms` });
      return;
    }
    // クリップのドラッグ（U-11）
    if (!d.moved && Math.hypot(x - d.x0, y - d.y0) < 4) return;
    if (clip.locked) { if (!d.moved) p.onLockedDrag(); d.moved = true; return; } // U-15
    d.moved = true;
    let start = d.origStart + (x - d.x0) / p.view.pxPerSec;
    const row = rowAtY(rowTop(d.origRow, p.trackH) + p.trackH / 2 + (y - d.y0));
    let g: { sec: number; label: string } | null = null;
    const anySnap = p.snap.beat || p.snap.onset || p.snap.edge;
    if (anySnap && !e.altKey) { // S-05：Alt（Option）で一時的に切る
      const anchors = clipAnchors(start, dur, asset.onsetSec, p.snap);
      const others = p.project.clips.filter((c) => c.id !== clip.id).flatMap((c) => {
        const a = p.project.assets.find((x2) => x2.id === c.assetId);
        return a ? [{ startSec: c.startSec, endSec: c.startSec + assetDurationSec(a), onsetSec: a.onsetSec, name: c.name }] : [];
      });
      const targets = buildTargets({ bpm: p.bpm, beatsPerBar: p.project.timeSig.num, pxPerSec: p.view.pxPerSec, toggles: p.snap, others, near: anchors.map((a) => a.sec) });
      const r = findSnap(anchors, targets, p.view.pxPerSec, d.touch ? 16 : 8);
      if (r) { start += r.deltaSec; g = { sec: r.target.sec, label: r.label }; }
    }
    setPreview({ clipId: clip.id, startSec: start, row });
    setGuide(g);
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drag.current = null;
    if (d.mode === 'pan' && !d.moved) p.onSelect(null);
    if (d.mode === 'clip' && preview && 'startSec' in preview) {
      const clip = p.project.clips.find((c) => c.id === d.clipId);
      const track = p.tracks[preview.row];
      if (clip && track && (preview.startSec !== clip.startSec || track.id !== clip.trackId)) p.onMoveClip(clip.id, preview.startSec, track.id);
    }
    if (d.mode === 'onset' && preview && 'onsetSec' in preview && d.moved) p.onSetOnset(d.assetId, preview.onsetSec);
    setPreview(null);
    setGuide(null);
  };

  // ファイルのドロップ（U-08）：落とした位置にクリップの頭が来る。吸い付きは App 側で計算する
  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    const { x, y } = local(e);
    if (y < RULER_H) { setDropHint(null); return; }
    setDropHint({ row: rowAtY(y), sec: xToSec(p.view, x) });
  };
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const { x, y } = local(e);
    setDropHint(null);
    const track = p.tracks[rowAtY(Math.max(RULER_H, y))];
    const files = Array.from(e.dataTransfer.files);
    if (track && files.length) p.onDropFiles(files, track.id, xToSec(p.view, x));
  };

  return (
    <div ref={wrapRef} className="timeline" onDragOver={onDragOver} onDragLeave={() => setDropHint(null)} onDrop={onDrop}>
      <canvas ref={canvasRef} style={{ width: size.w, height: size.h }} aria-label="タイムライン"
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} />
    </div>
  );
}

export const clampZoom = (z: number) => Math.min(2000, Math.max(4, z));
