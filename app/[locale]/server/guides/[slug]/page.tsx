import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { MemberPage } from "@/components/member-page";
import { guides } from "@/content/guides";
import { pictureFile, type Picture, type Section, type Table, type Text } from "@/lib/guide";
import { portalCopy, type PortalCopy } from "@/lib/portal-copy";
import { fill } from "@/lib/reserve-copy";
import { DbUnavailableError, isDbConfigured } from "@/lib/server/db";
import { currentMember } from "@/lib/server/session";
import { isLocale } from "@/lib/site-data";
import { CopyCommand } from "./copy-command";
import { GuideHash } from "./guide-hash";
import { Steps } from "./steps";
import styles from "./guide.module.css";

type RouteProps = { params: Promise<{ locale: string; slug: string }> };
type Words = PortalCopy["guide"];

export const dynamic = "force-dynamic";                                    // the menu of the member stands beside the text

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

/** A guide is open to everyone who has the address, also while the database is away: then only the menu is missing. */
async function reader() {
  if (!process.env.GOOGLE_CLIENT_ID || !isDbConfigured()) return null;
  try {
    return await currentMember();
  } catch (error) {
    if (error instanceof DbUnavailableError) return null;
    throw error;
  }
}

/** How a guide looks. What it says is in content/guides, always in Korean. */
export default async function GuidePage(props: RouteProps) {
  const { locale, guide } = await read(props);
  const { menu, guide: words } = portalCopy[locale];
  const at = (place?: Section["place"]) => guide.sections.filter((section) => section.place === place);
  const [plate, steps, halves, wide] = [at("plate"), at("steps"), at("half"), at()];
  const pieces = (section: Section) => <Pieces section={section} words={words} />;
  const sheet = (section: Section) => <section key={section.id} className="st-sheet" aria-labelledby={section.id}><h2 id={section.id}>{section.title}</h2>{pieces(section)}</section>;

  return <MemberPage locale={locale} path={`/server/guides/${guide.slug}`} member={await reader()} id="guide-page" title={menu.guides}
    lead={locale === "en" ? "This guide is written in Korean." : undefined}
    spec={[[menu.guides, fill(words.counted, { n: guides.length })], [words.edited, <time key="date" dateTime={guide.date}>{guide.date.replaceAll("-", ".")}</time>]]}>
    <GuideHash />
    <article className={`st-stack ${styles.guide}`} lang="ko" aria-labelledby="guide-title">
      <section className="st-gun" aria-labelledby="guide-title">
        <div className={styles.head}>
          <div><h2 id="guide-title">{guide.title}</h2><p>{guide.lead}</p></div>
          {guide.action && <Link className="st-btn st-btn--bright" prefetch={false} href={`/${locale}${guide.action.path}`}>{guide.action.label}</Link>}
        </div>
        {plate.map((section) => <section key={section.id} aria-labelledby={section.id}>
          <h3 id={section.id} className="sr-only">{section.title}</h3>
          <ul className={styles.few}>{section.table?.rows.map(([name, body], i) => <li key={i}><b><Say text={name} /></b><p><Say text={body} /></p></li>)}</ul>
        </section>)}
      </section>
      {guide.notice && <p className="st-note" role="note"><strong>{guide.notice.badge}</strong> <Say text={guide.notice.text} /></p>}

      <nav className={`st-sheet ${styles.contents}`} aria-labelledby="guide-contents">
        <h2 id="guide-contents" lang={locale}>{words.contents}</h2>
        <ul>{[...steps, ...halves, ...wide].map((section) => <li key={section.id}><a href={`#${section.id}`}>{section.title}</a></li>)}</ul>
      </nav>

      {steps.map((section) => <section key={section.id} className="st-sheet" aria-labelledby={section.id}>
        <h2 id={section.id}>{section.title}</h2>
        <Steps steps={(section.sections ?? []).map((step) => {
          const [name, title = name] = step.title.split(" · ");
          return { id: step.id, name, title, body: pieces(step) };
        })} />
      </section>)}
      {halves.length > 0 && <div className={styles.halves}>
        {[halves.slice(0, -1), halves.slice(-1)].map((column, i) => column.length > 0 && <div key={i}>{column.map(sheet)}</div>)}
      </div>}
      {wide.map(sheet)}
    </article>
  </MemberPage>;
}

function Pieces({ section, words }: { section: Section; words: Words }) {
  return <>
    {section.text?.map((text, i) => <p key={i} className={styles.text}><Say text={text} /></p>)}
    {section.pictures?.map((picture) => <Shot key={picture.file} picture={picture} words={words} />)}
    {section.table && <Rows table={section.table} words={words} />}
    {section.sections?.map((part) => part.folded
      ? <details key={part.id} id={part.id} className={styles.part}><summary>{part.title}</summary><Pieces section={part} words={words} /></details>
      : <section key={part.id} className={styles.part} aria-labelledby={part.id}><h3 id={part.id}>{part.title}</h3><Pieces section={part} words={words} /></section>)}
  </>;
}

function Say({ text }: { text: Text }) {
  if (typeof text === "string") return text;
  return text.map((part, i) => <Fragment key={i}>
    {typeof part === "string" ? part : "code" in part ? <code>{part.code}</code> : <strong>{part.strong}</strong>}
  </Fragment>);
}

/** Both versions are in the page, and the style hides the one of the other theme, which the browser then never loads.
 *  A picture of a terminal is wider than a phone, so a press opens it alone. */
function Shot({ picture, words }: { picture: Picture; words: Words }) {
  return (["light", "dark"] as const).map((theme) => <a key={theme} className={styles.picture} data-for={theme} href={pictureFile(picture, theme)} target="_blank" title={words.enlarge}>
    <Image unoptimized src={pictureFile(picture, theme)} alt={picture.alt} width={picture.width} height={picture.height} />
  </a>);
}

/** The one command that a cell consists of, or null. */
const commandOf = (cell: Text) => typeof cell !== "string" && cell.length === 1 && typeof cell[0] !== "string" && "code" in cell[0] ? cell[0].code : null;

/** The heads are for screen readers: beside a name and what belongs to it, they say nothing new. */
function Rows({ table, words }: { table: Table; words: Words }) {
  return <table className={styles.table}>
    {table.head && <thead className="sr-only"><tr>{table.head.map((cell) => <th key={cell} scope="col">{cell}</th>)}</tr></thead>}
    <tbody>{table.rows.map(([name, ...cells], i) => <tr key={i}>
      <th scope="row"><Say text={name} /></th>
      {cells.map((cell, k) => { const command = commandOf(cell); return <td key={k}>{command ? <CopyCommand command={command} words={words} /> : <Say text={cell} />}</td>; })}
    </tr>)}</tbody>
  </table>;
}
