import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") || requestHeaders.get("host") || "localhost:3000";
  const protocol = requestHeaders.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
  const base = new URL(protocol + "://" + host);
  const socialImage = new URL("/og.png", base).toString();

  return {
    metadataBase: base,
    title: "traQ 古式掲示板",
    description: "OAuthでつながる、懐かしの掲示板。traQのチャンネルとメッセージを古の掲示板風に楽しむ非公式クライアントです。",
    openGraph: {
      title: "traQ 古式掲示板",
      description: "OAuthでつながる、懐かしの掲示板。",
      type: "website",
      locale: "ja_JP",
      images: [{ url: socialImage, width: 1733, height: 907, alt: "traQ 古式掲示板の画面イメージ" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "traQ 古式掲示板",
      description: "OAuthでつながる、懐かしの掲示板。",
      images: [socialImage],
    },
  };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
