// 11章 端末内キャッシュ（IndexedDB）。一度受け取った音源・波形・曲をこの端末に保存し、次からは通信しない。
// ブラウザの都合で消されることがある前提で作る（C-03）。ここで何が失敗しても、アプリは動き続ける（取り直すだけ）。
//
//   assets   … key=assetId、値={ sha256, wav, bytes, projectIds, savedAt }（C-01・C-02：期限なし）
//   peaks    … key=assetId、波形の縮小データ（C-07）
//   projects … key=projectId、最後に開いた版と開いた日時（C-05・C-06）

import type { Project } from '@chorus/shared';
import type { Peaks } from '../audio/analysis';
import { sha256Hex } from '../audio/ingest';

const DB_NAME = 'chorus-cache';
const DB_VERSION = 1;

type AssetRow = { assetId: string; sha256: string; wav: Uint8Array; bytes: number; projectIds: string[]; savedAt: string };
type ProjectRow = { projectId: string; project: Project; openedAt: string };

let dbPromise: Promise<IDBDatabase | null> | null = null;

function open(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const r = indexedDB.open(DB_NAME, DB_VERSION);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('assets')) db.createObjectStore('assets', { keyPath: 'assetId' });
        if (!db.objectStoreNames.contains('peaks')) db.createObjectStore('peaks');
        if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'projectId' });
      };
      r.onsuccess = () => {
        const db = r.result;
        db.onversionchange = () => { db.close(); dbPromise = null; }; // 別のタブが作り直す時は手を離す
        resolve(db);
      };
      r.onerror = () => resolve(null);
      r.onblocked = () => resolve(null);
    } catch { resolve(null); } // プライベートモードなど
  });
  return dbPromise;
}

