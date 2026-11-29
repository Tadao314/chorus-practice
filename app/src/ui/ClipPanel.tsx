// 選んだクリップの操作（U-12〜U-15・S-07・S-09）。

import { useState } from 'react';
import { assetDurationSec, type Asset, type Clip } from '@chorus/shared';
import { barBeatMsToSec, secToBarBeatMs } from '../audio/musicTime';
import { formatMinSec } from '../audio/plan';
import { onsetToNearestBeat } from '../snap/snap';
import { NumberField } from './common';

type Props = {
  clip: Clip | null;
  asset: Asset | null;
  bpm: number;
  beatsPerBar: number;
  onMove: (startSec: number) => void;
  onNudge: (deltaSec: number) => void;
  onLock: (locked: boolean) => void;
  onRename: (name: string) => void;
  onDelete: () => void;
  compact: boolean;
};

export function ClipPanel(p: Props) {
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [numbers, setNumbers] = useState(false);
  if (!p.clip || !p.asset) {
    if (p.compact) return <div className="panel empty">クリップを長押しで選ぶと、ここで位置を直せます。2本指で広げると拡大します。</div>;
    return <div className="panel empty">クリップを押すと、ここで位置を細かく直せます。ドラッグで動かし、近くの拍・立ち上がり・他のクリップの端に吸い付きます（Alt を押しながらだと吸い付きません）。←→ で 1ms、Shift＋←→ で 10ms、Ctrl＋←→ で 1拍 動きます。</div>;
  }
  const c = p.clip, a = p.asset;
  const bbm = secToBarBeatMs(c.startSec, p.bpm, p.beatsPerBar);
  const toBeat = onsetToNearestBeat(c.startSec, a.onsetSec, p.bpm);
  const setBbm = (patch: Partial<typeof bbm>) => p.onMove(barBeatMsToSec({ ...bbm, ...patch }, p.bpm, p.beatsPerBar));
  const commitName = () => { if (nameDraft !== null && nameDraft.trim() && nameDraft.trim() !== c.name) p.onRename(nameDraft.trim()); setNameDraft(null); };
  const lk = c.locked;
  return (
    <div className="panel">
      <div className="panel-row">
        <input className="clip-name" value={nameDraft ?? c.name} maxLength={100} aria-label="クリップ名"
          onChange={(e) => setNameDraft(e.target.value)} onBlur={commitName} onKeyDown={(e) => { if (e.key === 'Enter') commitName(); }} />
        <span className="muted">長さ {formatMinSec(assetDurationSec(a))}・立ち上がり {a.onsetSec === null ? 'なし' : `${(a.onsetSec * 1000).toFixed(1)}ms`}（▼をドラッグで直せます）</span>
      </div>
      {(!p.compact || numbers) && <div className="panel-row">
        <label>開始位置 <NumberField label="開始位置（ミリ秒）" value={Math.round(c.startSec * 1e4) / 10} step={1} digits={1} disabled={lk}
          onCommit={(ms) => p.onMove(ms / 1000)} width="7em" /> ms</label>
        <span className="sep">＝</span>
        <NumberField label="小節" value={bbm.bar} min={1} step={1} width="4em" disabled={lk} onCommit={(v) => setBbm({ bar: Math.round(v) })} /> 小節
        <NumberField label="拍" value={bbm.beat} min={1} max={p.beatsPerBar} step={1} width="3.5em" disabled={lk} onCommit={(v) => setBbm({ beat: Math.round(v) })} /> 拍
        <NumberField label="拍からのミリ秒" value={bbm.ms} step={1} width="6em" disabled={lk} onCommit={(v) => setBbm({ ms: v })} /> ms
      </div>}
      <div className="panel-row">
        <button disabled={lk} onClick={() => p.onNudge(-0.01)}>−10ms</button>
        <button disabled={lk} onClick={() => p.onNudge(-0.001)}>−1ms</button>
        <button disabled={lk} onClick={() => p.onNudge(0.001)}>＋1ms</button>
        <button disabled={lk} onClick={() => p.onNudge(0.01)}>＋10ms</button>
        <button disabled={lk || toBeat === null} onClick={() => toBeat !== null && p.onMove(toBeat)} title="立ち上がりを、いちばん近い拍の線に合わせる">立ち上がりを近くの拍へ</button>
        <button disabled={lk} onClick={() => p.onMove(0)} title="DAWで1小節目から書き出したファイル向け">頭を0秒へ</button>
        <button aria-pressed={lk} className="lock" onClick={() => p.onLock(!lk)}>{lk ? '🔒 ロック中' : '🔓 ロック'}</button>
        <button className="danger" onClick={p.onDelete}>削除</button>
        {p.compact && <button aria-pressed={numbers} className="toggle" onClick={() => setNumbers(!numbers)}>数値で入力</button>}
      </div>
    </div>
  );
}
