// 8章 取り込み処理（I-02）。貼った人の端末で一度だけ 48kHz・16bit の WAV にしてから使う。
//   1. ファイルを読む  2. OfflineAudioContext(48000) でデコード  3. チャンネルを整える（I-03）
//   4. 16bit WAV にする  5. SHA-256  6. 立ち上がりと波形の縮小データ  （7. 分割アップロードは作業順 6）
// R-06：fileToPcm（ファイル→PCM）と pcmToAsset（PCM→共有）の2段に分ける。録音（Phase 2）は後半だけ使う。

import type { Asset } from '@chorus/shared';
import { buildPeaks, detectOnset, type Peaks } from '../audio/analysis';
import { looksCompressed, MAX_WAV_BYTES, sha256Hex, shapeChannels, sizeLimitMessage, TARGET_RATE, wavBytesFor } from '../audio/ingest';
import { encodeWav16 } from '../audio/wav';
import { makeId } from '../model/projectStore';

export type Progress = (pct: number, step: string) => void;
export class ImportError extends Error {}

const yieldToUi = () => new Promise((r) => setTimeout(r, 0));

export type Pcm = { channels: Float32Array[]; madeMono: boolean; compressed: boolean; originalName: string };

/** ファイル → 48kHz の PCM（チャンネル整理済み） */
export async function fileToPcm(file: File, progress: Progress): Promise<Pcm> {
  progress(5, 'ファイルを読んでいます');
  const bytes = await file.arrayBuffer();
  progress(15, '音を取り出しています');
  let decoded: AudioBuffer;
  try {
    const Offline = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
    decoded = await new Offline(1, 1, TARGET_RATE).decodeAudioData(bytes); // 48kHz へ変換される
  } catch {
    throw new ImportError('この形式は読めませんでした。WAVかMP3で書き出してください。'); // I-01
  }
  // 変換する前に大きさを確かめる（I-07。モノラルでも超えるなら、整える前に断る）
  if (wavBytesFor(decoded.length, 1) > MAX_WAV_BYTES) throw new ImportError(sizeLimitMessage());
  progress(40, 'チャンネルを整えています');
  await yieldToUi();
  const raw = Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i));
  const shaped = shapeChannels(raw);
  if (wavBytesFor(decoded.length, shaped.channels.length) > MAX_WAV_BYTES) throw new ImportError(sizeLimitMessage());
  return { channels: shaped.channels, madeMono: shaped.madeMono, compressed: looksCompressed(file.name, file.type), originalName: file.name };
}

export type Prepared = { asset: Asset; wav: Uint8Array; peaks: Peaks };

/** PCM → 共有する音源（WAV・ハッシュ・立ち上がり・波形） */
export async function pcmToAsset(pcm: Pcm, memberName: string, progress: Progress): Promise<Prepared> {
  progress(55, 'WAVにしています');
  await yieldToUi();
  const wav = encodeWav16(pcm.channels, TARGET_RATE);
  progress(70, '確認用の値（SHA-256）を計算しています');
  const sha256 = await sha256Hex(wav);
  progress(80, '立ち上がりと波形を調べています');
  await yieldToUi();
  const onsetSec = detectOnset(pcm.channels, TARGET_RATE);
  const peaks = buildPeaks(pcm.channels, TARGET_RATE);
  progress(95, '仕上げています');
  const asset: Asset = {
    id: makeId('a_'),
    originalName: pcm.originalName,
    sampleRate: 48000,
    channels: pcm.channels.length > 1 ? 2 : 1,
    frames: pcm.channels[0]?.length ?? 0,
    onsetSec,
    sourceWasCompressed: pcm.compressed,
    sha256,
    parts: [], // 作業順 6 で分割して送ったあとに埋まる
    state: 'ready', // 作業順 6 からは 'uploading' で始め、commitAsset で 'ready'
    createdAt: new Date().toISOString(),
    createdBy: memberName,
  };
  return { asset, wav, peaks };
}

/** U-10・I-04 の注意 */
export const COMPRESSED_NOTE = '圧縮形式（MP3など）は、DAWで作った位置と数十ミリ秒ずれることがあります。正確に合わせたい時はWAVで書き出してください。';
export const baseName = (name: string) => name.replace(/\.[^.]+$/, '');
