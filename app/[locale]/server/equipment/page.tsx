import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHead } from "@/components/page-head";
import { SectionPage } from "@/components/section-pages";
import { ServerEquipment } from "@/components/server-equipment";
import { equipmentCopy } from "@/lib/equipment-copy";
import { memberOptions } from "@/lib/equipment-model.mjs";
import { isOwnerOrAbove, roleRank } from "@/lib/member-roles.mjs";
import { dbProblem, portalCopy } from "@/lib/portal-copy";
import { listMembers, sessionMember } from "@/lib/server/db";
import { webEquipment } from "@/lib/server/equipment-db";
import { readAsMember } from "@/lib/server/records-db";
import { isLocale } from "@/lib/site-data";
import shared from "../records/records.module.css";
import styles from "./equipment.module.css";

type RouteProps = { params: Promise<{ locale: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return { title: equipmentCopy[locale].title, robots: { index: false, follow: false } };
}

/** Members only. The role is for UX; every ssc.web_* and ssc.op_* function checks the session again. */
export default async function EquipmentPage({ params }: RouteProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const copy = equipmentCopy[locale];
  const portal = portalCopy[locale];
  const { data: ready, code } = await readAsMember(locale, async (hash) => {
    const session = sessionMember(hash);
    const [data, me, members] = await Promise.all([
      webEquipment(hash), session, session.then((member) => (member && isOwnerOrAbove(member.role) ? listMembers(hash) : [])),
    ]);
    if (!me) redirect(`/${locale}/server`);
    return {
      data, owner: isOwnerOrAbove(me.role), admin: roleRank(me.role) >= roleRank("admin"),
      members: memberOptions(members),
    };
  });

  return <SectionPage locale={locale} path="/server/equipment">
    <PageHead id="equipment-title"
      label={<><Link className="ds-back" href={`/${locale}/server`} aria-label={`${portal.kicker}: ${portal.back}`}>{portal.kicker}</Link> / {copy.crumb}</>}
      title={copy.title} lead={copy.lead} />
    <section className={`section-v2 ${shared.page}`}>
      <div className={`container ${styles.screen}`}>
        {ready ? <ServerEquipment {...ready} copy={copy} locale={locale} version={crypto.randomUUID()} />
          : <p className={shared.alert} role="alert">{dbProblem(locale, code, copy.dbDown)}</p>}
      </div>
    </section>
  </SectionPage>;
}
