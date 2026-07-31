"use client";

import { createElement, type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BUG_REPORT_PATH, RetroFooter, RetroHeader } from "./retro-chrome";
import { TRAQ_TOKEN_KEY } from "./storage";

type TraqUser = { id: string; name: string; displayName: string; homeChannel?: string | null };
type TraqChannel = { id: string; parentId: string | null; archived: boolean; topic: string; name: string; children: string[] };
type TraqMessage = { id: string; userId: string; channelId: string; content: string; createdAt: string; updatedAt: string };
type AuthToken = { access_token: string; refresh_token?: string; token_type: string; scope?: string };
type QualityMode = "16" | "256" | "mono";
type SpecialPage = "missing" | null;

const DEFAULT_API = "https://q.trap.jp/api/v3";
const CLIENT_ID_KEY = "koshiki-traq-client-id";
const API_BASE_KEY = "koshiki-traq-api-base";
const VERIFIER_KEY = "koshiki-traq-verifier";
const STATE_KEY = "koshiki-traq-state";
const QUALITY_KEY = "koshiki-display-quality";
const PAGE_SIZE = 50;
const ADMIN_POST_DAY = "2100-01-11";
const ADMIN_POST_FLAG = "Pacapaca{ex-traP_also_means_extra_Pony!!!}";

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
  return window.location.origin + "/";
}

function shortDate(value: string) {
  const d = new Date(value);
  return new Intl.DateTimeFormat("ja-JP", { year: "2-digit", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Tokyo" }).format(d);
}

function jstDateKey(value: Date | string = new Date()) {
  const parts = new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Tokyo",
  }).formatToParts(new Date(value));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return part("year") + "-" + part("month") + "-" + part("day");
}

function shiftDateKey(dateKey: string, days: number) {
  const date = new Date(dateKey + "T12:00:00+09:00");
  date.setUTCDate(date.getUTCDate() + days);
  return jstDateKey(date);
}

function dayRange(dateKey: string) {
  const start = new Date(dateKey + "T00:00:00+09:00");
  const end = new Date(shiftDateKey(dateKey, 1) + "T00:00:00+09:00");
  return {
    since: new Date(start.getTime() - 1).toISOString(),
    until: end.toISOString(),
  };
}

function oldJapaneseDate(dateKey: string) {
  return new Intl.DateTimeFormat("ja-JP-u-ca-japanese", {
    era: "short",
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
    timeZone: "Asia/Tokyo",
  }).format(new Date(dateKey + "T12:00:00+09:00"));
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

function channelPathParts(channel: TraqChannel, channels: TraqChannel[]) {
  return channelPath(channel, channels).split(" / ");
}

function boardHref(channel: TraqChannel, channels: TraqChannel[], dateKey: string, pageIndex: number) {
  const path = channelPathParts(channel, channels).map(encodeURIComponent).join("/");
  return "/bbs/" + path + "/" + dateKey + "/" + (pageIndex + 1);
}

function readBoardRoute(pathname: string, channels: TraqChannel[]) {
  const rawParts = pathname.split("/").filter(Boolean);
  if (rawParts[0] !== "bbs" || rawParts.length < 2) return null;

  const archiveDate = rawParts.at(-2) ?? "";
  const hasArchiveSuffix = /^\d{4}-\d{2}-\d{2}$/.test(archiveDate);
  const pageNumber = hasArchiveSuffix ? Number(rawParts.at(-1)) : 1;
  const dateKey = hasArchiveSuffix ? archiveDate : jstDateKey();
  if (!Number.isInteger(pageNumber) || pageNumber < 1) return null;

  let names: string[];
  try {
    names = rawParts.slice(1, hasArchiveSuffix ? -2 : undefined).map(decodeURIComponent);
  } catch {
    return null;
  }

  let parentId: string | null = null;
  let found: TraqChannel | undefined;
  for (const name of names) {
    found = channels.find((channel) => channel.parentId === parentId && channel.name === name);
    if (!found) return null;
    parentId = found.id;
  }
  return found ? { channelId: found.id, dateKey, pageIndex: pageNumber - 1, latest: !hasArchiveSuffix } : null;
}

function anonymousId(userName: string, channelId: string) {
  const normalizedName = userName.toLowerCase();
  const rawName = normalizedName.replace(/[^a-z0-9_-]/g, "");
  const clue = [0, 2, 4].map((index) => rawName[index]).filter(Boolean).join("");
  const input = normalizedName + ":" + channelId.toLowerCase();
  let first = 0x811c9dc5;
  let second = 0x9e3779b9;
  for (let index = 0; index < input.length; index++) {
    const code = input.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ (code + index), 0x85ebca6b);
  }
  const hashed = (first >>> 0).toString(36) + (second >>> 0).toString(36);
  return (clue + hashed.slice(0, 8 - clue.length)).padEnd(8, "0");
}

