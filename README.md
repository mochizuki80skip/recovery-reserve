# リカバリー鍼灸院 空き状況サイト（Threease Pro 連携版）

Threease Pro（管理画面）の**実予約とシフト**から、スタッフ別に「そのコースが取れる時間」を計算して
ウィザード式 UI で空き状況を表示し、気になる枠をタップして公式LINEへ誘導するサイト。

旧版（`reservation.threease.com` の公開APIを中継する方式）から、空き状況の取得方法を Threease Pro の
裏API（管理画面が使っている非公式API）に置き換えたもの。**フロント（index.html / app.js / style.css）は旧版のまま**。

## 予約フロー（画面）

1. **院選択**（タブ）長泉三島院 (192) / 裾野長泉院 (193)
2. **STEP 1: 来院パターン** 初回 / 2回目以降 / 3ヶ月以上来院なし
3. **STEP 2: コース選択** 公開API から取得した実コース一覧から選ぶ（`/api/courses`）
4. **STEP 3: 日時選択** 選んだコースが取れる時間のみカレンダーで表示（`/api/availability`）
5. **STEP 4: LINE で予約** 予約用テキストを自動生成 → コピー → 公式LINEへ遷移

## 構成

```
recovery-reserve/
├── index.html / app.js / style.css   ウィザード形式フロント（旧版のまま）
├── admin/                            管理画面（限定メニュー・通信ログ）
├── api/
│   ├── availability.js   空き状況（Threease Pro → スタッフ別に計算）
│   ├── recheck.js        「?」枠の再確認（キャッシュを使わず1枠だけ判定）
│   ├── courses.js        コース一覧（公開API中継・旧版のまま）
│   ├── promos.js / admin/*.js   限定メニュー（Upstash Redis）
│   ├── line-webhook.js   公式LINE の Webhook（院ごと。?clinic=192|193）
│   ├── _line.js / _line-admin.js   LINE連携（署名・送信・取り込み・保存／管理画面の処理。入口は admin/customers.js）
│   ├── _threease.js      Threease Pro ログイン・API呼び出し（トークン使い回し）
│   ├── _pro.js           院の基本情報／シフト＋予約の取得とキャッシュ
│   ├── _slots.js         スタッフ別の空き計算（純粋関数）
│   ├── _store.js         Redis／メモリの共通キャッシュ
│   └── _cache-stats.js   通信ログ（管理画面の統計）
├── scripts/
│   ├── check-threease.mjs   接続確認（node scripts/check-threease.mjs）
│   └── verify-day.mjs       検算（node scripts/verify-day.mjs 192 2026-09-20 24281）
├── dev-server.mjs        ローカル確認用（npm run dev → http://localhost:4100）
├── .env.local            ログイン情報（git に含めない）
└── vercel.json
```

## 空き状況の計算（`api/_slots.js`）

リカバリーの予約は**スタッフに紐づく**（ミツカル接骨院のベッド別とは違う）。

- スタッフの稼働時間 = `shift_assignments`（開始・終了）から `leaves`（休憩）を除いたもの
- 施術スタッフ = `field_therapist` かつ在籍中（`employment_status=active`）
- コースを担当できるスタッフ = そのスタッフの `products` に コースの `product_id` が含まれる人
- 開始時刻 t に所要 N 分のコースが取れる = `[t, t+N)` を丸ごと稼働中で他の予約と重ならないスタッフが、
  **担当未定（staff_id なし）の予約の数より多く**いること
- 仮予約（temporary）も埋まり扱い、キャンセル済みは無視
- 同時に使うユニット（施術スペース）数が院のユニット数を超えないこと
- 表示は 30 分刻み。時間軸（`axisAvailable`）は「誰かが稼働している時刻」

コースID（公開APIの id）は Threease Pro の item id と同じなので、`items` から `product_id` と所要時間を引く。
対応表に無い ID（限定メニュー等）は `duration` パラメータの分数だけで計算する。

## データの流れとキャッシュ

