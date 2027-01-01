import { Fragment } from "react";
import Image from "next/image";
import { SscWordmark } from "@/components/brand/ssc-wordmark";
import { ChipLink } from "@/components/chip/chip-link";
import { HomeReveal } from "@/components/chip/home-reveal";
import { HomeScenes } from "@/components/chip/home-scenes";
import { FlagshipCards } from "@/components/flagship";
import { MemberButton } from "@/components/chip/member-button";
import { SiteHeader } from "@/components/site-header";
import { UpcomingSchedule } from "@/components/upcoming-schedule";
import { flagship } from "@/data/flagship";
import { plan } from "@/data/plan";
import { projects, STEPS, type Project } from "@/data/projects";
import { storyCopy } from "@/lib/chip/story-copy";
import { landing, type Locale } from "@/lib/landing-data";
import styles from "./home-page.module.css";

export type HomePaper = {
  slug: string;
  title: string;
  kind: "paper" | "poster" | "report";
  /** the whole day, "2026-11-27" */
  date: string;
  venue: string | null;
  thumb: string | null;
};

const copy = {
  ko: {
    title: "프로젝트와 Paper", projects: "프로젝트", papers: "Paper",
    projectsLead: `MyChip 2026 2학기, 0.5 μm CMOS 시험 칩 ${projects.length}개`, papersLead: "부원의 논문, 포스터, 보고서",
    kind: { paper: "논문", poster: "포스터", report: "보고서" }, noPapers: "등록된 Paper 없음", chips: (n: number) => `칩 ${n}개`, newTab: " (새 탭에서 열림)",
    plan: "다음 학기 목표", isSet: "정해진 목표", isOpen: "아직 정하지 않음",
  },
  en: {
    title: "Projects and papers", projects: "Projects", papers: "Papers",
    projectsLead: `MyChip, Fall 2026: ${projects.length} test chips in 0.5 μm CMOS`, papersLead: "Papers, posters and reports by our members",
    kind: { paper: "Paper", poster: "Poster", report: "Report" }, noPapers: "No papers yet", chips: (n: number) => `${n} chips`, newTab: " (opens in a new tab)",
    plan: "Goals for next semester", isSet: "Decided", isOpen: "Not decided yet",
  },
} as const;

// "*word*" in the copy is set heavier than the rest of the line: the headings mix a light and a bold weight.
const emph = (s: string) => s.split(/\*(.+?)\*/).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));

/** One row per design: "Ternary8 (3-A)" and "Ternary8 (3-B)" are two chips of one. */
const designs = [...projects.reduce((rows, chip) => {
  const name = chip.code.replace(/ \(.+\)$/, "");
  return rows.set(name, [...(rows.get(name) ?? []), chip]);
}, new Map<string, Project[]>())];

/** How far a design is: its slowest chip's last finished step, in words and as a part of the way. */
function progress(chips: Project[], locale: Locale) {
  const last = chips.reduce((a, b) => (b.stage.step < a.stage.step ? b : a));
  const label = last.stage.label[locale];
  return {
    part: (last.stage.step + 1) / STEPS[last.track].length,
    label: chips.length > 1 ? `${copy[locale].chips(chips.length)} · ${label.split(" · ")[0]}` : label,
  };
}

