// 受付窓口の呼び出し（StorageAdapter。A-05）。
// - GasClient：GitHub Pages から GAS の Web アプリへ POST する（B-05〜B-09）
// - LocalClient：サーバーなしの「お試しモード」。同じ core.ts をブラウザの中で動かす
// どちらも同じ ApiClient の形なので、画面側は違いを気にしない。あとで R2 などに移す時はここを差し替える。

import { RETRYABLE, type Action, type Api, type ApiError, type ApiResult } from '@chorus/shared';

export interface ApiClient {
  readonly mode: 'gas' | 'local';
  call<A extends Action>(action: A, args: Api[A]['args']): Promise<ApiResult<Api[A]['result']>>;
}

export type RetryInfo = { action: string; error: ApiError; waitMs: number };

/** 同時に出すのは2本まで（B-09） */
class Slots {
  private active = 0;
  private queue: (() => void)[] = [];
  constructor(private max: number) {}
  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.max) await new Promise<void>((r) => this.queue.push(r));
    this.active++;
    try { return await fn(); } finally { this.active--; this.queue.shift()?.(); }
  }
}

export class GasClient implements ApiClient {
  readonly mode = 'gas' as const;
  private slots = new Slots(2);
  constructor(private url: string, private key: () => string | null, private onRetry?: (i: RetryInfo) => void) {}

  call<A extends Action>(action: A, args: Api[A]['args']): Promise<ApiResult<Api[A]['result']>> {
    return this.slots.run(() => this.withRetry(action, args));
  }

  /** B-08：通信エラーと一時的なエラーだけ、1・2・4・8・16 秒あけて最大5回やり直す */
  private async withRetry<A extends Action>(action: A, args: Api[A]['args']): Promise<ApiResult<Api[A]['result']>> {
    for (let tries = 0; ; tries++) {
      const r = await this.once<A>(action, args);
      // 端末がオフラインと分かっている時は、待たずにすぐ返す（保存した版で再生へ切り替えるため。C-06）
      if (!r.ok && r.error.code === 'network' && typeof navigator !== 'undefined' && navigator.onLine === false) return r;
      if (r.ok || !RETRYABLE.has(r.error.code) || tries >= 5) return r;
      const waitMs = 1000 * 2 ** tries;
      this.onRetry?.({ action, error: r.error, waitMs });
      await new Promise((res) => setTimeout(res, waitMs));
    }
  }

  private async once<A extends Action>(action: A, args: Api[A]['args']): Promise<ApiResult<Api[A]['result']>> {
    let res: Response, text: string;
    try {
      res = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // B-05：プリフライトを出さない
        body: JSON.stringify({ action, key: this.key(), ...args }),
        redirect: 'follow', // B-06
      });
      text = await res.text();
    } catch (e) {
      return { ok: false, error: { code: 'network', message: String(e) } };
    }
    if (!res.ok) return { ok: false, error: { code: res.status >= 500 || res.status === 429 ? 'http' : 'bad_request', message: `HTTP ${res.status}` } };
    try { return JSON.parse(text) as ApiResult<Api[A]['result']>; }
    catch { return { ok: false, error: { code: 'not_json', message: text.slice(0, 200) } }; }
  }
}

/** お試しモード：メモリの中だけ（ページを読み込み直すと消える） */
export class LocalClient implements ApiClient {
  readonly mode = 'local' as const;
  private constructor(private handle: (body: string) => ApiResult<unknown>, readonly key: string) {}

  static async create(): Promise<LocalClient> {
    const [{ handle, setupAdmin }, { MemoryBackend }] = await Promise.all([import('@chorus/gas/core'), import('@chorus/gas/memory')]);
    const b = new MemoryBackend();
    const { key } = setupAdmin(b, '自分（お試し）');
    if (import.meta.env.DEV) (window as unknown as { __chorusMemory: unknown }).__chorusMemory = b; // 開発中の確認用
    return new LocalClient((body) => handle(body, b), key!);
  }

  async call<A extends Action>(action: A, args: Api[A]['args']): Promise<ApiResult<Api[A]['result']>> {
    await new Promise((r) => setTimeout(r, 0)); // 本物と同じく非同期にする
    return this.handle(JSON.stringify({ action, key: this.key, ...args })) as ApiResult<Api[A]['result']>;
  }
}

export function toBase64(u8: Uint8Array): string {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000) as unknown as number[]);
  return btoa(s);
}
export function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8;
}

/** エラーを画面に出す言葉にする */
export function errorText(e: ApiError): string {
  switch (e.code) {
    case 'network': case 'http': case 'not_json': return '通信できませんでした。電波のよい所でもう一度試してください。';
    case 'busy': return '混み合っています。少し待ってからもう一度試してください。';
    default: return e.message;
  }
}
