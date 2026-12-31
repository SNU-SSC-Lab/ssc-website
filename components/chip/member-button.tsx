"use client";

import { useEffect, useState } from "react";
import { GoogleMark } from "@/components/google-mark";
import { ChipLink } from "@/components/chip/chip-link";
import type { Locale } from "@/lib/site-data";

const copy = {
  ko: { signIn: "멤버 로그인", page: "멤버 페이지" },
  en: { signIn: "Member sign-in", page: "Member page" },
} as const;
const look = "st-btn st-btn--primary st-btn--large chip-member";

/** The first screen's one button: Google's sign-in, or the member pages for a member who is signed in. The landing is
 *  the same static page for everyone, so it asks who is here afterwards. */
export function MemberButton({ locale }: { locale: Locale }) {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    let gone = false;
    fetch("/api/session").then((r) => (r.ok ? r.json() : null)).then((r) => { if (!gone && r?.name) setSignedIn(true); }, () => {});
    return () => { gone = true; };
  }, []);
  if (signedIn) return <ChipLink href={`/${locale}/server`} className={look}>{copy[locale].page}<span aria-hidden="true">→</span></ChipLink>;
  return <a href={`/api/auth/google/login?locale=${locale}`} className={look}>
    <span className="chip-member__mark"><GoogleMark size={20} /></span>{copy[locale].signIn}
  </a>;
}
