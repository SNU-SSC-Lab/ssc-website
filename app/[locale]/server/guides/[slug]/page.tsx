import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { PageHead } from "@/components/page-head";
import { SectionPage } from "@/components/section-pages";
import { guides } from "@/content/guides";
import { pictureFile, type Picture, type Section, type Table, type Text } from "@/lib/guide";
import { portalCopy } from "@/lib/portal-copy";
import { isLocale } from "@/lib/site-data";
import { GuideHash } from "./guide-hash";
import styles from "./guide.module.css";

type RouteProps = { params: Promise<{ locale: string; slug: string }> };

export const dynamicParams = false;

export const generateStaticParams = () => guides.map(({ slug }) => ({ slug }));

async function read({ params }: RouteProps) {
  const { locale, slug } = await params;
  const guide = guides.find((one) => one.slug === slug);
  if (!isLocale(locale) || !guide) notFound();
  return { locale, guide };
}

export async function generateMetadata(props: RouteProps): Promise<Metadata> {
  const { guide } = await read(props);
  return { title: guide.title, robots: { index: false, follow: false } };
}

/** How a guide looks. What it says is in content/guides, always in Korean. Open to everyone who has the address. */
export default async function GuidePage(props: RouteProps) {
  const { locale, guide } = await read(props);
  const portal = portalCopy[locale];

  return <SectionPage locale={locale} path={`/server/guides/${guide.slug}`}><div lang="ko">
    <GuideHash />
    <PageHead id="guide-title"
      label={<><Link className="ds-back" href={`/${locale}/server`} aria-label={`${portal.kicker}: ${portal.back}`}>{portal.kicker}</Link> / GUIDE</>}
      title={guide.title}
      lead={<>{guide.lead}{locale === "en" && <span lang="en" className={styles.language}>This guide is written in Korean.</span>}</>}>
      {guide.notice && <p className={styles.notice} role="note"><strong>{guide.notice.badge}</strong> <Words text={guide.notice.text} /></p>}
      <nav aria-labelledby="guide-contents">
        <h2 id="guide-contents" className={styles.contentsTitle}>목차</h2>
        <ol className={styles.contents}>{guide.sections.map((section) => <li key={section.id}><a href={`#${section.id}`}>{section.title}</a></li>)}</ol>
      </nav>
      {guide.action && <Link className="button button--primary" href={`/${locale}${guide.action.path}`}>{guide.action.label}</Link>}
    </PageHead>

    {guide.sections.map((section, i) => <section key={section.id} className={`ds-section ${styles.section}`} aria-labelledby={section.id}>
      <div className="container">
        <header className="ds-section__head">
          <p className="eyebrow">{i + 1} / {section.id}</p>
          <h2 id={section.id}>{section.title}</h2>
        </header>
        <Body section={section} />
      </div>
    </section>)}
  </div></SectionPage>;
}

function Body({ section }: { section: Section }) {
  return <div className={styles.body}>
    {section.text?.map((text, i) => <p key={i} className={styles.text}><Words text={text} /></p>)}
    {section.pictures?.map((picture) => <Shot key={picture.file} picture={picture} />)}
    {section.table && <Rows table={section.table} />}
    {section.sections?.map((part) => part.folded
      ? <details key={part.id} id={part.id}><summary>{part.title}</summary><Body section={part} /></details>
      : <section key={part.id} className={styles.part} aria-labelledby={part.id}><h3 id={part.id}>{part.title}</h3><Body section={part} /></section>)}
  </div>;
}

function Words({ text }: { text: Text }) {
  if (typeof text === "string") return text;
  return text.map((part, i) => <Fragment key={i}>
    {typeof part === "string" ? part : "code" in part ? <code className={styles.code}>{part.code}</code> : <strong>{part.strong}</strong>}
  </Fragment>);
}

/** Both versions are in the page, and the style hides the one of the other theme, which the browser then never loads. */
function Shot({ picture }: { picture: Picture }) {
  return (["light", "dark"] as const).map((theme) => <Image key={theme} className={styles.picture} data-for={theme} unoptimized
    src={pictureFile(picture, theme)} alt={picture.alt} width={picture.width} height={picture.height} />);
}

function Rows({ table }: { table: Table }) {
  return <table className={styles.table}>
    {table.head && <thead><tr>{table.head.map((cell) => <th key={cell} scope="col">{cell}</th>)}</tr></thead>}
    <tbody>{table.rows.map(([name, ...cells], i) => <tr key={i}>
      <th scope="row"><Words text={name} /></th>
      {cells.map((cell, k) => <td key={k}><Words text={cell} /></td>)}
    </tr>)}</tbody>
  </table>;
}
