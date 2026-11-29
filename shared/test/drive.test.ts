import { describe, expect, it } from 'vitest';
import { parseDriveLink } from '../src/drive';

const ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz012345';

describe('parseDriveLink（P1-16）', () => {
  it('よくある形のリンク', () => {
    for (const url of [
      `https://drive.google.com/file/d/${ID}/view?usp=sharing`,
      `https://drive.google.com/file/d/${ID}/view`,
      `https://drive.google.com/open?id=${ID}`,
      `https://drive.google.com/uc?id=${ID}&export=download`,
      `https://docs.google.com/uc?export=download&id=${ID}`,
      `https://drive.google.com/u/0/file/d/${ID}/edit`,
      `  ${ID}  `,
    ]) expect(parseDriveLink(url)).toEqual({ ok: true, ref: { fileId: ID, resourceKey: null } });
  });
  it('スマホの Drive アプリのリンク（resourcekey 付き）', () => {
    expect(parseDriveLink(`https://drive.google.com/file/d/${ID}/view?usp=drivesdk&resourcekey=0-abcDEF_123`))
      .toEqual({ ok: true, ref: { fileId: ID, resourceKey: '0-abcDEF_123' } });
  });
  it('フォルダ・ドキュメント・ほかのサイト・空', () => {
    expect(parseDriveLink(`https://drive.google.com/drive/folders/${ID}`)).toEqual({ ok: false, reason: 'folder' });
    expect(parseDriveLink(`https://docs.google.com/document/d/${ID}/edit`)).toEqual({ ok: false, reason: 'doc' });
    expect(parseDriveLink(`https://example.com/file/d/${ID}/view`)).toEqual({ ok: false, reason: 'not_drive' });
    expect(parseDriveLink('こんにちは')).toEqual({ ok: false, reason: 'not_drive' });
    expect(parseDriveLink('')).toEqual({ ok: false, reason: 'empty' });
  });
});