```
ブラウザ
  ↓ /api/availability?clinic=192&start=YYYYMMDD&end=YYYYMMDD&course_id=24281&duration=30
Vercel Serverless
  ├── 院の基本情報（スタッフ・コース対応表・ユニット数）  … 1時間キャッシュ
  └── シフト＋予約（本日から7日ごとのブロック）             … 60秒キャッシュ
        期限切れでも前回分があれば即返して裏で取り直す（stale-while-revalidate）
        取得失敗時は前回分を返し、60秒は再試行しない
Threease Pro API（api.threease.com/api/v1/therapists）
```

保存するのは正規化した最小形（日付・スタッフID・開始/終了の分・状態）だけで、お客様の名前は保存しない。

## 公式LINEの中で開く URL（LIFF）

LINE のトークやリッチメニューの普通の URL は端末設定によって外部ブラウザで開くことがある。LIFF URL（`https://liff.line.me/<LIFF ID>?promo=<コード>`）なら必ず LINE の中で開く。

- 管理画面「キャンペーン管理」の「公式LINEの中で開くURL（LIFF）」に LIFF ID を保存すると（`api/admin/settings.js` の `liffId`、Redis `recovery:settings`）、各キャンペーンに「公式LINE用 (LIFF)」の URL とコピーが出る
- LIFF ID の作り方: LINE Developers → 公式LINEと同じプロバイダー → LINEログインチャネル → LIFF 追加（Full、エンドポイント `https://recovery-reserve.vercel.app/`、scope openid、ボットリンク Off）→ 公開
- お客様ページ `app.js` は `?liff.state=%3Fpromo%3D…` で開かれたら普通の `?promo=` に書き戻す（LIFF SDK は使っていない。LINE ログインは不要）

## Threease への負荷（読みに行く回数）

- **空き状況**: 院ごと・7 日ブロックごとに、シフト 1 回＋予約 1〜2 ページ（＝2〜3 呼び出し）。60 秒以内は保存済みを返し、期限切れは前回分を即返して裏で 1 回だけ読み直す（同時アクセスはロックと進行中共有でまとめる）。誰も見ていない時間は読まない。院情報（スタッフ・コース・ユニット）は 1 時間に 3〜7 呼び出し
- **お客様データ**: 毎朝の cron で全件（三島 27 ページ＋裾野 64 ページ＝約 90 呼び出し／日）。管理画面は保存済みを返すだけで、「Threease から読み直す」を押した時だけ同じ量を読む
- **手動ブロック画面**: 空き状況と同じ保存済みブロックを使う（追加の読み込みなし）
- 実際の呼び出し数は管理画面「通信ログ」に日ごと（予約／お客様／シフト／その他の内訳、成功率、平均応答）で出る（`api/_threease.js` の `apiGet` で 1 呼び出しずつ記録）

## 環境変数

| 名前 | 内容 |
| --- | --- |
| `THREEASE_INSTITUTE_CODE` | Threease Pro の整骨院コード |
| `THREEASE_STAFF_CODE` | スタッフコード |
| `THREEASE_PASSWORD` | パスワード |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Upstash Redis（無ければメモリキャッシュ。本番では設定推奨） |
| `ADMIN_PASSWORD` | 管理画面のパスワード |
| `CRON_SECRET` | （任意）毎朝の離反リスト作成 cron の認証。設定すると Vercel が自動で付ける |
| `LINE_TOKEN_RECOVERY_MISHIMA` | 長泉三島院（192・@714hycwt）の公式LINE のチャネルアクセストークン（取り込み・送信・表示名。sns-auto-post と同じ名前・同じ値） |
| `LINE_TOKEN_RECOVERY_SUSONO` | 裾野長泉院（193・@579erouy）の同上 |
| `LINE_SECRET_RECOVERY_MISHIMA` | 長泉三島院の Channel secret（Webhook の署名検証） |
| `LINE_SECRET_RECOVERY_SUSONO` | 裾野長泉院の Channel secret |
| `TASKS_ADMIN_PASSWORD` | 任意。友だち追加（新しい友だちだけ）を Google のタスク「リカバリー鍼灸院」に知らせる時のパスワード（sns-auto-post の `ADMIN_PASSWORD` と同じ値）。無ければ `ADMIN_PASSWORD` を使う。題名「未来店タグ 11/7 三島 2人」（`api/_follow_tasks.js`。Redis `recovery:follow_task:*`） |

