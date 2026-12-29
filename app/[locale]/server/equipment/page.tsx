import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHead } from "@/components/page-head";
import { SectionPage } from "@/components/section-pages";
import { ServerEquipment } from "@/components/server-equipment";
import { equipmentCopy } from "@/lib/equipment-copy";
import { isOwnerOrAbove } from "@/lib/member-roles.mjs";
import { portalCopy } from "@/lib/portal-copy";
import { listMembers, sessionMember } from "@/lib/server/db";
import { webEquipment } from "@/lib/server/equipment-db";
import { readAsMember } from "@/lib/server/records-db";
import { isLocale } from "@/lib/site-data";
import shared from "../records/records.module.css";
import styles from "./equipment.module.css";

type Props = { params: Promise<{ locale: string }> };
export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return {
    title: equipmentCopy[locale].title,
    robots: { index: false, follow: false },
  };
}
export default async function EquipmentPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const copy = equipmentCopy[locale],
    portal = portalCopy[locale];
  const ready = await readAsMember(locale, async (hash) => {
    const [data, me] = await Promise.all([
      webEquipment(hash),
      sessionMember(hash),
    ]);
    if (!me) redirect(`/${locale}/server`);
    const owner = isOwnerOrAbove(me.role),
      admin = me.role === "admin" || me.role === "superadmin";
    const members = owner
      ? (await listMembers(hash))
          .filter((m) => m.active)
          .map((m) => ({ id: m.member_id, name: m.display_name }))
      : [];
    return { data, owner, admin, members };
  });
  return (
    <SectionPage locale={locale} path="/server/equipment">
      <PageHead
        id="equipment-title"
        label={
          <>
            <Link
              className="ds-back"
              href={`/${locale}/server`}
              aria-label={`${portal.kicker}: ${portal.back}`}
            >
              {portal.kicker}
            </Link>{" "}
            / {copy.crumb}
          </>
        }
        title={copy.title}
        lead={copy.lead}
      />
      <section className={`section-v2 ${shared.page}`}>
        <div className={`container ${styles.screen}`}>
          {ready ? (
            <ServerEquipment
              {...ready}
              copy={copy}
              locale={locale}
              version={crypto.randomUUID()}
            />
          ) : (
            <p className={shared.alert} role="alert">
              {copy.results.unreachable}
            </p>
          )}
        </div>
      </section>
    </SectionPage>
  );
}
