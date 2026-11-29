/// <reference types="google-apps-script" />
// 本番の Backend：船長のアカウントとして動き、船長の Drive に読み書きする（A-02・B-02）。
// Drive のファイルの共有設定は変えない（B-04）。OAuth のトークンはどこにも返さない（B-03）。

import { BusyError, type Backend, type DriveMeta, type Path, type StoredBlob } from './backend';

const hex = (bytes: GoogleAppsScript.Byte[]) => bytes.map((b) => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');

export class GasBackend implements Backend {
  private props = PropertiesService.getScriptProperties();
  private rootCache: GoogleAppsScript.Drive.Folder | null = null;

  getProp(k: string) { return this.props.getProperty(k); }
  setProp(k: string, v: string) { this.props.setProperty(k, v); }
  deleteProp(k: string) { this.props.deleteProperty(k); }
  propKeys() { return this.props.getKeys(); }

  withLock<T>(fn: () => T): T {
    const lock = LockService.getScriptLock(); // B-14：ユーザーが誰でも同じ区間を同時に実行させない
    if (!lock.tryLock(30000)) throw new BusyError('lock');
    try { return fn(); } finally { lock.releaseLock(); }
  }
  now() { return new Date().toISOString(); }
  randomId() { return Utilities.getUuid(); }
  sha256Hex(text: string) { return hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8)); }

  private root(): GoogleAppsScript.Drive.Folder {
    if (this.rootCache) return this.rootCache;
    const id = this.getProp('ROOT_FOLDER_ID');
    if (!id) throw new Error('スクリプトのプロパティ ROOT_FOLDER_ID がありません。setup() を実行してください');
    this.rootCache = DriveApp.getFolderById(id);
    return this.rootCache;
  }
  private folder(dirs: string[], create: boolean): GoogleAppsScript.Drive.Folder | null {
    let f = this.root();
    for (const name of dirs) {
      const it = f.getFoldersByName(name);
      if (it.hasNext()) f = it.next();
      else if (create) f = f.createFolder(name);
      else return null;
    }
    return f;
  }
  private file(p: Path): GoogleAppsScript.Drive.File | null {
    const dir = this.folder(p.slice(0, -1), false);
    if (!dir) return null;
    const it = dir.getFilesByName(p[p.length - 1]!);
    return it.hasNext() ? it.next() : null;
  }

  readText(p: Path) {
    const f = this.file(p);
    return f ? f.getBlob().getDataAsString('UTF-8') : null;
  }
  writeText(p: Path, text: string) {
    const f = this.file(p);
    if (f) { f.setContent(text); return; }
    this.folder(p.slice(0, -1), true)!.createFile(p[p.length - 1]!, text, 'application/json');
  }
  putBase64(p: Path, base64: string): StoredBlob {
    const bytes = Utilities.base64Decode(base64); // B-17：Base64 を戻したバイナリで保存
    const sha = hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes));
    const old = this.file(p);
    if (old) old.setTrashed(true); // Z-07：ゴミ箱へ移すだけ
    const name = p[p.length - 1]!;
    const f = this.folder(p.slice(0, -1), true)!.createFile(Utilities.newBlob(bytes, 'application/octet-stream', name));
    f.setDescription(sha); // 次に確かめる時に読み直さなくて済むよう、SHA-256 を説明欄に残す
    return { id: f.getId(), size: bytes.length, sha256: sha };
  }
  blobInfo(p: Path): StoredBlob | null {
    const f = this.file(p);
    if (!f) return null;
    let sha = f.getDescription() ?? '';
    if (!/^[0-9a-f]{64}$/.test(sha)) sha = hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, f.getBlob().getBytes()));
    return { id: f.getId(), size: f.getSize(), sha256: sha };
  }
  getBase64(p: Path) {
    const f = this.file(p);
    return f ? Utilities.base64Encode(f.getBlob().getBytes()) : null;
  }
  list(p: Path) {
    const dir = this.folder(p, false);
    if (!dir) return [];
    const out: { name: string; isFolder: boolean }[] = [];
    const fs = dir.getFolders(); while (fs.hasNext()) out.push({ name: fs.next().getName(), isFolder: true });
    const fl = dir.getFiles(); while (fl.hasNext()) out.push({ name: fl.next().getName(), isFolder: false });
    return out;
  }
  // ---- P1-16：Drive の REST API を、船長のトークンでサーバーの中から呼ぶ（トークンは返さない。B-03） ----
  private driveFetch(url: string, resourceKey: string | null, fileId: string, extra: Record<string, string> = {}) {
    const headers: Record<string, string> = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), ...extra };
    if (resourceKey) headers['X-Goog-Drive-Resource-Keys'] = `${fileId}/${resourceKey}`; // 古い共有リンク向け
    return UrlFetchApp.fetch(url, { headers, muteHttpExceptions: true });
  }
  driveMeta(fileId: string, resourceKey: string | null): DriveMeta {
    const r = this.driveFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=name,size,mimeType&supportsAllDrives=true`, resourceKey, fileId);
    const code = r.getResponseCode();
    if (code === 404) return { status: 'not_found', message: '見つかりません' };
    if (code === 403 || code === 401) return { status: 'no_access', message: '見る権限がありません' };
    if (code !== 200) return { status: 'error', message: `HTTP ${code}` };
    const j = JSON.parse(r.getContentText()) as { name: string; size?: string; mimeType: string };
    return { status: 'ok', name: j.name, size: Number(j.size ?? 0), mimeType: j.mimeType };
  }
  driveRange(fileId: string, resourceKey: string | null, start: number, end: number): string {
    const r = this.driveFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`, resourceKey, fileId, { Range: `bytes=${start}-${end}` });
    const code = r.getResponseCode();
    if (code !== 200 && code !== 206) throw new Error(`Drive から受け取れませんでした（HTTP ${code}）`);
    return Utilities.base64Encode(r.getContent());
  }

  trash(p: Path) {
    const f = this.file(p);
    if (f) { f.setTrashed(true); return; }
    const d = this.folder(p, false);
    if (d && p.length > 0) d.setTrashed(true);
  }
}