ローカルでは `.env.local` に書く（`dev-server.mjs` が読み込む）。Vercel では Settings → Environment Variables に設定。

## 管理画面（`/admin`）

ミツカルの「マルミ」と同じ構成。PC は左に固定メニュー（ホーム／毎日の運用／キャンペーン／システム）、スマホは横スクロールのピル型タブ。
**離反リスト**、**キャンペーン管理**（限定メニュー・専用URL）、**通信ログ** があり、**ホーム** に離反リストの人数・キャンペーンの件数・通信状況をまとめて表示する。

### お客様データ（`api/_customers.js`）と3つのページ

Threease のお客様一覧 API（初回来院日・初回担当・最終来院日・最終担当・次回予約日・来院回数・症状・紹介経路）を
**院ごとに全件読んで**、最終来院が 400 日以内の人だけを Redis `recovery:customers:{clinic}` に保存する（48 時間）。
全件読むのに三島院 約 15 秒・裾野院 約 40 秒かかる（Threease は 1 件あたり数 ms、並列にしても速くならない、期間や ID の絞り込みパラメータは効かない）ので、
**毎朝 9:00 / 9:10 JST の cron**（`api/cron-churn.js`、`CRON_SECRET` があれば検証）で作り、管理画面は保存済みを返すだけ。「Threease から読み直す」で作り直せる。`vercel.json` で `maxDuration` 300 秒。

管理画面はこのデータを受け取って画面側（`admin/admin.js`）で絞り込み・集計する。

