import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { PageHead } from "@/components/page-head";
import { RecordView } from "@/components/records";
import { SectionPage } from "@/components/section-pages";
import { dbProblem, portalCopy } from "@/lib/portal-copy";
import { recordsCopy } from "@/lib/records-copy";
import { listHref, readRecordId } from "@/lib/records-model.mjs";
import { fill } from "@/lib/reserve-copy";
import { dateToKst } from "@/lib/reserve-model.mjs";
import { isOwnerOrAbove } from "@/lib/server/db";
import { fileViews, readFilesConfig } from "@/lib/server/file-link.mjs";
import { readAsMember, webRecord } from "@/lib/server/records-db";
import { currentMember } from "@/lib/server/session";
import { isLocale } from "@/lib/site-data";
import { withdrawAction } from "../actions";
import styles from "../records.module.css";

type RouteProps = { params: Promise<{ locale: string; id: string }> };

export const dynamic = "force-dynamic";

// The title of the record stays out of the tab: the club shares computers, and a browser keeps the names of tabs.
export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return { title: recordsCopy[locale].title, robots: { index: false, follow: false } };
}

/**
 * Members only. A record that the member may not see and one that does not exist come as the same answer from
 * ssc.web_record, and an address that names no record looks the same too.
 */
export default async function RecordPage({ params }: RouteProps) {
  const { locale, id: rawId } = await params;
  if (!isLocale(locale)) notFound();
  const copy = recordsCopy[locale];
  const portal = portalCopy[locale];
  const id = readRecordId(rawId);
  // no record has the ID 0, and asking for it still checks the session
  const { data: answers, code } = await readAsMember(locale, (hash) => Promise.all([webRecord(hash, id ?? 0), currentMember()]));
  const [answer, member] = answers ?? [null, null];
  const record = answer?.result === "ok" ? answer : null;

  const page = (head: { title: string; lead?: string; spec?: string[][]; children?: ReactNode }, body: ReactNode) =>
    <SectionPage locale={locale} path={`/server/records/${id ?? 0}`}>
      <PageHead id="record-title" {...head}
        label={<>
          <Link className="ds-back" href={`/${locale}/server`} aria-label={`${portal.kicker}: ${portal.back}`}>{portal.kicker}</Link>
          {" / "}<Link className="ds-back" prefetch={false} href={listHref(locale, { generation: record?.generation })} aria-label={`${copy.crumb}: ${copy.backToList}`}>{copy.crumb}</Link>
        </>} />
      <section className={`section-v2 ${styles.page}`}><div className="container">{body}</div></section>
    </SectionPage>;

  if (!answer) return page({ title: copy.title }, <p className={styles.alert} role="alert">{dbProblem(locale, code, copy.dbDown)}</p>);
  if (!record) return page({ title: copy.notFound, lead: copy.notFoundLead },
    <Link className="button" prefetch={false} href={listHref(locale, {})}>{copy.openList}</Link>);

  const copied = dateToKst(new Date(record.copied_at));
  const files = fileViews(record.files, record.files.length > 0 ? readFilesConfig() : null);
  return page({
    title: record.title,
    lead: record.gone ? copy.gone : undefined,
    spec: [
      [copy.spec.date, record.happened_on],
      [copy.spec.kind, copy.kinds[record.kind] ?? record.kind],
      ...(record.generation ? [[copy.spec.generation, fill(copy.generation, { n: record.generation })]] : []),
      ...(record.division ? [[copy.spec.division, record.division]] : []),
      [copy.spec.copied, `${copied.day} ${copied.time}`],
    ],
    children: record.url?.startsWith("https://")
      && <a className={`button ${styles.source}`} href={record.url} target="_blank" rel="noopener noreferrer">{copy.openSource}<span className={styles.srOnly}> ({copy.newTab})</span></a>,
  }, <RecordView locale={locale} copy={copy} record={record} files={files}
    isOwner={Boolean(member && isOwnerOrAbove(member.role))} withdraw={withdrawAction} />);
}
