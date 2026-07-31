"use client";

import type { MouseEventHandler } from "react";

export const BUG_REPORT_PATH = "/bbs/times/25/quarantineeeeeeeeee";

type RetroFooterProps = {
  onBugReportClick?: MouseEventHandler<HTMLAnchorElement>;
};

function appendHash(message: string) {
  history.replaceState({}, "", window.location.pathname + window.location.search + "#" + message);
}

export function RetroHeader() {
  return (
    <header>
      <small>
        pastraQ / SINCE 2002 - 7 + 31　
        <span className="blink">★ NEW! <button className="new-star" type="button" onClick={() => appendHash("あ、その星には何もないです")} aria-label="NEWの右側の星">★</button></span>
      </small><br />
      <h1 className="pixel-title">pastraQ</h1>
      <p>あなたは <b className="counter-digits">000042</b> 番目の接続者です（たぶん）</p>
    </header>
  );
}

export function RetroFooter({ onBugReportClick }: RetroFooterProps) {
  return (
    <footer>
      <center>
        <p className="badge-row"><span className="web-badge">16 COLOR</span> <span className="web-badge">5G READY</span> <span className="web-badge">HTML 3.2-ish</span></p>
        <small>
          <b>pastraQ</b> — 20年前のtraQを、今<br />
          不具合報告は<a href={BUG_REPORT_PATH} onClick={onBugReportClick}>こちら</a> ｜ 開設 2026-07-31<br />
          <a href="/fonts/DotGothic16-OFL.txt" target="_blank">FONT LICENSE</a>
        </small>
      </center>
    </footer>
  );
}
