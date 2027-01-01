import Link from "next/link";
import { SitePicture } from "@/components/site-picture";
import { Page, PageBody, PageHead } from "@/components/steel";
import { projectList } from "@/data/projects";
import { landing } from "@/lib/landing-data";
import { getPrograms } from "@/lib/program-data";
import { getSitePictures } from "@/lib/server/site-pictures-db";
import type { Locale } from "@/lib/site-data";
import styles from "./programs.module.css";

/** The five programs as cards: the first two large. A program without a picture is a navy card with traces cut into it. */
export async function ProgramsPage({ locale }: { locale: Locale }) {
  const { nav, programSection } = landing[locale];
  const programs = getPrograms(locale);
  const [latest] = projectList;
  const pictures = await getSitePictures();
  return <Page locale={locale} path="/programs">
    <PageHead id="programs-title" title={nav.programs} lead={programSection.description}
      spec={[["PROGRAMS", String(programs.length).padStart(2, "0")], ["CATEGORIES", [...new Set(programs.map((program) => program.category))].join(" · ")]]} />
    <PageBody>
      <ul className={styles.cards} aria-labelledby="programs-title">
        {programs.map((program, i) => {
          const picture = pictures[`program-${program.slug}`], large = i < 2;
          const fact = program.slug === "chip-design" ? `${latest.name} ${latest.term[locale]}` : program.card?.fact;
          return <li key={program.slug} className={large ? styles.large : undefined}>
            <Link className={picture ? `st-sheet ${styles.card}` : `st-gun ${styles.card} ${styles.plate}`} href={`/${locale}/programs/${program.slug}`}>
              <SitePicture picture={picture} locale={locale} className={styles.picture} sizes={large ? "(max-width: 900px) 100vw, 588px" : "(max-width: 900px) 100vw, 384px"} />
              <span className={styles.text}>
                <span className={styles.kind}><span>{program.category}</span><span className={styles.number}>2.{i + 1}</span></span>
                <strong>{program.title}</strong>
                <span className={styles.summary}>{program.card?.text ?? program.summary}</span>
                {fact && <span className={styles.fact}>{fact}</span>}
              </span>
            </Link>
          </li>;
        })}
      </ul>
    </PageBody>
  </Page>;
}
