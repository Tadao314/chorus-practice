// 再生エンジン（7章）。全クリップとクリックを1つの AudioContext の時計に予約して鳴らす。
//
//   クリップの AudioBufferSourceNode → トラックの GainNode → 全体の GainNode → 出力
//   クリックの音                    → クリックの GainNode ↗            （M-07：ソロ・ミュートの影響なし）

import { beatsInWindow, clampVolume, planClip, playheadSec, songEndSec, trackGains, type TrackMix } from './plan';

export type EngineClip = { id: string; trackId: string; startSec: number; buffer: AudioBuffer };
export type EngineSong = { bpm: number; beatsPerBar: number; clips: EngineClip[] };
export type EngineMix = {
  master: number;
  click: { on: boolean; volume: number };
  tracks: Record<string, TrackMix>;
};
export type EngineState = 'idle' | 'playing';
/** Z-02：音が止められた（iPhone の割り込みなど）。画面は再生ボタンを「再開」にする */
export type EngineListener = {
  onStateChange?: (s: EngineState) => void;
  onInterrupted?: (ctxState: string) => void;
  onEnded?: () => void;
};

const START_DELAY = 0.1; // E-04：t0 = currentTime + 0.1
const LOOKAHEAD = 0.1; // E-07：100ms 先まで
const TICK_MS = 25; // E-07：25ms ごと
const RAMP = 0.015; // E-06：音量の変化にかける時定数（秒）

