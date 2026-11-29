// P1-16：Google Drive の共有リンクを貼って取り込む。スマホでは「Drive アプリで共有→リンクをコピー」→ここで「貼り付け」。

import { useState } from 'react';
import { driveParseMessage, parseDriveLink, type DriveRef, type Track } from '@chorus/shared';

export function DriveDialog(p: { tracks: Track[]; trackId: string; onCancel: () => void; onOk: (ref: DriveRef, trackId: string) => void }) {
  const [text, setText] = useState('');
  const [trackId, setTrackId] = useState(p.trackId);
  const [err, setErr] = useState<string | null>(null);
  const canPaste = typeof navigator !== 'undefined' && !!navigator.clipboard?.readText;
  const submit = () => {
    const r = parseDriveLink(text);
    if (!r.ok) { setErr(driveParseMessage(r.reason)); return; }
    p.onOk(r.ref, trackId);
  };
  return (
    <div className="modal-back" onPointerDown={p.onCancel}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Google Drive のリンクから取り込む" onPointerDown={(e) => e.stopPropagation()}>
        <h2>Google Drive のリンクから取り込む</h2>
        <div className="form">
          <textarea className="drive-link" rows={3} value={text} placeholder="https://drive.google.com/file/d/…" aria-label="Drive のリンク"
            inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false}
            onChange={(e) => { setText(e.target.value); setErr(null); }} />
          <div className="sheet-row">
            {canPaste && <button onClick={async () => { try { setText((await navigator.clipboard.readText()).trim()); setErr(null); } catch { setErr('貼り付けできませんでした。欄を長押しして「ペースト」してください。'); } }}>📋 貼り付け</button>}
            <label>置くトラック
              <select value={trackId} onChange={(e) => setTrackId(e.target.value)}>
                {p.tracks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
          </div>
          {err && <div className="job-error">{err}</div>}
          <p className="muted">
            Drive でファイルの「共有」を開き、「リンクを知っている全員」にしてから「リンクをコピー」してください（船長に共有したファイルなら、そのままで読めます）。
            スマホの Drive アプリでは、ファイルの「︙」→「共有」→「アクセス管理」→「リンクをコピー」です。0秒の位置に置きます。
          </p>
        </div>
        <div className="modal-actions">
          <button onClick={p.onCancel}>やめる</button>
          <button className="primary" disabled={!text.trim()} onClick={submit}>取り込む</button>
        </div>
      </div>
    </div>
  );
}
