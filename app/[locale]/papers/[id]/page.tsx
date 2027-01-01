import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PaperComments } from "@/components/paper-comments";
import { PaperOperator } from "@/components/paper-operator";
import styles from "@/components/papers.module.css";
import { Page, PageBody, PageHead } from "@/components/steel";
import { dotted, fileHref, titleOf, venuesOf } from "@/lib/papers-model.mjs";
import { signedAs } from "@/lib/member-nav";
import { paperProjects, papersCopy } from "@/lib/papers-copy";
import { readRecordId } from "@/lib/records-model.mjs";
import { fill } from "@/lib/reserve-copy";
import { localizedMetadata } from "@/lib/seo";
import { canOperate, paperNow, papersProblem, type Paper, type PaperFile } from "@/lib/server/papers-db";
import { isLocale, type Locale } from "@/lib/site-data";

type RouteProps = { params: Promise<{ locale: string; id: string }> };

export const dynamic = "force-dynamic";

async function readRoute(params: RouteProps["params"]) {
  const { locale, id: rawId } = await params;
  const id = readRecordId(rawId);
  if (!isLocale(locale) || !id) notFound();
  return { locale, id };
}

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { locale, id } = await readRoute(params);
  const { found, code } = await paperNow(id);
  if (found === undefined && code !== undefined) return { title: papersCopy[locale].title };   // the database is away: no word to search engines about a paper that may be public
  const paper = found?.paper;
  // what only members see stays out of the tab too: the club shares computers, and a browser keeps the names of tabs
  if (paper?.state !== "public") return { title: papersCopy[locale].title, robots: { index: false, follow: false } };
  const facts = [paper.authors, venuesOf(paper, locale)[0], dotted(paper.happened_on)].filter(Boolean).join(" · ");
  return localizedMetadata(locale, `/papers/${id}`, titleOf(paper, locale) ?? papersCopy[locale].title, facts);
}

/** One paper. Its picture is the main thing; what is known about it and the comments stand beside it. */
export default async function PaperPage({ params }: RouteProps) {
  const { locale, id } = await readRoute(params);
  const copy = papersCopy[locale];
  const { member, found, code } = await paperNow(id);
  const page = { locale, path: `/papers/${id}`, member: signedAs(locale, member) };
  const back = <Link className={styles.back} href={`/${locale}/papers`}>← {copy.detail.back}</Link>;
  if (found === null) notFound();
  if (!found) return <Page {...page}>
    <PageHead id="papers-title" title={copy.title} crumb={back} />
    <PageBody><p className="st-sheet" role="status">{papersProblem(locale, code)}</p></PageBody>
  </Page>;

  const { paper, comments } = found, title = titleOf(paper, locale) ?? copy.mine.untitled;
  const [venue, ...others] = venuesOf(paper, locale);
  const picture = fileHref(paper.files.page);
  return <Page {...page}>
    <div className={styles.detail}>
      <PageHead id="paper-title" size="member" title={title}
        crumb={<>{back}<span className={styles.kind}>{copy.kinds[paper.kind]}</span></>}
        lead={<span className={styles.lead}>{[paper.authors, [venue, dotted(paper.happened_on)].filter(Boolean).join(", "), ...others].filter(Boolean).map((line, i) => <span key={i}>{line}</span>)}</span>} />
      <PageBody>
        {paper.state !== "public" && <p className={`st-note ${styles.only}`}>{fill(copy.detail.only[paper.state], { reason: paper.taken_down_reason ?? "" })}</p>}
        <div className="st-poster">
          <article className="st-sheet" aria-labelledby="paper-title">
            {picture
              // the database does not know the size of the picture: until it is there, the page keeps the place of a poster
              ? <Image className={styles.page} src={picture} alt={fill(copy.detail.picture, { title })} width={1000} height={1414} unoptimized preload />
              : <p className={styles.empty}>{paper.files.page ? copy.detail.filePending : copy.detail.noPicture}</p>}
          </article>
          <aside>
            <Facts locale={locale} paper={paper} />
            {member && comments
              ? <PaperComments words={copy} locale={locale} paper={paper.id} name={member.display_name || copy.comments.nameless} threads={comments}
                isOpen={paper.state === "members" || paper.state === "public"} />
              : <section className="st-sheet" aria-labelledby="comments-title">
                <h2 id="comments-title" className={styles.small}>{copy.comments.title}</h2>
                <div className={styles.visitor}><p>{copy.comments.visitor}</p><Link className="st-btn st-btn--primary" prefetch={false} href={`/${locale}/server`}>{copy.comments.signIn}</Link></div>
              </section>}
            {canOperate(member) && <PaperOperator words={copy} locale={locale} paper={paper.id} isDown={paper.state === "taken_down"} />}
          </aside>
        </div>
      </PageBody>
    </div>
  </Page>;
}

function Pdf({ locale, file }: { locale: Locale; file: PaperFile }) {
  const copy = papersCopy[locale], href = fileHref(file);
  if (!href) return <p className={styles.pending}>{copy.detail.filePending}</p>;
  return <a className="st-btn st-btn--primary" href={href} target="_blank" rel="noopener">{copy.detail.openPdf}<span className="sr-only"> ({copy.newTab})</span></a>;
}

function Facts({ locale, paper }: { locale: Locale; paper: Paper }) {
  const copy = papersCopy[locale];
  const project = paperProjects.find(({ slug }) => slug === paper.project);
  const rows = [...paper.facts, ...(paper.owner_name ? [{ label: copy.detail.owner, value: paper.owner_name }] : [])];
  return <section className={`st-sheet ${styles.facts}`} aria-label={copy.detail.info}>
    <div className={styles.ways}>
      {paper.files.pdf && <Pdf locale={locale} file={paper.files.pdf} />}
      {project && <Link className="st-btn" href={`/${locale}${project.href}`}>{fill(copy.detail.project, { name: project.name[locale] })}</Link>}
      {paper.mine && paper.state !== "taken_down" && <Link className="st-btn" prefetch={false} href={`/${locale}/server/papers?edit=${paper.id}`}>{copy.detail.edit}</Link>}
    </div>
    {rows.length > 0 && <dl>{rows.map(({ label, value }, i) => <div key={i}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
    {paper.background && <><h2>{copy.detail.background}</h2><p>{paper.background}</p></>}
  </section>;
}
