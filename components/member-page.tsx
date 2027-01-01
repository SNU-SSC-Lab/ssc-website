import { cache, type ReactNode } from "react";
import Link from "next/link";
import { Page, PageHead } from "@/components/steel";
import { signedAs } from "@/lib/member-nav";
import { portalCopy } from "@/lib/portal-copy";
import { scheduleBounds } from "@/lib/reserve-model.mjs";
import type { SessionMember } from "@/lib/server/db";
import { webEquipment } from "@/lib/server/equipment-db";
import { webMachines } from "@/lib/server/reserve-db";
import { sessionHash } from "@/lib/server/session";
import type { Locale } from "@/lib/site-data";

/** One question per request, shared by all parts of a screen that need the answer. */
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

/** The frame of the member pages: a low head and sheets under it. The ways between them are in the menu bar. */
export function MemberPage({ locale, path, member, id, title, crumb, lead, spec, aside, children }: MemberPageProps) {
  return <Page locale={locale} path={path} member={signedAs(locale, member)}>
    <PageHead size="member" id={id} title={title} lead={lead} spec={spec}
      crumb={crumb ?? <Link href={`/${locale}/server`}>{portalCopy[locale].title}</Link>}>{aside}</PageHead>
    <div className="st-body"><div className="st-wrap st-body__in st-body__in--member st-stack">{children}</div></div>
  </Page>;
}
