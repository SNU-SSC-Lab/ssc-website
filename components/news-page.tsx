"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Page, PageBody, PageHead } from "@/components/steel";
import { getHomeUiCopy } from "@/lib/home-ui-copy.mjs";
import { landing, type Locale } from "@/lib/landing-data";
import { byMonth } from "@/lib/news.mjs";
import { resolveNotice } from "@/lib/notice-resolver.mjs";
import { getProgram } from "@/lib/program-data";
import styles from "./content.module.css";

/** News, newest month first: one sheet for each month. */
export function NewsPage({ locale }: { locale: Locale }) {
  const copy = landing[locale];
  const ui = getHomeUiCopy(locale);
  const [query, setQuery] = useState("");
  const [noticeType, setNoticeType] = useState("All");
  const notices = useMemo(() => copy.notices.map((notice) => resolveNotice(notice, locale, getProgram)), [copy.notices, locale]);
  const filtered = useMemo(() => notices.filter((item) => (noticeType === "All" || item.type === noticeType)
    && `${item.title} ${item.summary}`.toLowerCase().includes(query.toLowerCase())), [notices, noticeType, query]);
  const latest = byMonth(notices)[0]?.items[0];

  return <Page locale={locale} path="/news">
    <PageHead id="news-title" title={copy.nav.news}
      lead={<>{copy.newsSection.description} <Link className={styles.back} href={`/${locale}/schedule`}>{locale === "ko" ? "일정 보기 →" : "View schedule →"}</Link></>}
      spec={[["UPDATES", String(notices.length).padStart(2, "0")], ...(latest ? [["LATEST", latest.date.replaceAll("-", ".")]] : [])]} />
    <PageBody className="st-stack">
      <div className={`st-sheet ${styles.controls}`}>
        <div role="group" aria-label={locale === "ko" ? "종류" : "Kind"}>
          {copy.noticeTypes.map((type) => <button key={type} type="button" className="st-chip" aria-pressed={noticeType === type} onClick={() => setNoticeType(type)}>{type}</button>)}
        </div>
        <label><input className="st-field" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={copy.searchPlaceholder} aria-label={ui.searchNews} /></label>
      </div>
      {byMonth(filtered).map(({ key, year, mm, items }) => <section key={key} className={`st-sheet ${styles.month}`} aria-label={`${year}. ${mm}`}>
        <h2>{year}. {mm}</h2>
        <div>{items.map((item) => {
          const content = <>
            <time dateTime={item.date}>{mm}.{item.date.slice(8)}</time>
            <div><h3>{item.title}</h3><p>{item.summary}</p>{item.actionLabel && <em>{item.actionLabel}</em>}</div>
            <span className="st-tag" data-tone={item.type === "Event" ? "warn" : undefined}>{item.type}</span>
          </>;
          if (!item.href) return <article key={item.title} className={styles.entry}>{content}</article>;
          if (item.external) return <a key={item.title} className={styles.entry} href={item.href} target="_blank" rel="noopener noreferrer">{content}</a>;
          return <Link key={item.title} className={styles.entry} href={item.href}>{content}</Link>;
        })}</div>
      </section>)}
      {filtered.length === 0 && <p className="st-sheet">{ui.emptyState}</p>}
    </PageBody>
  </Page>;
}
