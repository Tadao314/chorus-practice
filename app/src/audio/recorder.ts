// 15章 録音（R-01・R-02）。再生と同じ AudioContext でマイクを録るので、時計がそろう。

import workletUrl from './recorder.worklet.js?url';
import { CLICK_GAP_SEC } from './latency';

export type Take = { samples: Float32Array; sampleRate: number; firstSampleTime: number };

type AudioSessionNav = Navigator & { audioSession?: { type: string } };

export class MicRecorder {
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private node: AudioWorkletNode | null = null;
  private chunks: { startFrame: number; data: Float32Array }[] = [];
  private stopped: (() => void) | null = null;
  private static loaded = new WeakSet<BaseAudioContext>();

  constructor(private ctx: AudioContext) {}

  /** マイクを開く。ユーザー操作の中から呼ぶ。iPhone では録音できる種類に切り替える */
  async open(deviceId?: string) {
    const nav = navigator as AudioSessionNav;
    if (nav.audioSession) { try { nav.audioSession.type = 'play-and-record'; } catch { /* 無ければ何もしない */ } }
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('このブラウザでは録音できません（https で開いているか確かめてください）');
    // R-02：会話向けの自動処理を切る
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1,
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      },
    });
    if (!MicRecorder.loaded.has(this.ctx)) {
      await this.ctx.audioWorklet.addModule(workletUrl);
      MicRecorder.loaded.add(this.ctx);
    }
    this.source = this.ctx.createMediaStreamSource(this.stream);
    this.node = new AudioWorkletNode(this.ctx, 'chorus-recorder', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
    this.node.port.onmessage = (e: MessageEvent<{ type: string; startFrame?: number; data?: Float32Array }>) => {
      if (e.data.type === 'chunk') this.chunks.push({ startFrame: e.data.startFrame!, data: e.data.data! });
      else if (e.data.type === 'stopped') { this.stopped?.(); this.stopped = null; }
    };
    this.source.connect(this.node);
    // 出力は無音。つながないと処理されないブラウザがあるので、出力先にはつなぐ（マイクの音は鳴らさない）
    const mute = this.ctx.createGain();
    mute.gain.value = 0;
    this.node.connect(mute).connect(this.ctx.destination);
  }

  /** マイクの遅れ（取れるブラウザだけ） */
  inputLatency(): number | undefined {
    const s = this.stream?.getAudioTracks()[0]?.getSettings() as (MediaTrackSettings & { latency?: number }) | undefined;
    return s?.latency;
  }
  label(): string { return this.stream?.getAudioTracks()[0]?.label ?? ''; }

  start() { this.chunks = []; this.node?.port.postMessage('start'); }

  async stop(): Promise<Take> {
    if (!this.node) throw new Error('マイクが開いていません');
    const done = new Promise<void>((r) => { this.stopped = r; });
    this.node.port.postMessage('stop');
    await Promise.race([done, new Promise((r) => setTimeout(r, 1000))]);
    const sr = this.ctx.sampleRate;
    if (this.chunks.length === 0) return { samples: new Float32Array(0), sampleRate: sr, firstSampleTime: this.ctx.currentTime };
    const first = this.chunks[0]!.startFrame;
    const last = this.chunks[this.chunks.length - 1]!;
    const total = last.startFrame + last.data.length - first;
    const samples = new Float32Array(total);
    for (const c of this.chunks) samples.set(c.data, c.startFrame - first); // 抜けがあれば無音のまま
    this.chunks = [];
    return { samples, sampleRate: sr, firstSampleTime: first / sr };
  }

  close() {
    this.source?.disconnect();
    this.node?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = this.source = this.node = null;
    const nav = navigator as AudioSessionNav;
    if (nav.audioSession) { try { nav.audioSession.type = 'playback'; } catch { /* 無ければ何もしない */ } } // E-02 に戻す
  }
}

/** 補正値の測定：スピーカーからクリックを5回鳴らして、同時に録る（R-03） */
export async function recordClicks(ctx: AudioContext, rec: MicRecorder): Promise<{ take: Take; clickTimes: number[] }> {
  rec.start();
  const t0 = ctx.currentTime + 0.6; // 最初の 0.6 秒で雑音の大きさを見る
  const clickTimes = [0, 1, 2, 3, 4].map((k) => t0 + k * CLICK_GAP_SEC);
  // 小さいスピーカーでも出やすい 2kHz あたりに、立ち上がりのはっきりした短い音を重ねる
  const len = Math.round(ctx.sampleRate * 0.03);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const t = i / ctx.sampleRate;
    d[i] = Math.exp(-t / 0.008) * (0.7 * Math.sin(2 * Math.PI * 2000 * t) + 0.3 * Math.sin(2 * Math.PI * 3100 * t));
  }
  for (const t of clickTimes) {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start(t);
  }
  await new Promise((r) => setTimeout(r, (clickTimes[clickTimes.length - 1]! - ctx.currentTime + 1.0) * 1000));
  return { take: await rec.stop(), clickTimes };
}
