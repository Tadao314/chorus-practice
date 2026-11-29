// メモリの中だけの Backend。単体テストと、GAS につながない手元の確認用（作業順 6 の「お試しモード」）。

import { BusyError, type Backend, type Path, type StoredBlob } from './backend';
import { sha256Bytes, sha256Text } from './sha256';

type FileEntry = { id: string; text?: string; bytes?: Uint8Array; sha256?: string };

export class MemoryBackend implements Backend {
  props = new Map<string, string>();
  files = new Map<string, FileEntry>();
  trashed: string[] = [];
  locked = false;
  clock: () => string = () => new Date().toISOString();
  private seq = 0;

  getProp(k: string) { return this.props.get(k) ?? null; }
  setProp(k: string, v: string) {
    if (v.length > 9 * 1024) throw new Error(`プロパティ ${k} が 9KB を超えました`);
    this.props.set(k, v);
  }
  deleteProp(k: string) { this.props.delete(k); }
  propKeys() { return [...this.props.keys()]; }

  withLock<T>(fn: () => T): T {
    if (this.locked) throw new BusyError('locked');
    this.locked = true;
    try { return fn(); } finally { this.locked = false; }
  }
  now() { return this.clock(); }
  randomId() {
    const r = new Uint8Array(16);
    crypto.getRandomValues(r);
    return Array.from(r, (x) => x.toString(16).padStart(2, '0')).join('');
  }
  sha256Hex(text: string) { return sha256Text(text); }

  private key(p: Path) { return p.join('/'); }
  readText(p: Path) { return this.files.get(this.key(p))?.text ?? null; }
  writeText(p: Path, text: string) {
    const k = this.key(p);
    this.files.set(k, { id: this.files.get(k)?.id ?? 'f' + ++this.seq, text });
  }
  putBase64(p: Path, base64: string): StoredBlob {
    const k = this.key(p);
    if (this.files.has(k)) this.trashed.push(k);
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const e: FileEntry = { id: 'f' + ++this.seq, bytes, sha256: sha256Bytes(bytes) };
    this.files.set(k, e);
    return { id: e.id, size: bytes.length, sha256: e.sha256! };
  }
  blobInfo(p: Path): StoredBlob | null {
    const e = this.files.get(this.key(p));
    return e?.bytes ? { id: e.id, size: e.bytes.length, sha256: e.sha256! } : null;
  }
  getBase64(p: Path) {
    const b = this.files.get(this.key(p))?.bytes;
    if (!b) return null;
    let s = '';
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
    return btoa(s);
  }
  list(p: Path) {
    const prefix = this.key(p) + '/';
    const names = new Map<string, boolean>();
    for (const k of this.files.keys()) {
      if (!k.startsWith(prefix)) continue;
      const rest = k.slice(prefix.length).split('/');
      names.set(rest[0]!, rest.length > 1 || names.get(rest[0]!) === true);
    }
    return [...names].map(([name, isFolder]) => ({ name, isFolder }));
  }
  trash(p: Path) {
    const k = this.key(p);
    for (const f of [...this.files.keys()]) if (f === k || f.startsWith(k + '/')) { this.files.delete(f); this.trashed.push(f); }
  }
}
