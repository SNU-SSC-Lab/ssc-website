import type { ReactNode } from "react";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import type { Signed } from "@/lib/member-nav";
import type { Locale } from "@/lib/site-data";

// The frame of every page but the landing: one steel plate, traces cut into its top, a grid cut into the rest.
// Text stands on sheets (.st-sheet), never on the steel itself; only a page's title does. DESIGN_SYSTEM.md §6.

/** `member` is who is signed in on pages that know it (signedAs); without it the menu bar asks for it. */
export function Page({ locale, path, member, children }: { locale: Locale; path: string; member?: Signed | null; children: ReactNode }) {
  return <div className="st-page">
    <SiteHeader locale={locale} path={path} member={member} />
    <main>{children}</main>
    <SiteFooter locale={locale} />
  </div>;
}

type PageHeadProps = {
  id: string;                                       // the h1's id; the section is labelled by it
  title: string;                                    // "\n" breaks the line
  above?: ReactNode;                                // the joined tabs (프로젝트 | Paper) over everything
  crumb?: ReactNode;                                // one line over the title: the way back, or who and when
  lead?: ReactNode;
  spec?: readonly (readonly ReactNode[])[];         // the plate: [key, value] rows, and a help icon for the key
  children?: ReactNode;                             // right column, under the plate: buttons, contact rows
  size?: "page" | "member";                         // the member pages have a lower head and put the plate in one row
};

/** The top of a page: what it is on the left, its facts on the plate at the right. */
export function PageHead({ id, title, above, crumb, lead, spec, children, size = "page" }: PageHeadProps) {
  return <section className="st-hero" aria-labelledby={id}>
    <div className="st-trace" aria-hidden="true" />
    <div className={`st-wrap st-head st-head--${size}`}>
      {above && <div className="st-head__above">{above}</div>}
      <div className="st-head__row">
        <div className="st-head__text">
          {crumb && <p className="st-head__crumb">{crumb}</p>}
          <h1 id={id}>{title}</h1>
          {lead && <p className="st-head__lead">{lead}</p>}
        </div>
        {(spec || children) && <div className="st-head__side">
          {spec && <dl className="st-plate st-spec">{spec.map(([key, value, help], i) => <div key={i}><dt>{key}{help && <> {help}</>}</dt><dd>{value}</dd></div>)}</dl>}
          {children}
        </div>}
      </div>
    </div>
  </section>;
}

/** Everything under the head: sheets in one column, 24 px apart, over the cut grid. */
export function PageBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className="st-body"><div className={`st-wrap st-body__in${className ? ` ${className}` : ""}`}>{children}</div></div>;
}
