# pastraQ

> 20年前の traQ を、今。

[traQ](https://github.com/traPtitech/traQ)（traP の部内チャット）を、2000年代の個人サイト・匿名掲示板の見た目と作法で読み書きできる非公式クライアントです。
チャンネルが「板」、1日分のメッセージが「スレッド」になります。

![掲示板画面](docs/screenshots/board.webp)

<table>
<tr>
<td width="40%"><img src="docs/screenshots/welcome.webp" alt="入場前の注意書き"></td>
<td><img src="docs/screenshots/top.webp" alt="総合案内所（板一覧）"></td>
</tr>
<tr>
<td align="center">入場前に必ずお読みください</td>
<td align="center">総合案内所</td>
</tr>
</table>

## できること

- **板として読む**: トップの「総合案内所」から板（チャンネル）を選びます。左の欄で、直下の子チャンネルを検索しながらたどれます。
- **日別ログ**: `/bbs/<チャンネルパス>/<日付>/<ページ>` で1日分を1スレッドとして表示します。前日・翌日への移動、日付指定、50レスごとのページ送りに対応しています。日付は「令和8年12月4日（金）の部」のように和暦で表示します。
- **名無しさん**: 投稿者名は出さず、名前は「風吹けば traPer」になります（板によっては別の名前になることも）。代わりに、チャンネルごとに変わる8桁の ID を表示します。
- **書き込み**: 書き込み欄から投稿すると、本家 traQ にもそのまま投稿されます。
- **あの頃の作法**: アクセスカウンター（たぶん）、NEW! バッジ、`marquee`、バナー、外部リンクを開く前の「外部サイトへ移動します」ページ（`/out`）。表示は 16色・256色・白黒を切り替えられます。
- **隠し要素**: いくつかあります。探してみてください。

## しくみ

- **認証**: traQ OAuth 2.0 + PKCE。クライアントシークレットを持たず、ブラウザだけで完結します。
- **構成**: React + Vite の静的 SPA で、サーバーはありません。ルーティングは History API で自前で行っています。
- **トークン**: `sessionStorage` に保存し、タブを閉じると消えます。ログアウト時には revoke します。

最初は Next.js（vinext + Cloudflare Workers）で試作していましたが、サーバーを持たずに静的配信だけで動くよう、Vite の SPA に作り直しました。

## ローカル起動

Node.js `>=22.13.0` が必要です。

```bash
npm install
cp .env.example .env.local   # VITE_TRAQ_CLIENT_ID を設定
npm run dev
```

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバーを起動 |
| `npm run build` | 型チェックと `dist/` への静的ビルド |
| `npm start` | ビルド結果をプレビュー |
| `npm test` | ビルドして出力 HTML を検証 |
| `npm run lint` | ESLint |

## 配信

ビルド成果物（`dist/`）を静的ホスティングに置きます。`/bbs/...`、`/welcome`、`/out` はクライアント側で解決するため、**SPA フォールバックが必要**です。

| 環境変数 | 必須 | 説明 |
|---|---|---|
| `VITE_TRAQ_CLIENT_ID` | ✓ | traQ OAuth クライアント ID |
| `VITE_TRAQ_API_BASE` | | traQ API の URL（既定値: `https://q.trap.jp/api/v3`） |

Vite の環境変数はビルド時に埋め込まれるので、変更したら再ビルドしてください。
traQ OAuth クライアントのリダイレクト先には、配信先オリジンのルート（例: `https://example.com/`）を登録します。

<details>
<summary>NeoShowcase での設定</summary>

- デプロイ種別: Static
- ビルド方法: Buildpack（自動検出）
- 成果物パス: `dist`
- SPA: 有効

</details>

---

非公式クライアントです。traP / traQ 公式とは関係ありません。脆弱性を見つけても、試したり攻撃したりしないでください。
