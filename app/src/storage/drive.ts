// P1-16：Drive の共有リンクのファイルを、受付窓口（船長の権限）から 8MB ずつ受け取って File にする。
// ブラウザから Drive を直接は読めない（別のサイトからの読み込みが止められる）ので、必ず受付窓口を通す。

import type { DriveRef } from '@chorus/shared';
import { errorText, fromBase64, type ApiClient } from './client';
import { TransferError } from './assets';

export async function fetchDriveFile(client: ApiClient, ref: DriveRef, onProgress: (got: number, total: number, name: string) => void): Promise<File> {
  const info = await client.call('driveInfo', ref);
  if (!info.ok) throw new TransferError(errorText(info.error));
  const { name, size, mimeType, chunkCount } = info.data;
  const out = new Uint8Array(size);
  let got = 0;
  onProgress(0, chunkCount, name);
  await Promise.all(Array.from({ length: chunkCount }, async (_, index) => {
    const r = await client.call('driveChunk', { ...ref, index });
    if (!r.ok) throw new TransferError(errorText(r.error));
    const bytes = fromBase64(r.data.base64);
    out.set(bytes.subarray(0, Math.max(0, size - index * 8 * 1024 * 1024)), index * 8 * 1024 * 1024);
    onProgress(++got, chunkCount, name);
  }));
  return new File([out], name, { type: mimeType });
}
