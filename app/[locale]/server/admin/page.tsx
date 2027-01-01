import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { MemberAdmin } from "@/components/member-admin";
import { MemberPage } from "@/components/member-page";
import { listed } from "@/lib/control-model.mjs";
import { dbProblem, memberStats, plainCopy, portalCopy } from "@/lib/portal-copy";
import { DbAuthError, DbUnavailableError, isOwnerOrAbove, listMembers, type MemberRow, type SessionMember } from "@/lib/server/db";
import { currentMember, sessionHash } from "@/lib/server/session";
import { isLocale } from "@/lib/site-data";
import { saveMember } from "../actions";
import styles from "./admin.module.css";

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
  const hash = await sessionHash();
  if (!hash) redirect(`/${locale}/server`);
  let me: SessionMember | null = null;
  let rows: MemberRow[] | null = null;
  let code: string | null = null;
  try {
    const asked = listMembers(hash);
    asked.catch(() => {});                                                 // whoever may not ask is sent away before the answer counts
    me = await currentMember();
    if (!me || !isOwnerOrAbove(me.role)) redirect(`/${locale}/server`);
    rows = await asked;
  } catch (error) {
    if (error instanceof DbAuthError) redirect(`/${locale}/server`);
    if (!(error instanceof DbUnavailableError)) throw error;
    code = error.code;
  }
  const frame = { locale, path: "/server/admin", member: me ?? undefined, id: "admin-title", title: copy.adminTitle, lead: copy.adminLead };
  if (!rows || !me) return <MemberPage {...frame}>
    <p className="st-note" role="alert">{dbProblem(locale, code, copy.result.unavailable)}</p>
  </MemberPage>;

  const members = rows.map((m) => ({
    member_id: String(m.member_id), display_name: m.display_name, email: m.email, role: m.role,
    linux_account: m.linux_account, division: m.division, generation: m.generation,
    active: m.active, google_linked: m.google_linked,
  }));
  const stats = memberStats(members);
  const { result, member } = await searchParams;

  return <MemberPage {...frame} spec={[[copy.myRole, copy.roles[me.role]]]}>
    <dl className={`st-plate ${styles.stats}`}>
      {(["total", "active", "pending", "operators"] as const).map((key) =>
        <div key={key}><dt>{copy.stats[key]}</dt><dd>{stats[key]}</dd></div>)}
    </dl>
    <MemberAdmin members={members} myRole={me.role} copy={plainCopy(copy)} locale={locale} save={saveMember} touched={member}
      result={result ? { text: listed(copy.result, result) ?? copy.result.invalid, ok: result === "updated" || result === "unchanged" } : null} />
    <p className="st-note">{copy.adminNote}</p>
  </MemberPage>;
}
