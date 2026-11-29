// 手元のファイルを読み込んで音源（Asset）にする。
// 作業順 4 の段階では、デコードした音をそのまま使い、立ち上がり（I-05）と波形（I-06）だけ計算する。
// 48kHz・16bit の WAV への変換、SHA-256、分割アップロード（I-02 の 4・5・7）は作業順 5・6 で足す。

import type { Asset } from '@chorus/shared';
import { buildPeaks, detectOnset, type Peaks } from '../audio/analysis';
import { makeId } from '../model/projectStore';

const COMPRESSED = /\.(mp3|m4a|aac|mp4|ogg|oga|opus|webm|wma|flac)$/i;

export type Imported = { asset: Asset; buffer: AudioBuffer; peaks: Peaks; compressed: boolean; baseName: string };

export async function importAudioFile(file: File, decode: (b: ArrayBuffer) => Promise<AudioBuffer>, memberName: string): Promise<Imported> {
  const buffer = await decode(await file.arrayBuffer());
  const chans = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  const onsetSec = detectOnset(chans, buffer.sampleRate);
  const peaks = buildPeaks(chans, buffer.sampleRate);
  const compressed = COMPRESSED.test(file.name) || (!!file.type && !/wav/i.test(file.type));
  const asset: Asset = {
    id: makeId('a_'),
    originalName: file.name,
    sampleRate: 48000,
    channels: buffer.numberOfChannels > 1 ? 2 : 1,
    frames: Math.round(buffer.duration * 48000),
    onsetSec,
    sourceWasCompressed: compressed,
    sha256: '',
    parts: [],
    state: 'ready',
    createdAt: new Date().toISOString(),
    createdBy: memberName,
  };
  return { asset, buffer, peaks, compressed, baseName: file.name.replace(/\.[^.]+$/, '') };
}

/** U-10・I-04 の注意 */
export const COMPRESSED_NOTE = '圧縮形式（MP3など）は、DAWで作った位置と数十ミリ秒ずれることがあります。正確に合わせたい時はWAVで書き出してください。';
