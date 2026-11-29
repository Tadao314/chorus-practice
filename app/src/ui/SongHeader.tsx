// 曲の画面のいちばん上：一覧へ戻る、曲名（押すと変更）、保存の状態（N-07）、更新ボタン（P1-12）。

import { useState } from 'react';
import type { SendState } from '../model/projectStore';

export function SongHeader(p: {
  title: string; mode: 'gas' | 'local'; offline?: boolean; sendState: SendState; unsent: number; sendError: string | null;
  onBack: () => void; onRename: (t: string) => void; onRetry: () => void; onRefresh: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => { if (draft !== null && draft.trim() && draft.trim() !== p.title) p.onRename(draft.trim()); setDraft(null); };
  return (
    <div className="songhead">
      <button onClick={p.onBack}>← 曲の一覧</button>
      {draft === null
        ? <button className="title" title="押すと曲名を変えられます" onClick={() => setDraft(p.title)}>{p.title}</button>
        : <input className="title-input" autoFocus value={draft} maxLength={100} aria-label="曲名" onChange={(e) => setDraft(e.target.value)} onBlur={commit}
            onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setDraft(null); }} />}
      <span className="spacer" />
      {p.mode === 'local' && <span className="badge">お試しモード（サーバーなし・読み込み直すと消えます）</span>}
      {p.offline ? <span className="save error">通信できません：この端末に保存した版を再生だけできます</span> : p.sendState === 'error' ? (
        <span className="save error">未送信 {p.unsent} 件（{p.sendError}）<button className="small" onClick={p.onRetry}>再送</button></span>
      ) : p.unsent > 0 ? <span className="save">保存中…</span> : <span className="save ok">保存済み</span>}
      <button onClick={p.onRefresh} title="他の人の変更をいま確かめる">更新</button>
    </div>
  );
}

/** 音源の受け取りの進み具合（Z-05） */
export function Downloads(p: { items: Record<string, { name: string; pct: number; error: string | null }>; onRetry: (id: string) => void }) {
  const list = Object.entries(p.items);
  if (list.length === 0) return null;
  return (
    <div className="jobs right" aria-live="polite">
      {list.map(([id, d]) => (
        <div key={id} className={'job' + (d.error ? ' failed' : '')}>
          <div className="job-name">受け取り中：{d.name}</div>
          {d.error ? (
            <><div className="job-error">{d.error}</div><div className="job-actions"><button className="small" onClick={() => p.onRetry(id)}>もう一度</button></div></>
          ) : (
            <><div className="job-bar"><span style={{ width: `${d.pct}%` }} /></div><div className="job-step">{d.pct}%</div></>
          )}
        </div>
      ))}
    </div>
  );
}
