import Image from "next/image";
import Link from "next/link";
import { PageHead } from "@/components/steel";
import { getNavGroups } from "@/lib/nav-groups";
import { locales } from "@/lib/site-data";
import styles from "./content.module.css";

const copy = {
  ko: { title: "없는 페이지", lead: "주소가 바뀌었거나 지워진 페이지. 메뉴나 첫 화면에서 다시 찾기.", home: "첫 화면 열기", menu: "메뉴" },
  en: { title: "Page not found", lead: "The address has changed, or the page was removed. Look for it in the menu or on the home page.", home: "Open the home page", menu: "Menu" },
} as const;

/** The answer to an address that no page has. It is made once for all of them, so it speaks both languages. */
export function UnknownPage() {
  return <div className="st-page">
    <header className="topbar st-bar"><div className="st-wrap st-bar__in">
      <Link className="wordmark" href="/" aria-label="SNU SemiCon"><Image src="/images/brand/wordmark.png" alt="SNU SemiCon" width={640} height={119} sizes="180px" loading="eager" /></Link>
    </div></header>
    <main>
      {locales.map((locale) => <div key={locale} lang={locale}>
        <PageHead id={`unknown-${locale}`} title={copy[locale].title}
          lead={copy[locale].lead}>
          <nav aria-label={copy[locale].menu}>
            <ul className={`st-plate ${styles.ways}`}>{getNavGroups(locale).map((group) => <li key={group.key}>
              <span>{group.label}</span>
              <div className={styles.links}>{group.items.map(([href, label]) => <Link key={href} href={`/${locale}${href}`}>{label}</Link>)}</div>
            </li>)}</ul>
          </nav>
          <Link className="st-btn st-btn--primary" href={`/${locale}`}>{copy[locale].home}</Link>
        </PageHead>
      </div>)}
    </main>
  </div>;
}
