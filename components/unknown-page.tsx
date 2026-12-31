import Image from "next/image";
import Link from "next/link";
import { PageHead } from "@/components/page-head";
import { getNavGroups } from "@/lib/nav-groups";
import { locales } from "@/lib/site-data";
import "./home-page.module.css"; // the logo in dark mode

const copy = {
  ko: { title: "없는 페이지", lead: "주소가 바뀌었거나 지워진 페이지. 메뉴나 첫 화면에서 다시 찾기.", home: "첫 화면 열기", menu: "메뉴" },
  en: { title: "Page not found", lead: "The address has changed, or the page was removed. Look for it in the menu or on the home page.", home: "Open the home page", menu: "Menu" },
} as const;

/** The answer to an address that no page has. It is made once for all of them, so it speaks both languages. */
export function UnknownPage() {
  return <>
    <header className="topbar"><div className="container topbar__inner">
      <Link className="wordmark" href="/" aria-label="SNU SemiCon"><Image src="/images/brand/logo-letter-alpha.png" alt="SNU SemiCon" width={240} height={100} loading="eager" /></Link>
    </div></header>
    <main className="ds-page">
      {locales.map((locale) => <div key={locale} lang={locale}>
        <PageHead id={`unknown-${locale}`} label="404 / NOT FOUND" title={copy[locale].title}
          lead={copy[locale].lead}>
          <nav aria-label={copy[locale].menu}>
            <ul className="ds-pins">{getNavGroups(locale).map((group) => <li key={group.key}>
              <span className="ds-pins__name">{group.label}</span>
              <span className="unknown-links">{group.items.map(([href, label]) => <Link key={href} href={`/${locale}${href}`}>{label}</Link>)}</span>
            </li>)}</ul>
          </nav>
          <Link className="button button--primary unknown-home" href={`/${locale}`}>{copy[locale].home}</Link>
        </PageHead>
      </div>)}
    </main>
  </>;
}