function renderPlainLinks(content: string, returnTo: string) {
  const parts: ReactNode[] = [];
  const urlPattern = /https?:\/\/[^\s<>"']+/g;
  let cursor = 0;
  let linkNumber = 0;
  for (const match of content.matchAll(urlPattern)) {
    const start = match.index;
    const rawUrl = match[0];
    const url = rawUrl.replace(/[)\]}>、。）」』】,.!;:]+$/, "");
    if (!url) continue;
    parts.push(content.slice(cursor, start));
    parts.push(<a key={"out-" + linkNumber++} href={"/out?to=" + encodeURIComponent(url) + "&from=" + encodeURIComponent(returnTo)}>{url}</a>);
    parts.push(rawUrl.slice(url.length));
    cursor = start + rawUrl.length;
  }
  parts.push(content.slice(cursor));
  return parts;
}

export default function Home() {
  const [apiBase, setApiBase] = useState(DEFAULT_API);
  const [clientId, setClientId] = useState("");
  const [token, setToken] = useState<AuthToken | null>(null);
  const [me, setMe] = useState<TraqUser | null>(null);
  const [channels, setChannels] = useState<TraqChannel[]>([]);
  const [users, setUsers] = useState<Record<string, TraqUser>>({});
  const [messages, setMessages] = useState<TraqMessage[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [adminPanelOpen, setAdminPanelOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [postBody, setPostBody] = useState("");
  const [query, setQuery] = useState("");
  const [quality, setQuality] = useState<QualityMode>("16");
  const [selectedDate, setSelectedDate] = useState(() => jstDateKey());
  const [page, setPage] = useState(0);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [findingLatest, setFindingLatest] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(true);
  const [welcomeWarning, setWelcomeWarning] = useState(0);
  const [qualityPanelOpen, setQualityPanelOpen] = useState(false);
  const [specialPage, setSpecialPage] = useState<SpecialPage>(null);
  const [nurupoCell, setNurupoCell] = useState(4);
  const [nurupoScore, setNurupoScore] = useState(0);
  const [nurupoTime, setNurupoTime] = useState(15);
  const [nurupoGame, setNurupoGame] = useState<"idle" | "playing" | "finished">("idle");
  const initialized = useRef(false);
  const nurupoDeadline = useRef(0);

  const authenticated = Boolean(token?.access_token);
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
    } catch { /* the hidden admin panel intentionally has no status display */ } finally {
      setBusy(false);
    }
  }, [apiFetch]);

  /* Browser storage is intentionally applied after hydration. */
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    const savedBase = localStorage.getItem(API_BASE_KEY) || DEFAULT_API;
    const savedClient = localStorage.getItem(CLIENT_ID_KEY) || "";
    const savedToken = sessionStorage.getItem(TRAQ_TOKEN_KEY);
    const savedQuality = localStorage.getItem(QUALITY_KEY);
    if (savedQuality === "16" || savedQuality === "256" || savedQuality === "mono") setQuality(savedQuality);
    setApiBase(savedBase);
    setClientId(savedClient);

    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const returnedState = params.get("state");
    const oauthError = params.get("error");

    if (oauthError) {
      history.replaceState({}, "", callbackUrl());
      return;
    }

    if (code) {
      const verifier = sessionStorage.getItem(VERIFIER_KEY);
      const expectedState = sessionStorage.getItem(STATE_KEY);
      if (!verifier || !expectedState || expectedState !== returnedState || !savedClient) {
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
          sessionStorage.setItem(TRAQ_TOKEN_KEY, JSON.stringify(nextToken));
          sessionStorage.removeItem(VERIFIER_KEY);
          sessionStorage.removeItem(STATE_KEY);
          setToken(nextToken);
          history.replaceState({}, "", "/");
          setWelcomeOpen(false);
          return loadAccount(nextToken);
        })
        .catch(() => setWelcomeOpen(true))
        .finally(() => setBusy(false));
      return;
    }

    if (savedToken) {
      try {
        const parsed = JSON.parse(savedToken) as AuthToken;
        setToken(parsed);
        if (window.location.pathname === "/welcome") history.replaceState({}, "", "/");
        setWelcomeOpen(false);
        void loadAccount(parsed);
      } catch {
        sessionStorage.removeItem(TRAQ_TOKEN_KEY);
        if (window.location.pathname !== "/welcome") history.replaceState({}, "", "/welcome");
        setWelcomeOpen(true);
      }
    } else {
      if (window.location.pathname !== "/welcome") history.replaceState({}, "", "/welcome");
      setWelcomeOpen(true);
    }
  }, [loadAccount]);
  useEffect(() => {
    const syncFromPath = () => {
      if (!sessionStorage.getItem(TRAQ_TOKEN_KEY) && window.location.pathname !== "/welcome") {
        history.replaceState({}, "", "/welcome");
        setWelcomeOpen(true);
        setSelectedId("");
        return;
      }
      if (window.location.pathname === "/welcome") {
        setWelcomeOpen(true);
        setSpecialPage(null);
        setSelectedId("");
        setMessages([]);
        setHasNextPage(false);
        setPage(0);
        return;
      }
      if (window.location.pathname === "/") {
        setWelcomeOpen(false);
        setSpecialPage(null);
        setSelectedId("");
        setMessages([]);
        setHasNextPage(false);
        setPage(0);
        return;
      }
      const route = readBoardRoute(window.location.pathname, channels);
      if (!route) {
        setWelcomeOpen(false);
        setSpecialPage("missing");
        setSelectedId("");
        setMessages([]);
        setHasNextPage(false);
        setPage(0);
        return;
      }
      setWelcomeOpen(false);
      setSpecialPage(null);
      setSelectedId(route.channelId);
      setSelectedDate(route.dateKey);
      setPage(route.pageIndex);
      if (route.latest) {
        const channel = channels.find((item) => item.id === route.channelId);
        if (channel) history.replaceState({}, "", boardHref(channel, channels, route.dateKey, route.pageIndex));
      }
    };
    syncFromPath();
    window.addEventListener("popstate", syncFromPath);
    return () => window.removeEventListener("popstate", syncFromPath);
  }, [channels]);

  useEffect(() => {
    if (!selectedId) return;
    const range = dayRange(selectedDate);
    const offset = page * PAGE_SIZE;

    if (!authenticated) return;

    let cancelled = false;
    // Loading state follows this route-driven request lifecycle.
    setBusy(true);
    const params = new URLSearchParams({
      limit: String(PAGE_SIZE + 1),
      offset: String(offset),
      since: range.since,
      until: range.until,
      order: "asc",
    });
    apiFetch("/channels/" + selectedId + "/messages?" + params)
      .then((data) => {
        if (cancelled) return;
        const nextMessages = data as TraqMessage[];
        setMessages(nextMessages.slice(0, PAGE_SIZE));
        setHasNextPage(nextMessages.length > PAGE_SIZE);
      })
      .catch(() => { /* an empty log remains visible when loading fails */ })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => { cancelled = true; };
  }, [apiFetch, authenticated, page, reloadKey, selectedDate, selectedId]);

  useEffect(() => {
    if (nurupoGame !== "playing") return;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((nurupoDeadline.current - Date.now()) / 1000));
      setNurupoTime(remaining);
      if (remaining === 0) setNurupoGame("finished");
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [nurupoGame]);

  const selectedChannel = channels.find((channel) => channel.id === selectedId);
  const parentChannel = channels.find((channel) => channel.id === selectedChannel?.parentId);
  const homeChannel = channels.find((channel) => channel.id === me?.homeChannel);
  const anonymousName = selectedChannel?.name.toLowerCase().includes("2ch") ? "風吹けば名無し" : "風吹けばtraPer";
  const currentBoardUrl = selectedChannel ? boardHref(selectedChannel, channels, selectedDate, page) : "/";
  const rootChannels = useMemo(() => channels.filter((channel) => channel.parentId === null).slice(0, 9), [channels]);
  const childSearch = query.trim().toLowerCase();
  const searchReply = childSearch === "ぬるぽ" ? "ｶﾞｯ" : childSearch === "fusianasan" ? "そういう機能はありません" : "";
  const filteredChannels = useMemo(() => {
    if (!selectedId) return [];
    if (childSearch === "ぬるぽ" || childSearch === "fusianasan") return [];
    return channels.filter((channel) => channel.parentId === selectedId && (!childSearch || channel.name.toLowerCase().includes(childSearch) || channel.topic.toLowerCase().includes(childSearch)));
  }, [channels, childSearch, selectedId]);

  async function beginLogin() {
    if (!clientId) return;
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
    sessionStorage.removeItem(TRAQ_TOKEN_KEY);
    setToken(null);
    setMe(null);
    setChannels([]);
    setUsers({});
    navigateWelcome();
    setAdminPanelOpen(false);
  }

  async function submitPost(event: FormEvent) {
    event.preventDefault();
    if (!authenticated) return;
    if (!postBody.trim() || !selectedId) return;
    setBusy(true);
    try {
      await apiFetch("/channels/" + selectedId + "/messages", { method: "POST", body: JSON.stringify({ content: postBody.trim(), embed: true }) });
      setPostBody("");
      navigateBoard(selectedId, jstDateKey(), 0);
      setReloadKey((value) => value + 1);
    } catch { /* keep the composer intact so the user can retry */ } finally {
      setBusy(false);
    }
  }

  function chooseChannel(id: string) {
    navigateBoard(id, selectedDate, 0);
  }

  function moveDate(days: number) {
    navigateBoard(selectedId, shiftDateKey(selectedDate, days), 0);
  }

  async function navigateLatestDate() {
    if (!authenticated || !selectedId || findingLatest) return;
    setFindingLatest(true);
    try {
      const params = new URLSearchParams({ limit: "1", offset: "0", order: "desc" });
      const latestMessages = await apiFetch("/channels/" + selectedId + "/messages?" + params) as TraqMessage[];
      const latestMessage = latestMessages[0];
      if (latestMessage) navigateBoard(selectedId, jstDateKey(latestMessage.createdAt), 0);
    } catch { /* stay on the current date when no latest message can be read */ } finally {
      setFindingLatest(false);
    }
  }

  function navigateBoard(channelId: string, dateKey: string, pageIndex: number) {
    if (!authenticated) {
      navigateWelcome();
      return;
    }
    const channel = channels.find((item) => item.id === channelId);
    if (!channel) return;
    setSpecialPage(null);
    setSelectedId(channelId);
    setSelectedDate(dateKey);
    setPage(pageIndex);
    history.pushState({}, "", boardHref(channel, channels, dateKey, pageIndex));
  }

  function navigateHome() {
    if (!authenticated) {
      navigateWelcome();
      return;
    }
    setWelcomeOpen(false);
    setSpecialPage(null);
    setSelectedId("");
    setMessages([]);
    setHasNextPage(false);
    setPage(0);
    history.pushState({}, "", "/");
  }

  function navigateWelcome() {
    setWelcomeOpen(true);
    setSpecialPage(null);
    setSelectedId("");
    setMessages([]);
    setHasNextPage(false);
    setPage(0);
    history.pushState({}, "", "/welcome");
  }

  function changeQuality(mode: QualityMode) {
    setQuality(mode);
    localStorage.setItem(QUALITY_KEY, mode);
  }

  function startNurupoGame() {
    setNurupoScore(0);
    setNurupoCell(Math.floor(Math.random() * 9));
    setNurupoTime(15);
    nurupoDeadline.current = Date.now() + 15000;
    setNurupoGame("playing");
  }

  const adminSecret = (
    <>
      <button
        className="admin-secret-trigger"
        type="button"
        aria-label="管理者用"
        aria-expanded={adminPanelOpen}
        onClick={() => setAdminPanelOpen((value) => !value)}
      >・</button>
      {adminPanelOpen && (
        <fieldset className="admin-secret-panel">
          <legend><b>管理者用</b></legend>
          <p>
            <button type="button" onClick={disconnect} disabled={!authenticated}>接続を解除</button>{" "}
            <button type="button" onClick={startNurupoGame} disabled={nurupoGame === "playing"}>null</button>
          </p>
          {nurupoGame === "playing" && <>
            <hr />
            <p>残り：{nurupoTime}秒　ｶﾞｯ：{nurupoScore}回</p>
            <div className="nurupo-grid">
              {Array.from({ length: 9 }, (_, index) => (
                <button
                  key={index}
                  type="button"
                  aria-label={index === nurupoCell ? "ぬるぽを叩く" : "空のマス"}
                  tabIndex={index === nurupoCell ? 0 : -1}
                  onClick={() => {
                    if (index !== nurupoCell) return;
                    setNurupoScore((score) => score + 1);
                    setNurupoCell((cell) => (cell + 1 + Math.floor(Math.random() * 8)) % 9);
                  }}
                >{index === nurupoCell ? "ぬるぽ" : "　"}</button>
              ))}
            </div>
          </>}
          {nurupoGame === "finished" && <>
            <hr />
            <p><b>結果：{nurupoScore}ｶﾞｯ</b></p>
          </>}
        </fieldset>
      )}
    </>
  );

  const qualitySecret = (
    <>
      <button
        className="quality-secret-trigger"
        type="button"
        aria-label="秘密の表示品質設定"
        aria-expanded={qualityPanelOpen}
        onClick={() => setQualityPanelOpen((value) => !value)}
      >・</button>
      {qualityPanelOpen && (
        <fieldset className="quality-secret-panel">
          <legend><b>うら表示設定</b></legend>
          <label><input type="radio" name="secret-quality" checked={quality === "16"} onChange={() => changeQuality("16")} /> 16色</label><br />
          <label><input type="radio" name="secret-quality" checked={quality === "256"} onChange={() => changeQuality("256")} /> 256色</label><br />
          <label><input type="radio" name="secret-quality" checked={quality === "mono"} onChange={() => changeQuality("mono")} /> 白黒</label><br />
          <button type="button" onClick={() => setQualityPanelOpen(false)}>閉じる</button>
        </fieldset>
      )}
    </>
  );

  if (welcomeOpen) {
    return (
      <main className={"quality-" + quality}>
        <center>
          <table className="welcome-table" border={3} cellPadding={12} cellSpacing={3}>
            <tbody>
              <tr><th><h1><button className="welcome-star" type="button" onClick={() => history.replaceState({}, "", window.location.pathname + window.location.search + "#右ってどっちか知ってます？？？")} aria-label="左の星">★</button> pastraQへようこそ <button className="welcome-star" type="button" disabled={busy} onClick={beginLogin} aria-label="注意事項を読み、pastraQへ入場する">★</button></h1></th></tr>
              <tr>
                <td>
                  <center>
                    {createElement("marquee", { className: "welcome-marquee", scrollAmount: 5 }, <b>！！ 入場前にかならずお読みください ！！</b>)}
                    <p>pastraQは、traQをいにしえの掲示板として読む非公式クライアントです。</p>
                  </center>
                  <fieldset>
                    <legend><b>利用上の注意</b></legend>
                    <ol>
                      <li>pastraQでの投稿は本家traQにもそのまま投稿されます。</li>
                      <li>脆弱性を見つけても、試したり攻撃したりしないでください。</li>
                      <li>入場口は「pastraQへようこそ」の右端にある星です。</li>
                      <li>ほかにも隠し要素があります。探してみてください。</li>
                    </ol>
                  </fieldset>

                  <center>
                    <p><button className="wrong-entrance" type="button" onClick={() => setWelcomeWarning((value) => value + 1)}>掲示板へ入場する</button></p>
                    {welcomeWarning > 0 && (
                      <p className="welcome-scold" role="alert">
                        <b>こら！ 注意事項をちゃんと読んでください！</b><br />
                        {welcomeWarning >= 10
                          ? "絶対に正面突破したい主義？ザスキアと相性よさそう！"
                          : welcomeWarning >= 3
                            ? "大きいボタンが正解とは限りません。見出しをよく見てみましょう。"
                            : "入口はページのどこかにあります。"}
                      </p>
                    )}
                  </center>
                </td>
              </tr>
            </tbody>
          </table>
          <p><small>推奨環境：5G回線／1024×768／JavaScript有効</small></p>
        </center>
        {adminSecret}
        {qualitySecret}
      </main>
    );
  }

  return (
    <main className={"quality-" + quality}>
      <RetroHeader />

      <hr />
      <nav aria-label="主要メニュー">
        <a href="/" onClick={(event) => { event.preventDefault(); navigateHome(); }}>トップページ</a>
        {homeChannel ? <>
          {"｜"}<a href={boardHref(homeChannel, channels, jstDateKey(), 0)} onClick={(event) => { event.preventDefault(); navigateBoard(homeChannel.id, jstDateKey(), 0); }}>ホームチャンネル</a>
        </> : <>{"｜"}<span>ホームチャンネル未設定</span></>}
      </nav>
      <hr />

      {specialPage === "missing" ? (
        <section className="portal-page">
          <center>
            <h2>この板は管理人により消されました</h2>
            <p>板名をお確かめのうえ、もう一度お入りください。</p>
            <p><a href="/" onClick={(event) => { event.preventDefault(); navigateHome(); }}>トップページへ戻る</a></p>
          </center>
        </section>
      ) : !selectedChannel ? (
        <section className="portal-page">
          <center>
            <h2>◆ pastraQ 総合案内所 ◆</h2>
            <p>下の板名をクリックしてお入りください。</p>
          </center>
          <hr />
          <h3>■ 掲示板入口</h3>
          <table className="root-board-table" border={1} cellPadding={12} cellSpacing={3} width="100%">
            <tbody>
              {[0, 3, 6].map((start) => (
                <tr key={start}>
                  {[0, 1, 2].map((offset) => {
                    const channel = rootChannels[start + offset];
                    return channel ? (
                      <td key={channel.id}>
                        <big>■ <a href={boardHref(channel, channels, jstDateKey(), 0)} onClick={(event) => { event.preventDefault(); navigateBoard(channel.id, jstDateKey(), 0); }}><b>{channel.name}</b></a></big><br />
                        <small>{channel.topic || "話題はまだありません"}</small>
                      </td>
                    ) : <td key={offset}><small>（準備中）</small></td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="select-secret" aria-hidden="true">見つかっちゃった！他にもあるよ〜〜！！！</p>
        </section>
      ) : (
      <div className="table-scroll">
        <table className="main-table" cellPadding={7} cellSpacing={6}>
          <tbody>
            <tr>
              <td className="top-cell">
                <table border={1} cellPadding={5} cellSpacing={0} width="100%">
                  <caption><b>■ 直下の子チャンネル（{filteredChannels.length}件）</b></caption>
                  <thead><tr><th>板名／話題</th></tr></thead>
                  <tbody>
                    <tr><td><label htmlFor="board-search">検索：</label><input id="board-search" value={query} onChange={(event) => setQuery(event.target.value)} size={18} placeholder="名前・話題" /></td></tr>
                    {filteredChannels.slice(0, 80).map((channel) => (
                      <tr key={channel.id}>
                        <td>
                          □ <a href={boardHref(channel, channels, selectedDate, 0)} onClick={(event) => { event.preventDefault(); chooseChannel(channel.id); }}><b>{channel.name}</b></a><br />
                          <small className="channel-topic" title={channel.topic || "話題はまだありません"}>{channel.topic || "話題はまだありません"}</small>
                        </td>
                      </tr>
                    ))}
                    {!filteredChannels.length && <tr><td><small>{searchReply || (childSearch ? "その名前の板は見つかりませんでした。" : "この板にはまだ子板がありません。")}</small></td></tr>}
                  </tbody>
                </table>
              </td>

              <td className="top-cell thread-cell">
                <center>
                  <b>【{selectedChannel ? channelPath(selectedChannel, channels) : "掲示板"}】</b><br />
                  <big>{selectedChannel?.topic || "話題はまだありません"}</big><br />
                  <h2 className="log-title">{oldJapaneseDate(selectedDate)}の部</h2>
                  <p className="log-nav">
                    <button className="link-button" type="button" onClick={() => moveDate(-1)}>←前日</button>
                    　｜　
                    <button className="link-button" type="button" onClick={() => navigateBoard(selectedId, jstDateKey(), 0)}>本日</button>
                    　｜　
                    <button className="link-button" type="button" onClick={() => moveDate(1)}>翌日→</button>
                    　｜　
                    <button className="link-button" type="button" onClick={navigateLatestDate} disabled={findingLatest} aria-label="最新の投稿がある日へ移動">{findingLatest ? "探索中……" : "最新"}</button>
                    <br />
                    日付指定：<input aria-label="表示する日付" type="date" value={selectedDate} onChange={(event) => { if (event.target.value) navigateBoard(selectedId, event.target.value, 0); }} />
                  </p>
                  <small>
                    第{page + 1}頁　
                    {messages.length ? (page * PAGE_SIZE + 1) + "〜" + (page * PAGE_SIZE + messages.length) : "0"} レス表示
                    {parentChannel && <>　｜　<a href={boardHref(parentChannel, channels, selectedDate, 0)} onClick={(event) => { event.preventDefault(); chooseChannel(parentChannel.id); }}>▲親：{parentChannel.name}</a></>}
                  </small>
                  <p className="page-nav">
                    {page > 0 ? <button className="link-button" type="button" onClick={() => navigateBoard(selectedId, selectedDate, page - 1)}>《 前の50件</button> : <span>《 前の50件</span>}
                    　｜　
                    {hasNextPage ? <button className="link-button" type="button" onClick={() => navigateBoard(selectedId, selectedDate, page + 1)}>次の50件 》</button> : <span>次の50件 》</span>}
                  </p>
                </center>
                <hr />
                {selectedDate === ADMIN_POST_DAY && page === 0 && (
                  <article>
                    <b>0</b> 名前：<span className="name"><b>admin</b></span>{" "}
                    <time dateTime="2100-01-11T00:00:00+09:00">00/01/11 00:00</time> ID:ADMIN000
                    <blockquote>{ADMIN_POST_FLAG}</blockquote>
                    <hr />
                  </article>
                )}
                {messages.map((message, index) => {
                  const userName = users[message.userId]?.name ?? message.userId;
                  return (
                    <article key={message.id}>
                      <b>{page * PAGE_SIZE + index + 1}</b> 名前：<span className="name"><b>{anonymousName}</b></span> {" "}
                      <time dateTime={message.createdAt}>{shortDate(message.createdAt)}</time> ID:{anonymousId(userName, message.channelId)}
                      <blockquote>{renderPlainLinks(message.content, currentBoardUrl)}</blockquote>
                      <hr />
                    </article>
                  );
                })}
                {!messages.length && <p>{selectedDate === "2002-07-31" ? <>
                  まだtraQもpastraQもありません……<br />
                  あ、そもそも<a href={"/out?to=" + encodeURIComponent("https://wiki.trap.jp/user/Deka/DarkHistory") + "&from=" + encodeURIComponent(currentBoardUrl)}>traPもありません</a>
                </> : <>この日の書き込みはありません。{selectedDate === jstDateKey() && "あなたが1番乗りです。"}</>}</p>}
                <p className="page-nav">
                  {page > 0 && <><button className="link-button" type="button" onClick={() => navigateBoard(selectedId, selectedDate, page - 1)}>《 前の50件</button>　｜　</>}
                  {hasNextPage && <><button className="link-button" type="button" onClick={() => navigateBoard(selectedId, selectedDate, page + 1)}>次の50件 》</button>　｜　</>}
                  <button className="link-button" type="button" onClick={() => window.scrollTo(0, 0)}>ページの先頭へ</button>
                </p>
              </td>

              <td className="top-cell">
                <form onSubmit={submitPost}>
                  <fieldset>
                    <legend><b>■ 書き込み欄</b></legend>
                    {selectedDate !== jstDateKey() && <p><small>※ 書き込みは過去ログではなく、本日分へ記録されます。</small></p>}
                    <p><label htmlFor="post-name">名前：</label><br /><input id="post-name" value={anonymousName} readOnly /></p>
                    <p><label htmlFor="post-body">本文：</label><br /><textarea id="post-body" rows={9} value={postBody} onChange={(event) => setPostBody(event.target.value)} placeholder={authenticated ? "メッセージを入力" : "接続すると書き込めます"} disabled={!authenticated} maxLength={10000} /></p>
                    <small>{postBody.length} / 10000</small><br />
                    <button type="submit" disabled={!authenticated || busy || !postBody.trim()}>書き込む</button>
                  </fieldset>
                </form>

                <h3>利用上の注意</h3>
                <ul>
                  <li>MarkdownもTeXもないです。リンクだけあるらしい。</li>
                  <li>間違ってデカいチャンネルに投稿しないように！</li>
                  <li>管理人は一切の責任を負いません</li>
                </ul>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      )}

      <hr />
      <RetroFooter onBugReportClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const route = readBoardRoute(BUG_REPORT_PATH, channels);
        if (!route) return;
        event.preventDefault();
        navigateBoard(route.channelId, jstDateKey(), 0);
      }} />
      {adminSecret}
      {qualitySecret}
    </main>
  );
}