export class PlaybackEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private clickBus: GainNode | null = null;
  private trackBus = new Map<string, GainNode>();
  private sources: AudioBufferSourceNode[] = [];
  private song: EngineSong = { bpm: 120, beatsPerBar: 4, clips: [] };
  private mix: EngineMix = { master: 1, click: { on: false, volume: 0.6 }, tracks: {} };
  private state: EngineState = 'idle';
  private p0 = 0; // 再生を始めたタイムライン上の秒
  private t0 = 0; // その瞬間のオーディオ時計
  private nextBeatK = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private stoppedPos = 0;

  constructor(private listener: EngineListener = {}) {}

  /** AudioContext を用意する。E-02 の設定は AudioContext を作る前に行う。作るだけなら操作の前でもよい（停止状態で始まる） */
  context(): AudioContext {
    if (this.ctx) return this.ctx;
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) {
      try { nav.audioSession.type = 'playback'; } catch { /* 無いブラウザでは何もしない */ }
    }
    const ctx = new AudioContext({ latencyHint: 'playback' });
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    this.clickBus = ctx.createGain();
    this.clickBus.connect(this.master);
    ctx.onstatechange = () => {
      if (this.state === 'playing' && (ctx.state as string) !== 'running') {
        // Z-02：勝手には鳴らし直さない。止めて画面に知らせる
        const pos = this.position();
        this.halt(pos);
        this.listener.onInterrupted?.(ctx.state);
      }
    };
    this.applyMix(true);
    return ctx;
  }

  /** E-09：その端末の AudioContext のサンプルレートで読む */
  async decode(bytes: ArrayBuffer): Promise<AudioBuffer> {
    return this.context().decodeAudioData(bytes);
  }

  get playing() { return this.state === 'playing'; }
  get sampleRate() { return this.ctx?.sampleRate ?? null; }

  setSong(song: EngineSong) {
    this.song = song;
    if (this.playing) this.restart();
  }

  setMix(mix: EngineMix) {
    this.mix = mix;
    this.applyMix(false);
  }

  /** E-01・W-09：必ずユーザー操作の中から呼ぶ */
  async play(fromSec = this.stoppedPos) {
    const ctx = this.context();
    if (ctx.state !== 'running') await ctx.resume();
    // 最後まで鳴り終わった位置から押されたら、頭から鳴らす（終わりの先ではクリックしか鳴らないため）
    const end = songEndSec(this.song.clips.map((c) => ({ startSec: c.startSec, durSec: c.buffer.duration })));
    this.startAt(end !== null && fromSec >= end ? 0 : fromSec);
  }

  stop() {
    if (!this.playing) return;
    this.halt(this.position());
  }

  /** 位置を移す。再生中なら新しい位置から鳴らし直す（E-05、U-07） */
  seek(sec: number) {
    if (this.playing) this.startAt(sec);
    else this.stoppedPos = sec;
  }

  /** 録音（15章）：いま鳴らしている再生の始まり（タイムライン p0 を、オーディオの時計 t0 に鳴らした） */
  timing(): { p0: number; t0: number } | null {
    return this.playing ? { p0: this.p0, t0: this.t0 } : null;
  }

  /** 画面に出す再生位置（E-08） */
  position(): number {
    if (!this.playing || !this.ctx) return this.stoppedPos;
    const lat = (this.ctx as AudioContext & { outputLatency?: number }).outputLatency ?? 0;
    return playheadSec(this.p0, this.t0, this.ctx.currentTime, lat);
  }

  dispose() {
    this.halt(this.stoppedPos);
    void this.ctx?.close();
    this.ctx = null;
    this.trackBus.clear();
  }

  // ---- 内部 ----

  private restart() { this.startAt(this.position()); }

  private startAt(p: number) {
    const ctx = this.context();
    this.killSources();
    this.resetClickBus();
    this.p0 = p;
    this.t0 = ctx.currentTime + START_DELAY;
    for (const c of this.song.clips) {
      const pl = planClip({ startSec: c.startSec, durSec: c.buffer.duration }, p, this.t0);
      if (!pl) continue;
      const src = ctx.createBufferSource();
      src.buffer = c.buffer;
      src.connect(this.bus(c.trackId));
      src.start(pl.when, pl.offset);
      this.sources.push(src);
    }
    this.nextBeatK = Math.max(0, Math.ceil(p / (60 / this.song.bpm) - 1e-9));
    this.setState('playing');
    if (this.timer) clearInterval(this.timer);
    this.tick();
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  /** E-07 の先読みと E-10 の自動停止 */
  private tick() {
    const ctx = this.ctx;
    if (!ctx || !this.playing) return;
    const end = songEndSec(this.song.clips.map((c) => ({ startSec: c.startSec, durSec: c.buffer.duration })));
    const nowTl = this.p0 + (ctx.currentTime - this.t0); // 鳴っている所（遅れを引く前）
    if (end !== null && nowTl >= end && end > this.p0) {
      this.halt(end);
      this.listener.onEnded?.();
      return;
    }
    // オーディオ時計で currentTime + LOOKAHEAD までに来る拍を予約する
    const horizonTl = this.p0 + (ctx.currentTime + LOOKAHEAD - this.t0);
    const spb = 60 / this.song.bpm;
    const from = this.nextBeatK * spb;
    const limit = end === null ? horizonTl : Math.min(horizonTl, end);
    for (const b of beatsInWindow(this.song.bpm, this.song.beatsPerBar, from, limit)) {
      const when = this.t0 + (b.sec - this.p0);
      if (when >= ctx.currentTime) this.click(when, b.accent);
      this.nextBeatK = b.k + 1;
    }
  }

  /** 短いサイン波＋減衰。小節頭は高い音（E-07） */
  private click(when: number, accent: boolean) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.frequency.value = accent ? 1600 : 1000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(accent ? 0.9 : 0.6, when + 0.001);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.04);
    osc.connect(g).connect(this.clickBus!);
    osc.start(when);
    osc.stop(when + 0.05);
    osc.onended = () => { osc.disconnect(); g.disconnect(); };
  }

  private bus(trackId: string): GainNode {
    let g = this.trackBus.get(trackId);
    if (!g) {
      const ctx = this.context();
      g = ctx.createGain();
      g.gain.value = trackGains(this.mix.tracks)[trackId] ?? 1;
      g.connect(this.master!);
      this.trackBus.set(trackId, g);
    }
    return g;
  }

  /** E-06：再生中は補間で変える。instant は作った直後など */
  private applyMix(instant: boolean) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.clickBus) return;
    const set = (p: AudioParam, v: number) => {
      if (instant) { p.value = v; return; }
      p.cancelScheduledValues(ctx.currentTime);
      p.setTargetAtTime(v, ctx.currentTime, RAMP);
    };
    set(this.master.gain, clampVolume(this.mix.master));
    set(this.clickBus.gain, this.mix.click.on ? clampVolume(this.mix.click.volume) : 0);
    const gains = trackGains(this.mix.tracks);
    for (const [id, g] of this.trackBus) set(g.gain, gains[id] ?? 1);
  }

  /** 先に予約したクリックも鳴らさないよう、クリックのバスを切って作り直す */
  private resetClickBus() {
    if (!this.ctx || !this.clickBus) return;
    this.clickBus.disconnect();
    this.clickBus = this.ctx.createGain();
    this.clickBus.gain.value = this.mix.click.on ? clampVolume(this.mix.click.volume) : 0;
    this.clickBus.connect(this.master!);
  }

  private killSources() {
    for (const s of this.sources) { try { s.stop(); } catch { /* まだ始まっていない等 */ } s.disconnect(); }
    this.sources = [];
  }

  private halt(pos: number) {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    this.killSources();
    this.resetClickBus();
    this.stoppedPos = pos;
    this.setState('idle');
  }

  private setState(s: EngineState) {
    if (this.state === s) return;
    this.state = s;
    this.listener.onStateChange?.(s);
  }
}
