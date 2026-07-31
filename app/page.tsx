"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";

type TraqUser = { id: string; name: string; displayName: string; homeChannel?: string | null };
type TraqChannel = { id: string; parentId: string | null; archived: boolean; topic: string; name: string; children: string[] };
type TraqMessage = { id: string; userId: string; channelId: string; content: string; createdAt: string; updatedAt: string };
type AuthToken = { access_token: string; refresh_token?: string; token_type: string; scope?: string };

const DEFAULT_API = "https://q.trap.jp/api/v3";
const CLIENT_ID_KEY = "koshiki-traq-client-id";
const API_BASE_KEY = "koshiki-traq-api-base";
const TOKEN_KEY = "koshiki-traq-token";
const VERIFIER_KEY = "koshiki-traq-verifier";
const STATE_KEY = "koshiki-traq-state";

const DEMO_USERS: Record<string, TraqUser> = {
  a: { id: "a", name: "yamamoto", displayName: "山本" },
  b: { id: "b", name: "nanashi", displayName: "名もなき部員" },
  c: { id: "c", name: "sysop", displayName: "管理人" },
  d: { id: "d", name: "mikan", displayName: "みかん" },
};

const DEMO_CHANNELS: TraqChannel[] = [
  { id: "general", parentId: null, archived: false, name: "general", topic: "雑談・ひとこと・ごあいさつ", children: [] },
  { id: "dev", parentId: null, archived: false, name: "programming", topic: "コードと開発の話", children: [] },
  { id: "club", parentId: null, archived: false, name: "circle_notice", topic: "部活・サークルのお知らせ", children: [] },
  { id: "book", parentId: null, archived: false, name: "books", topic: "最近読んだ本", children: [] },
  { id: "food", parentId: null, archived: false, name: "meshi", topic: "大岡山周辺のおいしい店", children: [] },
  { id: "archive", parentId: null, archived: true, name: "old_log", topic: "過去ログ倉庫", children: [] },
];

const DEMO_MESSAGES: TraqMessage[] = [
  { id: "01", userId: "c", channelId: "general", content: "古式掲示板へようこそ。\ntraQのチャンネルを、昔ながらのスレッド風に眺める実験場です。", createdAt: "2026-07-30T03:12:00.000Z", updatedAt: "2026-07-30T03:12:00.000Z" },
  { id: "02", userId: "a", channelId: "general", content: "記念カキコ。青いリンクを見ると落ち着きますね。", createdAt: "2026-07-30T04:05:00.000Z", updatedAt: "2026-07-30T04:05:00.000Z" },
  { id: "03", userId: "b", channelId: "general", content: ">>2\nわかる。テーブルレイアウトの安心感。", createdAt: "2026-07-30T04:41:00.000Z", updatedAt: "2026-07-30T04:41:00.000Z" },
  { id: "04", userId: "d", channelId: "general", content: "昼休みにカレーを食べに行く人いますか？ 12:20 本館前集合で。", createdAt: "2026-07-30T05:11:00.000Z", updatedAt: "2026-07-30T05:11:00.000Z" },
  { id: "05", userId: "a", channelId: "general", content: "いきますノ", createdAt: "2026-07-30T05:16:00.000Z", updatedAt: "2026-07-30T05:16:00.000Z" },
];

function randomUrlSafe(length = 32) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

