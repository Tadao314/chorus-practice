// 上段の再生バー（U-04）。

import { formatBarBeat, formatMinSec } from '../audio/plan';
import type { SnapToggles } from '../snap/snap';
import type { ProjectLocal } from '../model/localSettings';
import { useState } from 'react';
import { NumberField } from './common';

type Props = {
  playing: boolean; interrupted: boolean; pos: number; compact: boolean;
  bpm: number; timeSig: { num: number; den: number };
  local: ProjectLocal;
  canUndo: boolean; canRedo: boolean;
  onPlay: () => void; onHome: () => void; onRecord: () => void; recording: boolean;
  onTempoDraft: (bpm: number) => void; onTempoCommit: () => void; onTempo: (bpm: number) => void;
  onTimeSig: (num: number, den: 2 | 4 | 8) => void;
  setLocal: (f: (l: ProjectLocal) => ProjectLocal) => void;
  onZoom: (factor: number) => void;
  onUndo: () => void; onRedo: () => void;
};

export function TopBar(p: Props) {
  const L = p.local;
  const [more, setMore] = useState(false);
  const showAll = !p.compact || more;
  const snap = (k: keyof SnapToggles) => (
    <button className="toggle" aria-pressed={L.snap[k]} onClick={() => p.setLocal((l) => ({ ...l, snap: { ...l.snap, [k]: !l.snap[k] } }))}>
      {{ beat: '拍', onset: '立ち上がり', edge: '端' }[k]}
    </button>
  );
  return (
    <div className="topbar">
      <div className="group">
        <button className="primary play" onClick={p.onPlay}>{p.playing ? '■ 停止' : p.interrupted ? '▶ 再開' : '▶ 再生'}</button>
        <button onClick={p.onHome} aria-label="先頭へ">⏮</button>
        {!p.recording && <button className="rec" onClick={p.onRecord} title="他のトラックを聴きながら録音する">● 録音</button>}
        <div className="pos" aria-label="現在位置">{formatBarBeat(p.pos, p.bpm, p.timeSig.num)}<small>{formatMinSec(p.pos)}</small></div>
      </div>
      <div className="group">
        <label>テンポ <NumberField label="テンポ" value={p.bpm} min={20} max={300} step={1} width="4.5em" onCommit={p.onTempo} /></label>
        {showAll && <input type="range" className="tempo" min={20} max={300} step={1} value={p.bpm} aria-label="テンポ（スライダー）"
          onChange={(e) => p.onTempoDraft(e.target.valueAsNumber)}
          onPointerUp={p.onTempoCommit} onKeyUp={p.onTempoCommit} onBlur={p.onTempoCommit} />}
        {showAll && <label>拍子
          <select value={p.timeSig.num} aria-label="拍子の分子" onChange={(e) => p.onTimeSig(Number(e.target.value), p.timeSig.den as 2 | 4 | 8)}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>/
          <select value={p.timeSig.den} aria-label="拍子の分母" onChange={(e) => p.onTimeSig(p.timeSig.num, Number(e.target.value) as 2 | 4 | 8)}>
            {[2, 4, 8].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>}
      </div>
      {p.compact && <div className="group">
        <button className="toggle" aria-pressed={L.click.on} onClick={() => p.setLocal((l) => ({ ...l, click: { ...l.click, on: !l.click.on } }))}>クリック</button>
        <button onClick={p.onUndo} disabled={!p.canUndo} aria-label="元に戻す">↶</button>
        <button onClick={p.onRedo} disabled={!p.canRedo} aria-label="やり直し">↷</button>
        <button aria-pressed={more} className="toggle" onClick={() => setMore(!more)} aria-label="ほかの設定">⋯</button>
      </div>}
      {showAll && <><div className="group">
        {!p.compact && <button className="toggle" aria-pressed={L.click.on} onClick={() => p.setLocal((l) => ({ ...l, click: { ...l.click, on: !l.click.on } }))}>クリック</button>}
        <label>クリック音量 <input type="range" min={0} max={1.5} step={0.01} value={L.click.volume} aria-label="クリックの音量"
          onChange={(e) => { const v = e.target.valueAsNumber; p.setLocal((l) => ({ ...l, click: { ...l.click, volume: v } })); }} /></label>
        <label>全体 <input type="range" min={0} max={1.5} step={0.01} value={L.master} aria-label="全体の音量"
          onChange={(e) => { const v = e.target.valueAsNumber; p.setLocal((l) => ({ ...l, master: v })); }} /></label>
      </div>
      <div className="group">
        <span className="muted">吸い付き</span>{snap('beat')}{snap('onset')}{snap('edge')}
      </div>
      <div className="group">
        <button onClick={() => p.onZoom(1 / 1.5)} aria-label="縮小">－</button>
        <button onClick={() => p.onZoom(1.5)} aria-label="拡大">＋</button>
        {!p.compact && <button onClick={p.onUndo} disabled={!p.canUndo} title="元に戻す（Ctrl＋Z）">↶ 戻す</button>}
        {!p.compact && <button onClick={p.onRedo} disabled={!p.canRedo} title="やり直し（Shift＋Ctrl＋Z）">↷ やり直し</button>}
      </div></>}
    </div>
  );
}
