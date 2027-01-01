import Link from "next/link";
import { getPrograms, type ProgramSlug } from "@/lib/program-data";
import type { Locale } from "@/lib/site-data";
import styles from "./content.module.css";

/** The other programs, each a small sheet that leads to its page. */
export function RelatedPrograms({ locale, currentSlug }: { locale: Locale; currentSlug: ProgramSlug }) {
  const programs = getPrograms(locale).filter(({ slug }) => slug !== currentSlug);

  return <section aria-labelledby="related-programs-title">
    <h2 id="related-programs-title" className={styles.title}>{locale === "ko" ? "다른 프로그램" : "Related programs"}</h2>
    <ul className={styles.related}>{programs.map((program) => <li key={program.slug}>
      <Link className="st-sheet" href={`/${locale}/programs/${program.slug}`}>
        <small>{program.category}<span>2.{Number(program.index)}</span></small>
        <b>{program.title}</b>
        <span>{program.summary}</span>
      </Link>
    </li>)}</ul>
  </section>;
}
