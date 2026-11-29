// 曲の画面（6章）。編集は手元ですぐ反映し、受付窓口へ送る。15秒ごとに他の人の変更を確かめる（B-15）。

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { assetDurationSec, sortTracks, type ApiError, type Op, type Project, type Role } from '@chorus/shared';
import { PlaybackEngine, type EngineClip } from '../audio/engine';
import { estimateBufferBytes, PHONE_BUFFER_WARN_BYTES } from '../audio/plan';
import { DEFAULT_TRACK_MIX, loadLocal, onceFlag, saveLocal, type ProjectLocal } from '../model/localSettings';
import { makeId, ProjectStore, type Sender } from '../model/projectStore';
import { buildPeaks } from '../audio/analysis';
import { parseWav16 } from '../audio/wav';
import { downloadAsset, TransferError, uploadAsset } from '../storage/assets';
import { errorText, type ApiClient } from '../storage/client';
import * as cache from '../storage/cache';
import { buildTargets, clipAnchors, findSnap } from '../snap/snap';
import { ClipPanel } from './ClipPanel';
import { ConfirmDialog, Toasts, useToasts } from './common';
import { baseName, COMPRESSED_NOTE, fileToPcm, ImportError, pcmToAsset, takeToPcm } from './importAudio';
import { ImportJobs, type ImportJob } from './ImportJobs';
import { DriveDialog } from './DriveDialog';
import { fetchDriveFile } from '../storage/drive';
import { dbfs, initialCompensationSec, measureLatency, takeStartSec } from '../audio/latency';
import { MicRecorder, recordClicks } from '../audio/recorder';
import { loadRecSettings, RecordDialog, saveRecSettings, type RecSettings } from './RecordDialog';
import { clampZoom, Timeline } from './Timeline';
import { RULER_H, type View } from './timeline/draw';
import { TopBar } from './TopBar';
import { TrackHeaders } from './TrackHeaders';
import { Downloads, SongHeader } from './SongHeader';
import { isCoarsePointer, useCompact } from './useCompact';

const MAX_TRACKS = 8; // N-03
const POLL_MS = 15000; // B-15

export type SongProps = {
  client: ApiClient; initial: Project; me: { name: string; role: Role };
  /** C-06：通信できない時は、保存した版で再生だけできる */
  offline?: boolean;
  onBack: () => void; onAuthError: (e: ApiError) => void;
};

