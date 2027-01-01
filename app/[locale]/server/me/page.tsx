import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { MemberPage, equipmentNow, machinesNow } from "@/components/member-page";
import { equipmentCopy } from "@/lib/equipment-copy";
import { dayParts, isLate } from "@/lib/equipment-model.mjs";
import { meCopy } from "@/lib/me-copy";
import { ROLES, roleRank } from "@/lib/member-roles.mjs";
import { papersCopy } from "@/lib/papers-copy";
import { dbProblem, portalCopy } from "@/lib/portal-copy";
import { fill, reserveCopy } from "@/lib/reserve-copy";
import { dateToKst } from "@/lib/reserve-model.mjs";
import { DbAuthError, DbUnavailableError } from "@/lib/server/db";
import { myPapersNow } from "@/lib/server/papers-db";
import { readAsMember } from "@/lib/server/records-db";
import { currentMember } from "@/lib/server/session";
import { isLocale, type Locale } from "@/lib/site-data";
import { ReportButton } from "./report-button";
import styles from "./me.module.css";

type RouteProps = { params: Promise<{ locale: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return { title: meCopy[locale].title, robots: { index: false, follow: false } };
}

/** Who I am for the club's systems, what I may do, what I have going on, and whom to ask. */
export default async function MyPage({ params }: RouteProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const copy = meCopy[locale], portal = portalCopy[locale];
  const { data: me, code } = await readAsMember(locale, async () => (await currentMember()) ?? redirect(`/${locale}/server`));
  const page = { locale, path: "/server/me", id: "me-title", title: copy.title, lead: copy.lead };
  if (!me) return <MemberPage {...page} member={undefined}><p className="st-note" role="alert">{dbProblem(locale, code, portal.login.unavailable)}</p></MemberPage>;

  const name = me.display_name || portal.menu.nameless, tier = `${copy.tiers[me.role]} (${me.role})`;
  const slack = process.env.SSC_HELP_URL?.startsWith("https://") ? process.env.SSC_HELP_URL : null;
  const info: [string, string][] = [
    [copy.name, name], [copy.email, me.email], [portal.account, me.linux_account ?? portal.pending], [portal.columns.division, me.division ?? "—"],
    [portal.columns.generation, me.generation ? fill(portal.home.generation, { n: me.generation }) : "—"],
  ];
  const later = (part: ReactNode) => <Suspense fallback={<p className={styles.muted}>{copy.loading}</p>}>{part}</Suspense>;
  const part = (path: string, title: string, body: ReactNode) => <section className={styles.part} aria-labelledby={`me${path.replaceAll("/", "-")}`}>
    <div><h3 id={`me${path.replaceAll("/", "-")}`}>{title}</h3><Link prefetch={false} href={`/${locale}${path}`} aria-label={`${title} ${copy.all}`}>{copy.all} →</Link></div>
    {later(body)}
  </section>;

  return <MemberPage {...page} member={me}>
    <div className={styles.sheets}>
      <section className="st-sheet" aria-labelledby="me-info">
        <h2 id="me-info">{copy.info}</h2>
        <dl className={styles.info}>{info.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
        <p className={styles.muted}>{copy.infoNote}</p>
      </section>
      <section className="st-sheet" aria-labelledby="me-rights">
        <h2 id="me-rights">{copy.rights}</h2>
        <p className={styles.tier}>{copy.tiers[me.role]}<span className="st-tag">{me.role}</span></p>
        <ul className={styles.rights}>{ROLES.filter((role) => roleRank(role) <= roleRank(me.role)).flatMap((role) => copy.added[role]).map((right) => <li key={right}>{right}</li>)}</ul>
      </section>
      <section className={`st-sheet ${styles.wide}`} aria-labelledby="me-activity">
        <h2 id="me-activity">{copy.activity}</h2>
        <div className={styles.parts}>
          {part("/server/reserve", portal.menu.reserve, me.linux_account ? <Reservations locale={locale} /> : <p className={styles.muted}>{portal.noAccount}</p>)}
          {part("/server/equipment", portal.menu.boards, <Boards locale={locale} />)}
          {part("/server/papers", portal.menu.myPapers, <Papers locale={locale} />)}
        </div>
      </section>
      <section className={`st-sheet ${styles.wide}`} aria-labelledby="me-help">
        <h2 id="me-help">{copy.help}</h2>
        <p className={styles.muted}>{slack ? copy.helpLead : copy.helpNoLink}</p>
        <div className={styles.help}>{copy.reports.map((report) => <div key={report.title}>
          <h3>{report.title}</h3><p className={styles.muted}>{report.text}</p>
          <ReportButton form={fill(report.form, { name, tier })} href={slack} words={{ button: slack ? copy.button : copy.copyOnly, open: copy.open, copied: copy.copied, failed: copy.failed }} />
        </div>)}</div>
      </section>
    </div>
  </MemberPage>;
}

/** One of the three parts. When its question fails it says why, and the rest of the page stays. */
async function answerOf<T>(locale: Locale, away: string, ask: () => Promise<T | null>, show: (answer: T) => ReactNode) {
  try {
    const answer = await ask();
    if (answer) return show(answer);
    return <p className="st-note" role="alert">{away}</p>;
  } catch (error) {
    if (error instanceof DbUnavailableError || error instanceof DbAuthError) return <p className="st-note" role="alert">{dbProblem(locale, error.code, away)}</p>;
    throw error;
  }
}
const Lines = ({ none, lines }: { none: string; lines: { key: string; fact: string; more: string }[] }) => lines.length === 0
  ? <p className={styles.muted}>{none}</p>
  : <ul>{lines.map(({ key, fact, more }) => <li key={key}><b>{fact}</b>{more && <span>{more}</span>}</li>)}</ul>;

async function Reservations({ locale }: { locale: Locale }) {
  const copy = reserveCopy[locale];
  const at = (moment: string) => { const { day, time } = dateToKst(new Date(moment)); return `${day.slice(5).replace("-", ".")} ${time}`; };
  return answerOf(locale, copy.dbDown, machinesNow, ({ my_reservations: mine, machines }) => <Lines none={meCopy[locale].noReservations}
    lines={(mine ?? []).map((one) => ({ key: one.id, fact: `${at(one.starts_at)} – ${at(one.ends_at)}`,
      more: [machines.find(({ id }) => id === one.machine)?.name, copy.bundles[one.bundle]?.name].filter(Boolean).join(" · ") }))} />);
}

async function Boards({ locale }: { locale: Locale }) {
  const copy = equipmentCopy[locale], { home } = portalCopy[locale];
  return answerOf(locale, copy.dbDown, equipmentNow, ({ my_reservations: mine, items, today }) => <Lines none={meCopy[locale].noBoards}
    lines={(mine ?? []).map((loan) => {
      const isOut = loan.status === "picked_up";
      return { key: String(loan.id), fact: items.find(({ id }) => id === loan.item_id)?.model ?? copy.title,
        more: [isLate(loan, today) ? copy.overdue : copy.statuses[loan.status], fill(isOut ? home.returnBy : home.pickUpOn, dayParts(isOut ? loan.ends_on : loan.starts_on))].filter(Boolean).join(" · ") };
    })} />);
}

async function Papers({ locale }: { locale: Locale }) {
  const copy = meCopy[locale], { states, dbDown, notYet } = papersCopy[locale];
  return answerOf(locale, dbDown, async () => {
    try {
      return await myPapersNow();
    } catch (error) {
      if (error instanceof DbUnavailableError && (error.code === "404" || error.code === "PGRST202")) return "not yet" as const;
      throw error;
    }
  }, (answer) => {
    if (answer === "not yet") return <p className={styles.muted}>{notYet}</p>;
    const { papers, new_comment_count: fresh, my_comments: said } = answer;
    const counted = (["public", "members", "draft", "taken_down"] as const).map((state) => ({ state, n: papers.filter((paper) => paper.state === state).length })).filter(({ n }) => n > 0);
    const lines = counted.map(({ state, n }) => ({ key: state as string, fact: `${states[state]} ${fill(copy.paperCount, { n })}`, more: "" }));
    const comments = [fresh > 0 && fill(copy.newComments, { n: fresh }), said.length > 0 && fill(copy.myComments, { n: said.length })].filter(Boolean).join(" · ");
    return <><Lines none={copy.noPapers} lines={lines} />{comments && <p className={styles.muted}>{comments}</p>}</>;
  });
}
