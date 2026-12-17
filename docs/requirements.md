================================================================================
tier-studio 実装手順書
================================================================================

サーバー常駐なし・ローカルファイル（JSON）保存・エージェントによるアイコン群の
自動取り込みを前提としたローカル完結型 Tier 表作成ツール「tier-studio」の
設計および実装手順書です。


--------------------------------------------------------------------------------
1. コンセプトと技術スタック
--------------------------------------------------------------------------------

[設計方針]
- サーバー常駐ゼロ：普段は動かさず、使いたいときだけ start.bat で起動して使い終わったら閉じる。
- 規約ベース（Zero-Config）：packs/<pack-id>/icons/ に画像ファイルを置くだけで自動的にパックとして認識される（将来エージェントにアイコン生成を任せてもそのまま使える）。
- 安全なローカルファイル保存：localStorage に頼らず、軽量な JSON ファイルへアトミック保存する。
- 複数パターン対応：1つのアイコン群（パック）に対して複数の Tier 表 JSON（例：default.json, pve.json, pvp.json）を保持・切替できる。

[技術スタック（TypeScript 統一）]
- ランタイム      : Node.js v24+ / npm（追加ランタイム不要）
- フロントエンド  : Vite + React + TypeScript
- スタイル        : Tailwind CSS
- D&D             : @dnd-kit/core, @dnd-kit/sortable, @dnd-kit/utilities
- 画像書き出し    : html-to-image
- UIアイコン      : lucide-react
- ローカルFS API  : Node 標準 http + fs/promises


--------------------------------------------------------------------------------
2. ディレクトリ構成
--------------------------------------------------------------------------------

tier-studio/
├── .gitignore
├── README.md                     # プロジェクト全体の使い方
├── start.bat                     # オンデマンド起動ランチャー（ビルド済みアプリ＋APIを起動しブラウザを開く）
├── dev.bat                       # 開発用ランチャー（API + Vite dev サーバー同時起動）
│
├── app/                          # アプリ本体（コードのみ。データと完全分離）
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   ├── index.html
│   ├── server/                   # 極小ローカルFS API
│   │   ├── index.ts              # HTTP サーバー本体（API + 本番時 dist/ 静的配信）
│   │   ├── packs.ts              # packs/ スキャン・JSON 読み書き・差分補完ロジック
│   │   └── utils.ts              # パス検証・アトミック書き込みユーティリティ
│   └── src/                      # React フロントエンド
│       ├── main.tsx
│       ├── App.tsx
│       ├── index.css
│       ├── types/
│       │   └── tier.ts           # Pack / TierList / Item の型定義
│       ├── api/
│       │   └── client.ts         # /api/* 呼び出し層（将来 Tauri 化時はここだけ差し替え）
│       ├── hooks/
│       │   ├── useTierStudio.ts  # 状態管理・自動保存（デバウンス）
│       │   └── useExportPng.ts   # html-to-image 書き出し処理
│       └── components/
│           ├── Header.tsx        # パック切替・Tier表切替・再スキャン・エクスポート・保存状態
│           ├── TierBoard.tsx     # エクスポート対象の Tier 表全体
│           ├── TierRow.tsx       # 各 Tier 行（ラベル編集・色変更・行操作・ドロップ領域）
│           ├── IconCard.tsx      # ドラッグ可能なアイコンカード
│           └── UnrankedPool.tsx  # 未配置プール（検索・タグフィルタ・サイズ調整・リセット）
│
├── packs/                        # ★ アイコン群＆配置データの格納先（エージェント出力先）
│   ├── README.md                 # エージェント向け出力規約ドキュメント
│   └── <pack-id>/                # 例: sample/（英数字・ハイフン推奨）
│       ├── icons/                # ★ 画像を置くだけで自動認識 (.png / .webp / .jpg / .jpeg)
│       │   ├── キャラA.png
│       │   └── ...
│       ├── pack.json             # （任意）パック表示名・アイコンのタグ/ラベル等のメタデータ
│       ├── tiers/                # 配置データ（自動生成・自動保存）
│       │   └── default.json
│       └── exports/              # 書き出した PNG の保存先（任意）
│
└── workspace/                    # アイコン生成用の作業場（アプリからは参照しない）
    ├── sources/                  # 元スクリーンショット・素材置き場
    └── scripts/                  # 切り出し・リサイズ等の補助スクリプト置き場


--------------------------------------------------------------------------------
3. データ形式・JSON スキーマ仕様
--------------------------------------------------------------------------------

