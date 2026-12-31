import Link from "next/link";
import { landing } from "@/lib/landing-data";
import type { Locale } from "@/lib/site-data";

/** The joined tabs over the pages of the menu group 프로젝트 · Paper. */
export function WorkTabs({ locale, current }: { locale: Locale; current: "projects" | "papers" }) {
  const { nav, navGroups } = landing[locale];
  const tabs = [["projects", "/programs/chip-design", nav.projects], ["papers", "/papers", nav.papers]] as const;
  return <nav className="st-seg" aria-label={navGroups.work}>
    {tabs.map(([key, href, label]) => <Link key={key} className={`st-btn${key === current ? " st-btn--primary" : ""}`} href={`/${locale}${href}`}
      aria-current={key === current ? "true" : undefined}>{label}</Link>)}
  </nav>;
}
