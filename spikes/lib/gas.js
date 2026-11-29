// GAS 受付窓口の呼び出し（B-05〜B-09 の試作版）。
// 通信エラー・一時的なエラーだけ 1,2,4,8,16 秒あけて最大5回やり直す。鍵の誤りはやり直さない。

const RETRYABLE = new Set(['network', 'http', 'not_json', 'server_busy']);

export class GasClient {
  constructor(url, key, { maxConcurrent = 2, onRetry } = {}) {
    this.url = url; this.key = key; this.max = maxConcurrent; this.active = 0; this.queue = []; this.onRetry = onRetry;
  }
  async call(action, args = {}) {
    await this.#slot();
    try { return await this.#withRetry(action, args); }
    finally { this.active--; const n = this.queue.shift(); if (n) n(); }
  }
  #slot() {
    if (this.active < this.max) { this.active++; return Promise.resolve(); }
    return new Promise((r) => this.queue.push(() => { this.active++; r(); }));
  }
  async #withRetry(action, args) {
    let tries = 0;
    for (;;) {
      const t0 = performance.now();
      const r = await this.#once(action, args);
      r.ms = performance.now() - t0; r.tries = tries + 1;
      if (r.ok || !RETRYABLE.has(r.error.code) || tries >= 5) return r;
      const wait = 1000 * 2 ** tries;
      this.onRetry?.(action, r.error, wait);
      await new Promise((res) => setTimeout(res, wait));
      tries++;
    }
  }
  async #once(action, args) {
    let res, text;
    try {
      res = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // B-05：プリフライトを避ける
        body: JSON.stringify({ action, key: this.key, ...args }),
        redirect: 'follow', // B-06
      });
      text = await res.text();
    } catch (e) {
      return { ok: false, error: { code: 'network', message: String(e) } };
    }
    // 5xx・429 だけ一時的とみなしてやり直す。4xx（宛先違いなど）はやり直さない（B-08）
    if (!res.ok) {
      const transient = res.status >= 500 || res.status === 429;
      return { ok: false, error: { code: transient ? 'http' : 'http_client', message: `HTTP ${res.status}`, body: text.slice(0, 300) } };
    }
    try { return JSON.parse(text); }
    catch {
      // 混雑時は JSON でなく HTML のエラーページが返ることがある
      const busy = /too many|try again|サービス|Service invoked/i.test(text);
      return { ok: false, error: { code: busy ? 'server_busy' : 'not_json', message: text.slice(0, 300) } };
    }
  }
}

/** 貼られた文字から GAS の Web アプリ URL（…/exec）だけを取り出す。見つからなければ null */
export function normalizeGasUrl(s) {
  const m = /https:\/\/script\.google\.com\/(?:a\/[^/]+\/)?macros\/s\/[\w-]+\/exec/.exec(String(s || ''));
  return m ? m[0] : null;
}

export function randomBytes(n, seed = Date.now()) {
  const u8 = new Uint8Array(n);
  const u32 = new Uint32Array(u8.buffer, 0, n >>> 2);
  let x = seed >>> 0 || 1;
  for (let i = 0; i < u32.length; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; u32[i] = x; }
  return u8;
}

export function toBase64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromBase64(b64) {
  const s = atob(b64); const u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8;
}
export async function sha256hex(u8) {
  const h = await crypto.subtle.digest('SHA-256', u8);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
