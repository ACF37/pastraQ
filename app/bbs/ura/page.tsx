"use client";

import { useEffect, useState } from "react";
import { RetroFooter, RetroHeader } from "../../retro-chrome";
import { TRAQ_TOKEN_KEY } from "../../storage";

const videoUrl = "https://youtu.be/zw3Lyc8KlwI";
const videoHref = "/out?to=" + encodeURIComponent(videoUrl) + "&from=" + encodeURIComponent("/bbs/ura");

export default function UraPage() {
  const [authenticated, setAuthenticated] = useState(false);

  useEffect(() => {
    const savedToken = sessionStorage.getItem(TRAQ_TOKEN_KEY);
    if (savedToken) {
      try {
        const parsed = JSON.parse(savedToken) as { access_token?: unknown };
        if (typeof parsed.access_token === "string" && parsed.access_token) {
          // Browser session storage is unavailable during server rendering.
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setAuthenticated(true);
          return;
        }
      } catch { /* invalid saved token falls through to welcome */ }
    }
    sessionStorage.removeItem(TRAQ_TOKEN_KEY);
    window.location.replace("/welcome");
  }, []);

  if (!authenticated) return <main className="quality-16" aria-busy="true" aria-label="認証状態を確認しています" />;

  return (
    <main className="quality-16">
      <RetroHeader />

      <hr />
      <nav aria-label="主要メニュー"><a href="/">トップページ</a></nav>
      <hr />

      <section className="portal-page">
        <center>
          <h2>◆ 裏pastraQ ◆</h2>
          <p>ここはリンクされていないページです。</p>
        </center>
        <hr />
        <fieldset>
          <legend><b>管理人メモ</b></legend>
          <ul>
            <li>見えないものは、選ぶと見えることがあります。<span className="select-secret" aria-hidden="true">こんなふうに。</span></li>
            <li>ずっと昔まで戻っても、何もない日があります。</li>
            <li>検索欄は板を探すためだけにあるとは限りません。</li>
          </ul>
          <p>オススメ→<a href={videoHref}>{videoUrl}</a></p>
        </fieldset>
        <p><a href="/">表のトップページへ戻る</a></p>
      </section>

      <hr />
      <RetroFooter />
    </main>
  );
}
