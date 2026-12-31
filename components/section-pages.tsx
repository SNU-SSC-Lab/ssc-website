"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Page, PageHead } from "@/components/steel";
import { landing, type Locale } from "@/lib/landing-data";
import { closeOverlayOnEscape } from "@/lib/overlay-state.mjs";
import { getProgram } from "@/lib/program-data";
import { byMonth } from "@/lib/news.mjs";
import { resolveNotice } from "@/lib/notice-resolver.mjs";
import { getHomeUiCopy } from "@/lib/home-ui-copy.mjs";
import { GalleryEventGrid } from "@/components/gallery-event-grid";
import { eventDate } from "@/lib/gallery.mjs";
import { galleryEvents } from "@/lib/gallery-data";

export function GalleryPage({ locale }: { locale: Locale }) {
  const copy = landing[locale];
  const ui = getHomeUiCopy(locale);
  const [galleryItem, setGalleryItem] = useState<(typeof copy.gallery)[number] | null>(null);
  const lastFocusedElement = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const close = (event: KeyboardEvent) => setGalleryItem((item) => closeOverlayOnEscape(item, event.key));
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  useEffect(() => {
    if (galleryItem) {
      document.body.classList.add("overlay-open");
      return () => document.body.classList.remove("overlay-open");
    }
    const trigger = lastFocusedElement.current;
    if (trigger) requestAnimationFrame(() => trigger.focus());
  }, [galleryItem]);
  return <Page locale={locale} path="/gallery">
        <PageHead id="gallery-title" title={copy.gallerySection.title} lead={copy.gallerySection.description}
          spec={galleryEvents.length > 0 ? [
            ["ALBUMS", String(galleryEvents.length).padStart(2, "0")],
            ["PHOTOS", String(galleryEvents.reduce((n, event) => n + event.photos.length, 0)).padStart(2, "0")],
            ["LATEST", eventDate(galleryEvents[0])],
          ] : undefined} />
        <section id="gallery" className="section-v2 gallery-v2">
          {galleryEvents.length > 0 ? <GalleryEventGrid locale={locale} /> : <div className="container mosaic">
            {copy.gallery.map((item, index) => (
              <button
                className={`mosaic__item mosaic__item--${index + 1} ${item.visual ? "mosaic__item--visual" : ""}`}
                key={item.title}
                onClick={(event) => {
                  lastFocusedElement.current = event.currentTarget;
                  setGalleryItem(item);
                }}
                aria-label={`${ui.galleryDetails} ${item.title}`}
              >
                {/* a figure on the sheet: the photo, and its caption under it (not over it) */}
                <span className={`mosaic__photo${item.image ? "" : " mosaic__photo--empty"}`}>
                  {item.image
                    ? <Image src={item.image} alt={item.alt} fill sizes="(max-width: 700px) 100vw, 50vw" />
                    : <em aria-hidden="true">{locale === "ko" ? "사진 준비 중" : "Photo to come"}</em>}
                </span>
                <span className="mosaic__cap"><small>Fig. 4.{index + 1} · {item.label}</small><strong>{item.title}</strong><i aria-hidden="true">↗</i></span>
              </button>
            ))}
          </div>}
        </section>
    {galleryItem && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setGalleryItem(null)}>
          <section className="gallery-modal" role="dialog" aria-modal="true" aria-labelledby="gallery-modal-title" onMouseDown={(event) => event.stopPropagation()}>
            <button className="modal-close" onClick={() => setGalleryItem(null)} aria-label={ui.closeModal}>×</button>
            {galleryItem.image && <div className="gallery-modal__image"><Image src={galleryItem.image} alt={galleryItem.alt} fill sizes="90vw" /></div>}
            <div><p className="kicker">{galleryItem.label}</p><h2 id="gallery-modal-title">{galleryItem.title}</h2><p>{galleryItem.detail}</p></div>
          </section>
        </div>
      )}
  </Page>;
}

