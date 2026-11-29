// 左のトラック見出し（U-05・P1-03）：名前（押すと変更）、並べ替え、削除、音源を追加、音量・M・S（各自）。
// スマホ（U-21）は細くして名前・M・S だけ。名前を押すと、音量とそのほかの操作が出る。

import { useState } from 'react';
import type { Track } from '@chorus/shared';
import type { TrackMix } from '../audio/plan';
import { RULER_H } from './timeline/draw';

type Props = {
  tracks: Track[];
  trackH: number;
  compact: boolean;
  mix: (id: string) => TrackMix;
  setMix: (id: string, m: TrackMix) => void;
  onRename: (id: string, name: string) => void;
  onMove: (id: string, dir: -1 | 1) => void;
  onDelete: (id: string) => void;
  onAddFiles: (id: string, files: File[]) => void;
  onAddDrive: (id: string) => void;
  onAddTrack: () => void;
  canAddTrack: boolean;
};

export function TrackHeaders(p: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sheet, setSheet] = useState<string | null>(null);
  const commit = (t: Track) => {
    const name = draft.trim();
    setEditing(null);
    if (name && name !== t.name) p.onRename(t.id, name);
  };
  const sheetTrack = p.tracks.find((t) => t.id === sheet) ?? null;

  const ms = (t: Track, m: TrackMix) => (
    <>
      <button className="ms mute" aria-pressed={m.mute} title="ミュート（消音）" onClick={() => p.setMix(t.id, { ...m, mute: !m.mute })}>M</button>
      <button className="ms solo" aria-pressed={m.solo} title="ソロ（これだけ聴く）" onClick={() => p.setMix(t.id, { ...m, solo: !m.solo })}>S</button>
    </>
  );
  const addFile = (t: Track, label: string) => (
    <label className="add-file" title="音源を追加（0秒に置く）">
      <input type="file" accept="audio/*" multiple hidden
        onChange={(e) => { if (e.target.files?.length) p.onAddFiles(t.id, Array.from(e.target.files)); e.target.value = ''; setSheet(null); }} />
      {label}
    </label>
  );

  return (
    <div className={'headers' + (p.compact ? ' compact' : '')}>
      <div className="headers-top" style={{ height: RULER_H }}>
        <button className="small" disabled={!p.canAddTrack} onClick={p.onAddTrack}>{p.compact ? '＋' : '＋ トラック'}</button>
      </div>
      {p.tracks.map((t, i) => {
        const m = p.mix(t.id);
        if (p.compact) {
          return (
            <div key={t.id} className="header" style={{ height: p.trackH }}>
              <button className="name" aria-label={`${t.name}（押すと音量などを変えられます）`} onClick={() => setSheet(t.id)}>{t.name}</button>
              <div className="header-row">{ms(t, m)}</div>
            </div>
          );
        }
        return (
          <div key={t.id} className="header" style={{ height: p.trackH }}>
            <div className="header-row">
              {editing === t.id ? (
                <input className="name-input" autoFocus value={draft} maxLength={100} aria-label="トラック名"
                  onChange={(e) => setDraft(e.target.value)} onBlur={() => commit(t)}
                  onKeyDown={(e) => { if (e.key === 'Enter') commit(t); if (e.key === 'Escape') setEditing(null); }} />
              ) : (
                <button className="name" title="押すと名前を変えられます" aria-label={`${t.name}（押すと名前を変えられます）`} onClick={() => { setEditing(t.id); setDraft(t.name); }}>{t.name}</button>
              )}
              <button className="icon" aria-label="上へ" disabled={i === 0} onClick={() => p.onMove(t.id, -1)}>↑</button>
              <button className="icon" aria-label="下へ" disabled={i === p.tracks.length - 1} onClick={() => p.onMove(t.id, 1)}>↓</button>
              <button className="icon" aria-label="トラックを消す" onClick={() => p.onDelete(t.id)}>✕</button>
            </div>
            <div className="header-row">
              <input type="range" min={0} max={1.5} step={0.01} value={m.volume} aria-label={`${t.name}の音量（この端末だけ）`}
                onChange={(e) => p.setMix(t.id, { ...m, volume: e.target.valueAsNumber })} />
              {ms(t, m)}
              {addFile(t, '＋音源')}
              <button className="add-file link" title="Google Drive の共有リンクから取り込む" onClick={() => p.onAddDrive(t.id)}>＋Drive</button>
            </div>
          </div>
        );
      })}

      {sheetTrack && (() => {
        const t = sheetTrack, m = p.mix(t.id), i = p.tracks.indexOf(t);
        return (
          <div className="modal-back" onPointerDown={() => setSheet(null)}>
            <div className="modal sheet" role="dialog" aria-modal="true" aria-label={t.name} onPointerDown={(e) => e.stopPropagation()}>
              <label className="sheet-row">名前
                <input className="name-input" defaultValue={t.name} maxLength={100} aria-label="トラック名"
                  onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== t.name) p.onRename(t.id, v); }} />
              </label>
              <label className="sheet-row">音量（この端末だけ）
                <input type="range" min={0} max={1.5} step={0.01} value={m.volume} onChange={(e) => p.setMix(t.id, { ...m, volume: e.target.valueAsNumber })} />
              </label>
              <div className="sheet-row">{ms(t, m)}</div>
              <div className="sheet-row">
                <button disabled={i === 0} onClick={() => p.onMove(t.id, -1)}>↑ 上へ</button>
                <button disabled={i === p.tracks.length - 1} onClick={() => p.onMove(t.id, 1)}>↓ 下へ</button>
                {addFile(t, '＋ 音源を追加')}
              </div>
              <div className="sheet-row">
                <button onClick={() => { setSheet(null); p.onAddDrive(t.id); }}>＋ Google Drive のリンクから</button>
              </div>
              <div className="modal-actions">
                <button className="danger" onClick={() => { setSheet(null); p.onDelete(t.id); }}>トラックを消す</button>
                <button onClick={() => setSheet(null)}>閉じる</button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
