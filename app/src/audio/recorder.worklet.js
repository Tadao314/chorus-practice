// 録音用の AudioWorklet（R-01）。マイクの PCM をそのまま受け取り、塊ごとにメインへ送る。
// MediaRecorder は圧縮して書き出すので、頭のずれ（I-04）が入りうる。こちらは圧縮しない。
// 各塊には、その最初のサンプルのフレーム番号（currentFrame）を付ける。これでオーディオの時計と位置を合わせる。

const CHUNK = 4096;

class RecorderProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.recording = false;
    this.buf = new Float32Array(CHUNK);
    this.fill = 0;
    this.bufStart = 0;
    this.port.onmessage = (e) => {
      if (e.data === 'start') { this.recording = true; this.fill = 0; }
      else if (e.data === 'stop') { this.flush(); this.recording = false; this.port.postMessage({ type: 'stopped' }); }
    };
  }
  flush() {
    if (this.fill > 0) this.port.postMessage({ type: 'chunk', startFrame: this.bufStart, data: this.buf.slice(0, this.fill) });
    this.fill = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (!this.recording || !input || input.length === 0) return true;
    const n = input[0].length;
    for (let i = 0; i < n; i++) {
      if (this.fill === 0) this.bufStart = currentFrame + i;
      let v = 0;
      for (let c = 0; c < input.length; c++) v += input[c][i];
      this.buf[this.fill++] = v / input.length; // モノラルにまとめる
      if (this.fill === CHUNK) this.flush();
    }
    return true;
  }
}

registerProcessor('chorus-recorder', RecorderProcessor);
