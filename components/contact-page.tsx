"use client";

import { useState } from "react";
import { Page, PageBody, PageHead } from "@/components/steel";
import { landing, type Locale } from "@/lib/landing-data";
import styles from "./content.module.css";

const SSC_EMAIL = "snusemiconductor@gmail.com";

/** The ways to reach SSC on the plate beside the title, then the questions that people ask first. */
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
    <PageHead id="contact-title" title={copy.nav.contact} lead={<><strong>{copy.contact.title.replaceAll("\n", " ")}</strong><br />{copy.contact.description}</>}>
      <ul className={`st-plate ${styles.ways}`} aria-label={ko ? "연락 방법" : "Ways to reach SSC"}>
        <li>
          <span>{ko ? "이메일" : "Email"}</span>
          <a href={`mailto:${SSC_EMAIL}`}>{SSC_EMAIL}</a>
          <button type="button" className="st-btn st-btn--small" onClick={copyEmail} aria-live="polite">{copied ? (ko ? "복사됨" : "Copied") : (ko ? "복사" : "Copy")}</button>
        </li>
        <li>
          <span>Instagram</span>
          <a href="https://www.instagram.com/snu.ssc/" target="_blank" rel="noreferrer">@snu.ssc ↗<span className="sr-only">{newTab}</span></a>
        </li>
      </ul>
    </PageHead>
    <PageBody>
      <section id="faq" className={`st-sheet ${styles.faq}`} aria-labelledby="faq-title">
        <div>
          <h2 id="faq-title">{copy.faqSection.title}</h2>
          <p>{copy.faqSection.description}</p>
        </div>
        <ol className={styles.questions}>
          {copy.faq.map((item, index) => {
            const open = faq === index;
            return <li key={item.question}>
              <h3><button type="button" onClick={() => setFaq(open ? null : index)} aria-expanded={open} aria-controls={`faq-a-${index}`}>
                <span>{item.question}</span><i aria-hidden="true" />
              </button></h3>
              <div className={styles.answer} id={`faq-a-${index}`} role="region" aria-hidden={!open}><div><p>{item.answer}</p></div></div>
            </li>;
          })}
        </ol>
      </section>
    </PageBody>
  </Page>;
}
