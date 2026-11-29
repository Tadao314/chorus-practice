// 取り込みの進み具合（U-09）。失敗したら「もう一度」。

import type { DriveRef } from '@chorus/shared';
import type { Pcm } from './importAudio';

/** 取り込む元：手元のファイルか、Drive の共有リンク（P1-16） */
export type ImportJob = {
  id: number; name: string; file: File | null; drive: DriveRef | null; trackId: string; dropSec: number | null;
  /** 15章：アプリで録った音（位置は補正済みで決まっている） */
  recorded?: { pcm: Pcm; startSec: number } | null;
  pct: number; step: string; error: string | null;
};

export function ImportJobs(p: { jobs: ImportJob[]; onRetry: (id: number) => void; onClose: (id: number) => void }) {
  if (p.jobs.length === 0) return null;
  return (
    <div className="jobs" aria-live="polite">
      {p.jobs.map((j) => (
        <div key={j.id} className={'job' + (j.error ? ' failed' : '')}>
          <div className="job-name" title={j.name}>{j.name}</div>
          {j.error ? (
            <>
              <div className="job-error">{j.error}</div>
              <div className="job-actions">
                <button className="small" onClick={() => p.onRetry(j.id)}>もう一度</button>
                <button className="small" onClick={() => p.onClose(j.id)}>閉じる</button>
              </div>
            </>
          ) : (
            <>
              <div className="job-bar" role="progressbar" aria-valuenow={j.pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${j.pct}%` }} /></div>
              <div className="job-step">{j.pct}%　{j.step}</div>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
