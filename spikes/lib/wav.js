// 16bit PCM WAV の書き出し（I-02 の 4）。-1〜1 を超える値は切り詰める。
export function encodeWav16(channels, sampleRate) {
  const nch = channels.length;
  const frames = channels[0].length;
  const dataBytes = frames * nch * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + dataBytes, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, nch, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * nch * 2, true);
  v.setUint16(32, nch * 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, dataBytes, true);
  const out = new Int16Array(buf, 44, frames * nch);
  for (let i = 0, o = 0; i < frames; i++) {
    for (let c = 0; c < nch; c++, o++) {
      let x = channels[c][i];
      x = x > 1 ? 1 : x < -1 ? -1 : x;
      out[o] = x < 0 ? Math.round(x * 32768) : Math.round(x * 32767);
    }
  }
  return buf;
}
