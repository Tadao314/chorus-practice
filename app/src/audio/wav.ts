// 16bit PCM の WAV の書き出しと読み込み（I-02 の 4、T-18）。

/** −1.0〜1.0 を超える値は切り詰める。チャンネルは交互に並べる */
export function encodeWav16(channels: Float32Array[], sampleRate: number): Uint8Array {
  const nch = channels.length;
  const frames = channels[0]?.length ?? 0;
  const dataBytes = frames * nch * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + dataBytes, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, nch, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * nch * 2, true);
  v.setUint16(32, nch * 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, dataBytes, true);
  let o = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < nch; c++, o += 2) {
      let x = channels[c]![i]!;
      x = x > 1 ? 1 : x < -1 ? -1 : x; // 切り詰め
      v.setInt16(o, x < 0 ? Math.round(x * 32768) : Math.round(x * 32767), true);
    }
  }
  return new Uint8Array(buf);
}

export type ParsedWav = { sampleRate: number; channels: Float32Array[]; frames: number };

/** 16bit PCM の WAV を読む（このアプリが書いた形。ほかのチャンクは読み飛ばす） */
export function parseWav16(bytes: Uint8Array): ParsedWav {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  if (bytes.length < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('WAVではありません');
  let o = 12, nch = 0, sr = 0, bits = 0, fmtOk = false;
  while (o + 8 <= bytes.length) {
    const id = tag(o), size = v.getUint32(o + 4, true), body = o + 8;
    if (id === 'fmt ') {
      const format = v.getUint16(body, true);
      nch = v.getUint16(body + 2, true); sr = v.getUint32(body + 4, true); bits = v.getUint16(body + 14, true);
      fmtOk = (format === 1 || format === 0xfffe) && bits === 16;
    } else if (id === 'data') {
      if (!fmtOk || nch === 0) throw new Error('16bit PCM ではありません');
      const len = Math.min(size, bytes.length - body);
      const frames = Math.floor(len / (2 * nch));
      const channels = Array.from({ length: nch }, () => new Float32Array(frames));
      for (let i = 0, p = body; i < frames; i++) {
        for (let c = 0; c < nch; c++, p += 2) { const s = v.getInt16(p, true); channels[c]![i] = s < 0 ? s / 32768 : s / 32767; }
      }
      return { sampleRate: sr, channels, frames };
    }
    o = body + size + (size & 1);
  }
  throw new Error('音のデータが見つかりません');
}