export function SongScreen({ client, initial, me, onBack, onAuthError, offline = false }: SongProps) {
  const ME = me.name;
  const toasts = useToasts();
  const compact = useCompact();
  const recordingRef = useRef<unknown>(null);
  const stopRecordingRef = useRef<(() => Promise<void>) | null>(null);
  const authErr = (e: ApiError) => { if (e.code === 'bad_key' || e.code === 'revoked') onAuthError(e); };
  const storeRef = useRef<ProjectStore | null>(null);
  if (!storeRef.current) {
    const sender: Sender = async (ops, baseVersion) => {
      const r = await client.call('applyOps', { projectId: initial.id, baseVersion, ops });
      if (!r.ok) { authErr(r.error); return { ok: false, error: r.error }; }
      return { ok: true, project: r.data.project, failed: r.data.failed };
    };
    storeRef.current = new ProjectStore(initial, ME, (f) => {
      const r = f[0]!;
      toasts.push(r.reason === 'locked' ? 'ロック中のクリップは動かせません。'
        : r.reason === 'not_found' ? '他の人が消したものは変えられませんでした。' : `できませんでした：${r.message}`, 'warn');
    }, offline ? null : sender, offline ? () => toasts.push('いまは編集できません（通信できないので、この端末に保存した版を再生しています）。', 'warn') : undefined);
  }
  const store = storeRef.current;
  const { project, canUndo, canRedo, sendState, unsent, mediaVersion, sendError } = useSyncExternalStore(store.subscribe, store.getSnapshot);

  // 各自の設定（D-02）
  const [settings, setLocal] = useState<ProjectLocal>(() => loadLocal(project.id));
  useEffect(() => { const t = setTimeout(() => saveLocal(project.id, settings), 300); return () => clearTimeout(t); }, [project.id, settings]);
  const view: View = { scrollSec: settings.view.scrollSec, pxPerSec: settings.view.zoom };
  const setView = useCallback((f: (v: View) => View) => setLocal((l) => {
    const v = f({ scrollSec: l.view.scrollSec, pxPerSec: l.view.zoom });
    return { ...l, view: { ...l.view, scrollSec: v.scrollSec, zoom: v.pxPerSec } };
  }), []);
  const mixOf = (id: string) => settings.tracks[id] ?? DEFAULT_TRACK_MIX;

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
  }), [project.clips, project.assets, store, mediaVersion]);
  useEffect(() => { engine.setSong({ bpm, beatsPerBar: project.timeSig.num, clips: engineClips }); }, [engine, bpm, project.timeSig.num, engineClips]);
  useEffect(() => {
    engine.setMix({ master: settings.master, click: settings.click, tracks: Object.fromEntries(tracks.map((t) => [t.id, mixOf(t.id)])) });
  }, [engine, settings.master, settings.click, settings.tracks, tracks]);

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

  useEffect(() => {
    if (offline) return;
    const t = setTimeout(() => void cache.saveProject(project), 1000);
    return () => clearTimeout(t);
  }, [project, offline]);

  // ---- 他の人の変更（B-15・U-17）：15秒ごとに版を確かめ、変わっていたら取り直す ----
  const refreshing = useRef(false);
  const refresh = useCallback(async (manual = false) => {
    if (refreshing.current) return;
    refreshing.current = true;
    try {
      const v = await client.call('getVersion', { projectId: initial.id });
      if (!v.ok) { authErr(v.error); if (manual) toasts.push(errorText(v.error), 'warn'); return; }
      if (v.data.version <= store.confirmedVersion) { if (manual) toasts.push('新しい変更はありません。'); return; }
      const g = await client.call('getProject', { projectId: initial.id });
      if (!g.ok) { authErr(g.error); return; }
      if (store.setRemote(g.data.project) && g.data.project.updatedBy !== ME) toasts.push(`${g.data.project.updatedBy}さんが更新しました`);
    } finally { refreshing.current = false; }
  }, [client, initial.id, store, ME]);
  useEffect(() => {
    let t: ReturnType<typeof setInterval> | null = null;
    const start = () => { if (!t && !offline) t = setInterval(() => void refresh(), POLL_MS); };
    const stop = () => { if (t) { clearInterval(t); t = null; } };
    const onVis = () => { if (document.visibilityState === 'visible') { void refresh(); start(); } else stop(); }; // 隠れている間は止める
    document.addEventListener('visibilitychange', onVis);
    if (document.visibilityState === 'visible') start();
    return () => { stop(); document.removeEventListener('visibilitychange', onVis); };
  }, [refresh, offline]);

  // ---- D-13・Z-03：スマホでは、開く前に重さを見積もって警告する ----
  const [heavyOk, setHeavyOk] = useState(() => !isCoarsePointer()
    || estimateBufferBytes(initial.assets.filter((a) => a.state === 'ready'), 48000) <= PHONE_BUFFER_WARN_BYTES);
  const heavyMB = Math.round(estimateBufferBytes(project.assets.filter((a) => a.state === 'ready'), 48000) / 1048576);

  // ---- 音源の受け取り：まだ手元にない音源を順に受け取る（Z-05：進み具合を出す） ----
  const [downloads, setDownloads] = useState<Record<string, { name: string; pct: number; error: string | null }>>({});
  const loadingAssets = useRef(new Set<string>());
  const fetchAsset = useCallback(async (assetId: string) => {
    const asset = store.getSnapshot().project.assets.find((a) => a.id === assetId);
    if (!asset || store.media.has(assetId) || loadingAssets.current.has(assetId)) return;
    loadingAssets.current.add(assetId);
    const set = (pct: number, error: string | null = null) => setDownloads((d) => ({ ...d, [assetId]: { name: asset.originalName, pct, error } }));
    try {
      // 11章：まず端末に保存した分を見る。ハッシュが合わなければ取り直す（C-01）
      let wav = await cache.getAsset(assetId, asset.sha256);
      const fromCache = wav !== null;
      if (!wav) {
        if (offline) throw new Error('この端末に保存されていないので、通信できるまで鳴らせません。');
        set(0);
        wav = await downloadAsset(client, initial.id, asset, (got, total) => set(Math.round((90 * got) / Math.max(1, total))));
        void cache.putAsset(assetId, asset.sha256, wav, initial.id);
      } else {
        void cache.putAsset(assetId, asset.sha256, wav, initial.id).catch(() => {}); // この曲でも使うと覚える
      }
      let peaks = fromCache ? await cache.getPeaks(assetId) : null;
      if (!peaks) {
        const parsed = parseWav16(wav);
        peaks = buildPeaks(parsed.channels, parsed.sampleRate);
        void cache.putPeaks(assetId, peaks);
      }
      const buffer = await engine.decode(wav.slice().buffer);
      store.setMedia(assetId, { buffer, peaks, wav });
      setDownloads((d) => { const { [assetId]: _x, ...rest } = d; void _x; return rest; });
    } catch (e) {
      set(0, e instanceof Error ? e.message : String(e));
    } finally {
      loadingAssets.current.delete(assetId);
    }
  }, [client, initial.id, store, engine, offline]);
  useEffect(() => {
    if (!heavyOk) return;
    const missing = project.assets.filter((a) => a.state === 'ready' && !store.media.has(a.id) && !downloads[a.id]?.error);
    // 1つずつ順に（同時に出す通信は client が2本までに抑える）
    void missing.reduce((p, a) => p.then(() => fetchAsset(a.id)), Promise.resolve());
  }, [project.assets, fetchAsset, heavyOk]);

  // 初回だけの案内（U-05）
  useEffect(() => { if (onceFlag('mix-is-local')) toasts.push('音量・M（ミュート）・S（ソロ）・クリックは、この端末だけに効きます。他の人の聞こえ方は変わりません。', 'info', 7000); }, []);

  const edit = (ops: Op[]) => store.edit(ops);
  const togglePlay = async () => {
    if (recordingRef.current) { void stopRecordingRef.current?.(); return; } // 録音中は録音を止める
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
      // P1-16：Drive のリンクなら、まず受付窓口から受け取る（0〜20%）
      let file = job.file;
      let from = 0;
      if (!file && job.drive) {
        progress(1, 'Drive のファイルを確かめています');
        file = await fetchDriveFile(client, job.drive, (got, total, name) => {
          patchJob(job.id, { name: `Drive：${name}` });
          progress(Math.round((20 * got) / Math.max(1, total)), `Drive から受け取っています（${got}/${total}）`);
        });
        from = 20;
      }
      if (!file && !job.recorded) throw new ImportError('取り込むものがありません。');
      const span = 50 - from;
      const half = (pct: number, step: string) => progress(from + Math.round((pct * span) / 100), step); // 変換で 〜50%、送るので 50〜98%
      const pcm = job.recorded ? job.recorded.pcm : await fileToPcm(file!, half); // R-05：録音は後半（PCM→共有）だけ通す
      const fileName = file?.name ?? job.name;
      const prep = await pcmToAsset(pcm, ME, half);
      // 再生用に読む（E-09：変換後の WAV を、この端末のレートで）
      const same = store.getSnapshot().project.assets.find((a) => a.sha256 === prep.asset.sha256 && a.state === 'ready' && store.media.has(a.id));
      const media = same ? store.media.get(same.id)! : { buffer: await engine.decode(prep.wav.slice().buffer), peaks: prep.peaks, wav: prep.wav };
      const durAsset = same ?? prep.asset;
      let start = job.recorded ? job.recorded.startSec : 0;
      if (job.dropSec !== null && !job.recorded) {
        start = job.dropSec;
        const project = store.getSnapshot().project;
        const anchors = clipAnchors(start, assetDurationSec(durAsset), durAsset.onsetSec, settings.snap);
        const others = project.clips.flatMap((c) => {
          const a = project.assets.find((x) => x.id === c.assetId);
          return a ? [{ startSec: c.startSec, endSec: c.startSec + assetDurationSec(a), onsetSec: a.onsetSec, name: c.name }] : [];
        });
        const r = findSnap(anchors, buildTargets({ bpm: project.bpm, beatsPerBar: project.timeSig.num, pxPerSec: view.pxPerSec, toggles: settings.snap, others, near: anchors.map((a) => a.sec) }), view.pxPerSec, 8);
        if (r) { start += r.deltaSec; toasts.push(`吸い付き：${r.label}`); }
      }
      const clipId = makeId('c_');
      const name = baseName(fileName);
      if (same) {
        // I-10：同じ曲に同じ音源があれば、送らずにそれを使う
        toasts.push(`「${fileName}」と同じ音源がもうあるので、それを使いました。`);
        edit([{ type: 'addClip', clip: { id: clipId, trackId: job.trackId, assetId: same.id, startSec: start, locked: false, name } }]);
      } else {
        // I-09：分けて送り、確定してクリップを作る。確定するまで他の人には見えない
        const up = await uploadAsset(client, project.id, prep, { clipId, trackId: job.trackId, startSec: start, name },
          (sent, total) => progress(50 + Math.round((48 * sent) / Math.max(1, total)), `送っています（${sent}/${total}）`));
        store.setMedia(up.assetId, media);
        void cache.putAsset(up.assetId, prep.asset.sha256, prep.wav, project.id).then(() => cache.putPeaks(up.assetId, prep.peaks));
        store.setRemote(up.project);
        if (up.existing) toasts.push(`「${fileName}」と同じ音源がもうあったので、それを使いました。`);
      }
      setSelectedId(clipId);
      if (pcm.compressed) toasts.push(COMPRESSED_NOTE, 'warn', 8000); // U-10
      if (pcm.madeMono) toasts.push('左右がほぼ同じだったので、モノラルにしました（容量とメモリが半分になります）。', 'info', 5000);
      progress(100, '完了');
      setTimeout(() => setJobs((js) => js.filter((j) => j.id !== job.id)), 800);
    } catch (e) {
      patchJob(job.id, { error: e instanceof ImportError || e instanceof TransferError ? e.message : `読み込めませんでした（${String(e)}）` });
    }
  };
  /** 1つずつ順に処理する（メモリを使いすぎないため） */
  const enqueue = (job: ImportJob) => { queue.current = queue.current.then(() => runJob(job)); };

  const addFiles = (files: File[], trackId: string, dropSec: number | null) => {
    for (const file of files) {
      const job: ImportJob = { id: ++jobSeq.current, name: file.name, file, drive: null, trackId, dropSec, pct: 0, step: '順番を待っています', error: null };
      setJobs((js) => [...js, job]);
      enqueue(job);
    }
  };
  /** P1-16：Drive の共有リンクから（0 秒に置く） */
  const [driveFor, setDriveFor] = useState<string | null>(null);
  const addDrive = (ref: import('@chorus/shared').DriveRef, trackId: string) => {
    const job: ImportJob = { id: ++jobSeq.current, name: 'Google Drive のファイル', file: null, drive: ref, trackId, dropSec: null, pct: 0, step: '順番を待っています', error: null };
    setJobs((js) => [...js, job]);
    enqueue(job);
  };
  // ---- 15章 録音 ----
  const recRef = useRef<MicRecorder | null>(null);
  const [recFor, setRecFor] = useState<string | null>(null); // 準備の画面を開いているトラック
  const [recording, setRecording] = useState<{ trackId: string; p0: number; t0: number; since: number } | null>(null);
  const [recSettings, setRecSettings] = useState<RecSettings>(() => loadRecSettings() ?? { compensationMs: 0, measured: false, measuredAt: null, device: '' });
  const [measuring, setMeasuring] = useState(false);
  const [recMsg, setRecMsg] = useState<string | null>(null);
  const [recElapsed, setRecElapsed] = useState(0);
  const updateRec = (s: RecSettings) => { setRecSettings(s); saveRecSettings(s); };

  const ensureMic = async (): Promise<MicRecorder> => {
    if (recRef.current) return recRef.current;
    const rec = new MicRecorder(engine.context());
    try { await rec.open(); } catch (e) {
      rec.close();
      throw new Error(e instanceof DOMException && e.name === 'NotAllowedError'
        ? 'マイクを使う許可がありません。ブラウザの設定でこのサイトのマイクを許可してください。'
        : `マイクを開けませんでした（${e instanceof Error ? e.message : String(e)}）`);
    }
    recRef.current = rec;
    // まだ測っていない時は、ブラウザの見積もりを初めの値にする（R-03）
    if (!loadRecSettings()) {
      const ctx = engine.context() as AudioContext & { outputLatency?: number };
      updateRec({ compensationMs: Math.round(initialCompensationSec(ctx, rec.inputLatency()) * 1000), measured: false, measuredAt: null, device: rec.label() });
    }
    return rec;
  };
  const closeMic = () => { recRef.current?.close(); recRef.current = null; };

  const openRecord = (trackId: string) => {
    if (offline) { toasts.push('いまは録音できません（通信できません）。', 'warn'); return; }
    setRecMsg(null);
    setRecFor(trackId);
  };
  const measureLatencyNow = async () => {
    setMeasuring(true); setRecMsg(null);
    try {
      engine.stop();
      const rec = await ensureMic();
      const ctx = engine.context();
      if (ctx.state !== 'running') await ctx.resume();
      const { take, clickTimes } = await recordClicks(ctx, rec);
      const r = measureLatency(take.samples, take.sampleRate, take.firstSampleTime, clickTimes);
      if (r.ok) {
        updateRec({ compensationMs: Math.round(r.latencySec * 1000), measured: true, measuredAt: new Date().toISOString(), device: rec.label() });
        toasts.push(`遅れは ${Math.round(r.latencySec * 1000)}ms でした（ばらつき ${(r.spreadSec * 1000).toFixed(1)}ms）。`);
      } else {
        const lv = `（マイク：${rec.label() || '不明'}／ピッの大きさ ${r.info.peaks.map((x) => dbfs(x)).join('・')} dB／静かな時 ${dbfs(r.info.noise)} dB）`;
        setRecMsg((r.reason === 'quiet'
          ? '「ピッ」がマイクに届きませんでした。スピーカーの音量を上げ、マイクをスピーカーに近づけてもう一度試してください。iPhone では、マイクを使う間は音が受話口（耳に当てる所）から小さく出ることがあります。うまく行かない時は、補正値を手で入れても録音できます。'
          : '測るたびに値がばらつきました。静かな所でもう一度試してください。') + lv);
      }
    } catch (e) {
      setRecMsg(e instanceof Error ? e.message : String(e));
    } finally { setMeasuring(false); }
  };
  const startRecording = async (trackId: string) => {
    setRecMsg(null);
    try {
      const rec = await ensureMic();
      setRecFor(null);
      await engine.play(); // いまの再生位置から、他のトラックとクリックを鳴らす
      const timing = engine.timing();
      if (!timing) throw new Error('再生を始められませんでした');
      rec.start();
      setRecording({ trackId, ...timing, since: performance.now() });
    } catch (e) {
      setRecMsg(e instanceof Error ? e.message : String(e));
      setRecFor(trackId);
    }
  };
  const stopRecording = async () => {
    const r = recording;
    const rec = recRef.current;
    if (!r || !rec) return;
    setRecording(null);
    const take = await rec.stop();
    engine.stop();
    closeMic();
    if (take.samples.length < take.sampleRate * 0.2) { toasts.push('録音できませんでした（短すぎるか、マイクの音が届いていません）。', 'warn'); return; }
    // R-03：補正値ぶん前にずらした位置に置く
    const startSec = takeStartSec({ p0: r.p0, t0: r.t0, firstSampleTime: take.firstSampleTime, compensationSec: recSettings.compensationMs / 1000 });
    const now = new Date();
    const name = `録音 ${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`;
    const pcm = await takeToPcm(take.samples, take.sampleRate, `${name}.wav`);
    const job: ImportJob = { id: ++jobSeq.current, name, file: null, drive: null, trackId: r.trackId, dropSec: null, recorded: { pcm, startSec }, pct: 0, step: '順番を待っています', error: null };
    setJobs((js) => [...js, job]);
    enqueue(job);
  };
  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setRecElapsed((performance.now() - recording.since) / 1000), 200);
    return () => clearInterval(t);
  }, [recording]);
  useEffect(() => () => closeMic(), []);
  recordingRef.current = recording;
  stopRecordingRef.current = stopRecording;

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
      <SongHeader title={project.title} mode={client.mode} offline={offline} sendState={sendState} unsent={unsent} sendError={sendError ? errorText(sendError) : null}
        onBack={() => { engine.stop(); onBack(); }} onRename={(title) => edit([{ type: 'renameProject', title }])}
        onRetry={() => store.retry()} onRefresh={() => void refresh(true)} />
      <TopBar
        compact={compact} recording={!!recording} onRecord={() => openRecord(selected?.trackId ?? tracks[0]?.id ?? '')} playing={playing} interrupted={interrupted} pos={pos} bpm={bpm} timeSig={project.timeSig} local={settings}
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
          tracks={tracks} trackH={trackH} compact={compact} mix={mixOf}
          setMix={(id, m) => setLocal((l) => ({ ...l, tracks: { ...l.tracks, [id]: m } }))}
          onRename={(id, name) => edit([{ type: 'renameTrack', trackId: id, name }])}
          onMove={moveTrack}
          onDelete={(id) => {
            const t = tracks.find((x) => x.id === id)!;
            const n = project.clips.filter((c) => c.trackId === id).length;
            setConfirm({ title: `トラック「${t.name}」を消しますか？`, body: n ? `中のクリップ ${n} 個も消えます。「元に戻す」で戻せます。` : '「元に戻す」で戻せます。', ok: '消す', run: () => edit([{ type: 'deleteTrack', trackId: id }]) });
          }}
          onAddFiles={(id, files) => addFiles(files, id, null)}
          onAddDrive={(id) => { if (offline) toasts.push('いまは取り込めません（通信できません）。', 'warn'); else setDriveFor(id); }}
          onAddTrack={() => edit([{ type: 'addTrack', track: { id: makeId('t_'), name: `パート${tracks.length + 1}`, order: tracks.length } }])}
          canAddTrack={tracks.length < MAX_TRACKS}
        />
        <Timeline
          project={project} bpm={bpm} tracks={tracks} media={store.media} trackH={trackH} view={view} setView={setView}
          selectedId={selectedId} onSelect={setSelectedId} snap={settings.snap}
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
        onDelete={askDeleteClip} compact={compact} />
      {interrupted && <div className="banner">音が止められました（電話・ほかのアプリなど）。「▶ 再開」を押すと続きから鳴ります。</div>}
      <Downloads items={downloads} onRetry={(id) => { setDownloads((d) => { const { [id]: _x, ...r } = d; void _x; return r; }); void fetchAsset(id); }} />
      <ImportJobs jobs={jobs} onRetry={retryJob} onClose={(id) => setJobs((js) => js.filter((j) => j.id !== id))} />
      <Toasts items={toasts.items} />
      {recFor && <RecordDialog tracks={tracks} trackId={recFor} settings={recSettings} measuring={measuring} message={recMsg}
        onChangeComp={(ms) => updateRec({ ...recSettings, compensationMs: Math.round(ms), measured: false })}
        onMeasure={() => void measureLatencyNow()} onStart={(id) => void startRecording(id)}
        onCancel={() => { setRecFor(null); if (!recording) closeMic(); }} />}
      {recording && (
        <div className="recbar" role="status">
          <span className="recdot" />録音中 {Math.floor(recElapsed / 60)}:{String(Math.floor(recElapsed % 60)).padStart(2, '0')}（{tracks.find((t) => t.id === recording.trackId)?.name}）
          <button className="rec" onClick={() => void stopRecording()}>■ 録音を止める</button>
        </div>
      )}
      {driveFor && <DriveDialog tracks={tracks} trackId={driveFor} onCancel={() => setDriveFor(null)}
        onOk={(ref, trackId) => { setDriveFor(null); addDrive(ref, trackId); }} />}
      <ConfirmDialog open={!heavyOk} title="この曲はスマホでは重すぎるかもしれません" okLabel="それでも開く"
        body={`音源をすべて読み込むと約${heavyMB}MBのメモリを使います（目安は800MBまで）。途中で止まったり、ページが読み込み直されたりすることがあります。PCで開くのがおすすめです。`}
        onOk={() => setHeavyOk(true)} onCancel={() => { engine.stop(); onBack(); }} />
      <ConfirmDialog open={!!confirm} title={confirm?.title ?? ''} body={confirm?.body} okLabel={confirm?.ok ?? ''}
        onOk={() => { confirm?.run(); setConfirm(null); }} onCancel={() => setConfirm(null)} />
    </div>
  );
}
