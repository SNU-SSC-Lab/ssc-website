"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Locale } from "@/lib/site-data";

const copy = {
  ko: { signIn: "멤버 로그인", page: "멤버 페이지" },
  en: { signIn: "Member sign-in", page: "Member page" },
} as const;

// kept while the visitor moves from page to page, so the button does not change its text on each of them
let known: string | null = null;

/** The way into the member pages: a filled button for a visitor, the member's name once signed in. */
export function MemberLink({ locale, member }: { locale: Locale; member?: string | null }) {
  const [asked, setAsked] = useState<string | null>(null);
  useEffect(() => {
    if (member !== undefined) { known = member; return; }
    let gone = false;
    const show = (name: string | null) => { known = name; if (!gone) setAsked(name); };
    if (known) queueMicrotask(() => show(known));
    fetch("/api/session").then((r) => (r.ok ? r.json() : null)).then((r) => { if (r) show(r.name); }, () => {});
    return () => { gone = true; };
  }, [member]);
  const name = member === undefined ? asked : member;
  const text = copy[locale];
  return <Link prefetch={false} href={`/${locale}/server`} className={`st-bar__member ${name ? "st-bar__outline" : "st-bar__fill"}`}>
    {name ? <><i aria-hidden="true" /><span className="st-bar__name">{name}<span aria-hidden="true"> · </span></span>{text.page}</> : text.signIn}
  </Link>;
}
