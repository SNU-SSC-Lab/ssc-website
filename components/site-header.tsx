"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useSigned } from "@/components/use-signed";
import type { Signed } from "@/lib/member-nav";
import { signOut } from "@/app/[locale]/server/actions";
import { getNavGroups } from "@/lib/nav-groups";
import type { Locale } from "@/lib/landing-data";
import { getHomeUiCopy } from "@/lib/home-ui-copy.mjs";
import { closeOnEscape, nextMenuOpenState } from "@/lib/mobile-nav-state.mjs";
import { resolveTheme } from "@/lib/theme-preference.mjs";
import { rememberLocale } from "@/lib/locale-choice.mjs";
import { useChip } from "@/components/chip/chip-stage";
import { MemberLink } from "@/components/member-link";
import { GROUPS, slugOf } from "@/lib/chip/targets.mjs";

type Theme = "dark" | "light";

const themeMediaQuery = "(prefers-color-scheme: dark)";

function subscribeToThemePreference(onStoreChange: () => void) {
  const media = window.matchMedia(themeMediaQuery);
  const handleMediaChange = () => onStoreChange();
  const handleStorageChange = (event: StorageEvent) => {
    if (event.key === null || event.key === "ssc-theme") onStoreChange();
  };

  media.addEventListener("change", handleMediaChange);
  window.addEventListener("storage", handleStorageChange);

  return () => {
    media.removeEventListener("change", handleMediaChange);
    window.removeEventListener("storage", handleStorageChange);
  };
}

function getThemePreferenceSnapshot(): Theme {
  return resolveTheme(
    window.localStorage.getItem("ssc-theme"),
    window.matchMedia(themeMediaQuery).matches,
  );
}

function getServerThemePreferenceSnapshot() {
  return null;
}


