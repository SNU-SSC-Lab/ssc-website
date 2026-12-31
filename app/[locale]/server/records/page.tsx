import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHead } from "@/components/page-head";
import { Section, Teams } from "@/components/records";
import { SectionPage } from "@/components/section-pages";
import { dbProblem, portalCopy } from "@/lib/portal-copy";
import { recordsCopy, type RecordsCopy } from "@/lib/records-copy";
import { KINDS, listHref, pagesOf, readQuery, talksIn } from "@/lib/records-model.mjs";
import { fill } from "@/lib/reserve-copy";
import { dateToKst } from "@/lib/reserve-model.mjs";
import { readAsMember, webRecords, type RecordLine } from "@/lib/server/records-db";
import { isLocale } from "@/lib/site-data";
import { daysAfterAction, endTeamAction } from "./actions";
import styles from "./records.module.css";

type Search = Record<string, string | string[] | undefined>;
type RouteProps = { params: Promise<{ locale: string }>; searchParams: Promise<Search> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return { title: recordsCopy[locale].title, robots: { index: false, follow: false } };
}

/** Members only. ssc.web_records checks the session and leaves out what the member may not see. */
export default async function RecordsPage({ params, searchParams }: RouteProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const copy = recordsCopy[locale];
  const portal = portalCopy[locale];
  const search = await searchParams;
  const asked = readQuery(search);
  const { data: ready, code } = await readAsMember(locale, (hash) => webRecords(hash, asked));
  const pages = ready ? pagesOf(ready.total) : 1;
  if (ready && asked.page > pages) redirect(listHref(locale, { ...asked, page: pages }));
  const talks = ready && talksIn(ready);
  const copied = ready?.copied_at ? dateToKst(new Date(ready.copied_at)) : null;
  const done = search.result === "withdrawn" || search.result === "already" ? copy.results[search.result] : null;

  return <SectionPage locale={locale} path="/server/records">
    <PageHead id="records-title"
      label={<><Link className="ds-back" href={`/${locale}/server`} aria-label={`${portal.kicker}: ${portal.back}`}>{portal.kicker}</Link> / {copy.crumb}</>}
      title={copy.title} lead={talks === "elsewhere" ? `${copy.lead} ${copy.talksElsewhere}` : copy.lead}
      spec={ready ? [
        [copy.spec.generation, ready.generation ? fill(copy.generation, { n: ready.generation }) : "—"],
        [copy.spec.copied, copied ? `${copied.day} ${copied.time}` : copy.neverCopied],
      ] : undefined} />
    <section className={`section-v2 ${styles.page}`}>
      <div className={`container ${styles.screen}`}>
        {done && <p className={styles.ok} role="status">{done}</p>}
        {!ready ? <p className={styles.alert} role="alert">{dbProblem(locale, code, copy.dbDown)}</p> : <>
          <div className={styles.list}>
            <Filters locale={locale} copy={copy} asked={asked} allKinds={talks === "apart" ? copy.allButTalks : copy.allKinds} generation={ready.generation} generations={ready.generations} kinds={ready.kinds} />
            <div className={styles.count}>
              <p role="status">{fill(asked.words ? copy.found : copy.total, { n: ready.total.toLocaleString("en-US"), words: asked.words })}</p>
              {ready.teams && <a className={styles.textLink} href="#records-teams">{copy.sections.teams} ↓</a>}
            </div>
            {ready.records.length === 0 ? <p className="empty-state">{talks === "elsewhere" && asked.kind === "chat" ? copy.talksElsewhere : copy.emptyList}</p> : <ol id="records-list" className={styles.records}>
              {ready.records.map((record) => <Line key={record.id} locale={locale} copy={copy} record={record} />)}
            </ol>}
            {pages > 1 && <nav className={styles.pager} aria-label={copy.pages}>
              {asked.page > 1 && <Link className={styles.smallButton} prefetch={false} rel="prev" href={`${listHref(locale, { ...asked, page: asked.page - 1 })}#records-list`}>← {copy.prev}</Link>}
              <span className={styles.mono}>{fill(copy.pageOf, { n: asked.page, all: pages })}</span>
              {asked.page < pages && <Link className={styles.smallButton} prefetch={false} rel="next" href={`${listHref(locale, { ...asked, page: asked.page + 1 })}#records-list`}>{copy.next} →</Link>}
            </nav>}
          </div>
          {ready.teams && <Section label="ORGANIZER" id="records-teams" title={copy.sections.teams}>
            <Teams locale={locale} copy={copy} teams={ready.teams} today={dateToKst(new Date()).day} endTeam={endTeamAction} countDays={daysAfterAction} />
          </Section>}
        </>}
      </div>
    </section>
  </SectionPage>;
}

/** Everything the list shows is in its address, so these are links and a form that also work without a script. */
function Filters({ locale, copy, asked, allKinds, generation, generations, kinds }: {
  locale: string; copy: RecordsCopy; asked: ReturnType<typeof readQuery>; allKinds: string; generation: number | null; generations: number[]; kinds: string[];
}) {
  const choice = (label: string, on: boolean, change: Partial<typeof asked>) =>
    <li key={label}><Link prefetch={false} scroll={false} aria-current={on ? "page" : undefined} href={listHref(locale, { ...asked, page: 1, ...change })}>{label}</Link></li>;
  return <div className={styles.filters}>
    <nav aria-label={copy.generations}><ul className={styles.choices}>
      {generations.map((n) => choice(fill(copy.generation, { n }), n === generation, { generation: n, kind: null }))}
    </ul></nav>
    <nav aria-label={copy.kindFilter}><ul className={styles.choices}>
      {choice(allKinds, asked.kind === null, { kind: null })}
      {KINDS.filter((kind) => kinds.includes(kind) || kind === asked.kind).map((kind) => choice(copy.kinds[kind], kind === asked.kind, { kind }))}
    </ul></nav>
    <Form key={asked.words} action={`/${locale}/server/records`} prefetch={false} scroll={false} role="search" className={styles.search}>
      {asked.generation && <input type="hidden" name="generation" value={asked.generation} />}
      {asked.kind && <input type="hidden" name="kind" value={asked.kind} />}
      <input type="search" name="q" defaultValue={asked.words} maxLength={200} aria-label={fill(copy.searchLabel, { n: generation ?? "" })}
        placeholder={fill(copy.searchLabel, { n: generation ?? "" })} />
      <button type="submit" className={styles.smallPrimary}>{copy.search}</button>
      {asked.words && <Link className={styles.smallButton} prefetch={false} scroll={false} href={listHref(locale, { ...asked, words: "", page: 1 })}>{copy.clearSearch}</Link>}
    </Form>
  </div>;
}

function Line({ locale, copy, record }: { locale: string; copy: RecordsCopy; record: RecordLine }) {
  return <li><Link className={styles.record} prefetch={false} href={`/${locale}/server/records/${record.id}`}>
    <time dateTime={record.happened_on}>{record.happened_on}</time>
    <span className={styles.kind}>{copy.kinds[record.kind] ?? record.kind}</span>
    <strong>{record.title}</strong>
    {record.files > 0 && <span className={styles.fileCount}>{fill(copy.fileCount, { n: record.files })}</span>}
  </Link></li>;
}
