import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { MemberPage } from "@/components/member-page";
import { RecordView, Teams } from "@/components/records";
import { dayParts } from "@/lib/equipment-model.mjs";
import { dbProblem } from "@/lib/portal-copy";
import { recordsCopy, type RecordsCopy } from "@/lib/records-copy";
import { KINDS, listHref, pagesOf, readQuery, talksIn } from "@/lib/records-model.mjs";
import { fill } from "@/lib/reserve-copy";
import { dateToKst } from "@/lib/reserve-model.mjs";
import { isOwnerOrAbove } from "@/lib/server/db";
import { fileViews, readFilesConfig } from "@/lib/server/file-link.mjs";
import { readAsMember, webRecord, webRecords, type ClubRecord, type RecordLine, type RecordsAnswer } from "@/lib/server/records-db";
import { currentMember, memberIfKnown } from "@/lib/server/session";
import type { Locale } from "@/lib/site-data";
import { daysAfterAction, endTeamAction, withdrawAction } from "./actions";
import styles from "./records.module.css";

export type Search = Record<string, string | string[] | undefined>;
type Asked = ReturnType<typeof readQuery>;

const moment = (at: string) => { const { day, time } = dateToKst(new Date(at)); return `${day} ${time}`; };

/** The address of a record keeps what the list beside it shows. */
const recordHref = (locale: string, id: number, asked: Partial<Asked>) => listHref(locale, asked).replace(/(\?|$)/, `/${id}$1`);

/**
 * The list, and beside it the record that the address names: /server/records and /server/records/<id> are one screen.
 * `id` is null on the list and 0 for an address that names no record. ssc-db leaves out what the member may not see,
 * and answers for a hidden record as for one that does not exist.
 */
export async function RecordsScreen({ locale, search, id }: { locale: Locale; search: Search; id: number | null }) {
  const copy = recordsCopy[locale];
  const query = readQuery(search);
  const { data: ready, code } = await readAsMember(locale, async (hash) => {
    const member = currentMember();
    const asksRecord = id === null ? null : webRecord(hash, id);
    // a bare address, as the search gives it, does not say which list the record is in, so only there the list has to wait
    const found = asksRecord && query.generation === null ? await asksRecord : null;
    const asked = { ...query, generation: query.generation ?? (found?.result === "ok" ? found.generation : null) };
    const [list, record, me] = await Promise.all([webRecords(hash, asked), asksRecord, member]);
    return { list, record, me, asked };
  });
  const path = `/server/records${id === null ? "" : `/${id}`}`;
  if (!ready) return <MemberPage locale={locale} path={path} member={await memberIfKnown()} id="records-title" title={copy.title} lead={copy.lead}>
    <p className="st-note" role="alert">{dbProblem(locale, code, copy.dbDown)}</p>
  </MemberPage>;

  const { list, record, me, asked } = ready;
  const pages = pagesOf(list.total);
  if (asked.page > pages) redirect(id === null ? listHref(locale, { ...query, page: pages }) : recordHref(locale, id, { ...query, page: pages }));
  const talks = talksIn(list);
  const isTalkElsewhere = talks === "elsewhere" && asked.kind === "chat";
  const done = search.result === "withdrawn" || search.result === "already" ? copy.results[search.result] : null;

  return <MemberPage locale={locale} path={path} member={me} id="records-title" title={copy.title} lead={copy.lead} spec={[
    [copy.spec.generation, list.generation ? fill(copy.generation, { n: list.generation }) : "—"],
    [copy.spec.copied, list.copied_at ? moment(list.copied_at) : copy.neverCopied],
  ]}>
    <div className={styles.screen} data-picked={id !== null || undefined}>
      {done && <p className="st-note" data-tone="ok" role="status">{done}</p>}
      <Filters locale={locale} copy={copy} asked={asked} allKinds={talks === "apart" ? copy.allButTalks : copy.allKinds} list={list} />
      <div className={styles.columns}>
        <section className={`st-sheet ${styles.list}`} aria-label={copy.list}>
          <div className={styles.count}>
            <p role="status">{fill(asked.words ? copy.found : copy.total, { n: list.total.toLocaleString("en-US"), words: asked.words })}</p>
            {list.teams && <a className={styles.textLink} href="#records-teams">{copy.sections.teams} ↓</a>}
          </div>
          {list.records.length === 0 ? <p className="empty-state">{isTalkElsewhere ? copy.talksElsewhere : copy.emptyList}</p>
            : months(list.records).map(([month, records]) => <div key={month}>
              <h2>{fill(copy.month, { y: month.slice(0, 4), m: copy.months[Number(month.slice(5)) - 1] })}</h2>
              <ol>{records.map((line) => <Line key={line.id} copy={copy} line={line} isPicked={line.id === id}
                href={recordHref(locale, line.id, { ...asked, generation: list.generation })} />)}</ol>
            </div>)}
          {pages > 1 && <nav className={styles.pager} aria-label={copy.pages}>
            {asked.page > 1 && <Link className="st-btn st-btn--small" prefetch={false} rel="prev" href={listHref(locale, { ...asked, page: asked.page - 1 })}>← {copy.prev}</Link>}
            <span>{fill(copy.pageOf, { n: asked.page, all: pages })}</span>
            {asked.page < pages && <Link className="st-btn st-btn--small" prefetch={false} rel="next" href={listHref(locale, { ...asked, page: asked.page + 1 })}>{copy.next} →</Link>}
          </nav>}
        </section>
        <div className={styles.beside}>
          {id !== null && <Link className={`st-btn st-btn--small ${styles.back}`} prefetch={false} href={listHref(locale, asked)}>← {copy.backToList}</Link>}
          {id === null ? <p className={`st-sheet ${styles.pick}`}>{copy.pickOne}</p>
            : record?.result === "ok" ? <Picked locale={locale} copy={copy} record={record} isOwner={Boolean(me && isOwnerOrAbove(me.role))} />
            : <section className={`st-sheet ${styles.missing}`} aria-labelledby="record-title">
              <h2 id="record-title">{copy.notFound}</h2>
              <p>{copy.notFoundLead}</p>
              <Link className="st-btn" prefetch={false} href={listHref(locale, {})}>{copy.openList}</Link>
            </section>}
        </div>
      </div>
      {talks === "elsewhere" && !isTalkElsewhere && <p className="st-note">{copy.talksElsewhere}</p>}
      {list.teams && <section id="records-teams" className={`st-sheet ${styles.teams}`} aria-labelledby="records-teams-title">
        <h2 id="records-teams-title">{copy.sections.teams}</h2>
        <Teams locale={locale} copy={copy} teams={list.teams} today={dateToKst(new Date()).day} endTeam={endTeamAction} countDays={daysAfterAction} />
      </section>}
    </div>
  </MemberPage>;
}

