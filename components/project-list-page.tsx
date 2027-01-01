import Image from "next/image";
import Link from "next/link";
import { FlagshipCards, flagshipHref } from "@/components/flagship";
import { SitePicture } from "@/components/site-picture";
import { Page, PageBody, PageHead } from "@/components/steel";
import { WorkTabs } from "@/components/work-tabs";
import { flagship } from "@/data/flagship";
import { chipEntries, otherProjects, overview, projectList } from "@/data/projects";
import { landing } from "@/lib/landing-data";
import { getSitePictures } from "@/lib/server/site-pictures-db";
import type { Locale } from "@/lib/site-data";
import styles from "./project-list.module.css";

// The projects (/programs/chip-design): the newest one large with its chips, the others as cards under it. A server
// component, like the project's own page: the data file also holds what must stay out of the browser.
export async function ProjectListPage({ locale }: { locale: Locale }) {
  const ko = locale === "ko";
  const [project] = projectList;
  const pictures = await getSitePictures();
  const href = `/${locale}/programs/chip-design/${project.slug}`;
  const { service, process, students, progress } = overview.facts;

  return <Page locale={locale} path="/programs/chip-design">
    <PageHead id="detail-title" above={<WorkTabs locale={locale} current="projects" />} title={landing[locale].nav.projects} />
    <PageBody className="st-stack">
      <article className={`st-sheet ${styles.featured}`} aria-labelledby="featured-title">
        <div className={styles.lead}>
          <div className={styles.package}>
            <Image src="/images/projects/mychip-package-square.webp" alt={ko ? "SSC 로고가 새겨진 28핀 칩 패키지의 3D 그림" : "3D picture of a 28-pin chip package with the SSC logo"}
              fill preload sizes="(max-width: 900px) 100vw, 578px" />
          </div>
          <div className={`st-gun ${styles.about}`}>
            <p className={styles.status}>{project.status[locale]}</p>
            <h2 id="featured-title">{project.name}<br />{project.term[locale]}</h2>
            <p className={styles.chipCount}>{overview.chips[locale]}</p>
            <dl className={styles.facts}>
              {[service, process, students, progress].map(({ k, v }) => <div key={k.en}><dt>{k[locale]}</dt><dd>{v[locale]}</dd></div>)}
            </dl>
            <Link className={`st-btn st-btn--bright ${styles.open}`} href={href}>{ko ? "자세히 보기" : "See the project"}</Link>
          </div>
        </div>
        <ul className={styles.chips} aria-label={ko ? "시험 칩" : "Test chips"}>
          {chipEntries.map((entry) => <li key={entry.id} className={entry.track === "p-core" ? styles.wide : undefined}>
            <Link href={`${href}?chip=${entry.id}`}>
              <span className={`st-drawing ${styles.thumb}`} aria-hidden="true">
                <Image src={`/images/projects/${entry.chips[0]}${ko ? "" : "-en"}-thumb.webp`} alt="" width={1080} height={720} sizes="(max-width: 900px) 90vw, 360px" />
              </span>
              <strong>{entry.name}</strong>
              <span className={styles.stage}>{entry.stage[locale]}</span>
            </Link>
          </li>)}
        </ul>
      </article>

      <section className={styles.flagship} aria-labelledby="flagship-title">
        <h2 id="flagship-title"><Link href={flagshipHref(locale)}>{flagship.title[locale]} <span aria-hidden="true">→</span></Link></h2>
        <FlagshipCards locale={locale} />
      </section>

      <ul className={styles.others}>
        {otherProjects.map((other) => <li key={other.id} className={`st-sheet ${styles.other}`}>
          <SitePicture picture={pictures[other.picture]} locale={locale} className={styles.photo} sizes="(max-width: 900px) 100vw, 588px" />
          <div className={styles.otherText}>
            <h2>{other.title[locale]}</h2>
            <p>{other.text[locale]}</p>
            <dl className={styles.facts}>
              {other.facts.map(({ k, v }) => <div key={k.en}><dt>{k[locale]}</dt><dd>{v[locale]}</dd></div>)}
            </dl>
            <Link className="st-btn" href={`/${locale}${other.link.href}`}>{other.link.label[locale]}</Link>
          </div>
        </li>)}
      </ul>
    </PageBody>
  </Page>;
}