/** The landing: the first screen over the chip stage (components/chip/chip-stage.tsx), then the steel plate. */
export function HomePage({ locale, papers }: { locale: Locale; papers: HomePaper[] }) {
  const { hero, school } = landing[locale];
  const story = storyCopy[locale];
  const text = copy[locale];
  return <HomeReveal>
    <SiteHeader locale={locale} />
    <main>
      <HomeScenes labels={story.scenes} scenes={[
        <Fragment key="package">
          <div className="chip-lockup">
            <Image className="chip-lockup__snu" src="/images/brand/snu-emblem.png" alt={locale === "ko" ? "서울대학교" : "Seoul National University"} width={44} height={46} loading="eager" />
            <span className="chip-lockup__rule" aria-hidden="true" />
            <SscWordmark className="chip-lockup__ssc" label="SNU SemiCon (SSC)" />
            <span className="chip-lockup__name">{story.lockup}</span>
          </div>
          <h1 id="hero-title" lang="en" aria-label={story.slogan.replace(/\n/g, " ")}>
            {story.slogan.split("\n").map((line) => <span className="chip-cut" key={line} aria-hidden="true"><span data-line>{line}</span></span>)}
          </h1>
          {story.sub && <p className="chip-hero__sub">{emph(story.sub)}</p>}
          <div className="chip-hero__actions"><MemberButton locale={locale} /></div>
        </Fragment>,
        <Fragment key="die">
          <p className="chip-label">{story.about.kicker}</p>
          <h2>{emph(story.about.title)}</h2>
          <p className="chip-panel__body">{story.about.body}</p>
          <dl className="chip-stats">{story.about.stats.map(([n, label]) => <div key={label}><dt>{label}</dt><dd>{n}</dd></div>)}</dl>
          <dl className="chip-readout">
            <div><dt>{story.readout.die}</dt><dd><span data-count="1900" data-pad="4">1900</span> µm</dd></div>
            <div><dt>{story.readout.wires}</dt><dd data-count="5781" data-pad="4">5781</dd></div>
            <div><dt>{story.readout.metals}</dt><dd data-count="3">3</dd></div>
            <div><dt>{story.readout.signal}</dt><dd className="chip-readout__live">{story.readout.live}</dd></div>
          </dl>
          <p className="chip-panel__more">{hero.lede}</p>
          <p className="chip-panel__links">
            <ChipLink href={`/${locale}/programs`}>{hero.primary} <span aria-hidden="true">→</span></ChipLink>
            <ChipLink href={`/${locale}/about`}>{hero.secondary} <span aria-hidden="true">→</span></ChipLink>
          </p>
        </Fragment>,
        <Fragment key="routing">
          <p className="chip-label">{story.design.kicker}</p>
          <h2>{emph(story.design.title)}</h2>
          <p className="chip-panel__body">{story.design.body}</p>
          <ol className="chip-rows">{story.design.rows.map(([title, line], i) => <li key={title}>
            <i>{String(i + 1).padStart(2, "0")}</i><span><b>{title}</b><small>{line}</small></span>
          </li>)}</ol>
        </Fragment>,
        <Fragment key="wafer">
          <p className="chip-label">{story.process.kicker}</p>
          <h2>{emph(story.process.title)}</h2>
          <p className="chip-panel__body">{story.process.body}</p>
          <ol className="chip-steps">{story.process.steps.map(([name, value], i) => <li className="chip-step" key={name}>
            <span className="chip-step__box" aria-hidden="true" /><code>STEP {String(i + 1).padStart(2, "0")}</code><span>{name}</span><time>{value}</time>
          </li>)}</ol>
        </Fragment>,
      ]} />

      <div className={styles.below}>
        {/* one plate under the sections and the footer; it comes up out of the first screen's ground */}
        <div className="chip-ground" aria-hidden="true"><div className="st-body" /></div>
        <section className={styles.work} aria-labelledby="work-title">
          <h2 id="work-title">{text.title}</h2>
          <div className={styles.doors}>
            <article className={`st-sheet ${styles.door}`}>
              <Image className="st-thumb" src="/images/projects/mychip-package.webp" alt="" width={1200} height={800} sizes="(max-width: 900px) 100vw, 640px" />
              <div className={styles.text}>
                <h3><ChipLink href={`/${locale}/programs/chip-design`}>{text.projects}</ChipLink></h3>
                <p>{text.projectsLead}</p>
                <ul className={styles.chips}>{designs.map(([name, chips]) => {
                  const { part, label } = progress(chips, locale);
                  return <li key={name}><b>{name}</b><i aria-hidden="true"><i style={{ width: `${part * 100}%` }} /></i><span>{label.split(" · ").map((words, i, all) => <span key={words}>{words}{i < all.length - 1 && " · "}</span>)}</span></li>;
                })}</ul>
              </div>
            </article>
            <article className={`st-sheet ${styles.door}`}>
              {papers[0]?.thumb
                // eslint-disable-next-line @next/next/no-img-element -- a file of the club's storage, already made for this size
                ? <img className={`st-thumb ${styles.sheet}`} src={papers[0].thumb} alt="" loading="lazy" />
                : <span className={`st-thumb ${styles.blank}`} aria-hidden="true" />}
              <div className={styles.text}>
                <h3><ChipLink href={`/${locale}/papers`}>{text.papers}</ChipLink></h3>
                <p>{text.papersLead}</p>
                {papers.length
                  ? <ul className={styles.papers}>{papers.slice(0, 2).map((paper) => <li key={paper.slug}>
                    <span>{text.kind[paper.kind]} · <time dateTime={paper.date}>{paper.date.replaceAll("-", ".")}</time></span>
                    <b>{paper.title}</b>
                    {paper.venue && <small>{paper.venue}</small>}
                  </li>)}</ul>
                  : <p className={styles.none}>{text.noPapers}</p>}
              </div>
            </article>
          </div>
        </section>
        <section className={styles.flagship} aria-labelledby="flagship-title">
          <h2 id="flagship-title">{flagship.title[locale]}</h2>
          <p>{flagship.short[locale]}</p>
          <FlagshipCards locale={locale} />
        </section>
        {plan.goals.length > 0 && <section className={styles.plan} aria-labelledby="plan-title">
          <div>
            <p className={styles.term}>{plan.term[locale]}</p>
            <h2 id="plan-title">{text.plan}</h2>
            <p>{plan.lead[locale]}</p>
            <p className={styles.legend} aria-hidden="true"><span>{text.isSet}</span>{plan.goals.some((goal) => !goal.isSet) && <span data-open>{text.isOpen}</span>}</p>
          </div>
          <ol className="st-sheet">{plan.goals.map((goal) => <li key={goal.what.ko} data-open={!goal.isSet || undefined}>
            <span>{goal.when[locale]}</span>
            <div><h3>{goal.what[locale]}{!goal.isSet && <span className="sr-only"> ({text.isOpen})</span>}</h3><p>{goal.note[locale]}</p></div>
          </li>)}</ol>
        </section>}
        <UpcomingSchedule locale={locale} />
      </div>
    </main>
    <footer className={styles.foot}>
      <span>© SNU SemiCon · {school}</span>
      <span>Made by <a href="https://github.com/Dojaegyum" target="_blank" rel="noreferrer">Dojaegyum<span className="sr-only">{text.newTab}</span></a></span>
      <span className={styles.contact}>
        <a href="mailto:snusemiconductor@gmail.com">snusemiconductor@gmail.com</a>
        <a href="https://www.instagram.com/snu.ssc/" target="_blank" rel="noreferrer">Instagram @snu.ssc<span className="sr-only">{text.newTab}</span></a>
      </span>
    </footer>
  </HomeReveal>;
}
