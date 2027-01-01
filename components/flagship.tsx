import Image from "next/image";
import { ChipLink } from "@/components/chip/chip-link";
import { Page, PageBody, PageHead } from "@/components/steel";
import { WorkTabs } from "@/components/work-tabs";
import { FLAGSHIP_SLUG, flagship } from "@/data/flagship";
import type { Locale } from "@/lib/site-data";
import styles from "./flagship.module.css";

export const flagshipHref = (locale: Locale) => `/${locale}/programs/chip-design/${FLAGSHIP_SLUG}`;

/** The three projects side by side, each leading to its part of their page. `as`: the heading under the one of the section. */
export function FlagshipCards({ locale, as: Title = "h3" }: { locale: Locale; as?: "h3" | "h2" }) {
  return <ul className={styles.cards}>{flagship.projects.map((project) => <li key={project.id} className={`st-sheet ${styles.card}`}>
    <Image className="st-thumb" src={project.picture} alt="" width={1200} height={800} sizes="(max-width: 900px) 100vw, 430px" />
    <div>
      <span className={styles.letter}>{project.id.toUpperCase()}</span>
      <Title><ChipLink href={`${flagshipHref(locale)}#project-${project.id}`}>{project.name[locale]}</ChipLink></Title>
      <p>{project.line[locale]}</p>
    </div>
  </li>)}</ul>;
}

/** /programs/chip-design/flagship-2027 */
export function FlagshipPage({ locale }: { locale: Locale }) {
  const { title, lead, projects, together, joining } = flagship;
  return <Page locale={locale} path={`/programs/chip-design/${FLAGSHIP_SLUG}`}>
    <PageHead id="flagship-title" above={<WorkTabs locale={locale} current="projects" />} title={title[locale]} lead={lead[locale]} />
    <PageBody className="st-stack">
      {projects.map((project, i) => <section key={project.id} id={`project-${project.id}`} className={`st-sheet ${styles.project}`} aria-labelledby={`project-${project.id}-title`}>
        <Image src={project.picture} alt={project.alt[locale]} width={1200} height={800} sizes="(max-width: 900px) 100vw, 590px" preload={i === 0} />
        <div className={styles.text}>
          <span className={styles.letter}>{project.id.toUpperCase()}</span>
          <h2 id={`project-${project.id}-title`}>{project.name[locale]}</h2>
          <p className={styles.line}>{project.line[locale]}</p>
          {project.body.map((text) => <p key={text.en}>{text[locale]}</p>)}
          {project.fields && <p className={styles.fields}>{project.fields[locale]}</p>}
        </div>
        {project.flow && <ol className={styles.flow} aria-label={project.flowName?.[locale]}>{project.flow.map((step) => <li key={step.en}>{step[locale]}</li>)}</ol>}
      </section>)}
      <div className={styles.notes}>{[together, joining].map((note) => <section key={note.title.en} className="st-sheet" aria-label={note.title[locale]}>
        <h2>{note.title[locale]}</h2><p>{note.text[locale]}</p>
      </section>)}</div>
    </PageBody>
  </Page>;
}