function Picked({ locale, copy, record, isOwner }: { locale: Locale; copy: RecordsCopy; record: ClubRecord; isOwner: boolean }) {
  const files = fileViews(record.files, record.files.length > 0 ? readFilesConfig() : null);
  return <RecordView key={record.id} locale={locale} copy={copy} record={record} files={files} copied={moment(record.copied_at)}
    isOwner={isOwner} withdraw={withdrawAction} />;
}

/** The records come newest first, so a month is one run of them. */
function months(records: RecordLine[]): [string, RecordLine[]][] {
  const runs: [string, RecordLine[]][] = [];
  for (const record of records) {
    const month = record.happened_on.slice(0, 7);
    if (runs.at(-1)?.[0] === month) runs.at(-1)![1].push(record);
    else runs.push([month, [record]]);
  }
  return runs;
}

function Line({ copy, line, href, isPicked }: { copy: RecordsCopy; line: RecordLine; href: string; isPicked: boolean }) {
  const { d, weekday } = dayParts(line.happened_on);
  return <li><Link className={`st-line ${styles.entry}`} prefetch={false} scroll={false} href={href} aria-current={isPicked ? "page" : undefined}>
    <time dateTime={line.happened_on}>{d}<small>{copy.weekdays[weekday]}</small></time>
    <span><b>{line.title}</b><small>{[copy.kinds[line.kind] ?? line.kind, line.files > 0 && fill(copy.fileCount, { n: line.files })].filter(Boolean).join(" · ")}</small></span>
  </Link></li>;
}

/** Everything the list shows is in its address, so these are links and a form that also work without a script. */
function Filters({ locale, copy, asked, allKinds, list }: {
  locale: string; copy: RecordsCopy; asked: Asked; allKinds: string; list: RecordsAnswer;
}) {
  const { generation, generations, kinds } = list;
  const choice = (label: string, on: boolean, change: Partial<Asked>): ReactNode =>
    <li key={label}><Link className="st-chip" prefetch={false} scroll={false} aria-current={on ? "page" : undefined}
      href={listHref(locale, { ...asked, page: 1, ...change })}>{label}</Link></li>;
  const searchLabel = fill(copy.searchLabel, { n: generation ?? "" });
  return <section className={`st-sheet ${styles.filters}`} aria-label={copy.find}>
    <nav aria-label={copy.generations}><ul>
      {generations.map((n) => choice(fill(copy.generation, { n }), n === generation, { generation: n, kind: null }))}
    </ul></nav>
    <Form key={asked.words} action={`/${locale}/server/records`} prefetch={false} scroll={false} role="search">
      {asked.generation && <input type="hidden" name="generation" value={asked.generation} />}
      {asked.kind && <input type="hidden" name="kind" value={asked.kind} />}
      <input type="search" name="q" className="st-field" defaultValue={asked.words} maxLength={200} aria-label={searchLabel} placeholder={searchLabel} />
      <button type="submit" className="st-btn st-btn--small">{copy.search}</button>
      {asked.words && <Link className="st-btn st-btn--small" prefetch={false} scroll={false} href={listHref(locale, { ...asked, words: "", page: 1 })}>{copy.clearSearch}</Link>}
    </Form>
    <nav aria-label={copy.kindFilter} data-small><ul>
      {choice(allKinds, asked.kind === null, { kind: null })}
      {KINDS.filter((kind) => kinds.includes(kind) || kind === asked.kind).map((kind) => choice(copy.kinds[kind], kind === asked.kind, { kind }))}
    </ul></nav>
  </section>;
}
