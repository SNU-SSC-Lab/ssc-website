import { guides } from "@/content/guides";
import { showControlLink } from "@/lib/control-model.mjs";
import { isOwnerOrAbove } from "@/lib/member-roles.mjs";
import { portalCopy } from "@/lib/portal-copy";
import type { SessionMember } from "@/lib/server/db";
import type { Locale } from "@/lib/site-data";

type Item = [href: string, label: string];
/** `more`: what organizers have besides, under a label of its own in the same menu. */
export type MemberGroup = { key: string; label: string; items: Item[]; more?: { label: string; items: Item[] } };
/** What the menu bar knows of the member who is signed in. */
export type Signed = { name: string; isExecutive: boolean; signOut: string; groups: MemberGroup[] };

/**
 * The two groups that a member finds in the menu bar beside the public ones. Only the server makes them: the script that every
 * visitor gets does not name the screens of the organizers. `null` is a visitor, `undefined` a database that did not say.
 */
export function signedAs(locale: Locale, member: SessionMember | null | undefined): Signed | null | undefined {
  if (!member) return member;
  const { menu, signOut } = portalCopy[locale];
  const isExecutive = isOwnerOrAbove(member.role);                          // the tier and the office are the same people
  const control: Item[] = showControlLink(member.role) ? [["/server/control", menu.control]] : [];
  return {
    name: member.display_name || menu.nameless, isExecutive, signOut,
    groups: [
      { key: "reserve", label: menu.groups.reserve, items: [["/server/reserve", menu.reserve], ["/server/equipment", menu.boards]] },
      {
        key: "club", label: menu.groups.club,
        items: [["/server/me", menu.me], ["/server", menu.clubHome], ["/server/records", menu.records], ["/server/papers", menu.myPapers],
          ...guides.slice(0, 1).map(({ slug }): Item => [`/server/guides/${slug}`, menu.guides])],
        more: isExecutive ? { label: menu.operators, items: [["/server/admin", menu.members], ...control] } : undefined,
      },
    ],
  };
}
