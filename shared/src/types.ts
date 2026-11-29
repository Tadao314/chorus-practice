// 共有データの型（仕様書 5章）。フロントと GAS の両方から使う（W-03）。
// ここには DOM・Node・Google 固有の API を持ち込まない。GAS（V8）で動く素の ES2020 だけを使う。

export type TimeSigDen = 2 | 4 | 8;
export type TimeSig = { num: number; den: TimeSigDen };

export type Track = {
  id: string;
  name: string;
  order: number;
};

export type Clip = {
  id: string;
  trackId: string;
  assetId: string;
  /** 音源の先頭が来るタイムライン上の秒。負も可（M-02） */
  startSec: number;
  locked: boolean;
  name: string;
  updatedAt: string;
  updatedBy: string;
};

export type AssetPart = { index: number; driveFileId: string; bytes: number };

export type Asset = {
  id: string;
  originalName: string;
  sampleRate: 48000;
  channels: 1 | 2;
  /** 1チャンネルあたりのサンプル数 */
  frames: number;
  /** 波形の最初の立ち上がり（音源先頭からの秒） */
  onsetSec: number | null;
  sourceWasCompressed: boolean;
  sha256: string;
  parts: AssetPart[];
  state: 'uploading' | 'ready';
  /** R-06：貼ったファイルか、アプリで録音したものか（無ければ upload） */
  source?: 'upload' | 'recording';
  createdAt: string;
  createdBy: string;
};

export type Project = {
  id: string;
  title: string;
  /** 書き込みのたびにサーバーが +1 する（applyOps 自体は触らない） */
  version: number;
  bpm: number;
  timeSig: TimeSig;
  tracks: Track[];
  clips: Clip[];
  assets: Asset[];
  updatedAt: string;
  updatedBy: string;
};

/** クリップを作る時にクライアントが送る部分。updatedAt / updatedBy は適用時に付く */
export type NewClip = Omit<Clip, 'updatedAt' | 'updatedBy'>;

/** applyOps で送れる操作（B-10） */
export type Op =
  | { type: 'addTrack'; track: Track }
  | { type: 'renameTrack'; trackId: string; name: string }
  | { type: 'reorderTracks'; trackIds: string[] }
  | { type: 'deleteTrack'; trackId: string }
  | { type: 'addClip'; clip: NewClip }
  | { type: 'moveClip'; clipId: string; startSec: number; trackId?: string }
  | { type: 'setClipLock'; clipId: string; locked: boolean }
  | { type: 'renameClip'; clipId: string; name: string }
  | { type: 'deleteClip'; clipId: string }
  | { type: 'setTempo'; bpm: number }
  | { type: 'setTimeSig'; timeSig: TimeSig }
  | { type: 'renameProject'; title: string }
  | { type: 'setOnset'; assetId: string; onsetSec: number | null };

export type OpType = Op['type'];

/** 適用できなかった理由 */
export type OpFailReason =
  | 'not_found' // 対象が消えていた（B-11）
  | 'locked' // ロック中のクリップを動かそうとした（U-15）
  | 'duplicate_id' // 同じ id がもうある
  | 'invalid'; // 値が範囲外・形が違う

export type OpFailure = { index: number; op: Op; reason: OpFailReason; message: string };

/** 誰が・いつ適用したか。サーバーでは鍵から引いたメンバー名（B-21） */
export type ApplyContext = { memberName: string; now: string };

export type ApplyResult = { project: Project; failed: OpFailure[]; applied: number };

export const BPM_MIN = 20;
export const BPM_MAX = 300;
export const TIME_SIG_NUM_MIN = 1;
export const TIME_SIG_NUM_MAX = 32;