async function sha256UrlSafe(value: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return btoa(String.fromCharCode(...new Uint8Array(hash))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function callbackUrl() {
  return window.location.origin + window.location.pathname;
}

function shortDate(value: string) {
  const d = new Date(value);
  return new Intl.DateTimeFormat("ja-JP", { year: "2-digit", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Tokyo" }).format(d);
}

function channelPath(channel: TraqChannel, channels: TraqChannel[]) {
  const parts = [channel.name];
  let parentId = channel.parentId;
  let guard = 0;
  while (parentId && guard++ < 8) {
    const parent = channels.find((item) => item.id === parentId);
    if (!parent) break;
    parts.unshift(parent.name);
    parentId = parent.parentId;
  }
  return parts.join(" / ");
}

export default function Home() {
  const [apiBase, setApiBase] = useState(DEFAULT_API);
  const [clientId, setClientId] = useState("");
  const [draftClientId, setDraftClientId] = useState("");
  const [draftApiBase, setDraftApiBase] = useState(DEFAULT_API);
  const [token, setToken] = useState<AuthToken | null>(null);
  const [me, setMe] = useState<TraqUser | null>(null);
  const [channels, setChannels] = useState<TraqChannel[]>(DEMO_CHANNELS);
  const [users, setUsers] = useState<Record<string, TraqUser>>(DEMO_USERS);
  const [messages, setMessages] = useState<TraqMessage[]>(DEMO_MESSAGES);
  const [selectedId, setSelectedId] = useState("general");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notice, setNotice] = useState("見本モードで表示中です");
  const [busy, setBusy] = useState(false);
  const [postBody, setPostBody] = useState("");
  const [query, setQuery] = useState("");
  const initialized = useRef(false);

  const authenticated = Boolean(token?.access_token);
  const demoMode = !authenticated;

  const apiFetch = useCallback(async (path: string, init?: RequestInit, directToken?: AuthToken) => {
    const activeToken = directToken ?? token;
    if (!activeToken) throw new Error("先にOAuth認証してください");
    const response = await fetch(apiBase.replace(/\/$/, "") + path, {
      ...init,
      headers: {
        Authorization: "Bearer " + activeToken.access_token,
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...(init?.headers ?? {}),
      },
    });
    if (!response.ok) throw new Error("traQ API: " + response.status + " " + response.statusText);
    if (response.status === 204) return null;
    return response.json();
  }, [apiBase, token]);

  const loadAccount = useCallback(async (activeToken: AuthToken) => {
    setBusy(true);
    try {
      const [myself, channelList, userList] = await Promise.all([
        apiFetch("/users/me", undefined, activeToken) as Promise<TraqUser>,
        apiFetch("/channels", undefined, activeToken) as Promise<{ public: TraqChannel[] }>,
        apiFetch("/users", undefined, activeToken) as Promise<TraqUser[]>,
      ]);
      const openChannels = channelList.public.filter((channel) => !channel.archived);
      setMe(myself);
      setChannels(openChannels);
      setUsers(Object.fromEntries(userList.map((user) => [user.id, user])));
      setSelectedId((current) => openChannels.some((channel) => channel.id === current) ? current : (myself.homeChannel && openChannels.some((channel) => channel.id === myself.homeChannel) ? myself.homeChannel : openChannels[0]?.id ?? ""));
      setNotice("OAuth接続済み — traQの実データを表示しています");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "読み込みに失敗しました");
    } finally {
      setBusy(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    const savedBase = localStorage.getItem(API_BASE_KEY) || DEFAULT_API;
    const savedClient = localStorage.getItem(CLIENT_ID_KEY) || "";
    const savedToken = sessionStorage.getItem(TOKEN_KEY);
    setApiBase(savedBase);
    setDraftApiBase(savedBase);
    setClientId(savedClient);
    setDraftClientId(savedClient);

    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const returnedState = params.get("state");
    const oauthError = params.get("error");

    if (oauthError) {
      setNotice("OAuth認証が取り消されました: " + oauthError);
      history.replaceState({}, "", callbackUrl());
      return;
    }

    if (code) {
      const verifier = sessionStorage.getItem(VERIFIER_KEY);
      const expectedState = sessionStorage.getItem(STATE_KEY);
      if (!verifier || !expectedState || expectedState !== returnedState || !savedClient) {
        setNotice("OAuthの確認情報が一致しません。もう一度接続してください");
        history.replaceState({}, "", callbackUrl());
        return;
      }
      setBusy(true);
      fetch(savedBase.replace(/\/$/, "") + "/oauth2/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: callbackUrl(), client_id: savedClient, code_verifier: verifier }),
      })
        .then(async (response) => {
          if (!response.ok) throw new Error("トークンの取得に失敗しました (" + response.status + ")");
          return response.json() as Promise<AuthToken>;
        })
        .then((nextToken) => {
          sessionStorage.setItem(TOKEN_KEY, JSON.stringify(nextToken));
          sessionStorage.removeItem(VERIFIER_KEY);
          sessionStorage.removeItem(STATE_KEY);
          setToken(nextToken);
          history.replaceState({}, "", callbackUrl());
          return loadAccount(nextToken);
        })
        .catch((error) => setNotice(error instanceof Error ? error.message : "OAuth認証に失敗しました"))
        .finally(() => setBusy(false));
      return;
    }

    if (savedToken) {
      try {
        const parsed = JSON.parse(savedToken) as AuthToken;
        setToken(parsed);
        void loadAccount(parsed);
      } catch {
        sessionStorage.removeItem(TOKEN_KEY);
      }
    } else if (!savedClient) {
      setSettingsOpen(true);
    }
  }, [loadAccount]);

  useEffect(() => {
    if (!authenticated || !selectedId) return;
    setBusy(true);
    apiFetch("/channels/" + selectedId + "/messages?limit=50&order=desc")
      .then((data) => setMessages((data as TraqMessage[]).reverse()))
      .catch((error) => setNotice(error instanceof Error ? error.message : "メッセージの取得に失敗しました"))
      .finally(() => setBusy(false));
  }, [apiFetch, authenticated, selectedId]);

  const selectedChannel = channels.find((channel) => channel.id === selectedId) ?? channels[0];
  const filteredChannels = useMemo(() => {
    const word = query.trim().toLowerCase();
    return channels.filter((channel) => !word || channel.name.toLowerCase().includes(word) || channel.topic.toLowerCase().includes(word));
  }, [channels, query]);

  async function beginLogin() {
    if (!clientId) {
      setSettingsOpen(true);
      setNotice("先にOAuthクライアントIDを設定してください");
      return;
    }
    const verifier = randomUrlSafe(48);
    const state = randomUrlSafe(24);
    sessionStorage.setItem(VERIFIER_KEY, verifier);
    sessionStorage.setItem(STATE_KEY, state);
    const authorize = new URL(apiBase.replace(/\/$/, "") + "/oauth2/authorize");
    authorize.search = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: callbackUrl(), scope: "openid profile read write", state, code_challenge: await sha256UrlSafe(verifier), code_challenge_method: "S256" }).toString();
    window.location.assign(authorize.toString());
  }

  async function disconnect() {
    if (token) {
      try {
        await fetch(apiBase.replace(/\/$/, "") + "/oauth2/revoke", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: token.access_token }) });
      } catch { /* local sign-out still succeeds */ }
    }
    sessionStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setMe(null);
    setChannels(DEMO_CHANNELS);
    setUsers(DEMO_USERS);
    setMessages(DEMO_MESSAGES);
    setSelectedId("general");
    setNotice("接続を解除しました。見本モードに戻ります");
  }

  function saveSettings(event: FormEvent) {
    event.preventDefault();
    const cleanBase = draftApiBase.trim().replace(/\/$/, "") || DEFAULT_API;
    const cleanClient = draftClientId.trim();
    localStorage.setItem(API_BASE_KEY, cleanBase);
    localStorage.setItem(CLIENT_ID_KEY, cleanClient);
    setApiBase(cleanBase);
    setClientId(cleanClient);
    setSettingsOpen(false);
    setNotice(cleanClient ? "設定を保存しました。『traQに接続』を押してください" : "クライアントIDを空にしました。見本モードを続けます");
  }

  async function submitPost(event: FormEvent) {
    event.preventDefault();
    if (!authenticated) {
      setNotice("投稿にはtraQ OAuth接続が必要です");
      return;
    }
    if (!postBody.trim() || !selectedId) return;
    setBusy(true);
    try {
      await apiFetch("/channels/" + selectedId + "/messages", { method: "POST", body: JSON.stringify({ content: postBody.trim(), embed: true }) });
      setPostBody("");
      const fresh = await apiFetch("/channels/" + selectedId + "/messages?limit=50&order=desc") as TraqMessage[];
      setMessages(fresh.reverse());
      setNotice("書き込みました");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "投稿に失敗しました");
    } finally {
      setBusy(false);
    }
  }

  function chooseChannel(id: string) {
    setSelectedId(id);
    if (!authenticated) {
      setMessages(id === "general" ? DEMO_MESSAGES : [{ id: "demo-" + id, userId: "c", channelId: id, content: "このスレッドは見本です。traQに接続すると実際のメッセージが表示されます。", createdAt: "2026-07-30T06:00:00.000Z", updatedAt: "2026-07-30T06:00:00.000Z" }]);
    }
  }

  return (
    <main>
      <div className="top-line" />
      <header className="site-header">
        <div>
          <p className="eyebrow">traQ OAuth Client / since 2000-ish</p>
          <h1><span>traQ</span> 古式掲示板</h1>
          <p className="tagline">OAuthでつながる、懐かしの掲示板。</p>
        </div>
        <div className="account-box">
          <span className={authenticated ? "lamp online" : "lamp"} aria-hidden="true" />
          {authenticated ? <><b>{me?.displayName || me?.name || "接続中"}</b><small>@{me?.name}</small></> : <><b>見本モード</b><small>まだ接続していません</small></>}
        </div>
      </header>

      <nav className="classic-nav" aria-label="主要メニュー">
        <a href="#threads">掲示板一覧</a><span>|</span>
        <a href="#latest">最新50件</a><span>|</span>
        <a href="#post">書き込み</a><span>|</span>
        <button type="button" onClick={() => setSettingsOpen((value) => !value)}>接続設定</button>
      </nav>

      <div className="notice" role="status">
        <b>お知らせ：</b> {busy ? "通信中……" : notice}
      </div>

      {settingsOpen && (
        <section className="setup-panel" aria-labelledby="setup-title">
          <div className="setup-copy">
            <h2 id="setup-title">■ traQ OAuth 接続設定</h2>
            <p>traQで <b>Public client</b> を作り、下の戻り先URLを登録してください。クライアントシークレットは不要です。設定値はこの端末のブラウザだけに保存されます。</p>
            <label>登録するリダイレクトURL</label>
            <code>{typeof window === "undefined" ? "このページのURL" : callbackUrl()}</code>
          </div>
          <form onSubmit={saveSettings} className="setup-form">
            <label htmlFor="client-id">クライアントID</label>
            <input id="client-id" value={draftClientId} onChange={(event) => setDraftClientId(event.target.value)} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" autoComplete="off" />
            <label htmlFor="api-base">traQ API URL</label>
            <input id="api-base" value={draftApiBase} onChange={(event) => setDraftApiBase(event.target.value)} spellCheck={false} />
            <div className="button-row">
              <button className="classic-button" type="submit">設定を保存</button>
              <button className="text-button" type="button" onClick={() => setSettingsOpen(false)}>閉じる</button>
            </div>
          </form>
        </section>
      )}

      <div className="auth-strip">
        {authenticated ? (
          <><span>接続先：<code>{apiBase}</code></span><button className="classic-button small" type="button" onClick={disconnect}>接続を解除</button></>
        ) : (
          <><span>見本を眺めることも、そのままtraQへ接続することもできます。</span><button className="classic-button primary" type="button" onClick={beginLogin}>traQに接続</button></>
        )}
      </div>

      <div className="board-layout">
        <aside className="board-index" id="threads">
          <div className="section-title"><b>掲示板一覧</b><span>{filteredChannels.length} 板</span></div>
          <div className="search-box">
            <label htmlFor="board-search">板を検索：</label>
            <input id="board-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="名前・話題" />
          </div>
          <ol className="channel-list">
            {filteredChannels.slice(0, 80).map((channel) => (
              <li key={channel.id} className={channel.id === selectedId ? "selected" : ""}>
                <button type="button" onClick={() => chooseChannel(channel.id)}>
                  <span className="folder">□</span>
                  <span><b>{channelPath(channel, channels)}</b><small>{channel.topic || "話題はまだありません"}</small></span>
                </button>
              </li>
            ))}
          </ol>
        </aside>

        <section className="thread" id="latest">
          <div className="thread-heading">
            <div><p>【{selectedChannel ? channelPath(selectedChannel, channels) : "掲示板"}】</p><h2>{selectedChannel?.topic || "話題はまだありません"}</h2></div>
            <span>{messages.length} レス</span>
          </div>
          <div className="thread-tools"><a href="#post">▼ 最後へ</a><span>|</span><button type="button" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>▲ 上へ</button></div>
          <ol className="posts">
            {messages.map((message, index) => {
              const author = users[message.userId];
              return (
                <li key={message.id}>
                  <div className="post-meta"><b>{index + 1}</b> 名前：<span className="name">{author?.displayName || author?.name || "名無し"}</span> <time dateTime={message.createdAt}>{shortDate(message.createdAt)}</time> <span className="id">ID:{message.userId.slice(0, 8)}</span></div>
                  <p>{message.content}</p>
                </li>
              );
            })}
            {!messages.length && <li className="empty">まだ書き込みはありません。あなたが1番乗りです。</li>}
          </ol>
        </section>

        <aside className="side-column">
          <section className="post-box" id="post">
            <div className="section-title"><b>書き込み欄</b><span>{authenticated ? "接続済" : "要 OAuth"}</span></div>
            <form onSubmit={submitPost}>
              <label htmlFor="post-name">名前</label>
              <input id="post-name" value={authenticated ? (me?.displayName || me?.name || "") : "見本の名無し"} readOnly />
              <label htmlFor="post-body">本文</label>
              <textarea id="post-body" rows={7} value={postBody} onChange={(event) => setPostBody(event.target.value)} placeholder={authenticated ? "メッセージを入力" : "接続すると書き込めます"} disabled={!authenticated} maxLength={10000} />
              <p className="counter">{postBody.length} / 10000</p>
              <button className="classic-button wide" type="submit" disabled={!authenticated || busy || !postBody.trim()}>書き込む</button>
            </form>
          </section>
          <section className="rules">
            <h3>利用上の注意</h3>
            <ul>
              <li>traQのルールを守ってご利用ください。</li>
              <li>アクセストークンはタブを閉じるまで端末内に保持します。</li>
              <li>本文はtraQ Markdownのまま表示します。</li>
            </ul>
          </section>
          <section className="legend">
            <h3>OAuth権限</h3>
            <dl><div><dt>read</dt><dd>板とレスの閲覧</dd></div><div><dt>write</dt><dd>新しいレスの投稿</dd></div><div><dt>profile</dt><dd>名前の表示</dd></div></dl>
          </section>
        </aside>
      </div>

      <footer>
        <p><b>traQ 古式掲示板</b> — 非公式OAuthクライアント</p>
        <p><a href="https://github.com/traPtitech/traQ" target="_blank" rel="noreferrer">traQ API</a> を利用しています　｜　最終更新 2026-07-31</p>
      </footer>
    </main>
  );
}