3.1 packs/<pack-id>/pack.json（任意ファイル）
存在しなくてもアプリは正常に動作します。将来エージェントにタグや属性を付与させたい場合に使用します。

{
  "schemaVersion": 1,
  "name": "ゲームA キャラクター",
  "description": "メインキャラ一覧",
  "items": {
    "かぐや姫.png": {
      "label": "かぐや姫",
      "tags": ["SSR", "光"]
    }
  }
}

3.2 packs/<pack-id>/tiers/<tier-id>.json（必須・自動生成）
画像データは一切含めず、ファイル名（ID）と並び順のみを保持します。

{
  "schemaVersion": 1,
  "title": "総合Tier表",
  "updatedAt": "2026-12-17T19:30:00.000Z",
  "settings": {
    "iconSize": 72,
    "showLabels": false
  },
  "tiers": [
    { "id": "tier-s", "label": "S", "color": "#ff7f7f", "items": ["かぐや姫.png", "ミラ.png"] },
    { "id": "tier-a", "label": "A", "color": "#ffbf7f", "items": ["ゆず.png"] },
    { "id": "tier-b", "label": "B", "color": "#ffdf7f", "items": [] },
    { "id": "tier-c", "label": "C", "color": "#ffff7f", "items": [] },
    { "id": "tier-d", "label": "D", "color": "#bfff7f", "items": [] }
  ],
  "unrankedOrder": ["アナンケー.png", "エリサ.png"]
}

3.3 icons/ との自動差分同期ルール
tiers/<tier-id>.json を読み込む際、サーバー側で実際の icons/ フォルダ内のファイル一覧と常に突合します。

1. 新着画像の補完：icons/ にあるが tiers[*].items にも unrankedOrder にも無いファイル名は、自動的に unrankedOrder の末尾に追加する。
2. 削除画像の除外：JSON 内にあるが icons/ から消えているファイル名は、クラッシュさせず安全に除外する。
3. 重複の排除：同一ファイル名が複数箇所に存在した場合は先頭出現のみを残す。
4. アトミック保存：JSON 保存時は default.json.<pid>.tmp へ書き出してから fs.rename で置換し、途中終了による破損を防ぐ。


--------------------------------------------------------------------------------
4. 実装手順（Step 0 〜 Step 6）
--------------------------------------------------------------------------------

[Step 0：リポジトリ作成・ディレクトリ初期化・素材移行]

新しい作業ディレクトリでリポジトリを初期化します（Windows PowerShell 例）。

  mkdir C:\src\personal\tier-studio
  cd C:\src\personal\tier-studio
  git init
  mkdir app, packs, workspace\sources, workspace\scripts

既存の C:\src\personal\tier-maker\assets から初期パックへコピーする場合
（<initial-pack> は任意の英数字名に置換）：

  mkdir packs\<initial-pack>\icons
  Copy-Item C:\src\personal\tier-maker\assets\icons\*.png packs\<initial-pack>\icons\
  Copy-Item C:\src\personal\tier-maker\assets\crop_icons.py workspace\scripts\

.gitignore の内容：

  node_modules/
  app/dist/
  workspace/sources/
  packs/*/exports/
  *.tmp
  .DS_Store
  Thumbs.db

※ packs/*/icons/ を Git 管理するか除外するかは運用に合わせて決めてください
  （個人用プライベートリポジトリでバックアップしたいなら管理対象、画像が大量なら .gitignore に追加）。


[Step 1：エージェント向け規約 packs/README.md の作成]

今後エージェントにアイコン群を作成させるとき、このファイルを参照させるだけで
tier-studio と完全互換なパックを生成できるようにします。

--- packs/README.md 内容 ---
# Packs 規約（エージェント向け仕様）

このディレクトリ配下に1フォルダ＝1パックとして配置すると、`tier-studio` が自動で認識します。

## 最小構成（Zero-Config）
- `packs/<pack-id>/icons/` に画像ファイルを配置するだけで動作します。
- `<pack-id>`: 英数字・ハイフン・アンダースコア（例: `my-game-2026`）
- 対応画像形式: `.png`, `.webp`, `.jpg`, `.jpeg`
- 推奨画像サイズ: 正方形（例: 128x128 〜 256x256 px）
- ファイル名（拡張子除き）がデフォルトの表示名として使われます（例: `かぐや姫.png` → `かぐや姫`）。

## 任意メタデータ（`pack.json`）
表示名の変更やタグ検索を有効にしたい場合のみ `packs/<pack-id>/pack.json` を配置します。

