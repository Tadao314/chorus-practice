// 作業順 3 の確認用画面：サーバーなしで、手元のファイルだけで鳴らす。
// 本番のタイムライン画面（作業順 4）ができたら置き換える。

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PlaybackEngine, type EngineClip } from '../audio/engine';
import { formatBarBeat, formatMinSec, songEndSec, type TrackMix } from '../audio/plan';

type DevClip = { id: string; name: string; startSec: number; buffer: AudioBuffer };
type DevTrack = { id: string; name: string; clips: DevClip[]; mix: TrackMix };

const PART_NAMES = ['ソプラノ', 'アルト', 'テノール', 'バス', 'パート5', 'パート6', '伴奏', 'その他'];
const MAX_TRACKS = 8;
const rid = () => Math.random().toString(36).slice(2, 10);

export function DevPlayer() {
  const [tracks, setTracks] = useState<DevTrack[]>(() => PART_NAMES.slice(0, 3).map((name) => newTrack(name)));
  const [bpm, setBpm] = useState(120);
  const [beatsPerBar, setBeatsPerBar] = useState(4);
  const [master, setMaster] = useState(1);
  const [click, setClick] = useState({ on: true, volume: 0.6 });
  const [playing, setPlaying] = useState(false);
  const [interrupted, setInterrupted] = useState(false);
  const [pos, setPos] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  const engineRef = useRef<PlaybackEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new PlaybackEngine({
      onStateChange: (s) => setPlaying(s === 'playing'),
      onInterrupted: () => setInterrupted(true),
      onEnded: () => setPos(engineRef.current!.position()),
    });
  }
  const engine = engineRef.current;
  useEffect(() => () => engine.dispose(), [engine]);

  // 曲の中身と音量をエンジンへ渡す
  const engineClips = useMemo<EngineClip[]>(
    () => tracks.flatMap((t) => t.clips.map((c) => ({ id: c.id, trackId: t.id, startSec: c.startSec, buffer: c.buffer }))),
    [tracks],
  );
  useEffect(() => { engine.setSong({ bpm, beatsPerBar, clips: engineClips }); }, [engine, bpm, beatsPerBar, engineClips]);
  useEffect(() => {
    engine.setMix({ master, click, tracks: Object.fromEntries(tracks.map((t) => [t.id, t.mix])) });
  }, [engine, master, click, tracks]);

  // 再生位置の表示（E-08）
  useEffect(() => {
    let raf = 0;
    const loop = () => { setPos(engine.position()); raf = requestAnimationFrame(loop); };
    if (playing) raf = requestAnimationFrame(loop);
    else setPos(engine.position());
    return () => cancelAnimationFrame(raf);
  }, [engine, playing]);

  const end = songEndSec(engineClips.map((c) => ({ startSec: c.startSec, durSec: c.buffer.duration })));
  const seekMax = Math.max(10, Math.ceil((end ?? 0) + 2));

  const togglePlay = useCallback(async () => {
    setError(null);
    try {
      if (engine.playing) engine.stop();
      else { setInterrupted(false); await engine.play(); }
    } catch (e) { setError('再生できませんでした：' + String(e)); }
  }, [engine]);
  const toStart = useCallback(() => { engine.seek(0); setPos(engine.position()); }, [engine]);

  // U-22：スペース＝再生/停止、Home＝先頭へ（入力欄にいる時は除く）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, select, textarea')) return;
      if (e.code === 'Space') { e.preventDefault(); void togglePlay(); }
      else if (e.code === 'Home') { e.preventDefault(); toStart(); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [togglePlay, toStart]);

  const updateTrack = (id: string, f: (t: DevTrack) => DevTrack) => setTracks((ts) => ts.map((t) => (t.id === id ? f(t) : t)));

  async function addFiles(trackId: string, files: FileList | File[]) {
    setError(null);
    for (const file of Array.from(files)) {
      try {
        const buffer = await engine.decode(await file.arrayBuffer());
        updateTrack(trackId, (t) => ({ ...t, clips: [...t.clips, { id: rid(), name: file.name, startSec: 0, buffer }] }));
      } catch {
        setError(`「${file.name}」は読めませんでした。WAVかMP3で書き出してください。`); // I-01
      }
    }
  }

  /** 確認用の試験音：頭に0.300秒の無音、そのあと0.5秒ごとに短い音が8回（T-08 の形） */
  function addTestTone(trackId: string) {
    const ctx = engine.context();
    const sr = ctx.sampleRate, dur = 4.5;
    const buf = ctx.createBuffer(1, Math.round(sr * dur), sr);
    const d = buf.getChannelData(0);
    const idx = tracks.findIndex((t) => t.id === trackId);
    const f = 330 * Math.pow(2, idx / 4);
    for (let n = 0; n < 8; n++) {
      const s0 = Math.round((0.3 + n * 0.5) * sr);
      for (let i = 0; i < 0.25 * sr && s0 + i < d.length; i++) d[s0 + i] = 0.35 * Math.sin(2 * Math.PI * f * i / sr) * Math.exp(-i / (0.08 * sr));
    }
    updateTrack(trackId, (t) => ({ ...t, clips: [...t.clips, { id: rid(), name: '試験音（頭0.300秒の無音）', startSec: 0, buffer: buf }] }));
  }

  return (
    <div className="dev">
      <div>
        <h1>再生エンジンの確認（作業順 3）</h1>
        <p className="note">サーバーにはつながず、この端末のファイルだけで鳴らします。トラックにファイルをドロップするか「ファイルを選ぶ」で入れ、開始位置をミリ秒で直せます。音量・M・S はこの端末だけに効きます（D-02）。</p>
      </div>

      <div className="bar">
        <button className="primary" onClick={() => void togglePlay()} aria-label={playing ? '停止' : '再生'}>
          {playing ? '■ 停止' : interrupted ? '▶ 再開' : '▶ 再生'}
        </button>
        <button onClick={toStart}>⏮ 先頭へ</button>
        <div className="pos">{formatBarBeat(pos, bpm, beatsPerBar)}<small>{formatMinSec(pos)}</small></div>
        <label>テンポ <input type="number" min={20} max={300} value={bpm} onChange={(e) => setBpm(clampNum(e.target.valueAsNumber, 20, 300, bpm))} /></label>
        <label>拍子 <input type="number" min={1} max={32} value={beatsPerBar} onChange={(e) => setBeatsPerBar(Math.round(clampNum(e.target.valueAsNumber, 1, 32, beatsPerBar)))} style={{ width: '4em' }} /> /4</label>
        <label><input type="checkbox" checked={click.on} onChange={(e) => setClick({ ...click, on: e.target.checked })} /> クリック</label>
        <label>クリック音量 <input type="range" min={0} max={1.5} step={0.01} value={click.volume} onChange={(e) => setClick({ ...click, volume: e.target.valueAsNumber })} /></label>
        <label>全体の音量 <input type="range" min={0} max={1.5} step={0.01} value={master} onChange={(e) => setMaster(e.target.valueAsNumber)} /></label>
        <div className="seek">
          <span className="note">位置</span>
          <input type="range" min={0} max={seekMax} step={0.01} value={Math.min(pos, seekMax)}
            onChange={(e) => { engine.seek(e.target.valueAsNumber); setPos(engine.position()); }} aria-label="再生位置" />
          <span className="note">{end === null ? 'クリップなし' : `終わり ${formatMinSec(end)}`}</span>
        </div>
      </div>

      {interrupted && <div className="alert">音が止められました（電話・ほかのアプリなど）。「▶ 再開」を押すと続きから鳴ります。</div>}
      {error && <div className="alert">{error}</div>}

      <div className="tracks">
        {tracks.map((t) => (
          <div key={t.id} className={'track' + (dropTarget === t.id ? ' drop' : '')}
            onDragOver={(e) => { e.preventDefault(); setDropTarget(t.id); }}
            onDragLeave={() => setDropTarget(null)}
            onDrop={(e) => { e.preventDefault(); setDropTarget(null); void addFiles(t.id, e.dataTransfer.files); }}>
            <div className="name" title={t.name}>{t.name}</div>
            <div className="clips">
              {t.clips.map((c) => (
                <span key={c.id} className="clip">
                  <span className="fname" title={c.name}>{c.name}</span>
                  <input type="number" step={1} value={Math.round(c.startSec * 1000)} aria-label="開始位置（ミリ秒）"
                    onChange={(e) => {
                      const ms = e.target.valueAsNumber;
                      if (Number.isFinite(ms)) updateTrack(t.id, (tr) => ({ ...tr, clips: tr.clips.map((x) => (x.id === c.id ? { ...x, startSec: ms / 1000 } : x)) }));
                    }} />ms
                  <button onClick={() => updateTrack(t.id, (tr) => ({ ...tr, clips: tr.clips.filter((x) => x.id !== c.id) }))} aria-label="クリップを外す">×</button>
                </span>
              ))}
              <label className="note"><input type="file" accept="audio/*" multiple hidden onChange={(e) => { if (e.target.files) void addFiles(t.id, e.target.files); e.target.value = ''; }} />
                <span role="button" style={{ textDecoration: 'underline', cursor: 'pointer' }}>ファイルを選ぶ</span></label>
              <button onClick={() => addTestTone(t.id)}>試験音</button>
            </div>
            <div className="mix">
              <input type="range" min={0} max={1.5} step={0.01} value={t.mix.volume} aria-label={`${t.name}の音量`}
                onChange={(e) => updateTrack(t.id, (tr) => ({ ...tr, mix: { ...tr.mix, volume: e.target.valueAsNumber } }))} />
              <button className="mute" aria-pressed={t.mix.mute} title="ミュート（消音）"
                onClick={() => updateTrack(t.id, (tr) => ({ ...tr, mix: { ...tr.mix, mute: !tr.mix.mute } }))}>M</button>
              <button className="solo" aria-pressed={t.mix.solo} title="ソロ（これだけ聴く）"
                onClick={() => updateTrack(t.id, (tr) => ({ ...tr, mix: { ...tr.mix, solo: !tr.mix.solo } }))}>S</button>
            </div>
          </div>
        ))}
        <div>
          <button disabled={tracks.length >= MAX_TRACKS} onClick={() => setTracks((ts) => [...ts, newTrack(PART_NAMES[ts.length] ?? `パート${ts.length + 1}`)])}>＋ トラックを足す</button>
        </div>
      </div>
    </div>
  );
}

function newTrack(name: string): DevTrack {
  return { id: rid(), name, clips: [], mix: { volume: 1, mute: false, solo: false } };
}
function clampNum(v: number, min: number, max: number, fallback: number) {
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
}
