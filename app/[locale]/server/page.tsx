import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { GoogleMark } from "@/components/google-mark";
import { MemberPage, equipmentNow, machinesNow } from "@/components/member-page";
import { MemberToday } from "@/components/member-today";
import { PaperNewsSheet } from "@/components/paper-news-sheet";
import { guides } from "@/content/guides";
import { listed } from "@/lib/control-model.mjs";
import { equipmentCopy } from "@/lib/equipment-copy";
import { dayParts, equipmentActions, isLate } from "@/lib/equipment-model.mjs";
import { dbProblem, memberStats, portalCopy } from "@/lib/portal-copy";
import { recordsCopy } from "@/lib/records-copy";
import { fill, reserveCopy } from "@/lib/reserve-copy";
import { DbAuthError, DbUnavailableError, isDbConfigured, isOwnerOrAbove, listMembers, type SessionMember } from "@/lib/server/db";
import { webRecords } from "@/lib/server/records-db";
import { currentMember, sessionHash } from "@/lib/server/session";
import { isLocale, type Locale } from "@/lib/site-data";
import { cancelAction, changeEndAction } from "./reserve/actions";
import styles from "./home.module.css";

type RouteProps = { params: Promise<{ locale: string }>; searchParams: Promise<{ login?: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return { title: portalCopy[locale].title, robots: { index: false, follow: false } };
}

/** The refusals that another Google account helps against. */
const OTHER_ACCOUNT = ["not_registered", "account_mismatch", "email_unverified", "no_email"];

export default async function MemberHome({ params, searchParams }: RouteProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const copy = portalCopy[locale];
  const { login } = await searchParams;
  // where sign-in is not set up (no Google client or member database, e.g. a preview), the page says so instead of
  // offering a button that would fail, and never touches the database
  const signInReady = Boolean(process.env.GOOGLE_CLIENT_ID && isDbConfigured());
  let member: SessionMember | null = null;
  let banner = login ? listed(copy.login, login) ?? copy.login.failed : null;
  if (signInReady) {
    try {
      member = await currentMember();
    } catch (error) {
      if (!(error instanceof DbUnavailableError)) throw error;
      banner = dbProblem(locale, error.code, copy.login.unavailable);
    }
  }
  const page = { locale, path: "/server", id: "home-title", title: copy.title };
  const alert = banner && <p className="st-note" role="alert">{banner}</p>;

  if (!member) return <MemberPage {...page} member={null} crumb="" lead={<span className={styles.lead}>
    {banner && <span className={styles.refused} role="alert"><strong>{copy.refused}</strong>{banner}</span>}
    <span>{copy.signInBody}</span>
    {signInReady && <a className={`st-btn st-btn--large st-google ${styles.google}`} href={`/api/auth/google/login?locale=${locale}`}>
      <GoogleMark size={20} />{login && OTHER_ACCOUNT.includes(login) ? copy.signInOther : copy.signIn}
    </a>}
  </span>}>
    <div className={styles.sheets}><Guides locale={locale}><p>{signInReady ? copy.signInNote : copy.signInSoon}</p></Guides></div>
  </MemberPage>;

  const today = new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", { timeZone: "Asia/Seoul", month: "long", day: "numeric", weekday: "long" }).format(new Date());
  const isOperator = isOwnerOrAbove(member.role);
  return <MemberPage {...page} member={member}
    crumb={`${member.display_name || copy.menu.nameless} · ${today}`}
    lead={`${member.email} · ${copy.role[member.role] ?? member.role}`}
    spec={[
      [copy.account, member.linux_account ? <span key="account" className="font-mono">{member.linux_account}</span> : copy.pending],
      ...(member.division ? [[copy.columns.division, member.division]] : []),
      ...(member.generation ? [[copy.columns.generation, fill(copy.home.generation, { n: member.generation })]] : []),
    ]}>
    {alert}
    {member.linux_account
      ? <Suspense fallback={<Plate locale={locale}>{copy.home.loading}</Plate>}><Today locale={locale} /></Suspense>
      : <Plate locale={locale} title={copy.account} fact={copy.pending}>{copy.noAccount}</Plate>}
    <div className={styles.sheets}>
      <Boards locale={locale} />
      <PaperNewsSheet locale={locale} />
      <Records locale={locale} />
      <Guides locale={locale}>{copy.helpItems.map((item) => <p key={item}>{item}</p>)}</Guides>
      {isOperator && <Members locale={locale} />}
    </div>
  </MemberPage>;
}

/** An answer, or the line that says why there is none. The other sheets of the page go on. */
async function ask<T>(locale: Locale, away: string, question: () => Promise<T | null>): Promise<{ data: T; problem?: undefined } | { data?: undefined; problem: string }> {
  try {
    const data = await question();
    return data === null ? { problem: away } : { data };
  } catch (error) {
    if (error instanceof DbUnavailableError || error instanceof DbAuthError) return { problem: dbProblem(locale, error.code, away) };
    throw error;
  }
}

/** The navy plate while there is no reservation to show on it. */
function Plate({ locale, title, fact, children }: { locale: Locale; title?: string; fact?: string; children: ReactNode }) {
  return <section className={`st-gun ${styles.next}`} aria-labelledby="home-next"><div>
    <h2 id="home-next" className="st-label">{title ?? portalCopy[locale].home.next}</h2>
    {fact && <p className={styles.when}>{fact}</p>}
    <p className="st-muted">{children}</p>
  </div></section>;
}

async function Today({ locale }: { locale: Locale }) {
  const copy = reserveCopy[locale], { today, next, now } = portalCopy[locale].home;
  const { data, problem } = await ask(locale, copy.dbDown, machinesNow);
  const machine = data?.result === "ok" ? data.machines[0] : undefined;
  if (!data || !machine) return <>
    <Plate locale={locale}>{problem ?? copy.dbDown}</Plate>
    <Sheet id="home-pc" title={fill(today, { machine: "TCAD PC" })} isWide><p className="st-note" role="alert">{problem ?? copy.dbDown}</p></Sheet>
  </>;
  return <MemberToday locale={locale} copy={copy} words={{ today, next, now }} data={data} machine={machine} changeEnd={changeEndAction} cancel={cancelAction} />;
}

function Sheet({ id, title, more, isWide, children }: { id: string; title: string; more?: ReactNode; isWide?: boolean; children: ReactNode }) {
  return <section className={`st-sheet ${styles.sheet}${isWide ? ` ${styles.wide}` : ""}`} aria-labelledby={id}>
    <div className={styles.head}><h2 id={id}>{title}</h2>{more}</div>
    {children}
  </section>;
}

/** The text of a sheet comes when its question is answered; the title is there at once. */
const Later = ({ locale, children }: { locale: Locale; children: ReactNode }) =>
  <Suspense fallback={<p className={styles.muted}>{portalCopy[locale].home.loading}</p>}>{children}</Suspense>;

const Problem = ({ children }: { children: ReactNode }) => <p className="st-note" role="alert">{children}</p>;

/** The way from a sheet to the page behind it. The name says which one. */
function More({ locale, path, title }: { locale: Locale; path: string; title: string }) {
  const { all } = portalCopy[locale].home;
  return <Link prefetch={false} href={`/${locale}${path}`} aria-label={`${title} ${all}`}>{all} →</Link>;
}

function Boards({ locale }: { locale: Locale }) {
  const title = portalCopy[locale].menu.boards;
  return <Sheet id="home-boards" title={title}><Later locale={locale}><BoardLoan locale={locale} /></Later></Sheet>;
}

async function BoardLoan({ locale }: { locale: Locale }) {
  const copy = equipmentCopy[locale], { home } = portalCopy[locale];
  const { data, problem } = await ask(locale, copy.dbDown, equipmentNow);
  if (!data || data.result !== "ok") return <Problem>{problem ?? copy.dbDown}</Problem>;
  const to = `/${locale}/server/equipment`;
  if (data.my_reservations.length === 0) return <>
    <p className={styles.muted}>{copy.empty}</p>
    <p className={styles.buttons}><Link className="st-btn" prefetch={false} href={to}>{copy.sections.reserve}</Link></p>
  </>;
  // the forms of a board ask for more than one press, so the buttons lead to them
  return data.my_reservations.map((loan) => {
    const isOut = loan.status === "picked_up", board = data.items.find((item) => item.id === loan.item_id);
    const actions = equipmentActions(loan, data.refusal), main = isOut ? copy.return : actions.includes("pickup") ? copy.pickup : copy.cancel;
    return <div key={loan.id}>
      <p className={styles.fact}>{fill(isOut ? home.returnBy : home.pickUpOn, dayParts(isOut ? loan.ends_on : loan.starts_on))}</p>
      <p className={styles.muted}>{[board?.model, isLate(loan, data.today) ? copy.overdue : copy.statuses[loan.status] ?? loan.status].filter(Boolean).join(" · ")}</p>
      <p className={styles.buttons}>
        <Link className="st-btn st-btn--primary" prefetch={false} href={to}>{main}</Link>
        {loan.locker_available && <Link className="st-btn" prefetch={false} href={to}>{copy.locker}</Link>}
      </p>
    </div>;
  });
}

function Records({ locale }: { locale: Locale }) {
  const { title } = recordsCopy[locale];
  return <Sheet id="home-records" title={title} more={<More locale={locale} path="/server/records" title={title} />}><Later locale={locale}><LatestRecords locale={locale} /></Later></Sheet>;
}

async function LatestRecords({ locale }: { locale: Locale }) {
  const copy = recordsCopy[locale];
  const { data, problem } = await ask(locale, copy.dbDown, async () => {
    const hash = await sessionHash();
    return hash && webRecords(hash, { generation: null, kind: null, words: "", page: 1 });
  });
  if (!data) return <Problem>{problem}</Problem>;
  if (data.records.length === 0) return <p className={styles.muted}>{copy.emptyList}</p>;
  return <ul className={styles.lines}>{data.records.slice(0, 3).map((record) => <li key={record.id}>
    <Link prefetch={false} href={`/${locale}/server/records/${record.id}`}>
      <time dateTime={record.happened_on}>{record.happened_on.slice(5).replace("-", ".")}</time><b>{record.title}</b><span>{copy.kinds[record.kind] ?? record.kind}</span>
    </Link>
  </li>)}</ul>;
}

/** Open to everyone. `children` say where to ask. */
function Guides({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <Sheet id="home-guides" title={portalCopy[locale].menu.guides}>
    <ul className={styles.lines}>{guides.filter((guide) => guide.pinned).map((guide) => <li key={guide.slug}>
      <Link href={`/${locale}/server/guides/${guide.slug}`} lang="ko">
        <time dateTime={guide.date}>{guide.date.slice(5).replace("-", ".")}</time><b>{guide.title}</b>{guide.notice && <span>{guide.notice.badge}</span>}
      </Link>
    </li>)}</ul>
    <div className={`${styles.muted} ${styles.help}`}>{children}</div>
  </Sheet>;
}

function Members({ locale }: { locale: Locale }) {
  const { members: title } = portalCopy[locale].menu;
  return <Sheet id="home-members" title={title} isWide more={<More locale={locale} path="/server/admin" title={title} />}><Later locale={locale}><MemberStats locale={locale} /></Later></Sheet>;
}

async function MemberStats({ locale }: { locale: Locale }) {
  const copy = portalCopy[locale];
  const { data, problem } = await ask(locale, copy.login.unavailable, async () => {
    const hash = await sessionHash();
    return hash && memberStats(await listMembers(hash));
  });
  if (!data) return <Problem>{problem}</Problem>;
  return <dl className={styles.stats}>{(["total", "active", "pending", "operators"] as const).map((key) => <div key={key}><dt>{copy.stats[key]}</dt><dd>{data[key]}</dd></div>)}</dl>;
}
