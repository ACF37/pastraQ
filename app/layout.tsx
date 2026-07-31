import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") || requestHeaders.get("host") || "localhost:3000";
  const protocol = requestHeaders.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
  const base = new URL(protocol + "://" + host);
  return {
    metadataBase: base,
    title: "pastraQ",
    description: "20年前のtraQを、今 — チャンネルとメッセージを日別ログとして閲覧できます。",
    openGraph: {
      title: "pastraQ",
      description: "20年前のtraQを、今",
      type: "website",
      locale: "ja_JP",
    },
    twitter: {
      card: "summary_large_image",
      title: "pastraQ",
      description: "20年前のtraQを、今",
    },
  };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ja">
      <body>
        <div hidden aria-hidden="true" dangerouslySetInnerHTML={{ __html: "<!-- ソースまで見るなんて暇なんですね -->" }} />
        {children}
      </body>
    </html>
  );
}