export function SiteHeader({ locale, path = "", member }: { locale: Locale; path?: string; member?: Signed | null }) {
  const ui = getHomeUiCopy(locale);
  const other = locale === "ko" ? "en" : "ko";
  const safePath = path.startsWith("/") && !path.startsWith("//") ? path : "";
  const [menuOpen, setMenuOpen] = useState(false);
  const storedTheme = useSyncExternalStore(subscribeToThemePreference, getThemePreferenceSnapshot, getServerThemePreferenceSnapshot);
  const [selectedTheme, setSelectedTheme] = useState<Theme | null>(null);
  const theme = selectedTheme ?? storedTheme;
  const dark = theme === "dark";
  useEffect(() => {
    if (theme === null) return;
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem("ssc-theme", theme);
  }, [theme]);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const chip = useChip(), router = useRouter();
  const navRef = useRef<HTMLElement>(null);
  // a pointer that slips out for a moment (a diagonal move, the edge of the menu) does not close the group
  const closeTimer = useRef<number | undefined>(undefined);
  const enterGroup = (key: string) => { window.clearTimeout(closeTimer.current); setOpenGroup(key); };
  const leaveGroup = () => { window.clearTimeout(closeTimer.current); closeTimer.current = window.setTimeout(() => setOpenGroup(null), 250); };
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      setMenuOpen((open) => closeOnEscape(open, event.key));
      if (event.key === "Escape") setOpenGroup(null);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  useEffect(() => {   // a click outside the menu closes an open group (touch screens have no mouse leave)
    const outside = (event: PointerEvent) => {
      if (navRef.current && !navRef.current.contains(event.target as Node)) setOpenGroup(null);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, []);
  useEffect(() => {
    document.body.classList.toggle("mobile-menu-open", menuOpen);
    return () => document.body.classList.remove("mobile-menu-open");
  }, [menuOpen]);
  // Three groups instead of a long row; the logo is the way home. Every link stays in the page (CSS shows a
  // group on hover, focus or click), so crawlers and the navigation test still see all of them.
  // A member finds the member pages in two groups of their own after them. Then the small lines of the public groups go:
  // five names are enough to read in one row.
  const signed = useSigned(locale, member);
  const groups = [...getNavGroups(locale).map((group) => ({ ...group, category: signed ? null : GROUPS[group.key].category, isPublic: true, more: undefined })),
    ...(signed?.groups ?? []).map((group) => ({ ...group, category: null, isPublic: false }))];
  // the longest address that leads to this page: /programs/chip-design belongs to the projects, not to the programs
  const current = groups.flatMap(({ items, more }) => [...items, ...(more?.items ?? [])].map(([href]) => href))
    .filter((href) => safePath === href || safePath.startsWith(`${href}/`)).sort((a, b) => b.length - a.length)[0];
  const follow = () => { setMenuOpen(false); setOpenGroup(null); };
  const otherLanguage = (className: string) => <Link className={className} href={`/${other}${safePath}`} hrefLang={other} onClick={() => { rememberLocale(other); setMenuOpen(false); }}
    onNavigate={(event) => {   // what is picked on the page (?chip=…) is only in the address, which a page made ahead cannot know
      const { search, hash } = window.location;
      if (!search && !hash) return;
      event.preventDefault();
      router.push(`/${other}${safePath}${search}${hash}`);
    }}>{other.toUpperCase()}</Link>;
  return <header className="topbar st-bar">
    <div className="st-wrap st-bar__in">
      <Link className="wordmark" href={`/${locale}`} aria-label={ui.home} onNavigate={(e) => chip.intercept(e, `/${locale}`)}>
        {/* always above the fold: load it up front, never lazily (phones sometimes never started the lazy load) */}
        <Image src="/images/brand/wordmark.png" alt="SNU SemiCon" width={640} height={119} sizes="180px" preload loading="eager" />
      </Link>
      <nav id="primary-navigation" ref={navRef} className={`st-nav${menuOpen ? " is-open" : ""}${signed ? " st-nav--member" : ""}`} aria-label={ui.primaryNavigation}>
        {groups.map((group) => {
          const open = openGroup === group.key;
          const link = ([href, label]: [string, string]) => <Link key={href} href={`/${locale}${href}`} prefetch={group.isPublic ? undefined : false}
                aria-current={href === current ? "page" : undefined} onClick={follow}
                onNavigate={(e) => chip.intercept(e, `/${locale}${href}`)}
                onMouseEnter={() => chip.hover(slugOf(`/${locale}${href}`))} onMouseLeave={() => chip.hover(null)}>{label}</Link>;
          return <div key={group.key} className={`st-nav__group${open ? " is-open" : ""}${[...group.items, ...(group.more?.items ?? [])].some(([href]) => href === current) ? " is-current" : ""}${group.isPublic ? "" : " st-nav__group--own"}`}
                      onMouseEnter={() => enterGroup(group.key)} onMouseLeave={leaveGroup}>
            <button type="button" className="st-nav__toggle" aria-expanded={open} aria-controls={`nav-${group.key}`}
                    onClick={() => setOpenGroup(open ? null : group.key)}>
              {group.label}{group.category && <small aria-hidden="true">{group.category}</small>}
            </button>
            <p className="st-nav__label" aria-hidden="true">{group.label}</p>
            <div id={`nav-${group.key}`} className="st-nav__menu">
              {group.items.map(link)}
              {group.more && <><p>{group.more.label}</p>{group.more.items.map(link)}</>}
              {signed && group.key === "club" && <form className="st-nav__out" action={signOut}>
                <input type="hidden" name="locale" value={locale} /><button type="submit">{signed.signOut}</button>
              </form>}
            </div>
          </div>;
        })}
        {otherLanguage("st-nav__language")}
      </nav>
      <div className="st-bar__actions">
        {/* the landing's first screen has the sign-in button itself */}
        {(safePath !== "" || signed) && <MemberLink locale={locale} signed={signed} />}
        <button type="button" className="st-bar__icon st-bar__outline" onClick={() => setSelectedTheme(dark ? "light" : "dark")} aria-label={dark ? ui.switchToLight : ui.switchToDark}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18"><circle cx="9" cy="9" r="7" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M9 2 A7 7 0 0 1 9 16 Z" fill="currentColor" /></svg>
        </button>
        {otherLanguage("st-bar__icon st-bar__outline st-bar__language")}
        <button type="button" className="st-bar__icon st-bar__outline st-bar__toggle" onClick={() => setMenuOpen(nextMenuOpenState)} aria-expanded={menuOpen} aria-controls="primary-navigation" aria-label={menuOpen ? ui.closeMenu : ui.openMenu}><i /><i /></button>
      </div>
    </div>
  </header>;
}
