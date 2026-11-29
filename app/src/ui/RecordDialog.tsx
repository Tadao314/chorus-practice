// 15章 録音の準備：どのトラックに録るか、遅れの補正値（R-03）、イヤホンの案内（R-04）。

import { useState } from 'react';
import type { Track } from '@chorus/shared';
import { NumberField } from './common';

export type RecSettings = { compensationMs: number; measured: boolean; measuredAt: string | null; device: string };
const KEY = 'chorus.recording.v1';

/** 補正値は端末ごと（R-03）。この端末の localStorage にだけ置く */
export function loadRecSettings(): RecSettings | null {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') as RecSettings | null; } catch { return null; }
}
export function saveRecSettings(s: RecSettings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* M-08 */ }
}

export function RecordDialog(p: {
  tracks: Track[]; trackId: string; settings: RecSettings; measuring: boolean; message: string | null;
  onChangeComp: (ms: number) => void; onMeasure: () => void; onStart: (trackId: string) => void; onCancel: () => void;
}) {
  const [trackId, setTrackId] = useState(p.trackId);
  return (
    <div className="modal-back" onPointerDown={p.onCancel}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="録音" onPointerDown={(e) => e.stopPropagation()}>
        <h2>● 録音</h2>
        <div className="form">
          <label>録るトラック
            <select value={trackId} onChange={(e) => setTrackId(e.target.value)}>
              {p.tracks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <div className="notice">🎧 <b>有線のイヤホン</b>で聴きながら録ってください。スピーカーから流すと、ほかのパートも一緒に録れてしまいます。Bluetooth のイヤホンは遅れが大きく、ずれやすくなります。</div>
          <div className="sheet-row">
            <span>遅れの補正</span>
            <NumberField label="補正値（ミリ秒）" value={p.settings.compensationMs} min={0} max={1000} step={1} width="5em" onCommit={p.onChangeComp} /> ms
            <button onClick={p.onMeasure} disabled={p.measuring}>{p.measuring ? '測っています…' : '測る'}</button>
          </div>
          <p className="muted">
            {p.settings.measured ? `この端末で測った値です（${p.settings.measuredAt ? new Date(p.settings.measuredAt).toLocaleDateString('ja-JP') : ''}）。` : 'まだ測っていません（ブラウザの見積もりの値です）。'}
            「測る」を押すと、スピーカーから「ピッ」を5回鳴らしてマイクで録り、遅れを測ります。イヤホンを外し、静かな所で、スピーカーの音量を上げて押してください。録った後に位置がずれていたら、クリップを微調整で直せます。
          </p>
          {p.message && <div className="job-error">{p.message}</div>}
          <p className="muted">「録音を始める」を押すと、いまの再生位置から他のトラックとクリックが鳴り、同時に録音が始まります。終わったら「■ 録音を止める」を押してください。</p>
        </div>
        <div className="modal-actions">
          <button onClick={p.onCancel}>やめる</button>
          <button className="rec" disabled={p.measuring} onClick={() => p.onStart(trackId)}>● 録音を始める</button>
        </div>
      </div>
    </div>
  );
}
