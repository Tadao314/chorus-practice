# コーラス練習ソフト 仕様書 v0.1（Claude Code向け）

Nov 29, 2026 · @船長

## 1. 概要と目的

6人のコーラス隊が、練習用の音源を1本のタイムラインに並べ、揃え、各自のバランスで聴けるWebアプリを作る。狙いは、DAWを使えない人でも、DAWを使える人と同じ精度で、少ない手間で音源を並べられるようにすること。

- 使う人：コーラス隊の6人。PCが中心で、iPhone・Androidでも使えると助かる。
- できること：音声ファイルを貼る → 6人で共有 → 各自が好きな時に再生。テンポとクリック、音量、頭出しの微調整、スナップ。
- ひと言でいうと「再生と並べ方だけのDAW」。エフェクトと音の編集（切る・つなぐ・フェード）はやらない。録音はPhase 2。
- この文書の読み手：実装するClaude Codeと、発注者の船長。出典のある事実は17章にリンクをまとめ、確かめていない前提は「要検証」と13章に集めた。
- 各項目にはID（例：D-01、S-03）を振ってある。質問や修正はこのIDで指す。

## 2. 決定事項と前提

会話で決まったことは次の14項目。ここを変えると設計が変わるので、変える時は先にこの表を直す。

| ID | 項目 | 決めたこと | 補足 |
| --- | --- | --- | --- |
| D-01 | 聴き方 | 各自が好きな時に、同じ内容を聴く | 6人が同時に同じ箇所を聴く機能は作らない |
| D-02 | 音量 | 音量・ミュート・ソロ・クリックのオンオフと音量は、各自の端末だけに保存 | 他の人の聞こえ方は変わらない |
| D-03 | 共有するもの | 曲、トラック、クリップの位置、テンポ、拍子、音源 | 誰が変えても全員に反映される |
| D-04 | テンポ | 1曲に一定のテンポ1つ | 途中でテンポが変わる設定は作らない |
| D-05 | クリック | タイムラインの0秒＝1小節目の1拍目から鳴る | クリック側を動かす機能は作らない。音源をクリックに合わせる |
| D-06 | 拍子 | 拍子（初期値4/4）を設定できる | 仕様書で足した項目。1拍目のアクセントと小節線に必要。不要なら外す |
| D-07 | スナップ | 拍の線・波形の最初の立ち上がり・他クリップの端の3種をすべて実装 | ファイルの端はDAWを使える人が作る前提 |
| D-08 | 録音 | Phase 2に回す | 理由は15章 |
| D-09 | 端末 | PCが主、iPhone・Androidは副 | スマホは再生と位置合わせができればよい |
| D-10 | 費用 | 無料で運用する | ファイル置き場は船長のGoogle Drive（4章） |
| D-11 | 端末への保存 | 一度落とした音源は端末に保存して使い回す | 消えても再ダウンロードで戻る（11章） |
| D-12 | アクセス | 招待リンクを持っている人だけが中身を見られる | 一人に1本ずつ。船長が発行・取り消しできる。ページの外枠はURLを知っていれば開けるが、中身は空（N-10） |
| D-13 | スマホの重い曲 | 読み込む前に大きさを見積もり、約800MBを超えたら警告を出す | 少しずつ読む方式（E-11の代案）は作らない。V-06の結果から決めた（13.2 Z-03） |
| D-14 | Phase 0の残り | Android・Firefox・Edge・MacのSafariの検証は見送り、Phase 1に進む | 2026-11-29 船長の判断。問題が出たらその時に直す（13.2） |

## 3. スコープと段階

Phase 0で危ない前提を小さな試作で確かめ、Phase 1で練習に使える最小版（MVP）を出し、録音はPhase 2で足す。Phase 0の検証（13章）が終わるまで、本実装には入らない。

### Phase 0：技術検証

- P0-01 13章のV-01〜V-10を試作で確かめ、結果をこの仕様書に書き戻す。
- P0-02 合格しなかった項目は、代わりの方式を提案してから進む。

### Phase 1：MVP（練習に使える最小版）

- P1-01 招待リンクで入る（一人に1本ずつ。合言葉の入力はない）。名前は招待の時に船長が決め、「誰が更新したか」の表示に使う。船長は「メンバー管理」で招待リンクの発行と取り消しができる（U-24・U-25、B-18〜B-23）。
- P1-02 曲の一覧・新規作成・名前変更・削除。
- P1-03 トラックの追加・名前変更・並べ替え・削除。
- P1-04 音声ファイルの貼り付け（ドラッグ＆ドロップとファイル選択）→ WAV変換 → 共有（8章）。
- P1-05 タイムライン：波形、小節線と拍線、ズーム、スクロール、再生位置の移動。
- P1-06 クリップの移動：ドラッグ、数値入力、1ms・10ms・1拍単位の微調整。
- P1-07 スナップ3種（9章）。
- P1-08 クリップの位置ロック。
- P1-09 再生・停止・先頭へ・好きな位置から再生。
- P1-10 テンポと拍子（全員共通）、クリックのオンオフと音量（各自）。
- P1-11 トラックごとの音量・ミュート・ソロと、全体の音量（各自）。
- P1-12 他の人の変更の反映（開いた時、15秒ごとの確認、更新ボタン）。
- P1-13 端末内キャッシュ（11章）。
- P1-14 iPhoneのマナーモード対策（7章 E-02）。
- P1-15 自分の操作の「元に戻す」「やり直し」。仕様書で足した項目（DAWを使えない人の誤操作対策）。
- P1-16 Google Driveの共有リンクから音源を取り込む（Q-01。2026-11-29 船長の判断で追加）。作業順6のあとに作る。
  - 作り（2026-11-29）：トラックの「＋Drive」（スマホはトラック名を押したパネル）でリンクを貼る。受付窓口が船長のトークンで Drive の REST API を呼び（トークンは返さない。B-03）、元のファイルを 8MB ずつ渡す。そのあとは貼ったファイルと同じ取り込み処理（8章）。0秒に置く。元のファイルは300MBまで。
  - スマホの Drive アプリの「リンクをコピー」（resourcekey 付き）にも対応する。フォルダ・ドキュメントのリンクはその場で断る。
  - Apps Script に「外部への接続（UrlFetchApp）」の権限が新しく要る。更新した Code.gs を貼ったら、エディタで setup() を一度実行して許可し直す。
  - V-12：「リンクを知っている全員」にしただけのファイル（船長のものではない）を、船長の権限で読めるか。→ 船長の確認で通ったものとする（2026-11-29）。

### Phase 2：録音

- P2-01 アプリの中で、他のトラックを聴きながら自分のパートを録る（15章）。

### 頼まれていないが、後で候補になりそうなもの

仕様には入れない。入れる時は別途相談する：区間ループ、カウントイン、再生速度の変更、移調、楽譜・歌詞の表示、スマホのホーム画面アプリ化（PWA）。

### 提案

- Q-01 Google Driveのリンクから音源を取り込む（2026-11-29 船長の要望）。→ 採用（P1-16、作業順6のあと）。「音源を追加」で、ファイルの代わりにDriveの共有リンクを貼れるようにする。ブラウザから直接Driveのファイルは読めない（別のサイトからの読み込みが止められる）ので、GASの受付窓口が船長の権限でファイルを読み、8MBずつ渡す形になる（作業順6のあと）。読めるのは「船長のDriveにあるファイル」か「船長に共有されたファイル」。「リンクを知っている全員」に公開しただけのファイルを船長の権限で読めるかは確かめていない（要検証）。

### やらないこと

- X-01 エフェクト（EQ・リバーブなど）。
- X-02 途中で変わるテンポ。
- X-03 6人の同時試聴、ネット越しの合奏。
- X-04 クリップの切り取り・分割・フェード、ミックスの書き出し。
- X-05 MIDIや楽譜の入力。
- X-06 メンバーごとの細かい権限（見るだけの人など）。役割は船長（メンバー管理ができる）とメンバーの2つだけ（B-19）。

## 4. システム構成

画面は無料の静的ホスティングに置き、共有データと音源は船長のGoogle Driveに置く。間をGoogle Apps Script（GAS）の「受付窓口」がつなぐので、メンバーはGoogleにログインしなくていい。

```text
［メンバーの端末 ×6（ブラウザ）］ ←― 画面を配る ――［GitHub Pages（無料。中身は公開）］
   画面（タイムライン・吸い付き・微調整）
   再生エンジン（Web Audio・クリック）
   端末内キャッシュ（IndexedDB・音源と波形）
   各自の設定（音量・ミュート・ソロ／localStorage）
            │
            │ ↕ APIを呼ぶ（POST・招待キー付き）
            ▼
［Apps Script 受付窓口（船長として実行・ログイン不要／招待キーの確認・書き込みは1本ずつ＝ロック）］
            │
            │ ↕ 読み書き（船長の権限）
            ▼
［Google Drive（船長の15GB）］
   project.json（曲ごとの設計図）
   音源パーツ（8MBずつのWAV）
```

