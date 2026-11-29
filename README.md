# コーラス練習ソフト

6人のコーラス隊が練習用の音源を1本のタイムラインに並べて聴く Web アプリ。仕様は [SPEC.md](SPEC.md)。

- Phase 0（技術検証）の試作：[spikes/](spikes/)（手順は [spikes/README.md](spikes/README.md)）
- Phase 1（本実装）：作業中。`shared/`（共有データの型と操作）、`app/`（画面と再生エンジン）

## 開発

```
npm install
npm test          # 単体テスト（Vitest）
npm run typecheck # 型チェック
npm run dev       # http://localhost:5181/ で画面を開く
```

いまの `app/` は作業順 3 の確認用画面で、サーバーにはつながず手元のファイルだけで鳴らす。
船長向けのセットアップ手順（W-10）は、GAS の API ができた時点で書く。
