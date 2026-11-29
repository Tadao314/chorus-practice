/// <reference types="google-apps-script" />
// Apps Script の入口。build.mjs が1つの Code.gs にまとめ、下の関数をトップレベルに出す。
//   doPost      … Webアプリの受付（B-05〜B-07）
//   setup       … 最初に1回、エディタから実行する（W-10 ⑥）
//   newAdminLink … 船長の招待リンクをなくした時に、エディタから実行する
//   dailyCleanup … 毎日1回のトリガー（I-11）

import { cleanupStale, handle, setupAdmin } from './core';
import { GasBackend } from './gasBackend';

const json = (o: unknown) => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);

export function doPost(e: GoogleAppsScript.Events.DoPost) {
  return json(handle(e?.postData?.contents ?? '', new GasBackend()));
}

export function doGet() {
  return json({ ok: true, data: { hello: 'コーラス練習ソフトの受付窓口です。POST で呼んでください。' } });
}

export function setup() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('ROOT_FOLDER_ID')) {
    const f = DriveApp.createFolder('コーラス練習ソフト');
    props.setProperty('ROOT_FOLDER_ID', f.getId());
    Logger.log('Drive にフォルダ「コーラス練習ソフト」を作りました。ROOT_FOLDER_ID = ' + f.getId());
  }
  if (!props.getProperty('APP_URL')) {
    Logger.log('⚠ スクリプトのプロパティ APP_URL（公開した画面の URL）がまだありません。入れてからもう一度 setup() を実行してください。');
    return;
  }
  // I-11：毎日1回の後片付け
  if (!ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === 'dailyCleanup')) {
    ScriptApp.newTrigger('dailyCleanup').timeBased().everyDays(1).atHour(4).create();
    Logger.log('毎日の後片付けのトリガーを作りました。');
  }
  const r = setupAdmin(new GasBackend());
  if (r.created) Logger.log('船長の招待リンク（この1回だけ表示します）：\n' + r.inviteUrl);
  else Logger.log('船長はもう登録されています。リンクをなくした時は newAdminLink() を実行してください。');
}

export function newAdminLink() {
  const r = setupAdmin(new GasBackend(), '船長', true);
  Logger.log('新しい船長の招待リンク（この1回だけ表示します）：\n' + r.inviteUrl + '\n古いリンクはアプリの「メンバー管理」で取り消してください。');
}

export function dailyCleanup() {
  const n = cleanupStale(new GasBackend());
  Logger.log(`途中で止まった音源を ${n} 件ゴミ箱へ移しました。`);
}
