// P1-16：Google Drive の共有リンクからファイルの ID を取り出す。
// 例）https://drive.google.com/file/d/<ID>/view?usp=sharing
//     https://drive.google.com/file/d/<ID>/view?usp=drivesdk&resourcekey=<KEY>   （スマホの Drive アプリの「リンクをコピー」）
//     https://drive.google.com/open?id=<ID>
//     https://drive.google.com/uc?id=<ID>&export=download
//     ID だけ

export type DriveRef = { fileId: string; resourceKey: string | null };
export type DriveParse = { ok: true; ref: DriveRef } | { ok: false; reason: 'empty' | 'folder' | 'doc' | 'not_drive' };

const ID = /^[\w-]{20,200}$/;

export function parseDriveLink(input: string): DriveParse {
  const s = input.trim();
  if (!s) return { ok: false, reason: 'empty' };
  if (ID.test(s)) return { ok: true, ref: { fileId: s, resourceKey: null } };
  // URL クラスは GAS に無いことがあるので、文字の形で読む
  const m0 = /^https?:\/\/([^/?#]+)([^?#]*)(\?[^#]*)?/i.exec(s);
  if (!m0) return { ok: false, reason: 'not_drive' };
  const [, host, path = '', query = ''] = m0;
  if (!/(^|\.)(drive|docs)\.google\.com$/i.test(host!)) return { ok: false, reason: 'not_drive' };
  if (/\/folders\//.test(path)) return { ok: false, reason: 'folder' };
  if (/\/(document|spreadsheets|presentation|forms)\//.test(path)) return { ok: false, reason: 'doc' };
  const param = (k: string) => { const m = new RegExp(`[?&]${k}=([^&]*)`).exec(query); return m ? decodeURIComponent(m[1]!) : null; };
  const rk = param('resourcekey');
  const m = /\/file\/d\/([\w-]+)/.exec(path) ?? /\/d\/([\w-]+)/.exec(path);
  const id = m?.[1] ?? param('id');
  if (!id || !ID.test(id)) return { ok: false, reason: 'not_drive' };
  return { ok: true, ref: { fileId: id, resourceKey: rk && /^[\w-]+$/.test(rk) ? rk : null } };
}

export const DRIVE_CHUNK_BYTES = 8 * 1024 * 1024;
/** 元のファイルの上限（変換前）。変換後の上限（I-07 の 200MB）とは別に、受け取る量を抑える */
export const DRIVE_MAX_BYTES = 300 * 1000 * 1000;

export function driveParseMessage(reason: Exclude<DriveParse, { ok: true }>['reason']): string {
  switch (reason) {
    case 'empty': return 'リンクを貼ってください。';
    case 'folder': return 'フォルダのリンクです。音声ファイルそのもののリンクを貼ってください。';
    case 'doc': return 'ドキュメントやスプレッドシートのリンクです。音声ファイルのリンクを貼ってください。';
    case 'not_drive': return 'Google Drive のファイルのリンクではないようです。Drive で「共有」→「リンクをコピー」したものを貼ってください。';
  }
}