{
  "schemaVersion": 1,
  "name": "表示用パック名",
  "items": {
    "filename.png": { "label": "表示名", "tags": ["タグ1", "タグ2"] }
  }
}

## 注意事項
- `tiers/` 配下の JSON は `tier-studio` が自動管理します。アイコン追加時に `tiers/` を編集する必要はありません（追加された画像は自動で未配置プールに現れます）。
--- ここまで ---


[Step 2：app/ のプロジェクトセットアップ]

  cd app
  npm create vite@latest . -- --template react-ts
  npm install
  npm install @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities html-to-image lucide-react
  npm install -D tailwindcss @tailwindcss/vite tsx concurrently

app/vite.config.ts の設定例：

  import { defineConfig } from 'vite';
  import react from '@vitejs/plugin-react';
  import tailwindcss from '@tailwindcss/vite';

  export default defineConfig({
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      proxy: {
        '/api': 'http://127.0.0.1:4173',
      },
    },
  });

app/package.json の scripts 例：

  "scripts": {
    "dev": "concurrently \"npm:dev:server\" \"npm:dev:client\"",
    "dev:server": "tsx watch server/index.ts",
    "dev:client": "vite",
    "build": "tsc -b && vite build",
    "start": "tsx server/index.ts --serve-dist"
  }


[Step 3：極小ローカル FS API（app/server/）の実装]

外部フレームワークなし（Node 標準 node:http, node:fs/promises, node:path）で実装します。
必ず 127.0.0.1 にのみバインドしてローカル限定にします。