- A-01 画面（静的Webアプリ）：GitHub Pagesで配る。無料プランではリポジトリを公開にする必要がある（N-10）。秘密情報は置かない。
- A-02 受付窓口（GASのWebアプリ）：船長のアカウントとして動き、招待キーを確かめてからDriveの読み書きを代わりに行う（10章）。
- A-03 倉庫（Google Drive）：船長のアカウントの無料15GBを使う。Gmail・Googleフォトと共用（[Google](https://support.google.com/drive/answer/9312312?hl=en)）。曲ごとのproject.jsonと、8MBずつに分けた音源を置く。
- A-04 各自の端末：再生・波形・吸い付きの計算はすべて端末で行う。音源は端末に保存して使い回す（11章）。
- A-05 保存処理は差し替えられる部品（StorageAdapter）に閉じ込める。あとでCloudflare R2などに移せるようにするため。

### この構成にした理由

- 無料で始められ、容量も他の無料案より大きい（下の表）。
- メンバーはGoogleアカウントでログインしなくていい。DAWを使えない人の入口として一番ハードルが低い。
- 音源がDriveのファイルとして見えるので、船長が中身を確かめたり、バックアップしたりしやすい。

### 選ばなかった案

| 案 | 選ばなかった理由 |
| --- | --- |
| Firebase（Cloud Storage） | ファイル置き場を使うには、従量課金のBlazeプランへの登録が必須になった。無料で使える分は残る（[Firebase](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024)） |
| Supabaseの無料プラン | ファイル1GB、転送5GB、1ファイル50MBまで。1週間使わないとプロジェクトが一時停止する（[Supabase](https://supabase.com/pricing)） |
| Cloudflare R2 | 保存10GBまで無料、転送料ゼロで条件は良い（[Cloudflare](https://developers.cloudflare.com/r2/pricing/)）。ただし、有効にする時に支払い方法の登録を求められるという解説がある（公式の料金ページには記載なし。[解説記事](https://tech-insider.org/au/?p=824)）。カード登録してよければ第一候補 |
| メンバー各自がGoogleにログインしてDriveを直接使う | 全員がGoogleの許可画面を通る必要があり、DAWを使えない人のハードルが上がる（推論） |

## 5. データモデル

共有するデータは曲ごとに1つのJSON（project.json）にまとめ、音源の中身は別ファイル（分割したWAV）に置く。各自の音量などは端末のlocalStorageにだけ置き、サーバーには送らない。

### 共有データ（project.json）

```ts
type Project = {
  id: string;               // "p_" + ランダム英数字
  title: string;
  version: number;          // 書き込みのたびにサーバーが+1する
  bpm: number;              // 20〜300。拍子の分母の音符を1拍とする
  timeSig: { num: number; den: 2 | 4 | 8 };  // 初期値 { num: 4, den: 4 }
  tracks: Track[];
  clips: Clip[];
  assets: Asset[];
  updatedAt: string;        // ISO 8601
  updatedBy: string;        // 更新したメンバーの名前（サーバーが付ける。B-21）
};

type Track = {
  id: string;
  name: string;             // 例："ソプラノ"
  order: number;            // 表示順
};

type Clip = {
  id: string;
  trackId: string;
  assetId: string;
  startSec: number;         // 音源の先頭（0サンプル目）が来るタイムライン上の秒。負も可
  locked: boolean;
  name: string;
  updatedAt: string;
  updatedBy: string;
};

type Asset = {
  id: string;
  originalName: string;
  sampleRate: 48000;
  channels: 1 | 2;
  frames: number;           // 1チャンネルあたりのサンプル数
  onsetSec: number | null;  // 波形の最初の立ち上がり（音源先頭からの秒）
  sourceWasCompressed: boolean; // 元がMP3・AACなどの圧縮形式だったか
  sha256: string;           // 変換後WAVのハッシュ。重複とキャッシュの確認に使う
  parts: { index: number; driveFileId: string; bytes: number }[];
  state: 'uploading' | 'ready';
  createdAt: string;
  createdBy: string;
};
```

- M-01 位置と時間はすべて秒（倍精度の小数）で持つ。画面に出す時だけ丸める。
- M-02 startSecが負のクリップは、音源の途中（−startSec秒の所）から鳴る。先頭の無音が長い録音を、0秒の拍に合わせるため。
- M-03 1つのトラックに複数のクリップを置ける。重なってもよい（両方鳴る）。
- M-04 Assetの音のデータ（parts）は確定後に変えない。直したい時は新しいAssetを作る。onsetSecだけはS-09で手直しできる。
- M-05 IDはクライアントで作る（ランダム英数12文字以上）。

### 各自の端末だけの設定（localStorage）

```ts
type LocalSettings = {
  memberName: string;        // サーバーが返した自分の名前（表示用）
  memberKey: string | null;   // 招待リンクで受け取った鍵（B-20）
  perProject: Record<string /* projectId */, {
    master: number;          // 0〜1.5
    click: { on: boolean; volume: number };
    tracks: Record<string /* trackId */, { volume: number; mute: boolean; solo: boolean }>;
    snap: { beat: boolean; onset: boolean; edge: boolean };
    view: { zoom: number; scrollSec: number; playheadSec: number };
  }>;
};
```

- M-06 ソロが1つでもONなら、「ソロONかつミュートOFF」のトラックだけ鳴る。
- M-07 クリックはソロ・ミュートの影響を受けない（独立した音量）。
- M-08 localStorageの読み書きは失敗しても動くようにする（初期値に戻るだけ）。

## 6. 画面と操作

画面は「曲の一覧」と「曲の画面（タイムライン）」の2つだけ。DAWを使えない人が迷わないよう、ボタンは日本語の言葉で書き、どの操作も元に戻せるようにする。

### 入口と曲の一覧

- U-01 招待リンクを開くだけで使える。合言葉や名前の入力はいらない（B-20）。招待リンクなしで開いた時は「招待リンクから開いてください」とだけ出す。LINEなどのアプリ内ブラウザで開かれた時は、SafariやChromeで開き直すよう案内する（V-11）。
- U-02 曲の一覧：曲名、最終更新日時、更新した人。「新しい曲」ボタンで曲名・テンポ・拍子を入れる。
- U-03 曲の削除は確認画面を出す（ブラウザ標準のalert・confirmではなく自前の画面）。削除した曲はDriveのゴミ箱に移すだけで、完全には消さない。

### 曲の画面のつくり

- U-04 上段＝再生バー：再生/停止、先頭へ、現在位置（小節:拍 と 分:秒）、テンポ、拍子、クリックのON/OFFと音量、全体の音量、吸い付き（スナップ）3種類それぞれのON/OFF、ズーム。
- U-05 左＝トラックの見出し：名前、音量スライダー、M（ミュート）、S（ソロ）。この3つは自分の端末にだけ効く（D-02）ことを、初回に一度だけ案内する。
- U-06 右＝タイムライン：上に小節番号の目盛り、背景に小節線（濃い）と拍線（薄い）、クリップは波形付きの箱。立ち上がり位置には小さな▼印。
- U-07 目盛りをクリック（タップ）すると再生位置が移る。再生中でもよい。

### 音源を貼る

- U-08 トラックの上にファイルをドロップすると、その位置（吸い付き有効）にクリップができる。「音源を追加」ボタンからも選べ、その場合は0秒に置く。
- U-09 変換とアップロードの進み具合を％で出す。失敗したら「もう一度」ボタン。終わるまでは他の人には見えない（8章 I-09）。
- U-10 圧縮形式（MP3など）を貼った時は、I-04の注意を出す。

### クリップを動かす

- U-11 ドラッグで左右に動かす。上下に動かすと別のトラックへ移る。
- U-12 微調整：選んだクリップを ←→ で±1ms、Shift＋←→ で±10ms、Ctrl（Macは⌘）＋←→ で±1拍。微調整では吸い付かない。
- U-13 数値入力：開始位置を「ミリ秒」か「小節・拍・ミリ秒」で直接打てる。
- U-14 「立ち上がりを近くの拍へ」「頭を0秒へ」の2つのボタン（9章 S-07）。
- U-15 鍵ボタンで位置をロック。ロック中はドラッグも微調整もできない。
- U-16 元に戻す／やり直し：自分の操作だけが対象。Ctrl（⌘）＋Z、Shift＋Ctrl（⌘）＋Z、画面のボタンでもできる。

### 他の人の変更

- U-17 他の人の変更を取り込んだら、「◯◯さんが更新しました」と数秒出す。
- U-18 自分がドラッグ中のクリップに他の人の変更が来たら、指を離すまで反映を待つ。

### スマホ

- U-19 誤操作を防ぐため、クリップは長押しで選んでからでないと動かせない。選ぶと下に微調整パネル（−10ms・−1ms・＋1ms・＋10ms・ロック）が出る。
- U-20 2本指で横にズーム、1本指で横スクロール。
- U-21 トラック見出しは細くして名前・M・Sだけ出す。音量はトラック名を押すと出る。

### PCのキーボード

- U-22 スペース＝再生/停止、Home＝先頭へ、Delete＝選んだクリップを削除（確認あり）。

### 言葉づかい

- U-23 画面の文言は日本語。DAW用語はなるべく使わず、使う時は言い換えを並べる（例：「吸い付き（スナップ）」）。

### メンバー管理（船長だけ）

- U-24 船長の端末にだけ「メンバー管理」ボタンが出る。名前（例：「アルト 山田」）を入れて「招待リンクを作る」を押すと、リンクが出てコピーできる。リンクが表示されるのは作った時の1回だけ。
- U-25 メンバーの一覧に「取り消し」ボタンを置く。取り消すと、そのリンクで登録した端末は次の通信から何も読めなくなる（B-22）。リンクをなくした人には、取り消してから新しく作る。

## 7. 再生エンジン

再生は各端末のWeb Audio APIで行い、全クリップとクリックを同じ「オーディオの時計」に予約して鳴らす。予約命令に「ファイルの途中から鳴らす」指定がもともとあるので、頭出しはその数字を変えるだけで済む。

- E-01 起動：AudioContextは最初のユーザー操作（再生ボタンなど）の中で作るか、resume()する。操作の前に作ると停止状態で始まるため（[MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices)）。
- E-02 iPhone対策：AudioContextを作る前に、`navigator.audioSession` があれば `type = 'playback'` を設定する。既定の種類は「ambient」で、マナースイッチで無音になる。この設定はiOS 17から使えると、WebKitのバグ報告のコメントで案内されている（[WebKit bug 237322](https://bugs.webkit.org/show_bug.cgi?id=237322)）。無いブラウザでは何もしない。
- E-03 音の流れ：クリップごとのAudioBufferSourceNode → トラックのGainNode（音量・ミュート・ソロ）→ 全体のGainNode → 出力。クリックは専用のGainNodeを通して全体へ（M-07）。
- E-04 再生開始の計算：再生位置p秒から始める時、t0 = currentTime + 0.1 として、各クリップで次のようにする。start()は「オーディオの時計で何秒に鳴らすか」と「バッファの何秒目から鳴らすか」を秒で受け取る（[MDN](https://developer.mozilla.org/en-US/docs/Web/API/AudioBufferSourceNode/start)）。
  - 終わっているクリップ（startSec＋長さ ≤ p）は予約しない。
  - when = t0 + max(0, startSec − p)、offset = max(0, p − startSec) で start(when, offset) を呼ぶ。
  - startSecが負でも同じ式で正しく動く（M-02）。
- E-05 停止・位置移動：鳴っているノードを全部stop()して捨て、新しい位置で作り直す。AudioBufferSourceNodeは1回しか鳴らせないため（[MDN](https://developer.mozilla.org/en-US/docs/Web/API/AudioBufferSourceNode)）。
- E-06 再生中の音量変更：GainNodeの値は直接書き換えず、AudioParamの補間メソッド（setTargetAtTimeなど）でなめらかに変える。ブツッという音を防ぐため（[MDN](https://developer.mozilla.org/docs/Web/API/GainNode)）。
- E-07 クリック：JavaScriptのタイマーで直接鳴らさず、「この先に来る拍」をオーディオの時計に少しずつ先予約する先読み方式にする（[web.dev](https://web.dev/articles/audio-scheduling)）。設計値は「25msごとに100ms先まで」で、Phase 0で調整してよい。拍の時刻は k × (60 ÷ bpm) 秒（kは0から）。小節の頭（kが拍子の分子の倍数）は高い音、他は低い音。音は短いサイン波＋減衰で作り、音声ファイルは使わない。
- E-08 再生位置の表示：currentTimeから計算し、requestAnimationFrameで描く。outputLatencyが使えるブラウザ（Chrome・Edge 102、Firefox 70、Safari 18.4以降。[web.dev](https://web.dev/articles/audio-output-latency)）では、その分だけ線を遅らせ、聞こえる音と線を合わせる。
- E-09 音源の読み込み：WAVをdecodeAudioDataでAudioBufferにする。その端末のAudioContextのサンプルレートへ自動で変換される（[MDN](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/decodeAudioData)）ので、再生側のサンプルレートは固定しない。位置は秒で持っている（M-01）ので、変換されてもずれない。
- E-10 終わり：最後のクリップの終わりで自動で止める（クリックも止める）。
- E-11 メモリの見積もり：AudioBufferは32bitの数値で全部メモリに載る。48kHzなら1チャンネル1分で約11.5MB、4分×7トラック（全部モノラル）で約323MB（Claudeの計算）。スマホで足りるかはV-06で確かめる。足りない時の代案は「WAVを16bitのまま持ち、数秒ずつAudioBufferにして順に予約する方式」（メモリは約半分。継ぎ目に雑音が出ないかの確認が要る）。 → V-06の結果、代案は作らず、スマホでは約800MBを超える曲に警告を出す（D-13、13.2 Z-03）。
- E-12 画面ロックとアプリ切替：iPhoneで画面をロックしたり別アプリに切り替えたりすると再生が止まる問題は、iOS 17.1で直り、17.2〜17.3で再発、17.5で直ったという利用者の報告が残っている（WebKitの確認ではない。[WebKit bug 261554](https://bugs.webkit.org/show_bug.cgi?id=261554)）。今のiOSでの挙動はV-05で確かめ、止まるなら「画面を点けたまま使ってください」と案内する。 → V-05の結果、E-02を設定すれば鳴り続けたので、この案内は出さない（13.2 Z-02）。

## 8. 取り込み処理

貼られたファイルは、貼った人の端末で一度だ、48kHz・16bitのWAVに変換してから共有する。全員が同じPCMデータを聴くので、圧縮形式の「頭の無音」の扱いがブラウザで違っても、端末ごとに位置はずれない。

- I-01 受け付ける形式：貼った人のブラウザがデコードできる形式すべて（WAV・MP3・M4A/AAC・OGGなど）。デコードできなければ「この形式は読めませんでした。WAVかMP3で書き出してください」と出す。
- I-02 変換の手順：
  1. ファイルを読み込む。
  2. OfflineAudioContext（サンプルレート48000）のdecodeAudioDataでPCMにする。デコード結果はそのコンテキストのサンプルレートへ変換される（[MDN](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/decodeAudioData)）。
  3. チャンネルを整える（I-03）。
  4. 16bit PCMのWAVにする。−1.0〜1.0を超える値は切り詰める。
  5. SHA-256を計算する（I-10）。
  6. 立ち上がり（I-05）と波形の縮小データ（I-06）を計算する。
  7. 分割してアップロードする（I-08、I-09）。
- I-03 チャンネル：3チャンネル以上は2チャンネルにまとめる。2チャンネルで左右がほぼ同じ（差のRMSが和のRMSの−60dB未満）ならモノラルにする。容量とメモリが半分になる。−60dBは設計値で、テストで調整してよい。
- I-04 圧縮形式の注意：MP3などの圧縮音声は、先頭と末尾に余分な無音（パディング）が付き、量はエンコーダや中身で変わる（[web.dev](https://web.dev/articles/mse-seamless-playback)）。削り方がブラウザで違った例もある。Safariが0.5秒（24000フレーム）のMP3を26496フレーム（約0.552秒）としてデコードし、ChromeとFirefoxは正しく削れていた（修正済み。[WebKit bug 228215](https://bugs.webkit.org/show_bug.cgi?id=228215)）。そこで圧縮形式が貼られたら「DAWで作った位置と数十ミリ秒ずれることがあります。正確に合わせたい時はWAVで書き出してください」と出す。変換後のWAVを基準に並べ直せば、全員が同じに聞こえる。
- I-05 立ち上がりの検出（設計案。合成した信号でテストして値を決める）：
  1. モノラルにまとめ、5msごとのRMS（音の大きさの平均）を出す。
  2. 一番大きい区間のRMSから見て−30dBを最初に超えた区間を探す。
  3. その区間の中で、振幅が最大振幅の−40dBを初めて超えたサンプルを立ち上がりとする。
  4. 見つからなければnull。結果はAsset.onsetSecに入れる。
- I-06 波形の縮小データ：256サンプルごとの最大値・最小値を作り、端末のキャッシュに入れる。アップロードはしない（ダウンロードした人の端末でも作れる）。ズーム用に数段階作る。
- I-07 大きさの上限：変換後のWAVで200MBまで。48kHz・16bitで、モノラルなら約34分、ステレオなら約17分（Claudeの計算）。超えたら貼れない旨を出す。
- I-08 分割：変換後のWAVを8MBずつに区切る。Base64にすると1つ約10.7MB。GASのWebアプリが受け取れる大きさは公式に書かれていない（コミュニティでは50MB程度と言われる。[Google Groups](https://groups.google.com/g/google-apps-script-community/c/g4lRYw-bUHs)）ため、余裕を持たせた。V-01の結果で変えてよい。
- I-09 アップロードの順番：beginAsset（情報を登録）→ putPart（各パーツ。順不同・やり直し可・同時2本まで）→ commitAsset（全部そろったら確定し、クリップを作る）。確定するまで他の人には見えない。
- I-10 重複：同じ曲に同じSHA-256の音源があれば、送らずにそれを使う。
- I-11 途中で止まった音源：確定しないまま24時間たったものは、GAS側で毎日1回消す。時間指定のトリガーを使う（トリガーの実行時間は1日90分まで。[Apps Script quotas](https://developers.google.com/apps-script/guides/services/quotas)）。

## 9. スナップと位置合わせ

クリップを動かすと、拍の線・波形の立ち上がり・他クリップの端のうち、画面上でいちばん近いものに吸い付く。DAWを使えない人を助ける中心の機能なので、どこに吸い付いたかを必ず画面に出す。

- S-01 吸い付く相手（ターゲット）：
  - 拍の線と小節線（k × 60 ÷ bpm 秒）。線の間隔が12px未満になるほど縮めた時は、小節線だけに間引く。
  - 他のクリップの開始・終了・立ち上がり。
  - タイムラインの0秒。
- S-02 吸い付く側（アンカー）：動かしているクリップの開始・終了・立ち上がりの3点。
- S-03 決め方：すべての「アンカー × ターゲット」の組で画面上の距離を出し、しきい値（マウス8px、指16px）以内でいちばん近い組に合わせる。差が1px以内の同着は、①立ち上がり→拍の線 ②端→端 ③立ち上がり→立ち上がり ④端→拍の線 の順で選ぶ。①が先なのは、歌い出しを拍に合わせるのが主な目的だから。
- S-04 表示：吸い付いている間は、縦のガイド線と小さなラベル（例：「立ち上がり → 3小節1拍」）を出す。
- S-05 一時的に切る：Alt（MacはOption）を押しながらのドラッグでは吸い付かない。スマホは再生バーの吸い付きON/OFFで切る。
- S-06 種類ごとのON/OFF：拍・立ち上がり・端の3種類を個別に切り替えられる（各自の設定。5章のLocalSettings.snap）。
- S-07 ワンタッチの合わせボタン：
  - 「立ち上がりを近くの拍へ」：選んだクリップの立ち上がりを、いちばん近い拍の線に動かす。
  - 「頭を0秒へ」：startSecを0にする（DAWで1小節目から書き出したファイル向け）。
- S-08 微調整（U-12）では吸い付かない。
- S-09 立ち上がりの手直し：自動検出が外れた時は、波形の▼印をドラッグして直せる。Asset.onsetSecを更新して全員に反映し、その音源を使う全クリップに効く。
- S-10 計算は画面から切り離した純関数にする：`findSnap(anchors, targets, pxPerSec, thresholdPx) → { deltaSec, label } | null`。単体テストで、優先順位と境界（ちょうどしきい値）を確かめる。

## 10. 共有API（Apps Script）

GASのWebアプリ1本に、招待キー付きの小さなAPIを持たせる。書き込みは全部ロックをかけて1本ずつ処理し、曲ごとの版番号（version）で「変わったかどうか」を見分ける。

### 公開の設定

- B-01 デプロイ：「次のユーザーとして実行：自分（船長）」「アクセスできるユーザー：全員」。自分として実行すると、誰がアクセスしても持ち主として動く（[公式](https://developers.google.com/apps-script/guides/web)）。「全員」はログインしていない人も含む設定（[マニフェストのANYONE\_ANONYMOUS](https://developers.google.com/apps-script/manifest/web-app-api-executable)）。
- B-02 船長のアカウントで動くので、ファイルは全部船長のDriveに入り、容量も船長の15GBから使う。この15GBはGmail・Googleフォトと共用（[Google](https://support.google.com/drive/answer/9312312?hl=en)）。
- B-03 OAuthのアクセストークンは、絶対にクライアントへ返さない。自分として実行するWebアプリでは、トークンを送ると他のアプリにデータへのアクセスを許すことになる（[公式](https://developers.google.com/apps-script/guides/web)）。
- B-04 Driveのファイルの共有設定（リンク公開など）は変えない。読み書きはすべてGASを通す。

### 呼び方

- B-05 すべてPOST、本文はJSON文字列、Content-Typeは `text/plain;charset=utf-8`。application/jsonにするとCORSのエラーになる（コミュニティの知見。[Tanaike](https://tanaikech.github.io/2020/07/15/sample-scripts-for-requesting-to-web-apps-by-various-languages)）。
- B-06 GASが返す内容は script.googleusercontent.com の使い捨てURLへリダイレクトされる（[公式](https://developers.google.com/apps-script/guides/content)）。fetchは既定でリダイレクトに従うので、そのまま受け取れる。
- B-07 本文の形：`{ action, key, ...引数 }`。返事：`{ ok: true, data }` または `{ ok: false, error: { code, message } }`。
- B-08 失敗したら、通信エラーと一時的なエラーだけ、1秒・2秒・4秒…と間をあけて最大5回やり直す。鍵の誤りや取り消しはやり直さない。
- B-09 1つの端末から同時に出すリクエストは2本まで。

### 操作の一覧

| action | 入力 | 返り値 | 用途 |
| --- | --- | --- | --- |
| ping | なし | serverTime | 接続と鍵の確認（自分の名前と役割を返す） |
| listProjects | なし | 曲の一覧（id, title, version, updatedAt, updatedBy） | 一覧画面 |
| createProject | title, bpm, timeSig | Project | 新しい曲 |
| getProject | projectId | Project | 曲を開く |
| getVersion | projectId | version, updatedAt, updatedBy | 変更があるかの確認（軽い） |
| applyOps | projectId, baseVersion, ops\[\] | 新しい版のProject、失敗した操作の一覧 | すべての編集 |
| deleteProject | projectId | なし | 曲のフォルダをDriveのゴミ箱へ |
| beginAsset | projectId, 音源の情報（sha256, channels, frames, partCount など） | assetId（同じsha256があればそのid） | アップロード開始 |
| putPart | assetId, index, base64 | なし | パーツを1つ保存 |
| commitAsset | projectId, assetId, 作るクリップ（trackId, startSec） | Project | 確定してクリップを作る |
| getPart | assetId, index | base64 | パーツを1つ受け取る |
| createInvite | name | 招待リンク用の鍵（この時だけ返す） | メンバーを追加する（船長だけ） |
| listMembers | なし | メンバーの一覧（id, name, role, createdAt, revoked） | メンバー管理画面（船長だけ） |
| revokeMember | memberId | なし | 招待を取り消す（船長だけ） |
| driveInfo | fileId, resourceKey | name, size, mimeType, chunkCount | Drive の共有リンクのファイルの情報（P1-16） |
| driveChunk | fileId, resourceKey, index | base64（8MB ずつ） | Drive のファイルを受け取る（P1-16） |

### applyOpsで送れる操作

- B-10 addTrack, renameTrack, reorderTracks, deleteTrack, addClip, moveClip（startSec, trackId）, setClipLock, renameClip, deleteClip, setTempo, setTimeSig, renameProject, setOnset（assetId, onsetSec）。
- B-11 操作は1つずつ適用する。baseVersionが古くても、対象が残っていれば適用する（後から来た方が勝つ）。対象が消えていた操作だけを失敗として返す。
- B-12 操作を適用するロジックは、フロントとGASで同じコードを使う（16章の /shared）。フロントは送る前に手元でも適用して画面をすぐ変え、返ってきた正式な版で上書きする。
- B-13 deleteTrackは中のクリップも消す。音源（Asset）はどのクリップからも使われなくなっても残す（元に戻す操作のため）。曲を消す時にまとめて消える。

### 排他制御と変更の確認

- B-14 書き込み（applyOps, createProject, commitAsset, deleteProject）は、LockService.getScriptLock() の waitLock(30000) で1本ずつにする。script lockは、ユーザーが誰であっても同じ区間を同時に実行させない（[公式](https://developers.google.com/apps-script/reference/lock/lock)）。
- B-15 versionは書き込みのたびに+1。フロントは曲を開いている間、15秒ごとにgetVersionを呼び、変わっていたらgetProjectで取り直す。タブが隠れている間は止め、戻った時にすぐ確認する。
- B-16 「自分として実行」なので、全員のリクエストが船長の実行枠を使うと考えられる（推論）。同時実行の上限は1ユーザー30。6人が15秒ごとに確認する程度なら収まる見込みだが、V-09で確かめる。

### Driveの置き場所

```
コーラス練習ソフト/        ← ルートフォルダ。IDをスクリプトのプロパティ ROOT_FOLDER_ID に保存
  projects/
    <projectId>/
      project.json
      assets/
        <assetId>/
          part-000.bin
          part-001.bin
          …
```

- B-17 パーツはBase64を戻したバイナリで保存する（Base64のままより容量が約3/4になる）。
- B-18 招待キー：メンバーごとに、推測できない長さのランダムな鍵をサーバーで作る（例：Utilities.getUuid()を2つつなげる）。サーバーには鍵のSHA-256だけを、スクリプトのプロパティ MEMBERS にJSONで保存する（1値9KBまでなので、10人程度なら収まる）。照合は一致する文字数に関係なく同じ手順で行う。

* B-19 役割はadmin（船長）とmemberの2つ。createInvite・listMembers・revokeMemberはadminだけが使える。最初のadminは、セットアップの時にApps Scriptのエディタでsetup()を実行して作り、招待リンクをログに出す（W-10）。
* B-20 招待リンクの形は `<アプリのURL>#k=<鍵>`。鍵は「#」より後ろ（フラグメント）に入れる。フラグメントはHTTPのリクエストでサーバーに送られず、ページのJavaScriptだけが読む（[Microsoft IEInternals](https://blogs.msdn.microsoft.com/ieinternals/2011/05/16/url-fragments-and-redirects)）ので、GitHub Pagesのサーバーには鍵が届かない。アプリは鍵をlocalStorageに保存し、すぐにhistory.replaceStateでアドレス欄から消す。
* B-21 「誰が更新したか」（updatedBy）には、クライアントが送る名前ではなく、鍵からサーバーが引いたメンバー名を使う。
* B-22 revokeMemberで取り消した鍵には、次のリクエストから error.code = 'revoked' を返す。アプリはそれを受けたら保存した鍵を消し、「このリンクは使えなくなりました。船長に新しいリンクをもらってください」と出す。
* B-23 鍵は推測できない長さなので、間違えた回数の制限は付けない（総当たりが現実的でないため。推論）。

### 公式に書かれている上限（無料のGoogleアカウント）

| 項目 | 上限 |
| --- | --- |
| 1回の実行時間 | 6分 |
| 同時実行 | 1ユーザー30、1スクリプト1,000 |
| トリガーの合計実行時間 | 1日90分 |
| スクリプトのプロパティ | 1値9KB、全体500KB |

出典：[Apps Script quotas](https://developers.google.com/apps-script/guides/services/quotas)。Webアプリが受け取れる・返せる大きさはこのページにないので、V-01・V-02で確かめる。

## 11. 端末内キャッシュ

一度ダウンロードした音源はブラウザのIndexedDBに保存し、次からは通信しない。ブラウザの都合で消されることがある前提で作り、消えていたら黙って取り直す。

- C-01 保存先：IndexedDB。キー＝assetId、値＝WAVのバイト列。読み出した時にSHA-256を確かめ、合わなければ捨てて取り直す。
- C-02 音源の中身は変わらない（M-04）ので、assetIdが同じなら古くならない。期限は付けない。
- C-03 消える前提：Safari（iOS 17・macOS Sonoma以降）は、全体の上限を超えた時や端末の空きが少ない時などに、しばらく使われていないサイトからサイト単位でデータを消す。開いているページがあるサイトと「永続」扱いのサイトは除外される（[WebKit](https://webkit.org/?p=14403)）。
- C-04 起動時に navigator.storage.persist() を呼ぶ。ただし許可するかはWebKitの判断次第で保証はない（[WebKit](https://webkit.org/?p=14403)）し、Safari 17で常にfalseが返るという報告もある（[WebKit bug 271401](https://bugs.webkit.org/show_bug.cgi?id=271401)）。当てにはしない。
- C-05 容量：保存の前に navigator.storage.estimate() で空きを見る。足りなければ、最後に開いた日が古い曲の音源から消す。設定画面に「この端末の保存量」と「保存した音源を消す」ボタンを置く。
- C-06 project.jsonも最後に開いた版を保存する。通信できない時は、その版と保存済みの音源で再生だけできる（「いまは編集できません」と出す）。
- C-07 波形の縮小データ（I-06）も同じ場所に保存する。

## 12. 対応環境と非機能要件

PCの最新ブラウザを主な対象にし、iPhoneとAndroidは「再生と位置合わせができる」ことを目標にする。

- N-01 PC：Chrome・Edge・Firefox・Safariの最新版と、その1つ前の版。
- N-02 iPhoneはiOS 17以降のSafari（E-02の設定がiOS 17から使えるため）。Androidは最新版のChrome。
- N-03 規模の目標：1曲あたり最大8トラック・最長10分。スマホで扱える量はV-06の結果で決め直す（E-11）。 → V-06の結果、iPhoneではモノラルなら8トラック・10分が収まった（13.1）。
- N-04 速さの目標：保存済みの曲なら、再生ボタンから音が出るまで0.3秒以内。PCでクリップをドラッグしてもカクつかない。
- N-05 同期：全トラックとクリックが同じオーディオの時計で鳴ること（14章 T-02で確かめる）。
- N-06 容量の目安：48kHz・16bitのWAVは、モノラル1分で約5.8MB。船長の15GBが全部空いていれば約2,600分ぶん（Claudeの計算）。実際は Gmail・Googleフォトと共用（B-02）。設定画面に使用量を出す。
- N-07 通信が切れた時：再生は保存済みの音源で続ける。保存できなかった操作は「未送信」として残し、再送ボタンを出す。
- N-08 消したデータ：曲の削除はDriveのゴミ箱へ移すだけにする（10章 deleteProject、U-03）。
- N-09 画面：日本語、文字は大きめ、ボタンは指で押しやすい大きさ。
- N-10 公開範囲：GitHub Pagesのサイトはインターネットに公開され、無料プランではリポジトリも公開にする必要がある（[GitHub Docs](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site)）。ページの外枠（空の画面）とコードは誰でも見られる前提で、招待リンクの鍵がなければ曲も音源も一切読めない作りにする（B-18〜B-23）。

## 13. Phase 0 技術検証リスト

公式に書かれていない前提や、端末ごとに挙動が変わる前提を、本実装の前に小さな試作で確かめる。結果は状態の列と、各章の該当IDに書き戻す。

| ID | 確かめること | やり方 | 合格の目安 | 理由 | 状態 |
| --- | --- | --- | --- | --- | --- |
| V-01 | GASが受け取れる大きさ | 2・4・8・16・32MB相当のBase64をputPartで送る | 8MBパーツ（約10.7MB）が10回続けて通る | 公式に上限の記載がない（I-08） | 合格（13.1） |
| V-02 | GASが返せる大きさ | 同じ大きさをgetPartで受け取る | V-01と同じ | V-01と同じ | 合格（13.1） |
| V-03 | GitHub PagesからGASへのPOST | PCの4ブラウザ、iPhoneのSafari、AndroidのChromeでpingとputPart | 全部成功する | B-05はコミュニティの知見で、公式の保証がない | PCのChrome（GitHub Pagesから）とiPhoneのSafariで成功（13.1）。Firefox・Edge・Mac Safari・Android待ち |
| V-04 | iPhoneのマナーモード | E-02の設定あり・なしで再生する | 設定ありならマナーモードでも鳴る | E-02 | 合格（iPhone。13.1） |
| V-05 | iPhoneの画面ロック・アプリ切替 | 再生中にロック、別アプリへ切替、戻る | 挙動を記録する。止まるなら案内文を出す | E-12（修正と再発の履歴） | 記録済み（iPhone。13.1）。E-02ありならロック・ホーム・アプリ切替でも鳴り続ける |
| V-06 | スマホのメモリ | 4分×7トラック、10分×8トラックを読み込んで再生する | 落ちない規模を記録し、N-03を決め直す | E-11 | iPhoneは記録済み（13.1）：10分×8モノラルまで最後まで再生、10分×8ステレオは落ちた。Android待ち |
| V-07 | MP3から変換したWAVの頭 | 同じMP3をChrome・Safari・Firefoxで変換し、音の頭のサンプル位置を比べる | 差を記録する（I-04の注意文の根拠） | I-04 | Chromium系は済み（13.1）。iPhone・Firefox待ち |
| V-08 | 予約どおりに鳴るか | OfflineAudioContextで、startSec＝1.000のクリップとクリックを書き出す | 音の頭が48000サンプル目（48kHz時）に来る（誤差1サンプル以内） | E-04の式の確認 | Chromium系とiPhoneのSafariで合格（13.1）。PCのSafari・Firefox・Android待ち |
| V-09 | GASの混み具合 | 6端末相当で、15秒ごとのgetVersion＋同時アップロード2本を30分続ける | エラーがやり直しで回復し、待ち時間が数秒以内 | B-16 | 合格（1台から。13.1） |
| V-10 | 端末への保存 | 300MBの音源をIndexedDBに保存し、ブラウザを再起動する | 残るか消えるかを記録する（消えてもC-01で取り直せればよい） | C-03 | PCのChromeとiPhoneで記録済み（13.1）：iPhoneはSafariを完全に終了した後も残った。Android待ち |
| V-11 | アプリ内ブラウザ | 招待リンクをLINEで送り、LINEの中で開いた場合とSafari・Chromeで開いた場合を比べる | どちらでも鍵が読めるか、保存先が別になるかを記録し、U-01の案内文を決める | アプリ内ブラウザはSafari・Chromeと保存場所が別になることがある（推論） | iPhoneのLINEは外のブラウザ（Safari）で開いた（13.1）。LINE内で開く場合とAndroidは未確認 |

### 13.1 検証結果（書き戻し）

試作は /spikes（手順は spikes/README.md）。2026-11-29、この PC（Windows・Claude アプリ内の Chromium 156）で確かめた分。Chrome・Edge も同じ Chromium 系なので同じ結果になる見込みだが、実機の Chrome・Edge でも一度開いて確かめる。

**V-01・V-02（合格）**：船長のGAS（自分として実行・全員）に、試作ページから putPart / getPart を送った。どの大きさも、送ったバイト列と受け取ったバイト列のSHA-256が一致した。

| バイナリ | Base64 | putPart | getPart |
| --- | --- | --- | --- |
| 1MB | 1.3MB | 5.5秒 | 3.3秒 |
| 2MB | 2.7MB | 10.0秒 | 4.2秒 |
| 4MB | 5.3MB | 16.5秒 | 5.7秒 |
| 8MB | 10.7MB | 18〜29秒（11回） | 10〜14秒（11回） |
| 16MB | 21.3MB | 54.3秒 | 19.8秒 |
| 32MB | 42.7MB | 89.1秒 | 26.4秒 |

- 8MBパーツは10回続けて全部成功（I-08の8MBで進めてよい）。32MB（Base64で約43MB）まで通ったので、上限はこれより上にある。
- 時間はほぼ大きさに比例し、パーツを大きくしても速くはならない。送る側はGASの中の処理（Base64を戻してDriveに保存）が半分以上を占める。目安は上り約0.3MB/秒、下り約0.6〜1.2MB/秒（同時1本の時）。
- 見積もり（Claudeの計算）：4分×7トラック（モノラル、約160MB）を初めて開く時は、2本同時で約2〜3分かかる。貼る側は200MBの音源で約5〜6分。N-04（0.3秒）は保存済みの曲が対象なので矛盾はないが、初回の待ち時間は画面で進み具合を出す必要がある（U-09と同じ扱い）。
- V-03 のうち、PCのChromium系からの ping・putPart・getPart は成功（Content-Type: text/plain、リダイレクトに従う、でCORSのエラーなし）。

**V-09（合格・1台から）**：PC1台のブラウザで、6人ぶんの15秒ごとのgetVersion、8MBのputPartを2本同時に連続、1人60秒ごとのロック付き書き込み（ロックを0.3秒握る）を30分続けた。

| 操作 | 回数 | 失敗 | やり直し | 中央値 | 遅い5% | 最大 |
| --- | --- | --- | --- | --- | --- | --- |
| getVersion | 720 | 0 | 0 | 0.98秒 | 1.43秒 | 2.28秒 |
| 書き込み（ロック） | 174 | 0 | 0 | 1.51秒 | 1.90秒 | 2.38秒 |
| putPart 8MB（2本同時） | 144 | 0 | 0 | 25.1秒 | 31.7秒 | 39.6秒 |

- エラーは1回も出ず、やり直しも起きなかった。getVersionと書き込みは混んでいても2.4秒以内。
- 2本同時のputPartは1本ずつの時（約25秒）とほぼ同じ時間で済んだので、B-09の「同時2本」で速さはほぼ倍になる。
- 足りない点：全部1台・1つの回線から送った。6台が別々の回線から来る場合は確かめていない。本番の前に、2台以上で同時に開いて短く（5分ほど）もう一度回すとよい。
- 気づいた点（提案）：試作のputPartは、やり直しの時に古いパーツをDriveのゴミ箱へ移す。ゴミ箱の中身も船長の15GBに数えられるので、30分で約1GBがゴミ箱にたまった。本番でも、やり直しやI-11の後片付けでゴミ箱に移すと容量を食う。ゴミ箱に移さずに消す方法（Drive APIの高度なサービスを使う）にするかを決める必要がある。

**V-08（合格・Chromium系）**：OfflineAudioContext で34件を書き出し、すべて期待位置との差1サンプル以内。
- startSec＝1.000 が48000サンプル目に来た。途中から（offset）、負のstartSec（M-02）、T-08想定（1.700＋頭0.300 → 2.000秒）も差0。
- 44.1kHzのコンテキストでも同じ。48kHzのWAVをdecodeAudioDataで44.1kHzに変換しても、1.700秒に置いた音の頭が2.000秒に来た（E-09の前提どおり）。変換後の長さは48000→44099フレームで、1フレーム短くなる。
- 端数の時刻（1.00001秒＝48000.48サンプル）は次のサンプル（48001）に丸められた。
- クリック（120・4/4）は0.5秒ごと、小節の頭（0・2・4秒）だけ高い音になった（T-05の音の部分）。
- 実時間の先読み（E-07、25msごとに100ms先まで）を10秒：20拍すべて、鳴る時刻より68ms以上前に予約できた（遅れ0）。

**V-07（Chromium系）**：試験音源は「0.500秒から音が始まる2.000秒の音」。OfflineAudioContext(48000)で読んだ結果：

| 形式 | 長さ（期待96000） | 頭のずれ |
| --- | --- | --- |
| WAV | 96000 | 0 |
| MP3（LAMEのギャップレス情報あり。ふつうの書き出し） | 96000 | −1サンプル（0.02ms） |
| MP3（ギャップレス情報なし） | 97920 | **＋1104サンプル（23ms遅れる）** |
| M4A（AAC・MP4入れ物） | 96000 | 0 |
| AAC（入れ物なしのADTS） | 97280 | **＋1024サンプル（21ms遅れる）** |
| OGG Vorbis | 96000 | −1サンプル |

ブラウザが同じでも、ファイルに「頭の余分の量」の情報が入っていないと20ms以上ずれる。I-04の注意文は必要という裏付けになった。Safari・Firefoxの結果を足してから注意文を決める。

**V-10（一部・Chromium系）**：100MB×3を保存できた（書き込み1件約0.45秒、読み出し約0.27秒、SHA-256の確認は100MBで約0.31秒）。persist()はfalse、使える量の見積もりは約5.4GB。ブラウザ再起動後に残るかはまだ。

**V-11（一部）**：`#k=…` 付きで開くと鍵がlocalStorageに入り、アドレス欄から消えることを確認（B-20の作り）。LINE内のブラウザはまだ。

**V-06（参考・PC）**：4分×7トラック（モノラル）を本番と同じ流れ（WAV→decodeAudioData）で読み込み、約10秒で再生を始められた。AudioBufferは合計約308MB。スマホが本題。

#### iPhone（2026-11-29、船長の実機。Safari 27.2。UAのOS表記は「iPhone OS 18_7」）

**V-04（合格）**：E-02（`navigator.audioSession.type = 'playback'`）を設定すると、マナースイッチをオンにしても鳴った。navigator.audioSessionはあり、既定の種類は 'auto' と返った（仕様書の「既定はambient」とは表記が違う）。設定なしの時にマナーモードで無音になったかは、記録の欄が1つしかなかったため残っていない（ページを直したので、次に測る時は両方残る）。

**V-05（記録）**：画面を隠した時（ロック・ホームへ戻る）の挙動は、E-02の設定で大きく変わった。
- 設定なし（'auto'）：隠したとたんにAudioContextが `interrupted` になり音が止まる。戻ると `suspended` に変わり、そのままでは鳴り出さない。もう一度ユーザーが操作して resume() すると再開する。
- 設定あり（'playback'）：隠している間も `running` のままで、オーディオの時計も実時間どおり進んだ（約4秒と約8秒の2回）。船長のメモ「E-02をチェックすると全部なってる」。
- 本実装への反映（案）：E-02は必ず設定する。それでも `interrupted` や `suspended` になった時のために、AudioContextの状態の変化を見て、再生ボタンを「再開」に変える（勝手に鳴らさない。W-09）。E-12の「画面を点けたまま使ってください」という案内は、E-02を設定していれば要らない見込み。別アプリへ切り替えた時の挙動は、まだ記録できていない。

**V-08（合格）**：34件すべて差1サンプル以内。Chromium系では48kHz→44.1kHzの変換で1フレーム短くなったが、iPhoneでは44100フレームちょうどだった。先読みのクリックは20拍とも遅れなし（最小の余裕73ms）。outputLatency は約12.2ms、baseLatency は約2.7msが取れた（E-08で使える）。

**V-06（途中）**：4分×7トラック（モノラル、AudioBuffer合計約308MB）を1.4秒で読み込み、再生が始まった。最後まで鳴ったか、10分×8トラックで落ちないかは、まだ。

**V-10（途中）**：100MB×3を保存し、読み出してハッシュも一致した（読み出し約60〜110ms、SHA-256は100MBで約31ms）。persisted()はfalse、使える量の見積もりは約39GB。保存から確認までが8秒だったので、Safariを完全に終了してから確かめたかは分からない。

**V-11（途中）**：Safariで `#k=…` を開くと鍵が保存され、アドレス欄から消えた。LINEの中のブラウザでの結果はまだ。

**V-03（やり直し）**：pingが「HTTP 405 Not Allowed」で失敗した。返事はGASではなくGitHub Pages（nginx）から来ていて、URL欄が空のまま、ページ自身にPOSTしていたとみられる。試作ページを直した：URL欄から「…/exec」の部分だけを取り出す、空なら送らずに知らせる、4xxはやり直さない（B-08では「一時的なエラー」だけがやり直しの対象のため）。

#### PCのChromeとiPhone 2回目（2026-11-29 夕方、船長の実機）

**V-03（PCのChrome・iPhoneのSafariで成功）**：本番と同じ条件（GitHub Pagesのページから船長のGASへ）で、ping・putPart・getPartが通った。PCはChrome 158、iPhoneはSafari 27.2。2〜32MBの往復と8MBの10回連続も、どちらも全部成功した。iPhoneでは32MBのgetPartで1回だけ通信エラー（Load failed）が出たが、B-08のやり直しで1秒後に回復した。

**V-04（追記）**：2回目は「設定なし」でもマナーモードで聞こえたと記録された（船長の記録）。1回目の「設定なし」のイベントでは、種類が 'auto' のまま鳴り始めているので、'auto' でもマナースイッチで無音にならない可能性がある。ただし設定なし・ありを1回ずつしか比べていないので、どちらとも決められない。どちらにしてもV-05の結果からE-02は必要なので、本実装では必ず設定する。

**V-05（記録）**：E-02ありで、ロック・ホームへ戻る・別アプリへの切替を約20秒ずつ3回やり、ずっと鳴り続けた（AudioContextは running のまま。船長のメモ「ずっと続いていた」）。

**V-06（iPhoneの記録）**：

| 規模 | AudioBufferの合計 | 結果 |
| --- | --- | --- |
| 4分×7トラック・モノラル | 約308MB | 1.4秒で読み込み、最後まで再生 |
| 10分×8トラック・モノラル | 約879MB | 3.4秒で読み込み、最後まで再生 |
| 10分×8トラック・ステレオ | 約1.76GB（の予定） | 8トラック目の読み込み中に落ちた（Safariの「問題が繰り返し起きました」） |

- この iPhone では、N-03（8トラック・10分）はモノラルなら収まる。全トラックがステレオだと収まらない。上限は約0.9GB〜1.6GBの間にある（機種のメモリ量は記録していない）。
- I-03（左右がほぼ同じならモノラルにする）が効くので、合唱の録音ではたいてい収まる見込み。伴奏などステレオが混じる場合に備えて、提案は次のどちらか（船長の判断が要る）：①スマホでは読み込む前に合計の大きさを見積もり、約800MBを超えたら「この曲はスマホでは重すぎます」と出す。②E-11の代案（16bitのまま持ち、数秒ずつAudioBufferにする）を作る。①は簡単で、②は手間がかかるが上限がほぼなくなる。

**V-10（記録）**：iPhoneはSafariを完全に終了（アプリの切り替え画面で上にはじく）してから開き直しても、300MBが残っていてハッシュも一致した。PCのChromeでも残っていた（使える量の見積もりは約10.5GB）。どちらも persisted() は false。

**V-11（記録）**：iPhoneのLINEで招待リンクを押すと、LINEの中ではなくSafariが開いた。船長のLINEが「リンクを外のブラウザで開く」設定になっている可能性がある。メンバーのLINEの設定はそれぞれ違うかもしれないので、U-01の「SafariやChromeで開き直してください」という案内は残しておく。LINEの中のブラウザで鍵が読めるかと、保存場所が別になるかは、まだ確かめられていない。

#### まだ確かめていないこと

- Android（V-03・V-06・V-08・V-10・V-11）。
- PCのFirefox・Edge・MacのSafari（V-03・V-07・V-08）。Windowsには今のSafariがないので、MacのSafariの代わりにiPhoneのSafari（同じWebKit）で見るかを決める。
- V-07のSafari（iPhoneで試験音源6種を調べれば足りる）。
- V-09を2台以上で同時に回すこと。

### 13.2 Phase 0 で決めたこと

2026-11-29、船長の判断でPhase 0の残りは見送り、Phase 1に進む（D-14）。13.1の結果から、本実装では次のようにする。

- Z-01 I-08の分け方は8MBのまま。GASは32MB（Base64で約43MB）まで受け渡せた。
- Z-02 E-02は必ず設定する。それでもAudioContextが `interrupted` か `suspended` になった時は、再生ボタンを「再開」に変える（勝手には鳴らさない。W-09）。E-12の「画面を点けたまま使ってください」という案内は出さない。
- Z-03 スマホ（指で操作する端末）では、曲を開く前に、全クリップのAudioBufferの合計（フレーム数×チャンネル数×4バイト）を見積もる。約800MBを超えたら「この曲はスマホでは重すぎて、途中で止まることがあります」と出し、「それでも開く」「やめる」を選べるようにする（D-13）。800MBは、iPhoneで879MBが動いて1.6GB前後で落ちたことから決めた。
- Z-04 I-04の注意文は出す。ギャップレスの情報がないMP3と入れ物なしのAACは、Chromium系で20ms以上ずれた（13.1）。
- Z-05 初めて曲を開く時は音源のダウンロードに数分かかる（13.1 V-01）。ダウンロード中も進み具合を％で出す（U-09と同じ扱い）。
- Z-06 未確認のまま進む端末：Android、PCのFirefox・Edge・MacのSafari。N-01・N-02の対象からは外さない。問題が出たらその時に直す。
- Z-07 Driveのゴミ箱：消すものはゴミ箱に移すだけにする（2026-11-29 船長の判断）。ゴミ箱の分も船長の15GBに数えられるので、putPartをやり直した時に同じパーツがすでに保存されていれば（大きさとSHA-256が同じなら）保存し直さず、ゴミ箱を増やさない。空にするのは船長が自分で行う。

## 14. 受け入れ基準

次の項目をすべて満たしたらPhase 1の完了とする。確かめたらチェックを付ける。

2026-11-29：船長がひととおり確かめ、すべて通ったものとして Phase 1 を完了とした（船長の判断。問題が見つかったら報告をもらって直す）。V-12 も同じ扱い。

### 共有

- [x] T-01 端末Aで貼った音源が、端末Bで操作しなくても15秒以内に現れ、再生できる。
- [x] T-02 端末Aでクリップを動かすと端末Bに15秒以内に反映され、両方で同じ位置で鳴る（OfflineAudioContextで書き出した音の頭の位置が一致する）。
- [x] T-03 端末Bで音量・ミュート・ソロ・クリックを変えても、端末Aの聞こえ方は変わらない。
- [x] T-04 招待リンクを開くだけで使え、開いた後はアドレス欄から鍵が消える。鍵を持たない端末や、取り消した鍵の端末では、曲の一覧も音源も取得できない。

### クリックと再生

- [x] T-05 テンポ120・4/4でクリックをONにすると、0秒から0.5秒間隔で鳴り、0秒・2.0秒・4.0秒…の小節の頭だけ音が違う。
- [x] T-06 6人分＋伴奏の7トラック・4分の曲が、PCで止まらず最後まで再生できる。
- [x] T-07 好きな位置から再生しても、全トラックとクリックがずれない。

### 位置合わせ

- [x] T-08 頭に0.300秒の無音がある録音を、テンポ120・4/4の2小節目1拍目（2.000秒）の線の近くに落とすと、立ち上がりがその線に合う（startSec＝1.700、誤差1ms未満）。
- [x] T-09 クリップの開始が、別のクリップの終わりに吸い付く。
- [x] T-10 Altを押しながらだと吸い付かない。←→で1msずつ動く。
- [x] T-11 ロックしたクリップは、ドラッグでも微調整でも動かない。
- [x] T-12 「元に戻す」で直前の移動が戻り、他の端末にも戻った位置が反映される。

### 取り込みと保存

- [x] T-13 MP3を貼ると注意が出て、WAV（48kHz・16bit）として保存される。
- [x] T-14 2回目に曲を開いた時、音源の通信が起きない。
- [x] T-15 保存した音源を消しても、取り直して元どおり再生できる。

### スマホ

- [x] T-16 iPhoneでマナーモードにしても音が出る（V-04が合格の場合）。
- [x] T-17 iPhone・Androidで、長押しで選んだクリップを微調整パネルで動かせる。

### 自動テスト

- [x] T-18 単体テストで次を確かめる：スナップの計算（S-10）、立ち上がり検出（合成信号で）、再生予約の計算（E-04のwhen・offset）、WAVの書き出しと読み込みの往復、操作の適用（B-12）。

## 15. Phase 2 録音機能の設計メモ

録音そのものは軽いが、録った音を正しい位置に置く「遅れの補正」が端末ごとに違うのが重い。Phase 1の位置合わせ機能があれば、補正が多少ずれても手で直せるので、Phase 1の後に足す。

- R-01 録り方：getUserMediaでマイクを開き、AudioWorkletでPCMをそのまま受け取ってWAVにする。MediaRecorderは圧縮形式で書き出すので、8章 I-04と同じ頭のずれが入りうる（推論。Phase 2の最初に確かめる）。
- R-02 マイクの自動処理を切る：echoCancellation・noiseSuppression・autoGainControlをfalseにする。ブラウザの既定は会話向けで、音楽の録音向けではない（[Mozilla](https://blog.mozilla.org/webrtc/fiddle-of-the-week-audio-constraints/)）。
- R-03 遅れの補正：出力側の遅れはAudioContext.outputLatencyで推定できる（Chrome・Edge 102、Firefox 70、Safari 18.4以降。[web.dev](https://web.dev/articles/audio-output-latency)）。入力側の遅れはブラウザから正しく取れないことがある（推論）。そこで端末ごとに「補正値」を持ち、初期値を outputLatency＋baseLatency とし、測定ボタン（スピーカーから鳴らしたクリックをマイクで録って差を測る）で更新できるようにする。
- R-04 イヤホンの案内：スピーカーで他のパートを流しながら録ると、それも録音に入る（推論）。Bluetoothイヤホンは出力の遅れを持つ機器の例として挙げられている（[web.dev](https://web.dev/articles/audio-output-latency)）ので、有線イヤホンをすすめる表示を出す。
- R-05 録ったテイクは、普通の音源と同じ取り込み処理（8章）で共有する。
- R-06 Phase 1のうちに用意しておくこと：Assetに `source: 'upload' | 'recording'` を足せる形にしておく。取り込み処理を「ファイル→PCM」と「PCM→共有」の2段に分けておく。

### 15.1 作った内容（2026-11-29）

- 再生バーの「● 録音」→ 準備の画面（録るトラック、遅れの補正値、イヤホンの案内）→「● 録音を始める」で、いまの再生位置から他のトラックとクリックを鳴らしながら録る。上に「録音中」と「■ 録音を止める」が出る（スペースキーでも止まる）。
- R-01：マイクの PCM を AudioWorklet でそのまま受け取る（圧縮しない）。再生と同じ AudioContext なので、録れたサンプルにオーディオの時計の印が付く。
- R-02：echoCancellation・noiseSuppression・autoGainControl を切って開く。iPhone では録音の間だけ audioSession を 'play-and-record' にし、終わったら 'playback'（E-02）に戻す。
- R-03：録れたサンプルの位置 ＝ 再生を始めた位置 ＋（サンプルの時刻 − 再生を始めた時刻）− 補正値。補正値は端末ごとに保存する。初めの値は outputLatency＋baseLatency＋マイクの latency。「測る」でスピーカーから「ピッ」を5回鳴らしてマイクで録り、遅れの中央値を補正値にする（ばらつきが10ms を超えたら使わない）。
- R-04：準備の画面で、有線のイヤホンをすすめる。
- R-05：録った音は取り込み処理の後半（PCM→共有）に渡し、48kHz・16bit の WAV にして共有する。Asset.source は 'recording'。
- 確かめたこと（この PC の Chromium、仮のマイク＝出力を80ms 遅らせて返す経路）：測定は101ms（ばらつき0）。その補正で録ったクリップの立ち上がりは、お手本の立ち上がり（0.300秒）と0.3ms の差で重なった。計算の部分は単体テストあり。
- まだ確かめていないこと：本物のマイク（PC・iPhone・Android）での測定と録音、Bluetooth イヤホンの時。

## 16. Claude Codeへの進め方

TypeScriptで書き、音の計算・吸い付き・データ操作は画面から切り離した純関数にしてテストする。Phase 0の試作から始め、結果をこの仕様書に書き戻してから本実装に入る。

### 技術の選び方

- W-01 フロント：Vite＋TypeScript＋React。波形とタイムラインはCanvasで描く。テストはVitest。
- W-02 GAS：コードはビルドで1つのファイルにまとめ、claspか手作業でApps Scriptに上げる。
- W-03 /sharedの型とapplyOpsは、フロントとGASの両方から使う（B-12）。GAS側は、Google固有の呼び出し（DriveAppなど）を薄い層に分け、残りをNodeの単体テストで確かめられるようにする。

### フォルダ構成

```
/app            フロント（Vite）
  src/audio     再生エンジン、クリック、WAVの読み書き、立ち上がり検出
  src/snap      吸い付きの計算
  src/storage   StorageAdapter（GAS版）、IndexedDBキャッシュ
  src/ui        画面
/shared         型定義、applyOps（フロントとGASで共通）
/gas            Apps Script（API、Drive操作、トリガー）
/spikes         Phase 0の試作（V-01〜V-10）
/docs/SPEC.md   この仕様書をMarkdownで書き出したもの
README.md       セットアップ手順（日本語）
```

### 作業の順番

1. Phase 0の試作（/spikes）。結果を13章の表と、関係するID（E-11、I-08など）に書き戻す。
2. /sharedの型とapplyOps。単体テスト付き。
3. 再生エンジン。最初はサーバーなしで、手元のファイルだけで鳴る版を作る。
4. タイムライン画面と吸い付き。
5. 取り込み処理（WAV変換・立ち上がり・波形）。
6. GASのAPIとStorageAdapter。ここで初めて6人で共有できるようになる。
   - 6のあと：Google Driveの共有リンクから取り込む（P1-16）。最初に「リンクを知っている全員」に公開されたファイルをGASで読めるかを確かめる。
7. 端末内キャッシュ。
8. スマホ向けの調整。
9. 14章の受け入れ基準を確かめる。

3〜5を先にやるのは、共有がなくても「並べる・揃える・聴く」の中心部分を船長一人で試せるから。

### 守ってほしいこと

- W-04 仕様にない機能を足さない。足したい時は提案として書き、船長の返事を待つ。
- W-05 13章の未確認事項を推測で決めない。試作の結果で決める。
- W-06 秘密情報をリポジトリに入れない。招待キーはハッシュだけをGASのスクリプトのプロパティに置き、鍵そのものはどこにも保存しない（本人に招待リンクとして渡すだけ）。GASのURLは設定ファイルに置いてよい（公開される前提）。
- W-07 GASのOAuthトークンをクライアントへ返さない（B-03）。
- W-08 時間の計算は秒（倍精度）で行い、表示する時だけ丸める（M-01）。
- W-09 音を鳴らすのは、必ずユーザー操作のあと（E-01）。
- W-10 READMEに、船長が自分でできるセットアップ手順を書く：①Googleドライブにルートフォルダを作る ②Apps Scriptを作り、スクリプトのプロパティにROOT\_FOLDER\_IDを入れる ③「自分として実行・全員」でWebアプリとしてデプロイする ④出てきたURLをフロントの設定に入れる ⑤GitHub Pagesで公開する ⑥公開されたURLをスクリプトのプロパティAPP\_URLに入れ、エディタでsetup()を実行して、ログに出た船長用の招待リンクを開く ⑦アプリのメンバー管理で5人分の招待リンクを作り、一人ずつ送る。
  - 実装での手順（2026-11-29）：ルートフォルダは setup() が自動で作る。APP_URL を先に入れてから setup() を実行し、GAS の URL はリポジトリの Actions 変数 GAS_URL に入れる（画面は GitHub Actions でビルドして公開）。詳しくは README。

## 17. 出典

2026年11月29日に確認したもの。料金や上限は変わるので、実装前にもう一度確かめる。

### 公式の資料

- [MDN：AudioBufferSourceNode.start()](https://developer.mozilla.org/en-US/docs/Web/API/AudioBufferSourceNode/start)
- [MDN：AudioBufferSourceNode](https://developer.mozilla.org/en-US/docs/Web/API/AudioBufferSourceNode)
- [MDN：GainNode](https://developer.mozilla.org/docs/Web/API/GainNode)
- [MDN：decodeAudioData()](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/decodeAudioData)
- [MDN：Web Audio API best practices](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices)
- [web.dev：A tale of two clocks](https://web.dev/articles/audio-scheduling)
- [web.dev：Synchronize audio and video playback on the web（outputLatency）](https://web.dev/articles/audio-output-latency)
- [web.dev：Seamless playback with MSE（MP3のパディング）](https://web.dev/articles/mse-seamless-playback)
- [WebKit：Updates to Storage Policy](https://webkit.org/?p=14403)
- [Mozilla WebRTCブログ：audio constraints](https://blog.mozilla.org/webrtc/fiddle-of-the-week-audio-constraints/)
- [Apps Script：Quotas](https://developers.google.com/apps-script/guides/services/quotas)
- [Apps Script：Web Apps](https://developers.google.com/apps-script/guides/web)
- [Apps Script：Web appのマニフェスト](https://developers.google.com/apps-script/manifest/web-app-api-executable)
- [Apps Script：Content Service](https://developers.google.com/apps-script/guides/content)
- [Apps Script：Class Lock](https://developers.google.com/apps-script/reference/lock/lock)
- [Google ヘルプ：How your Google storage works](https://support.google.com/drive/answer/9312312?hl=en)
- [Firebase：Cloud Storageの変更に関するFAQ](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024)
- [Supabase：Pricing](https://supabase.com/pricing)
- [Cloudflare：R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- [GitHub Docs：Creating a GitHub Pages site](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site)

### バグ報告（開発元の追跡システム）

- [WebKit bug 237322：iOSのマナースイッチとWeb Audio](https://bugs.webkit.org/show_bug.cgi?id=237322)
- [WebKit bug 261554：バックグラウンドでの停止](https://bugs.webkit.org/show_bug.cgi?id=261554)
- [WebKit bug 228215：MP3のデコード長](https://bugs.webkit.org/show_bug.cgi?id=228215)
- [WebKit bug 271401：persist()がfalseを返す](https://bugs.webkit.org/show_bug.cgi?id=271401)

### コミュニティ・解説記事

- [Tanaike：Web Appsへのリクエスト例（Content-TypeとCORS）](https://tanaikech.github.io/2020/07/15/sample-scripts-for-requesting-to-web-apps-by-various-languages)
- [Google Apps Script Community：doPostで送れる大きさ](https://groups.google.com/g/google-apps-script-community/c/g4lRYw-bUHs)
- [Tech Insider：Cloudflare R2の始め方（支払い方法の登録）](https://tech-insider.org/au/?p=824)

* [Microsoft IEInternals：URL Fragments and Redirects（フラグメントはサーバーに送られない）](https://blogs.msdn.microsoft.com/ieinternals/2011/05/16/url-fragments-and-redirects)
