import Image from "next/image";
import Link from "next/link";
import { Draw } from "@/components/draw";
import { LineFigure, programFigure } from "@/components/line-figures";
import { Page, PageBody, PageHead } from "@/components/steel";
import { RecruitmentCta } from "@/components/recruitment-cta";
import { RelatedPrograms } from "@/components/related-programs";
import type { ProgramDetail } from "@/lib/program-data";
import type { Locale } from "@/lib/site-data";
import styles from "./content.module.css";

// One program: what it is, how it works as rows, its photos, and the other programs.
export function ProgramDetailPage({ locale, program }: { locale: Locale; program: ProgramDetail }) {
  const ko = locale === "ko";
  const n = `2.${Number(program.index)}`;
  const figure = programFigure[program.slug];
  const hasPhotos = !!program.images?.length;
  const t = ko
    ? { overview: "프로그램 소개", details: "진행 방식", gallery: "현장 기록" }
    : { overview: "Program overview", details: "How it works", gallery: "Field notes" };
  const spec: [string, string][] = [["PROGRAM", n], ["CATEGORY", program.category], ["TRACK", program.tag], ["SECTIONS", String(program.sections.length).padStart(2, "0")]];

  return <Page locale={locale} path={`/programs/${program.slug}`}>
    <PageHead id="detail-title" title={program.title} lead={program.summary} spec={spec}
      crumb={<><Link className={styles.back} href={`/${locale}/programs`}>{ko ? "프로그램" : "Programs"}</Link> / {program.category}</>} />
    <PageBody className="st-stack">
      <section className={`st-sheet${figure ? ` ${styles.overview}` : ""}`} aria-labelledby="program-overview-title">
        <h2 id="program-overview-title" className="sr-only">{t.overview}</h2>
        <p className={styles.quote}>{program.overview}</p>
        {figure && <Draw><LineFigure name={figure} /></Draw>}
      </section>

      <section className="st-sheet" aria-labelledby="program-details-title">
        <h2 id="program-details-title" className={styles.title}>{t.details}</h2>
        <ol className={styles.rows}>{program.sections.map((section) => <li key={`${section.eyebrow}-${section.title}`}>
          <small>{section.eyebrow}</small>
          <h3>{section.title}</h3>
          <div>
            <p>{section.body}</p>
            {section.bullets && <ul>{section.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}</ul>}
          </div>
        </li>)}</ol>
      </section>

      {hasPhotos && <section aria-labelledby="program-gallery-title">
        <h2 id="program-gallery-title" className={styles.title}>{t.gallery}</h2>
        <div className={styles.photos}>
          {program.images!.map((image) => <figure key={image.src} className="st-sheet">
            <Image className="st-thumb" src={image.src} alt={image.alt} width={960} height={640} sizes="(max-width: 560px) 100vw, 600px" />
            <figcaption>{image.alt}</figcaption>
          </figure>)}
        </div>
      </section>}
      <RelatedPrograms locale={locale} currentSlug={program.slug} />
      <RecruitmentCta locale={locale} />
    </PageBody>
  </Page>;
}
