# コーラス練習ソフト

6人のコーラス隊が練習用の音源を1本のタイムラインに並べて聴く Web アプリ。仕様は [SPEC.md](SPEC.md)。

- 画面：https://tadao314.github.io/chorus-practice/ （招待リンクから開く）
- Phase 0 の試作：https://tadao314.github.io/chorus-practice/spikes/ （手順は [spikes/README.md](spikes/README.md)）

## 船長のセットアップ手順（W-10）

一度だけ行います。全部で15分ほどです。

1. **Apps Script を作る**
   https://script.google.com で「新しいプロジェクト」を作り、名前を「コーラス練習 受付窓口」などにします。
2. **コードを貼る**
   最初からある `コード.gs` の中身を全部消して、[gas/dist/Code.gs](gas/dist/Code.gs) の中身を貼り付けて保存します（GitHub で開いて「Raw」から全部コピーすると楽です）。
3. **公開した画面の URL を入れる**
   左の歯車「プロジェクトの設定」→ いちばん下の「スクリプト プロパティ」→「スクリプト プロパティを追加」で、
   プロパティ `APP_URL`、値 `https://tadao314.github.io/chorus-practice/` を入れて保存します。
4. **setup を実行する**
   エディタに戻り、上の関数の選択欄で `setup` を選んで「実行」。権限の確認が出たら許可します
   （「このアプリは Google で確認されていません」と出たら「詳細」→「（安全ではないページ）に移動」）。
   - Google Drive に「コーラス練習ソフト」フォルダができます（ROOT_FOLDER_ID は自動で入ります）。
   - 毎日の後片付けのトリガーができます（I-11）。
   - 実行ログに **船長の招待リンク** が出ます。これは一度しか出ないので、控えておきます（他の人に見せない）。
5. **Web アプリとしてデプロイする**
   右上「デプロイ」→「新しいデプロイ」→ 歯車で「ウェブアプリ」。
   次のユーザーとして実行：**自分**、アクセスできるユーザー：**全員** にして「デプロイ」。
   出てきた「ウェブアプリの URL」（`…/exec` で終わる）をコピーします。
6. **URL を Claude に渡す**（または自分で入れる）
   GitHub のこのリポジトリの Settings → Secrets and variables → Actions → **Variables** に、名前 `GAS_URL`、値に 5 の URL を入れます。
   入れたら Actions の「Pages」を「Run workflow」で動かすと、画面が受付窓口につながります。
7. **船長の招待リンクを開く**
   4 で控えたリンクを、自分の PC やスマホで開きます。開くとアドレス欄から鍵が消え、その端末に保存されます。
8. **メンバーを招待する**
   曲の一覧の「メンバー管理」で名前を入れて「招待リンクを作る」。出てきたリンクを一人ずつ送ります（リンクは作った時の1回だけ表示されます）。

- 船長の招待リンクをなくした時：Apps Script のエディタで `newAdminLink` を実行すると、新しいリンクがログに出ます。古いリンクはメンバー管理で取り消してください。
- Drive のリンクから取り込む機能（P1-16）を足した版に更新した時は、貼り直したあとエディタで `setup` をもう一度実行して、「外部サービスへの接続」の許可を出してください（許可しないと、Drive のリンクを貼った時にエラーになります）。
- コードを更新する時：新しい `gas/dist/Code.gs` を貼り直して保存し、「デプロイ」→「デプロイを管理」→ 鉛筆 →「バージョン：新バージョン」→「デプロイ」。URL は変わりません。

## 開発

```
npm install
npm test           # 単体テスト（Vitest）
npm run typecheck  # 型チェック
npm run dev        # http://localhost:5181/ （GAS_URL がなければ「お試しモード」：サーバーなし・読み込み直すと消える）
npm run build:gas  # gas/dist/Code.gs を作り直す
```

- `shared/`：共有データの型・操作の適用・API の型（画面と GAS で共通。B-12）
- `app/`：画面と再生エンジン（Vite + React + TypeScript）
- `gas/`：受付窓口。`core.ts` が中身、`gasBackend.ts` が Google 固有の部分（W-03）
- PowerShell で `npm` がエラーになる時は `npm.cmd` と書く
