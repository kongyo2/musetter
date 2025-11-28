# Sikotter

Twitter/Xライクなソーシャルネットワーキングサービスのオープンソース実装です。

## 機能

- 投稿・リプライ・リポスト・引用
- いいね・ブックマーク
- フォロー/フォロワー
- ダイレクトメッセージ
- リスト機能
- ハッシュタグ・トレンド
- 検索（ユーザー・投稿）
- 通知（プッシュ通知対応）
- 2要素認証（TOTP）
- OAuth認証（Google, Discord, Twitter）
- メディアアップロード（画像・動画）
- 投票機能
- 予約投稿
- 下書き保存
- ウォレット・投げ銭機能
- 管理者ダッシュボード

## 技術スタック

- Next.js 16 (App Router)
- React 19
- TypeScript
- Tailwind CSS 4
- SQLite (sql.js)
- JWT認証

## セットアップ

### 必要条件

- Node.js 20以上
- pnpm（推奨）またはnpm

### インストール

```bash
# リポジトリをクローン
git clone https://github.com/your-username/sikotter.git
cd sikotter

# 依存関係をインストール
pnpm install

# 環境変数を設定
cp .env.example .env.local
# .env.local を編集して必要な値を設定
```

### 環境変数の設定

`.env.local` ファイルを編集し、以下の値を設定してください：

```bash
# シークレットキーの生成
node -e "console.log(require('crypto').randomBytes(64).toString('base64'))"  # JWT_SECRET用
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"     # ENCRYPTION_KEY用
node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"     # PASSWORD_PEPPER用
```

### 開発サーバーの起動

```bash
pnpm dev
```

http://localhost:80 でアクセスできます。

### 本番ビルド

```bash
pnpm build
pnpm start
```

## ディレクトリ構成

```
src/
├── app/              # Next.js App Router ページ
│   ├── api/          # APIルート
│   ├── admin/        # 管理者ページ
│   └── ...
├── components/       # Reactコンポーネント
│   ├── common/       # 共通コンポーネント
│   ├── feed/         # フィード関連
│   └── layout/       # レイアウト
├── lib/              # ユーティリティ・ロジック
│   ├── algorithm/    # フィードアルゴリズム
│   ├── context/      # Reactコンテキスト
│   ├── db/           # データベーススキーマ
│   ├── models/       # データモデル
│   └── ...
public/               # 静的ファイル
data/                 # SQLiteデータベース（自動生成）
```

## OAuth設定

### Google OAuth

1. [Google Cloud Console](https://console.cloud.google.com/apis/credentials) でプロジェクトを作成
2. OAuth 2.0 クライアントIDを作成
3. リダイレクトURIに `{YOUR_DOMAIN}/api/auth/oauth/google` を追加

### Discord OAuth

1. [Discord Developer Portal](https://discord.com/developers/applications) でアプリケーションを作成
2. OAuth2設定でリダイレクトURIに `{YOUR_DOMAIN}/api/auth/oauth/discord` を追加

### Twitter OAuth

1. [Twitter Developer Portal](https://developer.twitter.com/en/portal/dashboard) でアプリを作成
2. OAuth 2.0設定でコールバックURLに `{YOUR_DOMAIN}/api/auth/oauth/twitter` を追加

## ライセンス

MIT License - 詳細は [LICENSE](LICENSE) を参照してください。

## コントリビューション

プルリクエストを歓迎します。大きな変更を行う場合は、まずissueを作成して議論してください。
