import Link from "next/link";
import type { Signed } from "@/lib/member-nav";
import type { Locale } from "@/lib/site-data";

const copy = {
  ko: { signIn: "멤버 로그인", member: "SSC 멤버", executive: "SSC 임원" },
  en: { signIn: "Member sign-in", member: "SSC member", executive: "SSC executive" },
} as const;

/** The right end of the menu bar: the way to the sign-in, or who is signed in. The ways of a member are in the menu. */
export function MemberLink({ locale, signed }: { locale: Locale; signed: Signed | null }) {
  const text = copy[locale];
  if (signed) return <p className="st-bar__who"><b>{signed.name}</b><span> / {signed.isExecutive ? text.executive : text.member}</span></p>;
  return <Link prefetch={false} href={`/${locale}/server`} className="st-bar__member st-bar__fill">{text.signIn}</Link>;
}
