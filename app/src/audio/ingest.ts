// 8章 取り込み処理の、画面と Web Audio に依らない部分（I-03・I-07・I-08・I-10）。
// R-06：「ファイル→PCM」と「PCM→共有」の2段に分ける。ここは「PCM→共有」側の部品。

/** I-07：変換後の WAV は 200MB まで（48kHz・16bit でモノラル約34分、ステレオ約17分） */
export const MAX_WAV_BYTES = 200 * 1000 * 1000;
/** I-08：8MB ずつに分ける（Z-01） */
export const PART_BYTES = 8 * 1024 * 1024;
export const TARGET_RATE = 48000;

const SQRT1_2 = Math.SQRT1_2;

/**
 * I-03：3チャンネル以上は2チャンネルにまとめる。2チャンネルで左右がほぼ同じ
 * （差の RMS が和の RMS の −60dB 未満）ならモノラルにする。
 */
export function shapeChannels(chs: Float32Array[], monoThresholdDb = -60): { channels: Float32Array[]; madeMono: boolean; downmixed: boolean } {
  let downmixed = false;
  let st = chs;
  if (chs.length >= 3) { st = downmixToStereo(chs); downmixed = true; }
  if (st.length === 2) {
    const [l, r] = st as [Float32Array, Float32Array];
    let d2 = 0, s2 = 0;
    for (let i = 0; i < l.length; i++) { const a = l[i]!, b = r[i]!; d2 += (a - b) * (a - b); s2 += (a + b) * (a + b); }
    const thr = Math.pow(10, monoThresholdDb / 20);
    if (Math.sqrt(d2) <= Math.sqrt(s2) * thr) {
      const m = new Float32Array(l.length);
      for (let i = 0; i < m.length; i++) m[i] = (l[i]! + r[i]!) / 2;
      return { channels: [m], madeMono: true, downmixed };
    }
  }
  return { channels: st, madeMono: false, downmixed };
}

/** 5.1（L R C LFE SL SR）は Web Audio のスピーカー配置の規則で、その他は偶数番を左・奇数番を右に平均する */
export function downmixToStereo(chs: Float32Array[]): Float32Array[] {
  const n = chs[0]!.length;
  const L = new Float32Array(n), R = new Float32Array(n);
  if (chs.length === 6) {
    const [l, r, c, , sl, sr] = chs as [Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array];
    for (let i = 0; i < n; i++) {
      L[i] = l[i]! + SQRT1_2 * (c[i]! + sl[i]!);
      R[i] = r[i]! + SQRT1_2 * (c[i]! + sr[i]!);
    }
    return [L, R];
  }
  let nl = 0, nr = 0;
  chs.forEach((ch, k) => {
    const dst = k % 2 === 0 ? L : R;
    if (k % 2 === 0) nl++; else nr++;
    for (let i = 0; i < n; i++) dst[i]! += ch[i]!;
  });
  for (let i = 0; i < n; i++) { L[i]! /= nl; R[i]! /= nr; }
  return [L, R];
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** I-08：先頭から size バイトずつに分ける（最後は短くてよい） */
export function splitParts(bytes: Uint8Array, size = PART_BYTES): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let o = 0; o < bytes.length; o += size) out.push(bytes.subarray(o, Math.min(bytes.length, o + size)));
  return out;
}

/** 変換後の WAV の大きさ（ヘッダ 44 バイト込み） */
export const wavBytesFor = (frames: number, channels: number) => 44 + frames * channels * 2;

/** 拡張子と種類から、圧縮形式かどうか（I-04 の注意を出すため） */
export function looksCompressed(name: string, mime: string): boolean {
  if (/\.(wav|wave|aif|aiff)$/i.test(name)) return false;
  if (/\.(mp3|m4a|aac|mp4|ogg|oga|opus|webm|wma|flac|caf)$/i.test(name)) return true;
  return !!mime && !/wav|aiff/i.test(mime);
}

export function sizeLimitMessage(): string {
  return '大きすぎて貼れません。変換後の大きさは200MBまでです（モノラルなら約34分、ステレオなら約17分）。';
}
