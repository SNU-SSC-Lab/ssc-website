import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { MemberPage, equipmentNow } from "@/components/member-page";
import { ServerEquipment } from "@/components/server-equipment";
import { equipmentCopy, type EquipmentCopy } from "@/lib/equipment-copy";
import { dayParts, isLate, memberOptions } from "@/lib/equipment-model.mjs";
import { isOwnerOrAbove, roleRank } from "@/lib/member-roles.mjs";
import { dbProblem } from "@/lib/portal-copy";
import { fill } from "@/lib/reserve-copy";
import { listMembers } from "@/lib/server/db";
import type { EquipmentAnswer } from "@/lib/server/equipment-db";
import { readAsMember } from "@/lib/server/records-db";
import { currentMember, memberIfKnown } from "@/lib/server/session";
import { isLocale } from "@/lib/site-data";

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
  const { data: ready, code } = await readAsMember(locale, async (hash) => {
    const session = currentMember();
    const [data, me, members] = await Promise.all([
      equipmentNow(), session, session.then((member) => (member && isOwnerOrAbove(member.role) ? listMembers(hash) : [])),
    ]);
    if (!data || !me) redirect(`/${locale}/server`);
    return {
      data, me, owner: isOwnerOrAbove(me.role), admin: roleRank(me.role) >= roleRank("admin"),
      members: memberOptions(members),
    };
  });

  return <MemberPage locale={locale} path="/server/equipment" member={ready ? ready.me : await memberIfKnown()} id="equipment-title" title={copy.title} lead={copy.lead}
    spec={ready ? facts(copy, ready.data) : undefined}>
    {ready ? <ServerEquipment data={ready.data} owner={ready.owner} admin={ready.admin} members={ready.members} copy={copy} locale={locale} version={crypto.randomUUID()} />
      : <p className="st-note" role="alert">{dbProblem(locale, code, copy.dbDown)}</p>}
  </MemberPage>;
}

/** What I have and when the first of it goes back. */
function facts(copy: EquipmentCopy, { my_reservations: mine, today }: EquipmentAnswer) {
  const { spec } = copy;
  if (mine.length === 0) return [[spec.mine, spec.none]];
  const first = mine.reduce((a, b) => (b.ends_on < a.ends_on ? b : a)), { m, d, weekday } = dayParts(first.ends_on);
  const state = isLate(first, today) ? copy.overdue : mine.length > 1 ? fill(spec.many, { n: mine.length }) : copy.statuses[first.status];
  return [[spec.mine, state], [spec.until, fill(copy.dayFormat, { m, d, w: copy.weekdays[weekday] })]];
}
