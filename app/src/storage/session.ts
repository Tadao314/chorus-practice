// 招待リンクの鍵（B-20）：URL の「#k=…」から読み、localStorage に保存して、すぐにアドレス欄から消す。

const KEY = 'chorus.memberKey';

export function takeKeyFromUrl(): string | null {
  const m = /(?:^#|&)k=([^&]+)/.exec(location.hash);
  if (!m) return null;
  const key = decodeURIComponent(m[1]!);
  try { localStorage.setItem(KEY, key); } catch { /* M-08 */ }
  history.replaceState(null, '', location.pathname + location.search);
  return key;
}

export function storedKey(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

export function forgetKey() {
  try { localStorage.removeItem(KEY); } catch { /* M-08 */ }
}

/** LINE などのアプリ内ブラウザ（U-01・V-11） */
export function inAppBrowser(ua = navigator.userAgent): string | null {
  if (/ Line\//i.test(ua)) return 'LINE';
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'Facebook';
  if (/Instagram/i.test(ua)) return 'Instagram';
  if (/; wv\)/.test(ua)) return 'アプリ内ブラウザ';
  return null;
}
