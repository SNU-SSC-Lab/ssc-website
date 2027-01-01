"use client";

import { GoogleMark } from "@/components/google-mark";
import { useSigned } from "@/components/use-signed";
import type { Locale } from "@/lib/site-data";

const copy = { ko: "Google 계정으로 로그인", en: "Sign in with Google" } as const;

/** The first screen's one button. A member who is signed in has the menus in the bar instead. The landing is the same static
 *  page for everyone, so it asks who is here afterwards. */
export function MemberButton({ locale }: { locale: Locale }) {
  if (useSigned(locale)) return null;
  return <a href={`/api/auth/google/login?locale=${locale}`} className="st-btn st-btn--large st-google">
    <GoogleMark size={20} />{copy[locale]}
  </a>;
}
