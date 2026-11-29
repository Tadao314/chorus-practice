// 曲の画面（6章）。いまはサーバーにつながず、この端末の中だけで動く（作業順 4・5）。

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { assetDurationSec, sortTracks, type Op, type Project } from '@chorus/shared';
import { PlaybackEngine, type EngineClip } from '../audio/engine';
import { DEFAULT_TRACK_MIX, loadLocal, onceFlag, saveLocal, type ProjectLocal } from '../model/localSettings';
import { makeId, ProjectStore } from '../model/projectStore';
import { buildTargets, clipAnchors, findSnap } from '../snap/snap';
import { ClipPanel } from './ClipPanel';
import { ConfirmDialog, Toasts, useToasts } from './common';
import { baseName, COMPRESSED_NOTE, fileToPcm, ImportError, pcmToAsset } from './importAudio';
import { ImportJobs, type ImportJob } from './ImportJobs';
import { clampZoom, Timeline } from './Timeline';
import { RULER_H, type View } from './timeline/draw';
import { TopBar } from './TopBar';
import { TrackHeaders } from './TrackHeaders';

const ME = '自分';
const MAX_TRACKS = 8; // N-03

function initialProject(): Project {
  const now = new Date().toISOString();
  return {
    id: 'local', title: '練習（この端末だけ）', version: 1, bpm: 120, timeSig: { num: 4, den: 4 },
    tracks: ['ソプラノ', 'アルト', 'テノール'].map((name, i) => ({ id: 't_init' + i, name, order: i })),
    clips: [], assets: [], updatedAt: now, updatedBy: ME,
  };
}

