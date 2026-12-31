import type { Metadata } from "next";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";
import "./design-system.css";
import "./steel.css";
import "./pages.css";
import { UnknownPage } from "@/components/unknown-page";
import { mono, themeScript } from "@/lib/fonts";

export const metadata: Metadata = { title: "없는 페이지 · Page not found | SNU SemiCon" };

/** Next.js answers every address without a page with this file, and no layout goes around it. */
export default function GlobalNotFound() {
  return <html lang="ko" className={mono.variable} suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
    <body><UnknownPage /></body>
  </html>;
}