- **離反対策リスト**: 最終来院が 60 日未満の「既存」。フィルター: 次回予約 なし（初期）／あり／すべて、最終来院から 14／30／45 日以上。経過が長い順
- **離反リスト**: 最終来院から 60 日以上・次回予約なし。期間: 60〜90（初期）／90〜120／120〜180／180〜365／60 日以上すべて。60 日を超えたばかりの人が上
- **空き枠の案内**（毎日の運用）: 埋めたい日と時間帯（午前 9〜12 時／昼 12〜15 時／夕方 15 時〜。各時間帯の空き枠数つき。その日のスタッフ×30 分の空き表は目安）を選ぶ → その時間帯に来ている人（次回予約なしで、既存＝最終来院 14〜56 日 または 離反＝60〜365 日。「その曜日に来ている人」か「曜日を問わない」）を、その曜日×時間帯の回数・時間帯の割合・前回担当の出勤・既存優先で点数化して並べる（「○○が多い」タグ＝一番多い時間帯がその時間帯）。フィルター: 曜日（合わせる／問わない）、対象（既存＋離反／既存だけ／離反だけ）、次回予約（なし＝初期／あり／すべて）、最後に案内した時（すべて／案内したことがない／2 週間以上前／1 か月以上前／2 週間以内） → 文面（`settings.inviteTemplate`、全体への配信のような書き方。差し込み `{date}{time}{clinic}{phone}{url}`）をコピー →「コピーして連絡済みに」で記録（`api/admin/customers.js` POST contact / uncontact、Redis `recovery:contacted:{clinic}`、180 日保持。14 日以内に連絡した人は薄く表示）→ ④に直近 90 日の連絡と、その後の予約・来院を表示。LINE と結んだ人は「LINE で送る」で直接送れる（送ると連絡済みにも入る。下の「LINE連携」）
- **月次まとめ**（分析）: 月を選ぶと 1 画面で ①要約（新規・離反・純増・既存人数・来院人数・来院回数・一人当たり、前月比）②新規の初回メニュー別内訳 ③担当別（初回担当の継続、最終担当の離反）④その月に離反した人の一覧（文面作成つき）⑤曜日×時間帯の来院数（濃淡表）⑥新規の症状トップ5。お客様データ＋月次データから画面側で計算（`renderSummary`）。開いた時に月次データが無ければ自動で読み込む
- **新規継続率**: 「初回来院の月」を今月→過去 12 か月（＋12 か月すべて）のチップで選び、その月に初めて来た新規のうち 2〜6 回目まで来た割合（初回担当別・最終担当別。来院回数 = `reservation_count` − 次回予約 1 件）。月末が 60 日前より後の月は「（途中）」と表示し、初回から 60 日未満の人も含めた途中の数字になる。初期選択は判定しきれる一番新しい月。表の担当名をタップすると、その担当が受けた新規の一覧（名前・カルテ番号・初回日・来院回数・状態＝次回予約あり／通院中／離反）が行の下に開き、「文面を作る」もできる（`bindStaffRows`）。一覧には初回メニューと施術料（月次データの `firsts`: 初診〜／初回／ワンコイン／体験の明細が入った予約から取る。割引後の施術料が 1,000 円以下は「ワンコイン」扱い、回数券などで会計合計が大きければ「会計 ¥…」も表示）が出て、「継続率（初回メニュー別）」の表もある（月次データが未読み込みなら読み込みボタン）
- **離反率・継続率**: 離反率 = 最終来院が 120 日以内の人を最終担当別に、そのうち最終来院から 60〜120 日あいて次回予約が無い人の割合（＋離反全体に占める割合）。継続率 = 最終来院が 60 日未満の人を前回の担当別に、次回予約が入っている割合
- **症状別**（分析）: お客様情報の `customer_symptoms` ごとに 人数・平均来院回数・継続率（既存の次回予約あり）・離反率・新規の 2/3/6 回目到達率。複数症状の人は各症状に数える。未記入は「（未記入）」行。3 人以上の症状だけ表示（「すべて」で全部）
- **いつも通う曜日・時間帯**（離反対策リスト・離反リストの各行）: 月次の来院データ（`api/admin/monthly.js` の `slots` = 来院ごとの曜日・時刻）を直近 12 か月分集計し、一番多い曜日・時間帯（午前〜12 時／昼 12〜15 時／夕方 15 時〜）・時刻を表示。曜日×時間帯のフィルターで「条件に合う来院が 2 回以上または 3 割以上」の人に絞れる（空いた時間帯に合う人へ個別連絡する用）。月次データが未読み込みなら一覧上部のボタンで読み込む（初回 1〜2 分、以後は保存済み）
- **新規継続率の「初回来院の月別」表**: 初回来院月ごとの新規数・2〜6 回目到達率・次回予約あり・離反（60 日以上・予約なし）
- **月次の数字**（分析）: 直近 12 か月の 新規（初回来院がその月）・離反（最終来院＋60 日がその月に入り、その後の来院も次回予約も無い）・純増・来院人数・来院回数・一人当たり来院回数・既存人数（当月＋前月に来院した人数）。来院系は `api/admin/monthly.js` が月ごとの予約（取消・仮予約を除く）を読んで Redis `recovery:monthly:{clinic}:{YYYY-MM}` に保存（終わった月は無期限、今月は 12 時間）。初回は 1 か月あたり 7〜12 秒かかる。**毎朝の cron（`api/cron-churn.js`）がお客様データの後に `warmMonthly` で今月を作り直し・未保存の月を補充する**ので、通常は管理画面で待たない（保存の形を変えた時＝キー `monthly<N>` を上げた時だけ、翌朝まで or 手動の読み込みが要る）
- **手動ブロック**（設定）: 院・日付を選び、スタッフ×30 分の表で枠をタップして塞ぐ（「全員」列はその時間帯を全員分）。`api/busy.js`（GET で日の詳細＝出勤スタッフ・稼働区間・予約・ブロック、PUT で保存）、保存先 Redis `recovery:busy:{clinic}` = `{ 'YYYY-MM-DD': { '<staffId>'|'*': ['10:00', …] } }`（ローカルは `.local-busy-{clinic}.json`、前日より古い日付は保存時に削除）。空き計算 `computeDay` の `manual` でそのスタッフの 30 分を埋まり扱いにする
- 文面: 一覧の「文面を作る」→ テンプレート（`api/admin/settings.js`、Redis `recovery:settings`、ローカルは `.local-settings.json`）に `{name}{last}{elapsed}{count}{clinic}{phone}{url}` を差し込み → 手直し → コピー。初期文面は `admin/admin.js` の `DEFAULT_TEMPLATES`
- Threease の担当が「スタッフ」（退職者の汎用名）や空欄の予約があるので、担当別の数字はその分を割り引いて見る

