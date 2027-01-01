import { Suspense, cache, type ReactNode } from "react";
import Link from "next/link";
import { signOut } from "@/app/[locale]/server/actions";
import { Page, PageHead } from "@/components/steel";
import { guides } from "@/content/guides";
import { showControlLink } from "@/lib/control-model.mjs";
import { equipmentCopy } from "@/lib/equipment-copy";
import { signedAs } from "@/lib/member-nav";
import { papersCopy } from "@/lib/papers-copy";
import { portalCopy } from "@/lib/portal-copy";
import { fill } from "@/lib/reserve-copy";
import { scheduleBounds } from "@/lib/reserve-model.mjs";
import { DbAuthError, DbUnavailableError, isOwnerOrAbove, type SessionMember } from "@/lib/server/db";
import { webEquipment } from "@/lib/server/equipment-db";
import { myPapersNow } from "@/lib/server/papers-db";
import { webMachines } from "@/lib/server/reserve-db";
import { sessionHash } from "@/lib/server/session";
import type { Locale } from "@/lib/site-data";

/** One question per request, shared by the menu and the screen that needs the same answer. */
export const machinesNow = cache(async () => {
  const hash = await sessionHash();
  if (!hash) return null;
  const { from, to } = scheduleBounds(new Date());
  return webMachines(hash, from, to);
});
export const equipmentNow = cache(async () => {
  const hash = await sessionHash();
  return hash ? webEquipment(hash) : null;
});

/** The menu goes without a note when the database does not answer; the screens themselves say what is wrong. */
async function noteOf<T>(ask: () => Promise<T | null>, say: (answer: T) => string | undefined) {
  try {
    const answer = await ask();
    return answer ? say(answer) : undefined;
  } catch (error) {
    if (error instanceof DbUnavailableError || error instanceof DbAuthError) return undefined;
    throw error;
  }
}

async function ReserveNote({ locale }: { locale: Locale }) {
  return noteOf(machinesNow, ({ my_reservations: mine }) => (mine?.length ? fill(portalCopy[locale].menu.count, { n: mine.length }) : undefined));
}
async function BoardNote({ locale }: { locale: Locale }) {
  return noteOf(equipmentNow, ({ my_reservations: mine }) => (mine?.length ? equipmentCopy[locale].statuses[mine[0].status] : undefined));
}
async function PaperNote({ locale }: { locale: Locale }) {
  return noteOf(myPapersNow, ({ new_comment_count: n }) => (n ? fill(papersCopy[locale].mine.menuNote, { n }) : undefined));
}

/** A note stands only where the page asks the same question for itself: a page must not cost more questions for its menu. */
const asks = (current: string, path: string) => current === "/server" || current === "/server/me" || current === path;

function MemberRail({ locale, member, current }: { locale: Locale; member: SessionMember; current: string }) {
  const { menu, signOut: signOutText } = portalCopy[locale];
  const link = (path: string, label: string, note?: ReactNode) => <li><Link prefetch={false} href={`/${locale}${path}`} aria-current={path === current || (path !== "/server" && current.startsWith(`${path}/`)) ? "page" : undefined}>
    {label}{note && <small><Suspense>{note}</Suspense></small>}
  </Link></li>;
  return <nav className="st-sheet st-rail" aria-label={menu.name}>
    <ul>
      {link("/server", menu.home)}
      {link("/server/me", menu.me)}
      {link("/server/reserve", menu.reserve, asks(current, "/server/reserve") && member.linux_account && <ReserveNote locale={locale} />)}
      {link("/server/equipment", menu.boards, asks(current, "/server/equipment") && <BoardNote locale={locale} />)}
    </ul>
    <p>{menu.library}</p>
    <ul>
      {link("/server/records", menu.records)}
      {link("/server/papers", menu.papers, asks(current, "/server/papers") && <PaperNote locale={locale} />)}
      {guides[0] && link(`/server/guides/${guides[0].slug}`, menu.guides)}
    </ul>
    {isOwnerOrAbove(member.role) && <>
      <p>{menu.operators}</p>
      <ul>
        {link("/server/admin", menu.members)}
        {showControlLink(member.role) && link("/server/control", menu.control)}
      </ul>
    </>}
    <form action={signOut} className="st-rail__out">
      <input type="hidden" name="locale" value={locale} />
      <button type="submit">{signOutText}</button>
    </form>
  </nav>;
}

type MemberPageProps = {
  locale: Locale;
  path: string;                                      // "/server/reserve"
  member: SessionMember | null | undefined;          // null: a visitor; undefined: the database did not say who reads
  id: string;
  title: string;
  crumb?: ReactNode;                                 // the default leads back to the member page
  lead?: ReactNode;
  spec?: readonly (readonly ReactNode[])[];
  aside?: ReactNode;
  children: ReactNode;
};

/** The frame of the member pages: a low head, the menu at the left, sheets at the right. */
export function MemberPage({ locale, path, member, id, title, crumb, lead, spec, aside, children }: MemberPageProps) {
  return <Page locale={locale} path={path} member={signedAs(locale, member)}>
    <PageHead size="member" id={id} title={title} lead={lead} spec={spec}
      crumb={crumb ?? <Link href={`/${locale}/server`}>{portalCopy[locale].title}</Link>}>{aside}</PageHead>
    <div className="st-body"><div className={`st-wrap st-body__in st-body__in--member${member ? " st-member" : ""}`}>
      {member && <MemberRail locale={locale} member={member} current={path} />}
      <div className="st-stack">{children}</div>
    </div></div>
  </Page>;
}
