import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { MemberAdmin } from "@/components/member-admin";
import { PageHead } from "@/components/page-head";
import { SectionPage } from "@/components/section-pages";
import { listed } from "@/lib/control-model.mjs";
import { dbProblem, memberStats, plainCopy, portalCopy } from "@/lib/portal-copy";
import { DbAuthError, DbUnavailableError, isOwnerOrAbove, listMembers } from "@/lib/server/db";
import { currentMember, sessionHash } from "@/lib/server/session";
import { isLocale } from "@/lib/site-data";
import { saveMember } from "../actions";
import styles from "../portal.module.css";

type RouteProps = { params: Promise<{ locale: string }>; searchParams: Promise<{ result?: string; member?: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return { title: portalCopy[locale].adminTitle, robots: { index: false, follow: false } };
}

/** Organizer-only member table. The page check is for UX; ssc.op_members/op_update_member enforce the role. */
export default async function MembersAdmin({ params, searchParams }: RouteProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const copy = portalCopy[locale];
  let me = null;
  let rows = null;
  let code: string | null = null;
  try {
    me = await currentMember();
    const hash = await sessionHash();
    if (!me || !isOwnerOrAbove(me.role) || !hash) redirect(`/${locale}/server`);
    rows = await listMembers(hash);
  } catch (error) {
    if (error instanceof DbAuthError) redirect(`/${locale}/server`);
    if (!(error instanceof DbUnavailableError)) throw error;
    code = error.code;
  }
  if (!rows) {
    return <SectionPage locale={locale} path="/server/admin">
      <PageHead id="admin-title" label={<><Link className="ds-back" href={`/${locale}/server`} aria-label={copy.back}>{copy.kicker}</Link> / MEMBERS</>}
        title={copy.adminTitle} lead={copy.adminLead} />
      <section className={`section-v2 ${styles.portal}`}>
        <div className="container">
          <p className={styles.alert} role="alert">{dbProblem(locale, code, copy.result.unavailable)}</p>
        </div>
      </section>
    </SectionPage>;
  }
  const members = rows.map((m) => ({
    member_id: String(m.member_id), display_name: m.display_name, email: m.email, role: m.role,
    linux_account: m.linux_account, division: m.division, generation: m.generation,
    active: m.active, google_linked: m.google_linked,
  }));
  const stats = memberStats(members);
  const { result, member } = await searchParams;
  const message = result ? listed(copy.result, result) ?? copy.result.invalid : null;
  const ok = result === "updated" || result === "unchanged";

  return <SectionPage locale={locale} path="/server/admin">
    <PageHead id="admin-title" label={<><Link className="ds-back" href={`/${locale}/server`} aria-label={copy.back}>{copy.kicker}</Link> / MEMBERS</>}
      title={copy.adminTitle} lead={copy.adminLead} />
    <section className={`section-v2 ${styles.portal}`}>
      <div className="container">
        <dl className={`${styles.stats} ${styles.statsWide}`}>
          {(["total", "active", "pending", "operators"] as const).map((key) =>
            <div key={key}><dt>{copy.stats[key]}</dt><dd>{stats[key]}</dd></div>)}
        </dl>
        {message && <p className={ok ? styles.ok : styles.alert} role="status">{message}</p>}
        <MemberAdmin members={members} myRole={me!.role} copy={plainCopy(copy)} locale={locale} save={saveMember} touched={member} />
      </div>
    </section>
  </SectionPage>;
}
