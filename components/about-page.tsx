import { Draw } from "@/components/draw";
import { LineFigure } from "@/components/line-figures";
import { Page, PageBody, PageHead } from "@/components/steel";
import { RecruitmentCta } from "@/components/recruitment-cta";
import { ScrollWords } from "@/components/scroll-words";
import { namedMembers } from "@/lib/member-directory.mjs";
import { landing, type Locale } from "@/lib/landing-data";
import { getPrograms } from "@/lib/program-data";
import { memberGroups } from "@/lib/site-data";
import styles from "./content.module.css";

// About, written like the first page of a datasheet: a spec block, a manifesto that lights up as you read,
// and how we work as numbered rows (no cards).
export function AboutPage({ locale }: { locale: Locale }) {
  const home = landing[locale];
  const members = memberGroups.filter((g) => g.key !== "past").reduce((n, g) => n + namedMembers(g.members).length, 0);
  const programs = getPrograms(locale).length;
  const ko = locale === "ko";
  const copy = ko
    ? { title: "함께 배우고, 만들고, 연결합니다.", summary: "SNU SemiCon은 반도체를 더 깊이 탐구하고 직접 설계하며 성장하는 서울대학교 학생 커뮤니티입니다.",
        values: "함께하는 방식", mission: "처음 질문부터 깊은 고민까지",
        missionBody: "처음 시작하는 사람의 질문부터 깊어진 기술적 고민까지, 서로 다른 관점을 연결해 한 단계 더 나아갑니다.",
        spec: [["ORGANIZATION", "SNU SemiCon · 서울대학교"], ["AREAS", "Circuit Design · Process & Device"], ["MEMBERS", String(members)], ["PROGRAMS", String(programs).padStart(2, "0")]] }
    : { title: "Learn, build, and connect together.", summary: "SNU SemiCon is a Seoul National University student community for exploring semiconductors, designing with intent, and growing together.",
        values: "How we work", mission: "Beyond majors and experience levels",
        missionBody: "From first questions to deeper technical challenges, we connect different perspectives and help one another take the next step.",
        spec: [["ORGANIZATION", "SNU SemiCon · Seoul National University"], ["AREAS", "Circuit Design · Process & Device"], ["MEMBERS", String(members)], ["PROGRAMS", String(programs).padStart(2, "0")]] };

  return <Page locale={locale} path="/about">
    <PageHead id="about-title" title={landing[locale].nav.about} lead={<><strong>{copy.title}</strong><br />{copy.summary}</>} spec={copy.spec} />
    <PageBody className="st-stack">
      <section className={`st-sheet ${styles.manifesto}`} aria-label={ko ? "선언문" : "Manifesto"}>
        <ScrollWords text={home.about.description} />
      </section>
      <section className="st-sheet" aria-labelledby="about-values-title">
        <h2 id="about-values-title" className={styles.title}>{copy.values}</h2>
        <ol className={styles.trio}>{home.about.values.map((v, i) => <li key={v.title}>
          <Draw><LineFigure name={(["layers", "die", "board"] as const)[i % 3]} /></Draw>
          <h3>{v.title}</h3>
          <p>{v.description}</p>
        </li>)}</ol>
      </section>
      <section className="st-sheet" aria-labelledby="about-mission-title">
        <h2 id="about-mission-title" className={styles.title}>{copy.mission}</h2>
        <p className={styles.quote}>{copy.missionBody}</p>
      </section>
      <RecruitmentCta locale={locale} />
    </PageBody>
  </Page>;
}
