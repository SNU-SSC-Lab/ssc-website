import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PaperThumb } from "@/components/paper-thumb";
import styles from "@/components/papers.module.css";
import { Page, PageBody, PageHead } from "@/components/steel";
import { WorkTabs } from "@/components/work-tabs";
import { PAPER_KINDS, dotted, papersHref, readPapersQuery, thumbOf, titleOf, venuesOf } from "@/lib/papers-model.mjs";
import { signedAs } from "@/lib/member-nav";
import { papersCopy } from "@/lib/papers-copy";
import { pagesOf } from "@/lib/records-model.mjs";
import { fill } from "@/lib/reserve-copy";
import { sectionMetadata } from "@/lib/seo";
import { papersNow, papersProblem, type Paper } from "@/lib/server/papers-db";
import { isLocale, type Locale } from "@/lib/site-data";

type RouteProps = { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return sectionMetadata(locale, "papers");
}

/** Everybody's list. A member also finds the papers for members in it, and how many comments each has. */
export default async function PapersPage({ params, searchParams }: RouteProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const copy = papersCopy[locale];
  const asked = readPapersQuery(await searchParams);
  const { member, answer: { data, code } } = await papersNow(asked);
  const pages = data ? pagesOf(data.total) : 1;
  if (asked.page > pages) redirect(papersHref(locale, { ...asked, page: pages }));
  const choice = (kind: Paper["kind"] | null, label: string) => <li key={label}>
    <Link className={`st-chip ${styles.chip}`} prefetch={false} scroll={false} aria-current={kind === asked.kind ? "page" : undefined} href={papersHref(locale, { kind })}>{label}</Link>
  </li>;

  return <Page locale={locale} path="/papers" member={signedAs(locale, member)}><div className={styles.shelf}>
    <PageHead id="papers-title" above={<WorkTabs locale={locale} current="papers" />} title={copy.title} lead={copy.description}>
      {member && data && <Link className={`st-btn st-btn--large st-btn--primary ${styles.register}`} prefetch={false} href={`/${locale}/server/papers?new=1`}>{copy.register}</Link>}
    </PageHead>
    <PageBody>
      {data ? <>
        <nav aria-label={copy.list.kind}><ul className={styles.chips}>{choice(null, copy.list.all)}{PAPER_KINDS.map((kind) => choice(kind, copy.kinds[kind]))}</ul></nav>
        {data.papers.length
          ? <ol className={`st-sheet ${styles.list}`} aria-label={copy.list.name}>{data.papers.map((paper) => <Row key={paper.id} locale={locale} paper={paper} />)}</ol>
          : <p className="st-sheet">{asked.kind ? fill(copy.list.emptyKind, { kind: copy.kinds[asked.kind] }) : copy.list.empty}</p>}
        {pages > 1 && <nav className={styles.pager} aria-label={copy.list.pages}>
          {asked.page > 1 && <Link className="st-btn st-btn--small" prefetch={false} rel="prev" href={papersHref(locale, { ...asked, page: asked.page - 1 })}>← {copy.list.prev}</Link>}
          <span>{fill(copy.list.pageOf, { n: asked.page, all: pages })}</span>
          {asked.page < pages && <Link className="st-btn st-btn--small" prefetch={false} rel="next" href={papersHref(locale, { ...asked, page: asked.page + 1 })}>{copy.list.next} →</Link>}
        </nav>}
      </> : <p className="st-sheet" role="status">{papersProblem(locale, code)}</p>}
    </PageBody>
  </div></Page>;
}

function Row({ locale, paper }: { locale: Locale; paper: Paper }) {
  const copy = papersCopy[locale];
  return <li><Link className={styles.row} prefetch={false} href={`/${locale}/papers/${paper.id}`}>
    <PaperThumb src={thumbOf(paper)} none={copy.list.noThumb} />
    <span className={styles.when}>
      <span className="st-tag" data-tone={paper.kind}>{copy.kinds[paper.kind]}</span>
      <time dateTime={paper.happened_on ?? undefined}>{dotted(paper.happened_on)}</time>
    </span>
    <span className={styles.what}>
      <strong>{titleOf(paper, locale)}</strong>
      <span>{[paper.authors, venuesOf(paper, locale)[0]].filter(Boolean).join(" | ")}</span>
    </span>
    {paper.comment_count !== null && <span className={styles.count}>
      {paper.state !== "public" && <span className="st-tag">{copy.states[paper.state]}</span>}
      {fill(copy.list.count, { n: paper.comment_count })}
    </span>}
  </Link></li>;
}
