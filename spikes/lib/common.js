// 試作ページ共通：ログ、端末情報、結果のコピー。
export function $(sel) { return document.querySelector(sel); }

export function makeLog(pre) {
  const lines = [];
  const log = (...a) => {
    const s = a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ');
    const line = `[${new Date().toLocaleTimeString('ja-JP', { hour12: false })}] ${s}`;
    lines.push(line);
    pre.textContent += line + '\n';
    pre.scrollTop = pre.scrollHeight;
    console.log(line);
  };
  log.lines = lines;
  return log;
}

export function envInfo() {
  const ua = navigator.userAgent;
  return {
    ua,
    inAppBrowser: detectInApp(ua),
    secureContext: window.isSecureContext,
    origin: location.origin,
    deviceMemoryGB: navigator.deviceMemory ?? null,
    cores: navigator.hardwareConcurrency ?? null,
    hasAudioSession: 'audioSession' in navigator,
    time: new Date().toISOString(),
  };
}

export function detectInApp(ua = navigator.userAgent) {
  if (/ Line\//i.test(ua)) return 'LINE';
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'Facebook';
  if (/Instagram/i.test(ua)) return 'Instagram';
  if (/Twitter|X-Client/i.test(ua)) return 'X';
  if (/; wv\)/.test(ua)) return 'Android WebView';
  if (/iPhone|iPad/.test(ua) && !/Safari\//.test(ua)) return 'iOS WebView（Safari以外）';
  return null;
}

/** 結果テキストをクリップボードへ。失敗したら選択できる欄に出す。 */
export async function copyText(text, fallbackEl) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    if (fallbackEl) { fallbackEl.value = text; fallbackEl.hidden = false; fallbackEl.select(); }
    return false;
  }
}

export function lsGet(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }
export function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* M-08 */ } }

/** 結果コピー用のボタンを用意する。getText() は結果全文を返す。 */
export function wireCopy(btn, getText) {
  const ta = document.createElement('textarea');
  ta.hidden = true; ta.rows = 8; ta.style.width = '100%';
  btn.after(ta);
  btn.addEventListener('click', async () => {
    const ok = await copyText(getText(), ta);
    btn.textContent = ok ? 'コピーしました' : '下の欄から手でコピーしてください';
    setTimeout(() => (btn.textContent = '結果をコピー'), 2500);
  });
}