- `admin/index.html` 骨組み、`admin/admin-layout.css` レイアウト、`admin/admin.css` 部品、`admin/admin.js` 動作
- 開いていたメニューは `sessionStorage` に覚える（再読み込みしても同じページ）
- ローカル（Redis 未設定）ではキャンペーンを `.local-promos.json` に保存する

## LINE連携（管理画面「LINE連携」）

ミツカルの予約システム「マルミ」の LINE連携を院ごとに写したもの（2026-10-30）。確認コードでの自動の結びつけは作っていない（予約サイトがお客様を知らないため）。

- **Webhook** `api/line-webhook.js`: `https://recovery-reserve.vercel.app/api/line-webhook?clinic=192`（三島）／`?clinic=193`（裾野）を各院の公式LINE の Webhook URL に入れる。その院の Channel secret で署名を確かめ（不正は 401）、友だち追加・ブロック・メッセージの時に userId・表示名・最後の文・やり取り（受信）を控える。返信はしない。処理中のエラーでも 200。鍵が無い院は 503、GET は 405
- **友だち全員の取り込み**: 「友だち一覧を取り込む」→ `GET /v2/bot/followers/ids`（ページ送り）→ まだ一覧に無い人のプロフィールを 10 人ずつ取る（約 1,000 人で 1〜2 分）。認証済み／プレミアムアカウントでだけ使える（それ以外は画面にその旨を出す）
- **手で結ぶ**: 「お客様から結ぶ」（保存済みのお客様データを名前・ふりがな・カルテ番号で探して「LINEを選ぶ」）と「LINE の一覧」（表示名・最後の文・最終日時・結んだお客様、「お客様を選ぶ」「やり取り」）。1つの LINE に複数のお客様（親子など）を付けられる。結ぶ時に名前とカルテ番号も一緒に保存する（一覧で Threease を読まない）
- **1人ずつ送る**: 空き枠の案内の一覧で LINE と結んだ人に「LINE で送る」（今の文面をそのまま push。送る前に確認。送ると `recovery:contacted:{clinic}` に連絡済みとして入る）。離反対策リスト・離反リスト・新規継続率・月次まとめの「文面を作る」にも「LINE で送る」が出る（こちらは連絡済みには入れない）。送った記録は行の「LINE 送信 m/d」タグ。ブロック中の LINE には送らない。1 通ずつ公式LINE の月の通数に数える
- **API**（関数の数を増やさないため `api/admin/customers.js` に相乗り）: GET `?clinic=&line=1`（一覧・送った記録・鍵の設定状態）、GET `?clinic=&talk=<userId>`（やり取り）、POST `action: line_link | line_import | line_send`。中身は `api/_line-admin.js`、LINE との通信と保存は `api/_line.js`
- **保存先**（Redis）: `recovery:line:users:{clinic}`（userId → 表示名・最後の文など）、`recovery:line:links:{clinic}`（userId → 結んだお客様）、`recovery:line:sent:{clinic}`（お客様 → 送った記録 20 件）、`recovery:line:msgs:{clinic}:{userId}`（やり取り 100 件・180 日）。ローカル（Redis なし）は `.local-line-{clinic}.json`
- API で送った文も公式LINE のチャット画面に出る（2026-10-30 社長の試し送りで確認）。管理画面の「やり取り」と「LINE 送信」の印にも残る
- 鍵が未設定の院は、画面の上に未設定の名前を出し、取り込み・送信は「未設定」で止まる（落ちない）

## ローカル動作確認

```bash
node scripts/check-threease.mjs   # 接続確認
npm run dev                       # http://localhost:4100
```

`.env.dev.local`（git に含めない）を置くと `.env.local` の値をローカルだけ上書きできる（例: `ADMIN_PASSWORD=localtest` で管理画面の動作確認）。

## デプロイ手順（Vercel）

1. GitHub にこのフォルダのリポジトリを作成して push
2. Vercel → Add New → Project → リポジトリをインポート（Framework Preset: Other、Root Directory は既定）
3. 環境変数を設定 → Deploy

## 運用上の注意

- 表示は最大 60 秒程度の遅れがある。予約直後に枠が消えていない瞬間がありえる。
- 実際の予約確定は LINE 受付時に最終確認する旨を画面下部に注記。
- Threease Pro の API は非公式のため、仕様変更時は `api/_threease.js` / `api/_pro.js` を要修正。
