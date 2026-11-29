/**
 * Phase 0 試作用の受付窓口（V-01・V-02・V-03・V-09）。本番の /gas とは別物で、検証が終わったら消してよい。
 *
 * スクリプトのプロパティ：
 *   SPIKE_FOLDER_ID … 試作のパーツを置く Drive フォルダの ID（本番のルートフォルダとは別にする）
 *   SPIKE_KEY       … 試作用の合言葉。setupSpike() を実行すると作られ、ログに出る
 *
 * デプロイ：「次のユーザーとして実行：自分」「アクセスできるユーザー：全員」（B-01）
 */

function setupSpike() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SPIKE_FOLDER_ID')) {
    const f = DriveApp.createFolder('コーラス練習ソフト_Phase0試作');
    props.setProperty('SPIKE_FOLDER_ID', f.getId());
  }
  const key = Utilities.getUuid() + Utilities.getUuid();
  props.setProperty('SPIKE_KEY', key);
  props.setProperty('SPIKE_VERSION', '0');
  Logger.log('SPIKE_FOLDER_ID = ' + props.getProperty('SPIKE_FOLDER_ID'));
  Logger.log('SPIKE_KEY = ' + key + '   ← 試作ページの「合言葉」欄に貼る');
}

function doGet() {
  return out_({ ok: true, data: { hello: 'POST で呼んでください' } });
}

function doPost(e) {
  const t0 = Date.now();
  let req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return out_({ ok: false, error: { code: 'bad_json', message: String(err) } });
  }
  const props = PropertiesService.getScriptProperties();
  if (!req.key || req.key !== props.getProperty('SPIKE_KEY')) {
    return out_({ ok: false, error: { code: 'bad_key', message: '合言葉が違います' } });
  }
  try {
    const data = handle_(req, props, e);
    data.serverMs = Date.now() - t0;
    data.receivedChars = e.postData.contents.length;
    return out_({ ok: true, data: data });
  } catch (err) {
    return out_({ ok: false, error: { code: 'server', message: String(err && err.stack || err) } });
  }
}

function handle_(req, props) {
  switch (req.action) {
    case 'ping':
      return { serverTime: new Date().toISOString() };

    case 'putPart': {
      const bytes = Utilities.base64Decode(req.base64);
      const name = 'part-' + req.assetId + '-' + ('00' + req.index).slice(-3) + '.bin';
      const folder = DriveApp.getFolderById(props.getProperty('SPIKE_FOLDER_ID'));
      const old = folder.getFilesByName(name);
      while (old.hasNext()) old.next().setTrashed(true); // やり直し可（I-09）
      const file = folder.createFile(Utilities.newBlob(bytes, 'application/octet-stream', name));
      return { fileId: file.getId(), bytes: bytes.length, sha256: hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes)) };
    }

    case 'getPart': {
      const name = 'part-' + req.assetId + '-' + ('00' + req.index).slice(-3) + '.bin';
      const folder = DriveApp.getFolderById(props.getProperty('SPIKE_FOLDER_ID'));
      const it = folder.getFilesByName(name);
      if (!it.hasNext()) throw new Error('not found: ' + name);
      const bytes = it.next().getBlob().getBytes();
      return { base64: Utilities.base64Encode(bytes), bytes: bytes.length };
    }

    case 'getVersion':
      return { version: Number(props.getProperty('SPIKE_VERSION') || 0) };

    case 'bumpVersion': {
      // 書き込み相当：ロックを取って版を+1（B-14）。holdMs だけ握ったままにして混雑を再現する
      const lock = LockService.getScriptLock();
      const w0 = Date.now();
      lock.waitLock(30000);
      const waitedMs = Date.now() - w0;
      try {
        const v = Number(props.getProperty('SPIKE_VERSION') || 0) + 1;
        if (req.holdMs) Utilities.sleep(Math.min(req.holdMs, 5000));
        props.setProperty('SPIKE_VERSION', String(v));
        return { version: v, lockWaitMs: waitedMs };
      } finally {
        lock.releaseLock();
      }
    }

    case 'cleanup': {
      const folder = DriveApp.getFolderById(props.getProperty('SPIKE_FOLDER_ID'));
      const it = folder.getFiles();
      let n = 0;
      while (it.hasNext()) { it.next().setTrashed(true); n++; }
      return { trashed: n };
    }

    default:
      throw new Error('unknown action: ' + req.action);
  }
}

function hex_(bytes) {
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