エンドポイント設計：
- GET    /api/packs
    packs/ 配下を走査し、パック一覧（ID, 表示名, アイコン数, tiers/*.json 一覧）を返す
- GET    /api/packs/:packId/icons/:filename
    アイコン画像を配信（Cache-Control: no-cache、拡張子に応じた Content-Type）
- GET    /api/packs/:packId/tiers/:tierId
    Tier 表 JSON を読み込み、icons/ と差分同期した状態で返す（初回 default 未作成なら初期 S〜D テンプレートを返す）
- PUT    /api/packs/:packId/tiers/:tierId
    リクエストボディを検証し、アトミック書き込みで tiers/:tierId.json を保存
- POST   /api/packs/:packId/tiers
    新規 Tier 表の作成（または既存からの複製）
- DELETE /api/packs/:packId/tiers/:tierId
    指定 Tier 表 JSON の削除
- POST   /api/packs/:packId/exports
    （任意）受け取った PNG を packs/:packId/exports/<timestamp>.png へ保存

セキュリティ・堅牢性チェックリスト：
- パストラバーサル対策：packId, tierId, filename に "..", "/", "\" を含むリクエストは 400 で拒否し、path.resolve 結果が PACKS_DIR 配下であることを検証する。
- 画像拡張子ホワイトリスト：.png, .webp, .jpg, .jpeg のみアイコンとして認識（隠しファイルや .txt を無視）。
- 静的配信（--serve-dist 時）：/api/* 以外のアクセスに対して app/dist/ を配信し、SPA フォールバックとして index.html を返す。


[Step 4：フロントエンド UI & D&D（app/src/）の実装]

1. ヘッダーバー（Header.tsx）
   - パック選択セレクト（packs/ から自動取得）
   - Tier 表パターン選択（default 等）＋「新規作成」「複製」「削除」ボタン
   - 「アイコン再スキャン」ボタン（アプリ起動中にエージェントが新画像を追加したときに即反映）
   - 保存ステータス表示（保存済み / 保存中... / 保存エラー）
   - 「PNG エクスポート」ボタン

2. Tier ボード（TierBoard.tsx / TierRow.tsx）
   - デフォルト行：S, A, B, C, D（色分けあり）
   - 行のカスタマイズ：
     - ラベル名のインライン編集
     - カラーピッカー（＋定番 Tier 色のプリセットスウォッチ）
     - 行の上下移動・新規行追加・行削除（行内のアイコンは自動で未配置プールへ戻す）
   - エクスポート時は編集用コントロール（移動/削除ボタン等）を非表示にする（data-export-ignore="true" で除外）

3. D&D 実装の重要ポイント（@dnd-kit）
   - PointerSensor に activationConstraint: { distance: 5 } を設定し、クリックとドラッグを分離する。
   - 空の Tier 行にも確実にドロップできるようにするため、各 Tier 行自体に useDroppable を設定し、closestCorners またはカスタム collisionDetection を使う。
   - onDragOver で「未配置 ⇔ Tier行」「Tier行A ⇔ Tier行B」の移動をリアルタイム反映、onDragEnd で同一コンテナ内の並び替え（arrayMove）を確定。
   - <DragOverlay> を使い、ドラッグ中のアイコンを滑らかに追従表示する。

4. 未配置プール（UnrankedPool.tsx）
   - 名前 / タグでのインクリメンタル検索
   - アイコンサイズ切替（小 56px / 中 72px / 大 96px）
   - キャラ名ラベル表示 ON/OFF 切替
   - 「すべて未配置に戻す」ボタン（確認ダイアログ付き）

5. 自動保存（useTierStudio.ts）
   - 状態変更から 300〜500ms のデバウンス後に PUT /api/packs/:packId/tiers/:tierId を実行。
   - 初回ロード直後の状態セット時は保存を発火させないようガードを入れる。


[Step 5：PNG エクスポート & オンデマンド起動ランチャー]

5.1 PNG エクスポート（useExportPng.ts）
html-to-image の toPng を使用（アイコンは同一オリジン /api/packs/... から配信されるため CORS エラーなし）：

  import { toPng } from 'html-to-image';

  export async function exportTierBoardPng(element: HTMLElement, filename: string) {
    const dataUrl = await toPng(element, {
      pixelRatio: 2,
      backgroundColor: '#18181b',
      filter: (node) => {
        if (node instanceof HTMLElement && node.dataset.exportIgnore === 'true') {
          return false;
        }
        return true;
      },
    });

    const link = document.createElement('a');
    link.download = filename;
    link.href = dataUrl;
    link.click();
  }

5.2 オンデマンド起動ランチャー（start.bat）
使いたいときだけダブルクリックで起動し、ウィンドウを閉じればサーバーも終了します。

--- start.bat ---
@echo off
chcp 65001 > nul
cd /d "%~dp0app"

if not exist "node_modules" (
  echo [tier-studio] Installing dependencies...
  call npm install
)

if not exist "dist\index.html" (
  echo [tier-studio] Building app...
  call npm run build
)

echo [tier-studio] Starting on http://127.0.0.1:4173 ...
echo Close this window to stop the server.
start "" "http://127.0.0.1:4173"
call npm run start
--- ここまで ---

開発用（dev.bat）：

--- dev.bat ---
@echo off
chcp 65001 > nul
cd /d "%~dp0app"
start "" "http://localhost:5173"
call npm run dev
--- ここまで ---


[Step 6：動作確認チェックリスト]

[ ] ゼロ設定認識：packs/<pack-id>/icons/ に画像を置いただけで（pack.json なしで）一覧に表示される
[ ] D&D 操作：未配置 → Tier行、Tier行 → 別Tier行、同一行内の並び替え、Tier行 → 未配置への戻しがすべて滑らかに動く
[ ] JSON 自動保存＆復元：配置後にブラウザをリロード、さらにサーバーを再起動しても配置と行設定が完全に復元される
[ ] 差分同期：サーバー起動中に packs/<pack-id>/icons/ にダミー画像を 1 枚追加 →「再スキャン」ボタンで既存配置を壊さず未配置に新画像が追加される
[ ] 複数パターン：同一パック内で新規 Tier 表（例：pve）を作成し、default と独立して保存・切替できる
[ ] 複数パック：packs/sample-2/icons/ を追加し、ヘッダーからパック切替ができる
[ ] PNG エクスポート：編集ボタン等の UI ノイズが含まれない綺麗な高解像度 PNG がダウンロードできる
[ ] 常駐ゼロ：start.bat で起動し、コンソールウィンドウを閉じるとポート 4173 のプロセスが確実に終了する


--------------------------------------------------------------------------------
5. 将来の拡張ポイント（設計上の余白）
--------------------------------------------------------------------------------

- パックの ZIP インポート / エクスポート：packs/<pack-id>/ をそのまま .zip 圧縮・展開する API を足すだけで別 PC への移行や共有が可能。
- 自動ファイル監視（SSE）：app/server/ で fs.watch を使えば、エージェントが画像を生成した瞬間にボタン操作なしで UI へ自動反映できる。
- Tauri デスクトップアプリ化：フロントエンドの FS 通信を app/src/api/client.ts に閉じ込めているため、将来ブラウザレスの .exe にしたくなった場合も UI コードをそのまま流用可能。
