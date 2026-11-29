// 音源の送り受け（I-08・I-09）。8MB ずつ、同時2本まで（B-09 はクライアントの中で守られる）。

import type { Asset, CommitClip, Project } from '@chorus/shared';
import { sha256Hex, splitParts } from '../audio/ingest';
import { errorText, fromBase64, toBase64, type ApiClient } from './client';

export class TransferError extends Error {}

/**
 * beginAsset → putPart（順不同・やり直し可）→ commitAsset。
 * 同じ SHA-256 の音源がもうあれば送らずにそれを使う（I-10）。返り値はサーバーの assetId と新しい版。
 */
export async function uploadAsset(
  client: ApiClient, projectId: string,
  prep: { asset: Asset; wav: Uint8Array }, clip: CommitClip | null,
  onProgress: (sent: number, total: number) => void,
): Promise<{ assetId: string; existing: boolean; project: Project }> {
  const parts = splitParts(prep.wav);
  const a = prep.asset;
  const begin = await client.call('beginAsset', {
    projectId,
    meta: {
      originalName: a.originalName, channels: a.channels, frames: a.frames, onsetSec: a.onsetSec,
      sourceWasCompressed: a.sourceWasCompressed, sha256: a.sha256, source: a.source ?? 'upload', bytes: prep.wav.length, partCount: parts.length,
    },
  });
  if (!begin.ok) throw new TransferError(errorText(begin.error));
  const { assetId, existing } = begin.data;
  if (!existing) {
    let done = 0;
    onProgress(0, parts.length);
    await Promise.all(parts.map(async (p, index) => {
      const r = await client.call('putPart', { projectId, assetId, index, base64: toBase64(p), sha256: await sha256Hex(p) });
      if (!r.ok) throw new TransferError(errorText(r.error));
      onProgress(++done, parts.length);
    }));
  }
  const commit = await client.call('commitAsset', { projectId, assetId, clip });
  if (!commit.ok) throw new TransferError(errorText(commit.error));
  return { assetId, existing, project: commit.data.project };
}

/** パーツを受け取ってつなぎ、SHA-256 を確かめる */
export async function downloadAsset(client: ApiClient, projectId: string, asset: Asset, onProgress: (got: number, total: number) => void): Promise<Uint8Array> {
  const total = asset.parts.reduce((s, p) => s + p.bytes, 0);
  const out = new Uint8Array(total);
  const offsets: number[] = [];
  asset.parts.reduce((o, p) => { offsets[p.index] = o; return o + p.bytes; }, 0);
  let got = 0;
  onProgress(0, asset.parts.length);
  await Promise.all(asset.parts.map(async (p) => {
    const r = await client.call('getPart', { projectId, assetId: asset.id, index: p.index });
    if (!r.ok) throw new TransferError(errorText(r.error));
    out.set(fromBase64(r.data.base64), offsets[p.index]!);
    onProgress(++got, asset.parts.length);
  }));
  if ((await sha256Hex(out)) !== asset.sha256) throw new TransferError(`音源「${asset.originalName}」が壊れて届きました。もう一度開いてください。`);
  return out;
}
