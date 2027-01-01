import { guides } from "@/content/guides";
import { showControlLink } from "@/lib/control-model.mjs";
import { isOwnerOrAbove } from "@/lib/member-roles.mjs";
import { portalCopy } from "@/lib/portal-copy";
import type { SessionMember } from "@/lib/server/db";
import type { Locale } from "@/lib/site-data";

/** `category` is the small line under the name of a group, in the words of a chip like those of the public groups. */
export type MemberGroup = { key: string; label: string; category: string; items: [href: string, label: string][] };
/** What the menu bar knows of the member who is signed in. */
export type Signed = { name: string; isExecutive: boolean; groups: MemberGroup[] };

/**
 * The groups that a member finds in the menu bar beside the public ones. Only the server makes them: the script that every
 * visitor gets does not name the screens of the organizers. `null` is a visitor, `undefined` a database that did not say.
 */
export function signedAs(locale: Locale, member: SessionMember | null | undefined): Signed | null | undefined {
  if (!member) return member;
  const { menu } = portalCopy[locale];
  const groups: MemberGroup[] = [
    { key: "reserve", label: menu.groups.reserve, category: "SCHEDULER", items: [["/server/reserve", menu.reserve], ["/server/equipment", menu.boards]] },
    { key: "club", label: menu.groups.club, category: "MEMORY", items: [
      ["/server/me", menu.me], ["/server", menu.clubHome], ["/server/records", menu.records], ["/server/papers", menu.myPapers],
      ...guides.slice(0, 1).map(({ slug }): [string, string] => [`/server/guides/${slug}`, menu.guides]),
    ] },
  ];
  const isExecutive = isOwnerOrAbove(member.role);                          // the tier and the office are the same people
  if (isExecutive) groups.push({ key: "operators", label: menu.operators, category: "SUPERVISOR", items: [
    ["/server/admin", menu.members], ...(showControlLink(member.role) ? [["/server/control", menu.control] as [string, string]] : []),
  ] });
  return { name: member.display_name || menu.nameless, isExecutive, groups };
}