export function NewsPage({ locale }: { locale: Locale }) {
  const copy = landing[locale];
  const ui = getHomeUiCopy(locale);
  const [query, setQuery] = useState("");
  const [noticeType, setNoticeType] = useState("All");
  const notices = useMemo(
    () => copy.notices.map((notice) => resolveNotice(notice, locale, getProgram)),
    [copy.notices, locale],
  );
  const filteredNotices = useMemo(
    () => notices.filter(
      (item) => (noticeType === "All" || item.type === noticeType)
        && `${item.title} ${item.summary}`.toLowerCase().includes(query.toLowerCase()),
    ),
    [notices, noticeType, query],
  );

  const latest = byMonth(notices)[0]?.items[0];
  return <Page locale={locale} path="/news">
        <PageHead id="news-title" title={copy.newsSection.title}
          lead={<>{copy.newsSection.description} <Link className="news-schedule-link" href={`/${locale}/schedule`}>{locale === "ko" ? "일정 보기 →" : "View schedule →"}</Link></>}
          spec={[["UPDATES", String(notices.length).padStart(2, "0")], ...(latest ? [["LATEST", latest.date.replaceAll("-", ".")]] : [])]} />
        <section id="news" className="section-v2 news-v2">
          <div className="container news-controls">
            <label className="search-field">
              <span>⌕</span>
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={copy.searchPlaceholder} aria-label={ui.searchNews} />
            </label>
            <div className="notice-filter">
              {copy.noticeTypes.map((type) => (
                <button key={type} onClick={() => setNoticeType(type)} className={noticeType === type ? "is-active" : ""}>{type}</button>
              ))}
            </div>
          </div>
          {/* a revision history: newest month first, each entry dated like a datasheet revision */}
          <div className="container rev-log">
            {byMonth(filteredNotices).map(({ key, year, mm, name, items }) => <section key={key} className="rev-month">
              <h2>{year} · {mm}<small>{name}</small></h2>
              <div>{items.map((item) => {
                const [yy, , dd] = item.date.slice(2).split("-");
                const content = (
                  <>
                    <time dateTime={item.date}>{mm}.{dd}<small>REV {yy}.{mm}.{dd}</small></time>
                    <div><h3>{item.title}</h3><p>{item.summary}</p>
                      {item.actionLabel && <span className="rev-entry__action">{item.actionLabel}</span>}</div>
                    <span className={`notice-tag notice-tag--${item.type === "Event" ? "event" : "notice"}`}>{item.type}</span>
                  </>
                );
                if (!item.href) return <article key={item.title} className="rev-entry">{content}</article>;
                if (item.external) return <a key={item.title} className="rev-entry" href={item.href} target="_blank" rel="noopener noreferrer">{content}</a>;
                return <Link key={item.title} className="rev-entry" href={item.href}>{content}</Link>;
              })}</div>
            </section>)}
            {filteredNotices.length === 0 && <p className="empty-state">{ui.emptyState}</p>}
          </div>
        </section></Page>;
}

const SSC_EMAIL = "snusemiconductor@gmail.com";

// Contact as the last page of the datasheet: the ways to reach SSC as a pin table, then the FAQ as numbered rows.
export function ContactPage({ locale }: { locale: Locale }) {
  const copy = landing[locale];
  const ko = locale === "ko";
  const [faq, setFaq] = useState<number | null>(0);
  const [copied, setCopied] = useState(false);
  const copyEmail = async () => {
    try { await navigator.clipboard.writeText(SSC_EMAIL); setCopied(true); window.setTimeout(() => setCopied(false), 2200); }
    catch { window.location.href = `mailto:${SSC_EMAIL}`; }
  };
  const newTab = ko ? " (새 탭에서 열림)" : " (opens in a new tab)";
  return <Page locale={locale} path="/contact">
    <PageHead id="contact-title" title={copy.contact.title} lead={copy.contact.description}>
        <ul className="ds-pins" aria-label={ko ? "연락 방법" : "Ways to reach SSC"}>
          <li>
            <span className="ds-pins__name">EMAIL</span>
            <a href={`mailto:${SSC_EMAIL}`}>{SSC_EMAIL}</a>
            <button type="button" onClick={copyEmail} aria-live="polite">{copied ? (ko ? "복사됨" : "Copied") : (ko ? "복사" : "Copy")}</button>
          </li>
          <li>
            <span className="ds-pins__name">INSTAGRAM</span>
            <a href="https://www.instagram.com/snu.ssc/" target="_blank" rel="noreferrer">@snu.ssc<span className="sr-only">{newTab}</span></a>
            <i aria-hidden="true">↗</i>
          </li>
        </ul>
    </PageHead>
    <section id="faq" className="ds-section faq-v3" aria-labelledby="faq-title"><div className="container faq-v3__grid">
      <div className="faq-v3__head">
        <p className="eyebrow">6.1 / FAQ</p>
        <h2 id="faq-title">{copy.faqSection.title}</h2>
        <p>{copy.faqSection.description}</p>
      </div>
      <ol className="faq-v3__list">
        {copy.faq.map((item, index) => {
          const open = faq === index;
          return <li key={item.question} className={open ? "is-open" : ""}>
            <h3><button type="button" onClick={() => setFaq(open ? null : index)} aria-expanded={open} aria-controls={`faq-a-${index}`}>
              <span className="faq-v3__n">6.1.{index + 1}</span><span>{item.question}</span><i aria-hidden="true" />
            </button></h3>
            <div className="faq-v3__a" id={`faq-a-${index}`} role="region" aria-hidden={!open}><div><p>{item.answer}</p></div></div>
          </li>;
        })}
      </ol>
    </div></section>
  </Page>;
}
