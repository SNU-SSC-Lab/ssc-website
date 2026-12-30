import type { Metadata } from "next";
import { equipmentCopy } from "@/lib/equipment-copy";
import { controlCopy } from "@/lib/control-copy";
import { showControlLink } from "@/lib/control-model.mjs";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GoogleMark } from "@/components/google-mark";
import { PageHead } from "@/components/page-head";
import { SectionPage } from "@/components/section-pages";
import { guides } from "@/content/guides";
import { memberStats, portalCopy } from "@/lib/portal-copy";
import { DbAuthError, DbUnavailableError, isDbConfigured, isOwnerOrAbove, listMembers } from "@/lib/server/db";
import { currentMember, sessionHash } from "@/lib/server/session";
import { isLocale } from "@/lib/site-data";
import { signOut } from "./actions";
import styles from "./portal.module.css";

type RouteProps = { params: Promise<{ locale: string }>; searchParams: Promise<{ login?: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return { title: portalCopy[locale].title, robots: { index: false, follow: false } };
}

export default async function ServerPortal({ params, searchParams }: RouteProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const copy = portalCopy[locale];
  const { login } = await searchParams;
  // where sign-in is not set up (no Google client or member database, e.g. the public Vercel site), the portal
  // says so instead of offering a button that would fail, and never touches the database
  const signInReady = Boolean(process.env.GOOGLE_CLIENT_ID && isDbConfigured());
  let member = null;
  let dbUnavailable = false;
  if (signInReady) {
    try {
      member = await currentMember();
    } catch (error) {
      if (error instanceof DbUnavailableError) {
        dbUnavailable = true;
      } else {
        throw error;
      }
    }
  }
  const message = dbUnavailable
    ? copy.login.unavailable
    : login
      ? copy.login[login] ?? copy.login.failed
      : null;
  const hash = member && isOwnerOrAbove(member.role) ? await sessionHash() : null;
  let stats = null;
  if (hash) {
    try {
      stats = memberStats(await listMembers(hash));
    } catch (error) {
      if (error instanceof DbUnavailableError) {
        dbUnavailable = true;
      } else if (!(error instanceof DbAuthError)) {
        throw error;
      }
    }
  }
  const pinned = guides.filter((guide) => guide.pinned);
  const banner = dbUnavailable ? copy.login.unavailable : message;

  return <SectionPage locale={locale} path="/server">
    <PageHead id="portal-title" label={copy.kicker} title={copy.title} lead={copy.lead} />
    <section className={`section-v2 ${styles.portal}`}>
      <div className="container">
        {banner && <p className={styles.alert} role="alert">{banner}</p>}

        {pinned.length > 0 && <section className={styles.guides} aria-labelledby="portal-guides">
          <h2 id="portal-guides">{copy.guides}</h2>
          <ul className="ds-pins">{pinned.map((guide) => <li key={guide.slug}>
            <span className={styles.guideItem}>
              <Link href={`/${locale}/server/guides/${guide.slug}`} lang="ko">{guide.title}</Link>
              {guide.notice && <span className={styles.badge} data-tone="amber" lang="ko">{guide.notice.badge}</span>}
            </span>
            <time className={styles.mono} dateTime={guide.date}>{guide.date}</time>
          </li>)}</ul>
        </section>}

        {!member && <div className={styles.signIn}>
          <h2>{copy.signInTitle}</h2>
          <p>{copy.signInBody}</p>
          {signInReady ? <>
            <a className={styles.google} href={`/api/auth/google/login?locale=${locale}`}>
              <GoogleMark />
              <span>{copy.signIn}</span>
            </a>
            <small>{copy.signInNote}</small>
          </> : <small>{copy.signInSoon}</small>}
        </div>}

        {member && <div className={styles.grid}>
          <article className={`${styles.card} ${styles.accountCard}`}>
            <header className={styles.cardHead}>
              <span className={styles.cardLabel}>{copy.cards.account}</span>
              <span className={styles.badge} data-tone={isOwnerOrAbove(member.role) ? "blue" : "muted"}>{copy.role[member.role] ?? member.role}</span>
            </header>
            <h2 className={styles.name}>{copy.hello(member.display_name)}</h2>
            <p className={styles.muted}>{member.email}</p>
            <div className={styles.accountRow}>
              <span>{copy.account}</span>
              {member.linux_account
                ? <strong className={styles.mono}>{member.linux_account}</strong>
                : <span className={styles.badge} data-tone="amber">{copy.pending}</span>}
            </div>
            {!member.linux_account && <p className={styles.note}>{copy.noAccount}</p>}
            <form action={signOut} className={styles.cardFoot}>
              <input type="hidden" name="locale" value={locale} />
              <button className={styles.ghostButton} type="submit">{copy.signOut}</button>
            </form>
          </article>

          <article className={styles.card}>
            <header className={styles.cardHead}>
              <span className={styles.cardLabel}>{copy.cards.reserve}</span>
              <span className={styles.badge} data-tone="blue">{copy.reserveReady}</span>
            </header>
            <p className={styles.body}>{copy.reserveBody}</p>
            <ul className={styles.points}>
              {copy.reservePoints.map((point) => <li key={point}>{point}</li>)}
            </ul>
            {member.linux_account
              ? <Link className={styles.linkButton} href={`/${locale}/server/reserve`}>{copy.reserveOpen} →</Link>
              : <p className={styles.note}>{copy.noAccount}</p>}
          </article>

          <article className={styles.card}>
            <header className={styles.cardHead}>
              <span className={styles.cardLabel}>{copy.cards.records}</span>
            </header>
            <p className={styles.body}>{copy.recordsBody}</p>
            <ul className={styles.points}>
              {copy.recordsPoints.map((point) => <li key={point}>{point}</li>)}
            </ul>
            <Link className={styles.linkButton} href={`/${locale}/server/records`}>{copy.recordsOpen} →</Link>
          </article>

          <article className={styles.card}>
            <header className={styles.cardHead}><span className={styles.cardLabel}>{equipmentCopy[locale].card}</span></header>
            <p className={styles.body}>{equipmentCopy[locale].cardBody}</p>
            <Link prefetch={false} className={styles.linkButton} href={`/${locale}/server/equipment`}>{equipmentCopy[locale].open} →</Link>
          </article>

          {showControlLink(member.role) && <article className={styles.card}>
            <header className={styles.cardHead}><span className={styles.cardLabel}>{controlCopy[locale].title}</span></header>
            <p className={styles.body}>{controlCopy[locale].lead}</p>
            <Link prefetch={false} className={styles.linkButton} href={`/${locale}/server/control`}>{controlCopy[locale].open} →</Link>
          </article>}

          {stats ? <article className={styles.card}>
            <header className={styles.cardHead}>
              <span className={styles.cardLabel}>{copy.cards.admin}</span>
            </header>
            <p className={styles.body}>{copy.adminBody}</p>
            <dl className={styles.stats}>
              {(["total", "active", "pending", "operators"] as const).map((key) =>
                <div key={key}><dt>{copy.stats[key]}</dt><dd>{stats[key]}</dd></div>)}
            </dl>
            <Link className={styles.linkButton} href={`/${locale}/server/admin`}>{copy.adminLink} →</Link>
          </article> : <article className={styles.card}>
            <header className={styles.cardHead}>
              <span className={styles.cardLabel}>{copy.cards.help}</span>
            </header>
            <ul className={styles.points}>
              {copy.helpItems.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </article>}
        </div>}
      </div>
    </section>
  </SectionPage>;
}