/** テスト用：開いた DB を閉じて忘れる */
export async function _resetForTest() { const db = await dbPromise; db?.close(); dbPromise = null; }

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
async function run<T>(stores: string[], mode: IDBTransactionMode, fn: (t: IDBTransaction) => Promise<T>): Promise<T | null> {
  const db = await open();
  if (!db) return null;
  try {
    const t = db.transaction(stores, mode);
    const done = new Promise<void>((res, rej) => { t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
    const v = await fn(t);
    await done;
    return v;
  } catch { return null; }
}

// ---- 音源（C-01） ----

/** 保存した音源を読む。SHA-256 が合わなければ捨てて null（取り直してもらう） */
export async function getAsset(assetId: string, sha256: string): Promise<Uint8Array | null> {
  const row = await run(['assets'], 'readonly', (t) => req(t.objectStore('assets').get(assetId) as IDBRequest<AssetRow | undefined>));
  if (!row) return null;
  const wav = row.wav instanceof Uint8Array ? row.wav : new Uint8Array(row.wav as ArrayBuffer);
  if (row.sha256 !== sha256 || (await sha256Hex(wav)) !== sha256) {
    await deleteAsset(assetId);
    return null;
  }
  return wav;
}

export async function putAsset(assetId: string, sha256: string, wav: Uint8Array, projectId: string): Promise<boolean> {
  await ensureSpace(wav.length, projectId);
  const ok = await run(['assets'], 'readwrite', async (t) => {
    const s = t.objectStore('assets');
    const old = (await req(s.get(assetId) as IDBRequest<AssetRow | undefined>)) ?? null;
    const projectIds = Array.from(new Set([...(old?.projectIds ?? []), projectId]));
    await req(s.put({ assetId, sha256, wav, bytes: wav.length, projectIds, savedAt: new Date().toISOString() } satisfies AssetRow));
    return true;
  });
  return ok === true;
}

export async function deleteAsset(assetId: string) {
  await run(['assets', 'peaks'], 'readwrite', async (t) => {
    await req(t.objectStore('assets').delete(assetId));
    await req(t.objectStore('peaks').delete(assetId));
  });
}

// ---- 波形の縮小データ（C-07） ----

export async function getPeaks(assetId: string): Promise<Peaks | null> {
  return (await run(['peaks'], 'readonly', (t) => req(t.objectStore('peaks').get(assetId) as IDBRequest<Peaks | undefined>))) ?? null;
}
export async function putPeaks(assetId: string, peaks: Peaks) {
  await run(['peaks'], 'readwrite', (t) => req(t.objectStore('peaks').put(peaks, assetId)));
}

// ---- 曲（C-06） ----

export async function saveProject(project: Project) {
  await run(['projects'], 'readwrite', (t) => req(t.objectStore('projects').put({ projectId: project.id, project, openedAt: new Date().toISOString() } satisfies ProjectRow)));
}
export async function loadProject(projectId: string): Promise<Project | null> {
  const row = await run(['projects'], 'readonly', (t) => req(t.objectStore('projects').get(projectId) as IDBRequest<ProjectRow | undefined>));
  return row?.project ?? null;
}
export async function listSavedProjects(): Promise<{ project: Project; openedAt: string }[]> {
  const rows = (await run(['projects'], 'readonly', (t) => req(t.objectStore('projects').getAll() as IDBRequest<ProjectRow[]>))) ?? [];
  return rows.sort((a, b) => (a.openedAt < b.openedAt ? 1 : -1));
}
export async function forgetProject(projectId: string) {
  await run(['projects'], 'readwrite', (t) => req(t.objectStore('projects').delete(projectId)));
}

// ---- 容量（C-04・C-05） ----

/** 起動時に一度。許可されるかはブラウザ次第で、当てにはしない（C-04） */
export async function requestPersist(): Promise<boolean> {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}

export async function usage(): Promise<{ assetsBytes: number; assetCount: number; usage: number | null; quota: number | null; persisted: boolean | null }> {
  const rows = (await run(['assets'], 'readonly', (t) => req(t.objectStore('assets').getAll() as IDBRequest<AssetRow[]>))) ?? [];
  let est: StorageEstimate | null = null;
  let persisted: boolean | null = null;
  try { est = (await navigator.storage?.estimate?.()) ?? null; persisted = (await navigator.storage?.persisted?.()) ?? null; } catch { /* なし */ }
  return { assetsBytes: rows.reduce((s, r) => s + r.bytes, 0), assetCount: rows.length, usage: est?.usage ?? null, quota: est?.quota ?? null, persisted };
}

/** 「保存した音源を消す」：音源と波形を全部消す（曲の設計図は残す） */
export async function clearAssets() {
  await run(['assets', 'peaks'], 'readwrite', async (t) => {
    await req(t.objectStore('assets').clear());
    await req(t.objectStore('peaks').clear());
  });
}

/**
 * C-05：保存の前に空きを見る。足りなければ、最後に開いた日が古い曲の音源から消す。
 * いま開いている曲（keepProjectId）の音源は消さない。見積もりが取れない時は何もしない。
 */
export async function ensureSpace(needBytes: number, keepProjectId: string, estimate: () => Promise<StorageEstimate | null> = defaultEstimate): Promise<number> {
  const est = await estimate();
  if (!est?.quota || est.usage === undefined) return 0;
  const margin = 50 * 1024 * 1024;
  let free = est.quota - est.usage - margin;
  if (free >= needBytes) return 0;
  const assets = (await run(['assets'], 'readonly', (t) => req(t.objectStore('assets').getAll() as IDBRequest<AssetRow[]>))) ?? [];
  const opened = new Map((await listSavedProjects()).map((p) => [p.project.id, p.openedAt]));
  const lastUse = (a: AssetRow) => a.projectIds.map((id) => opened.get(id) ?? '').sort().pop() ?? '';
  const candidates = assets.filter((a) => !a.projectIds.includes(keepProjectId)).sort((x, y) => (lastUse(x) < lastUse(y) ? -1 : 1));
  let removed = 0;
  for (const a of candidates) {
    if (free >= needBytes) break;
    await deleteAsset(a.assetId);
    free += a.bytes;
    removed++;
  }
  return removed;
}

async function defaultEstimate(): Promise<StorageEstimate | null> {
  try { return (await navigator.storage?.estimate?.()) ?? null; } catch { return null; }
}
