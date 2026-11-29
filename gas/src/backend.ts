// GAS の受付窓口が使う「Google 固有の呼び出し」をまとめた薄い層（W-03）。
// 本番は gasBackend.ts（DriveApp・PropertiesService・LockService・Utilities）、
// テストと手元の確認は memoryBackend.ts（メモリの中だけ）で同じ core.ts を動かす。

/** Drive の中の場所。ルートフォルダからのフォルダ名・ファイル名の並び */
export type Path = string[];

export type StoredBlob = { id: string; size: number; sha256: string };

export interface Backend {
  /** スクリプトのプロパティ（B-18・1値 9KB まで） */
  getProp(key: string): string | null;
  setProp(key: string, value: string): void;
  deleteProp(key: string): void;
  propKeys(): string[];

  /** B-14：スクリプトロックを取って fn を実行する。取れなければ BusyError を投げる */
  withLock<T>(fn: () => T): T;

  now(): string;
  /** 推測できない乱数の文字列（UUID など） */
  randomId(): string;
  sha256Hex(text: string): string;

  readText(path: Path): string | null;
  writeText(path: Path, text: string): void;
  /** Base64 を戻したバイナリで保存する（B-17）。同じ名前があれば置き換える（古い方はゴミ箱へ。Z-07） */
  putBase64(path: Path, base64: string): StoredBlob;
  /** 保存済みのファイルの大きさと SHA-256（無ければ null） */
  blobInfo(path: Path): StoredBlob | null;
  getBase64(path: Path): string | null;
  /** フォルダの中の名前（フォルダとファイル） */
  list(path: Path): { name: string; isFolder: boolean }[];
  /** ゴミ箱へ移す（完全には消さない。N-08・Z-07） */
  trash(path: Path): void;

  /** P1-16：Drive のファイルの情報（船長の権限で見られなければ status に理由） */
  driveMeta(fileId: string, resourceKey: string | null): DriveMeta;
  /** P1-16：Drive のファイルの start〜end バイト目（end を含む）を Base64 で */
  driveRange(fileId: string, resourceKey: string | null, start: number, end: number): string;
}

export type DriveMeta =
  | { status: 'ok'; name: string; size: number; mimeType: string }
  | { status: 'not_found' | 'no_access' | 'error'; message: string };

export class BusyError extends Error {}
