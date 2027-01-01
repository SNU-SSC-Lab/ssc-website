import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { MemberPage } from "@/components/member-page";
import { MyPapers } from "@/components/my-papers";
import styles from "@/components/my-papers.module.css";
import { timeOf } from "@/lib/papers-model.mjs";
import { papersCopy } from "@/lib/papers-copy";
import { readRecordId, sizeText } from "@/lib/records-model.mjs";
import { fill } from "@/lib/reserve-copy";
import { canOperate, myPapersNow, papersProblem, papersTakenDown, type MyComment, type Paper } from "@/lib/server/papers-db";
import { readAsMember } from "@/lib/server/records-db";
import { currentMember } from "@/lib/server/session";
import { isLocale, type Locale } from "@/lib/site-data";

type RouteProps = { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return { title: papersCopy[locale].title, robots: { index: false, follow: false } };
}

/** Members only. Every function of ssc-db checks the session again. */
export default async function MyPapersPage({ params, searchParams }: RouteProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const copy = papersCopy[locale], { mine } = copy, search = await searchParams;
  // who it is comes apart from the papers: the menu stays while the database has no papers yet
  const { data: member } = await readAsMember(locale, async () => (await currentMember()) ?? redirect(`/${locale}/server`));
  const { data, code } = await readAsMember(locale, async (hash) => {
    const [my, takenDown] = await Promise.all([myPapersNow(), canOperate(member) ? papersTakenDown(hash) : null]);
    return my && { ...my, takenDown };
  });
  const count = (state: Paper["state"]) => data?.papers.filter((paper) => paper.state === state).length ?? 0;
  const number = (n: number) => fill(mine.spec.count, { n });

  return <MemberPage locale={locale} path="/server/papers" member={member ?? undefined} id="papers-title" title={copy.title} lead={mine.lead}
    spec={data ? [[mine.spec.public, number(count("public"))], ...(count("members") ? [[mine.spec.members, number(count("members"))]] : []), [mine.spec.draft, number(count("draft"))],
      [mine.spec.stored, `${sizeText(data.stored_bytes)} / ${Math.round(data.stored_limit / 2 ** 20)} MB`]] : undefined}>
    {!data ? <p className="st-sheet" role="status">{papersProblem(locale, code)}</p> : <>
      <MyPapers words={copy} locale={locale} papers={data.papers} newComments={data.new_comments} newCount={data.new_comment_count}
        first={search.new ? "new" : readRecordId(String(search.edit ?? ""))} />
      <section className={`st-sheet ${styles.plain}`} aria-labelledby="my-comments-title">
        <h2 id="my-comments-title">{mine.myComments}</h2>
        {data.my_comments.length === 0
          ? <p className={styles.muted}>{mine.noComments} <Link href={`/${locale}/papers`}>{mine.openList}</Link></p>
          : <ul className={styles.lines}>{data.my_comments.map((comment) => <Said key={comment.id} locale={locale} comment={comment} />)}</ul>}
      </section>
      {data.takenDown && <section className={`st-sheet ${styles.plain}`} aria-labelledby="taken-down-title">
        <h2 id="taken-down-title">{mine.takenDownList}</h2>
        {data.takenDown.length === 0
          ? <p className={styles.muted}>{mine.takenDownNone}</p>
          : <ul className={styles.lines}>{data.takenDown.map((paper) => <li key={paper.id}><Link prefetch={false} href={`/${locale}/papers/${paper.id}`}>
            <b>{paper.title ?? mine.untitled}</b><time>{fill(mine.takenDownBy, { name: paper.owner_name ?? "" })}</time><span>{paper.taken_down_reason}</span>
          </Link></li>)}</ul>}
      </section>}
    </>}
  </MemberPage>;
}

function Said({ locale, comment }: { locale: Locale; comment: MyComment }) {
  return <li><Link prefetch={false} href={`/${locale}/papers/${comment.paper_id}#comment-${comment.id}`}>
    <b>{comment.paper_title ?? papersCopy[locale].mine.untitled}</b><time dateTime={comment.at}>{timeOf(comment.at)}</time><span>{comment.text}</span>
  </Link></li>;
}
