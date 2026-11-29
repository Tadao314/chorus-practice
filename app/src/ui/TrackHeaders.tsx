// 左のトラック見出し（U-05・P1-03）：名前（押すと変更）、並べ替え、削除、音源を追加、音量・M・S（各自）。

import { useState } from 'react';
import type { Track } from '@chorus/shared';
import type { TrackMix } from '../audio/plan';
import { RULER_H } from './timeline/draw';

type Props = {
  tracks: Track[];
  trackH: number;
  mix: (id: string) => TrackMix;
  setMix: (id: string, m: TrackMix) => void;
  onRename: (id: string, name: string) => void;
  onMove: (id: string, dir: -1 | 1) => void;
  onDelete: (id: string) => void;
  onAddFiles: (id: string, files: File[]) => void;
  onAddTrack: () => void;
  canAddTrack: boolean;
};

export function TrackHeaders(p: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const commit = (t: Track) => {
    const name = draft.trim();
    setEditing(null);
    if (name && name !== t.name) p.onRename(t.id, name);
  };
  return (
    <div className="headers">
      <div className="headers-top" style={{ height: RULER_H }}>
        <button className="small" disabled={!p.canAddTrack} onClick={p.onAddTrack}>＋ トラック</button>
      </div>
      {p.tracks.map((t, i) => {
        const m = p.mix(t.id);
        return (
          <div key={t.id} className="header" style={{ height: p.trackH }}>
            <div className="header-row">
              {editing === t.id ? (
                <input className="name-input" autoFocus value={draft} maxLength={100} aria-label="トラック名"
                  onChange={(e) => setDraft(e.target.value)} onBlur={() => commit(t)}
                  onKeyDown={(e) => { if (e.key === 'Enter') commit(t); if (e.key === 'Escape') setEditing(null); }} />
              ) : (
                <button className="name" title="押すと名前を変えられます" aria-label={`${t.name}（押すと名前を変えられます）`}onClick={() => { setEditing(t.id); setDraft(t.name); }}>{t.name}</button>
              )}
              <button className="icon" aria-label="上へ" disabled={i === 0} onClick={() => p.onMove(t.id, -1)}>↑</button>
              <button className="icon" aria-label="下へ" disabled={i === p.tracks.length - 1} onClick={() => p.onMove(t.id, 1)}>↓</button>
              <button className="icon" aria-label="トラックを消す" onClick={() => p.onDelete(t.id)}>✕</button>
            </div>
            <div className="header-row">
              <input type="range" min={0} max={1.5} step={0.01} value={m.volume} aria-label={`${t.name}の音量（この端末だけ）`}
                onChange={(e) => p.setMix(t.id, { ...m, volume: e.target.valueAsNumber })} />
              <button className="ms mute" aria-pressed={m.mute} title="ミュート（消音）" onClick={() => p.setMix(t.id, { ...m, mute: !m.mute })}>M</button>
              <button className="ms solo" aria-pressed={m.solo} title="ソロ（これだけ聴く）" onClick={() => p.setMix(t.id, { ...m, solo: !m.solo })}>S</button>
              <label className="add-file" title="音源を追加（0秒に置く）">
                <input type="file" accept="audio/*" multiple hidden
                  onChange={(e) => { if (e.target.files?.length) p.onAddFiles(t.id, Array.from(e.target.files)); e.target.value = ''; }} />
                ＋音源
              </label>
            </div>
          </div>
        );
      })}
    </div>
  );
}