export function App() {
  const toasts = useToasts();
  const storeRef = useRef<ProjectStore | null>(null);
  if (!storeRef.current) {
    storeRef.current = new ProjectStore(initialProject(), ME, (f) => {
      const r = f[0]!;
      toasts.push(r.reason === 'locked' ? 'ロック中のクリップは動かせません。' : `できませんでした：${r.message}`, 'warn');
    });
  }
  const store = storeRef.current;
  const { project, canUndo, canRedo } = useSyncExternalStore(store.subscribe, store.getSnapshot);

  // 各自の設定（D-02）
  const [local, setLocal] = useState<ProjectLocal>(() => loadLocal(project.id));
  useEffect(() => { const t = setTimeout(() => saveLocal(project.id, local), 300); return () => clearTimeout(t); }, [project.id, local]);
  const view: View = { scrollSec: local.view.scrollSec, pxPerSec: local.view.zoom };
  const setView = useCallback((f: (v: View) => View) => setLocal((l) => {
    const v = f({ scrollSec: l.view.scrollSec, pxPerSec: l.view.zoom });
    return { ...l, view: { ...l.view, scrollSec: v.scrollSec, zoom: v.pxPerSec } };
  }), []);
  const mixOf = (id: string) => local.tracks[id] ?? DEFAULT_TRACK_MIX;

  const [tempoDraft, setTempoDraft] = useState<number | null>(null);
  const bpm = tempoDraft ?? project.bpm;
  const tracks = useMemo(() => sortTracks(project.tracks), [project.tracks]);

  // 再生エンジン
  const [playing, setPlaying] = useState(false);
  const [interrupted, setInterrupted] = useState(false);
  const [pos, setPos] = useState(0);
  const engineRef = useRef<PlaybackEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new PlaybackEngine({
      onStateChange: (s) => setPlaying(s === 'playing'),
      onInterrupted: () => setInterrupted(true),
    });
  }
  const engine = engineRef.current;
  useEffect(() => () => engine.dispose(), [engine]);

  const engineClips = useMemo<EngineClip[]>(() => project.clips.flatMap((c) => {
    const m = store.media.get(c.assetId);
    return m ? [{ id: c.id, trackId: c.trackId, startSec: c.startSec, buffer: m.buffer }] : [];
  }), [project.clips, project.assets, store]);
  useEffect(() => { engine.setSong({ bpm, beatsPerBar: project.timeSig.num, clips: engineClips }); }, [engine, bpm, project.timeSig.num, engineClips]);
  useEffect(() => {
    engine.setMix({ master: local.master, click: local.click, tracks: Object.fromEntries(tracks.map((t) => [t.id, mixOf(t.id)])) });
  }, [engine, local.master, local.click, local.tracks, tracks]);

  // 位置の数字（再生中は 10 回/秒ほどで十分）
  useEffect(() => {
    if (!playing) { setPos(engine.position()); return; }
    const t = setInterval(() => setPos(engine.position()), 80);
    return () => clearInterval(t);
  }, [engine, playing]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = project.clips.find((c) => c.id === selectedId) ?? null;
  const selectedAsset = selected ? project.assets.find((a) => a.id === selected.assetId) ?? null : null;
  useEffect(() => { if (selectedId && !selected) setSelectedId(null); }, [selectedId, selected]);

  const [confirm, setConfirm] = useState<null | { title: string; body?: string; ok: string; run: () => void }>(null);

  // 初回だけの案内（U-05）
  useEffect(() => { if (onceFlag('mix-is-local')) toasts.push('音量・M（ミュート）・S（ソロ）・クリックは、この端末だけに効きます。他の人の聞こえ方は変わりません。', 'info', 7000); }, []);

  const edit = (ops: Op[]) => store.edit(ops);
  const togglePlay = async () => {
    try {
      if (engine.playing) engine.stop();
      else { setInterrupted(false); await engine.play(); }
    } catch (e) { toasts.push('再生できませんでした：' + String(e), 'warn'); }
  };
  const seek = (sec: number) => { engine.seek(sec); setPos(engine.position()); };

  const moveSelected = (startSec: number) => { if (selected) edit([{ type: 'moveClip', clipId: selected.id, startSec }]); };
  const nudge = (d: number) => { if (selected) edit([{ type: 'moveClip', clipId: selected.id, startSec: selected.startSec + d }]); };
  const askDeleteClip = () => {
    if (!selected) return;
    setConfirm({ title: `「${selected.name}」を消しますか？`, body: '「元に戻す」で戻せます。', ok: '消す', run: () => edit([{ type: 'deleteClip', clipId: selected.id }]) });
  };

  // キーボード（U-12・U-16・U-22）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      if (confirm || el?.closest('input, select, textarea')) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) store.redo(); else store.undo(); return; }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); store.redo(); return; }
      if (e.code === 'Space') { e.preventDefault(); void togglePlay(); return; }
      if (e.key === 'Home') { e.preventDefault(); seek(0); return; }
      if (!selected) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        if (selected.locked) { toasts.push('ロック中のクリップは動かせません。', 'warn'); return; }
        const sign = e.key === 'ArrowLeft' ? -1 : 1;
        nudge(sign * (mod ? 60 / project.bpm : e.shiftKey ? 0.01 : 0.001)); // 微調整では吸い付かない（S-08）
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); askDeleteClip(); }
      if (e.key === 'Escape') setSelectedId(null);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  // 音源を取り込む（8章）。dropSec があれば落とした位置（吸い付きあり）、なければ 0 秒（U-08）
  const [jobs, setJobs] = useState<ImportJob[]>([]);
  const jobSeq = useRef(0);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const patchJob = (id: number, patch: Partial<ImportJob>) => setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...patch } : j)));

  const runJob = async (job: ImportJob) => {
    const progress = (pct: number, step: string) => patchJob(job.id, { pct, step, error: null });
    try {
      const pcm = await fileToPcm(job.file, progress);
      const prep = await pcmToAsset(pcm, ME, progress);
      // I-10：同じ曲に同じ SHA-256 の音源があれば、それを使う
      const existing = store.getSnapshot().project.assets.find((a) => a.sha256 === prep.asset.sha256 && a.state === 'ready' && store.media.has(a.id));
      const asset = existing ?? prep.asset;
      if (existing) {
        toasts.push(`「${job.file.name}」と同じ音源がもうあるので、それを使いました。`);
      } else {
        progress(97, '再生の準備をしています');
        const buffer = await engine.decode(prep.wav.slice().buffer); // E-09：変換後の WAV を、この端末のレートで読む
        store.addAsset(prep.asset, { buffer, peaks: prep.peaks, wav: prep.wav });
      }
      let start = 0;
      if (job.dropSec !== null) {
        start = job.dropSec;
        const project = store.getSnapshot().project;
        const anchors = clipAnchors(start, assetDurationSec(asset), asset.onsetSec, local.snap);
        const others = project.clips.flatMap((c) => {
          const a = project.assets.find((x) => x.id === c.assetId);
          return a ? [{ startSec: c.startSec, endSec: c.startSec + assetDurationSec(a), onsetSec: a.onsetSec, name: c.name }] : [];
        });
        const r = findSnap(anchors, buildTargets({ bpm: project.bpm, beatsPerBar: project.timeSig.num, pxPerSec: view.pxPerSec, toggles: local.snap, others, near: anchors.map((a) => a.sec) }), view.pxPerSec, 8);
        if (r) { start += r.deltaSec; toasts.push(`吸い付き：${r.label}`); }
      }
      const clipId = makeId('c_');
      edit([{ type: 'addClip', clip: { id: clipId, trackId: job.trackId, assetId: asset.id, startSec: start, locked: false, name: baseName(job.file.name) } }]);
      setSelectedId(clipId);
      if (pcm.compressed) toasts.push(COMPRESSED_NOTE, 'warn', 8000); // U-10
      if (pcm.madeMono) toasts.push('左右がほぼ同じだったので、モノラルにしました（容量とメモリが半分になります）。', 'info', 5000);
      progress(100, '完了');
      setTimeout(() => setJobs((js) => js.filter((j) => j.id !== job.id)), 800);
    } catch (e) {
      patchJob(job.id, { error: e instanceof ImportError ? e.message : `読み込めませんでした（${String(e)}）` });
    }
  };
  /** 1つずつ順に処理する（メモリを使いすぎないため） */
  const enqueue = (job: ImportJob) => { queue.current = queue.current.then(() => runJob(job)); };

  const addFiles = (files: File[], trackId: string, dropSec: number | null) => {
    for (const file of files) {
      const job: ImportJob = { id: ++jobSeq.current, file, trackId, dropSec, pct: 0, step: '順番を待っています', error: null };
      setJobs((js) => [...js, job]);
      enqueue(job);
    }
  };
  const retryJob = (id: number) => {
    const job = jobs.find((j) => j.id === id);
    if (!job) return;
    patchJob(id, { error: null, pct: 0, step: '順番を待っています' });
    enqueue({ ...job, error: null });
  };

  // トラックの高さ：画面に収まるように（スクロールバーを出さない）
  const mainRef = useRef<HTMLDivElement>(null);
  const [mainH, setMainH] = useState(400);
  useEffect(() => {
    const el = mainRef.current!;
    const ro = new ResizeObserver(() => setMainH(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const trackH = Math.max(56, Math.min(110, Math.floor((mainH - RULER_H) / Math.max(1, tracks.length))));

  const moveTrack = (id: string, dir: -1 | 1) => {
    const ids = tracks.map((t) => t.id);
    const i = ids.indexOf(id), j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    edit([{ type: 'reorderTracks', trackIds: ids }]);
  };

  return (
    <div className="app">
      <TopBar
        playing={playing} interrupted={interrupted} pos={pos} bpm={bpm} timeSig={project.timeSig} local={local}
        canUndo={canUndo} canRedo={canRedo}
        onPlay={() => void togglePlay()} onHome={() => seek(0)}
        onTempoDraft={setTempoDraft}
        onTempoCommit={() => { if (tempoDraft !== null && tempoDraft !== project.bpm) edit([{ type: 'setTempo', bpm: tempoDraft }]); setTempoDraft(null); }}
        onTempo={(v) => edit([{ type: 'setTempo', bpm: v }])}
        onTimeSig={(num, den) => edit([{ type: 'setTimeSig', timeSig: { num, den } }])}
        setLocal={setLocal}
        onZoom={(f) => setView((v) => {
          const center = v.scrollSec + 400 / v.pxPerSec;
          const z = clampZoom(v.pxPerSec * f);
          return { pxPerSec: z, scrollSec: center - 400 / z };
        })}
        onUndo={() => store.undo()} onRedo={() => store.redo()}
      />
      <div className="main" ref={mainRef}>
        <TrackHeaders
          tracks={tracks} trackH={trackH} mix={mixOf}
          setMix={(id, m) => setLocal((l) => ({ ...l, tracks: { ...l.tracks, [id]: m } }))}
          onRename={(id, name) => edit([{ type: 'renameTrack', trackId: id, name }])}
          onMove={moveTrack}
          onDelete={(id) => {
            const t = tracks.find((x) => x.id === id)!;
            const n = project.clips.filter((c) => c.trackId === id).length;
            setConfirm({ title: `トラック「${t.name}」を消しますか？`, body: n ? `中のクリップ ${n} 個も消えます。「元に戻す」で戻せます。` : '「元に戻す」で戻せます。', ok: '消す', run: () => edit([{ type: 'deleteTrack', trackId: id }]) });
          }}
          onAddFiles={(id, files) => addFiles(files, id, null)}
          onAddTrack={() => edit([{ type: 'addTrack', track: { id: makeId('t_'), name: `パート${tracks.length + 1}`, order: tracks.length } }])}
          canAddTrack={tracks.length < MAX_TRACKS}
        />
        <Timeline
          project={project} bpm={bpm} tracks={tracks} media={store.media} trackH={trackH} view={view} setView={setView}
          selectedId={selectedId} onSelect={setSelectedId} snap={local.snap}
          getPlayhead={() => engine.position()} playing={playing} onSeek={seek}
          onMoveClip={(clipId, startSec, trackId) => edit([{ type: 'moveClip', clipId, startSec, trackId }])}
          onSetOnset={(assetId, onsetSec) => edit([{ type: 'setOnset', assetId, onsetSec }])}
          onDropFiles={(files, trackId, sec) => addFiles(files, trackId, sec)}
          onLockedDrag={() => toasts.push('ロック中のクリップは動かせません。鍵のボタンで外せます。', 'warn')}
        />
      </div>
      <ClipPanel key={selected?.id ?? 'none'} clip={selected} asset={selectedAsset} bpm={project.bpm} beatsPerBar={project.timeSig.num}
        onMove={moveSelected} onNudge={nudge}
        onLock={(locked) => selected && edit([{ type: 'setClipLock', clipId: selected.id, locked }])}
        onRename={(name) => selected && edit([{ type: 'renameClip', clipId: selected.id, name }])}
        onDelete={askDeleteClip} />
      {interrupted && <div className="banner">音が止められました（電話・ほかのアプリなど）。「▶ 再開」を押すと続きから鳴ります。</div>}
      <ImportJobs jobs={jobs} onRetry={retryJob} onClose={(id) => setJobs((js) => js.filter((j) => j.id !== id))} />
      <Toasts items={toasts.items} />
      <ConfirmDialog open={!!confirm} title={confirm?.title ?? ''} body={confirm?.body} okLabel={confirm?.ok ?? ''}
        onOk={() => { confirm?.run(); setConfirm(null); }} onCancel={() => setConfirm(null)} />
    </div>
  );
}
