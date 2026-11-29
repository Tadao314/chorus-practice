# Phase 0 試作（仕様書13章 V-01〜V-11）

本実装とは別の、使い捨ての検証ページです。ビルドなしの HTML＋JavaScript だけで動きます（本実装は W-01 のとおり Vite＋TypeScript）。

## 手元で開く

```
node spikes/serve.mjs      → http://localhost:5180/
```

公開版（スマホ・他のブラウザ用）：https://tadao314.github.io/chorus-practice/spikes/

GAS の URL と合言葉は端末ごと・開いた場所ごとに保存されるので、公開版を開いた端末では最初に一度入れ直します。

## ページと手順

| ID | ページ | 船長がやること |
| --- | --- | --- |
| V-01・V-02 | v01-v03-gas.html | 下の「GASの準備」のあと、PCで「大きさを順に試す」 |
| V-03 | v01-v03-gas.html | PCの Chrome・Edge・Firefox・Safari、iPhone の Safari、Android の Chrome で「ping と 1MB…」 |
| V-04・V-05 | v04-v05-ios.html | iPhone。チェックなし→あり（読み込み直し）でマナーモード。鳴らしたままロック・ホーム・別アプリ |
| V-06 | v06-memory.html | iPhone・Android で「4分×7」「10分×8」。落ちたら開き直すと記録が出る |
| V-07 | v07-mp3-head.html | PC の Safari と Firefox で「試験音源6種を調べる」（Chromium系は済み） |
| V-08 | v08-schedule.html | Safari・Firefox・スマホで「オフライン検証を実行」（Chromium系は済み） |
| V-09 | v09-load.html | PCで30分。できれば2台で同時に |
| V-10 | v10-idb.html | 各ブラウザで「保存する」→ ブラウザを完全に終了 → 「残っているか調べる」 |
| V-11 | v11-invite.html | 「試験用の招待リンクを作る」→ LINE で自分に送り、LINE内とSafari/Chromeで開く |

各ページの「結果をコピー」で出た文字を Claude に貼ってください。仕様書13章に書き戻します。

## GASの準備（V-01・V-02・V-03・V-09）

本番とは別の、試作専用の Apps Script を作ります。

1. https://script.google.com で「新しいプロジェクト」。名前は「コーラス練習 Phase0試作」など。
2. `spikes/gas/Code.gs` の中身を貼り付けて保存。
3. 関数 `setupSpike` を選んで「実行」。権限の確認が出たら許可（船長の Drive に試作用フォルダができます）。
4. 実行ログに出た `SPIKE_KEY = …` を控える（試作ページの「合言葉」欄に貼ります。リポジトリには入れない）。
5. 「デプロイ」→「新しいデプロイ」→ 種類「ウェブアプリ」、次のユーザーとして実行「自分」、アクセスできるユーザー「全員」。
6. 出てきた URL（…/exec）を試作ページの「WebアプリのURL」欄に貼る。
7. 終わったら試作ページの「試作のパーツを片付ける」を押し、デプロイを無効にしてかまいません。

## 単体テスト

```
node --test spikes/lib/schedule.test.mjs
```
