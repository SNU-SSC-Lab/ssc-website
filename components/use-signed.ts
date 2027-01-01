"use client";

import { useEffect, useState } from "react";
import type { Signed } from "@/lib/member-nav";
import type { Locale } from "@/lib/site-data";

type Known = { locale: Locale; signed: Signed | null };

// kept while the visitor moves from page to page, so the menu bar does not change on each of them
let known: Known | null = null;
// the landing asks from two places at once: one question is enough
let asking: { locale: Locale; answer: Promise<Known | null> } | null = null;

function ask(locale: Locale) {
  if (asking?.locale === locale) return asking.answer;
  const answer = fetch(`/api/session?locale=${locale}`).then((r) => (r.ok ? r.json() : null))
    .then((r): Known | null => r && { locale, signed: r.signed }, () => null).finally(() => { asking = null; });
  asking = { locale, answer };
  return answer;
}

/** Who is signed in. `given` is the answer of a page that is made for each visit; `undefined` asks /api/session afterwards. */
export function useSigned(locale: Locale, given?: Signed | null): Signed | null {
  const [asked, setAsked] = useState<Known | null>(null);
  useEffect(() => {
    if (given !== undefined) { known = { locale, signed: given }; return; }
    let gone = false;
    const show = (now: Known | null) => { if (now) known = now; if (now && !gone) setAsked(now); };
    if (known?.locale === locale) { const now = known; queueMicrotask(() => show(now)); }
    void ask(locale).then(show);
    return () => { gone = true; };
  }, [given, locale]);
  if (given !== undefined) return given;
  return asked?.locale === locale ? asked.signed : null;
}
