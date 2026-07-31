# pastraQ

traQを、いにしえの掲示板として読む非公式クライアントです。OAuth PKCEでtraQへ接続し、チャンネルとメッセージを日別ログとして表示します。

## Prerequisites

- Node.js `>=22.13.0`

## ローカル起動

```bash
npm install
cp .env.example .env.local
# .env.local の VITE_TRAQ_CLIENT_ID を設定
npm run dev
npm run build
```

## 配信

pastraQはViteでビルドされる静的SPAです。ビルド成果物は`dist/`に出力されます。

NeoShowcaseでは以下を指定します。

- デプロイ種別: Static
- ビルド方法: Buildpack（自動検出）
- 成果物パス: `dist`
- SPA: 有効

環境変数には以下を設定します。Viteの環境変数はビルド時に静的ファイルへ埋め込まれるため、設定後に再ビルドしてください。

- `VITE_TRAQ_CLIENT_ID`: traQ OAuthクライアントID（必須）
- `VITE_TRAQ_API_BASE`: traQ API URL（任意、既定値は`https://q.trap.jp/api/v3`）

`/bbs/...`、`/welcome`、`/out`はすべてクライアント側で解決するため、ホスティング側のSPAフォールバックが必要です。

## OAuth

traQ OAuthクライアントのリダイレクト先には、配信先オリジンのルート（例：`https://example.com/`）を登録してください。PKCEを使用するため、クライアントシークレットは不要です。

## コマンド

- `npm run dev`: start local development
- `npm run build`: build the static site into `dist/`
- `npm start`: preview the production build
- `npm test`: build and verify the static output
