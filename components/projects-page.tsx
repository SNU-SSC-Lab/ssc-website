import Link from "next/link";
import { ProjectBoard, type ProjectBoardProps } from "@/components/project-board";
import { Page, PageBody, PageHead } from "@/components/steel";
import { WorkTabs } from "@/components/work-tabs";
import { board, checkOrder, chipEntries, commonPins, overview, projects, STEPS, SUBMISSION_SOURCE, timeline, type Project, type ProjectEntry, type Text, type Track } from "@/data/projects";
import { drawingFont } from "@/lib/fonts";
import { projectDrawing } from "@/lib/project-drawings";
import type { Locale } from "@/lib/site-data";
import styles from "./projects.module.css";

// The MyChip project (/programs/chip-design/mychip-2026-fall): the test board, how far each chip is, the picked chip,
// the dates. A server component on purpose: the data file also holds each number's source path and a hidden member list,
// and neither may reach the browser. project-board.tsx gets finished panels and plain words, and only picks between them.

const TRACKS: Record<Track, { name: string; title: Text; tones: number[] }> = {
  "v-core": { name: "V-Core", title: { ko: "V-Core · 영상 연산 칩", en: "V-Core · image-processing chips" }, tones: [1, 2, 3, 4] },
  "p-core": { name: "P-Core", title: { ko: "P-Core · 전원 기준 회로 칩", en: "P-Core · power-reference chips" }, tones: [1, 3, 4] },
};

function Drawing({ locale, name, alt }: { locale: Locale; name: string; alt: string }) {
  return <div className={`st-drawing ${styles.drawing}`} role="img" aria-label={alt} dangerouslySetInnerHTML={{ __html: projectDrawing(name, locale) }} />;
}

function PanelHead({ locale, code, stage, title, intro }: { locale: Locale; code: string; stage: Text; title: string; intro: string }) {
  return <>
    <div className={styles.panelTop}><p className={styles.code}>{code}</p><p className={styles.stage}>{stage[locale]}</p></div>
    <h3>{title}</h3>
    <p className={styles.intro}>{intro}</p>
  </>;
}

function Metrics({ locale, metrics }: { locale: Locale; metrics: { label: Text; value: Text; note: Text }[] }) {
  return <dl className={styles.metrics}>
    {metrics.map((m) => <div key={m.label.en}><dt>{m.label[locale]}</dt><dd><b>{m.value[locale]}</b><small>{m.note[locale]}</small></dd></div>)}
  </dl>;
}

/** While no chip is picked: the six on one board, and two folded lists for who wants to know more. */
function WholePanel({ locale }: { locale: Locale }) {
  const ko = locale === "ko";
  return <>
    <div className={styles.split}>
      <Drawing locale={locale} name="all" alt={board.alt[locale]} />
      <div className={styles.about}>
        <PanelHead locale={locale} code={board.code[locale]} stage={board.stage} title={board.title[locale]} intro={board.intro[locale]} />
        <Metrics locale={locale} metrics={board.metrics} />
      </div>
    </div>
    <div className={styles.folds}>
      <details>
        <summary>{ko ? "공통 13핀" : "The 13 common pins"}</summary>
        <ul className={styles.pins}>
          {commonPins.map((pin) => <li key={pin.name}><code>{pin.name}</code><span>{pin.dir === "in" ? "IN" : "OUT"}</span><span>{pin.desc[locale]}</span></li>)}
        </ul>
      </details>
      <details>
        <summary>{ko ? "칩 하나를 검사하는 순서" : "The order a chip is checked in"}</summary>
        <p>{ko ? "먼저 Python으로 ‘정답’을 계산하는 모델을 만들고, 팀이 설계를 바꿀 때마다 회로가 그 정답과 비트 단위로 같은지 자동으로 확인합니다."
          : "A Python model computes the right answer first. Every time a team changes its design, the circuit is checked automatically and has to match it bit for bit."}</p>
        <ol className={styles.checks}>{checkOrder.map((step) => <li key={step.title.en}><b>{step.title[locale]}</b><span>{step.desc[locale]}</span></li>)}</ol>
      </details>
    </div>
  </>;
}

function ChipPanel({ locale, project }: { locale: Locale; project: Project }) {
  const ko = locale === "ko";
  const team = ko ? `팀원 ${project.memberCount}명` : `${project.memberCount} members`;
  return <div className={styles.split}>
    <figure className={styles.plate}>
      <Drawing locale={locale} name={project.id} alt={project.diagram.alt[locale]} />
      <figcaption>{project.diagram.basis[locale]}</figcaption>
    </figure>
    <div className={styles.about}>
      <PanelHead locale={locale} code={`${TRACKS[project.track].name} · ${project.code} · ${team}`} stage={project.stage.label}
        title={ko ? project.title_ko : project.title_en} intro={ko ? project.intro_ko : project.intro_en} />
      <Metrics locale={locale} metrics={project.metrics} />
    </div>
  </div>;
}

type Pair = Project & { pair: NonNullable<Project["pair"]> };

/** Two chips of one specification: both drawings, how each was made, and their results in one table. */
function PairPanel({ locale, name, stage, chips }: { locale: Locale; name: string; stage: Text; chips: Pair[] }) {
  const ko = locale === "ko", [first] = chips;
  // the rows both have come first; a number only one chip has keeps its row, with a dash for the other
  const labels = [...new Map(chips.flatMap((chip) => chip.metrics).map((m) => [m.label.en, m])).values()];
  const has = (label: string) => chips.filter((chip) => chip.metrics.some((m) => m.label.en === label)).length;
  const rows = [
    { label: ko ? "회로 구성" : "Structure", cells: chips.map((chip) => chip.pair.structure[locale]) },
    ...labels.sort((a, b) => has(b.label.en) - has(a.label.en)).map((m) => ({
      label: m.label[locale], note: m.note[locale], cells: chips.map((chip) => chip.metrics.find((own) => own.label.en === m.label.en)?.value[locale] ?? "—"),
    })),
    { label: ko ? "팀원" : "Members", cells: chips.map((chip) => (ko ? `${chip.memberCount}명` : `${chip.memberCount} members`)) },
  ];
  return <div className={styles.pair}>
    <PanelHead locale={locale} code={`${TRACKS[first.track].name} · ${name}`} stage={stage} title={ko ? first.title_ko : first.title_en} intro={ko ? first.intro_ko : first.intro_en} />
    <div className={styles.halves}>
      {chips.map((chip) => <section key={chip.id} className={styles.half} aria-label={chip.pair.name}>
        <div className={styles.halfTop}><h4>{chip.pair.name}</h4><span>{chip.stage.label[locale]}</span></div>
        <Drawing locale={locale} name={chip.id} alt={chip.diagram.alt[locale]} />
        <ol className={styles.flow} aria-label={ko ? `${chip.pair.name} 설계 과정` : `How ${chip.pair.name} was made`}>
          {STEPS[chip.track].map((step, i) => <li key={step.en}><span>{step[locale]}</span><b>{chip.pair.flow[i][locale]}</b></li>)}
        </ol>
      </section>)}
    </div>
    <p className={styles.basis}>{first.diagram.basis[locale]}</p>
    <div className={styles.scroll}>
      <table className={styles.results}>
        <caption>{ko ? "두 칩의 결과" : "Results of the two chips"}</caption>
        <thead><tr><th scope="col">{ko ? "항목" : "Item"}</th>{chips.map((chip) => <th key={chip.id} scope="col">{chip.pair.name}</th>)}</tr></thead>
        <tbody>{rows.map((row) => <tr key={row.label}>
          <th scope="row">{row.label}{"note" in row && <small>{row.note}</small>}</th>
          {row.cells.map((cell, i) => <td key={chips[i].id}>{cell}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
  </div>;
}

export function ProjectsPage({ locale, project }: { locale: Locale; project: ProjectEntry }) {
  const ko = locale === "ko";
  const byId = (id: string) => projects.find((p) => p.id === id)!;
  const { process, service, progress, students, advisor } = overview.facts;

  const tracks: ProjectBoardProps["tracks"] = (Object.keys(TRACKS) as Track[]).map((track) => ({
    title: TRACKS[track].title[locale],
    steps: STEPS[track].map((step) => step[locale]),
    rows: chipEntries.filter((entry) => entry.track === track).map((entry) => {
      const { stage } = byId(entry.chips[0]), last = STEPS[track].length - 1;
      return {
        id: entry.id, name: entry.name, short: entry.short[locale],
        cells: STEPS[track].map((_, i) => i > stage.step ? { text: ko ? "남음" : "To do" }
          : { tone: TRACKS[track].tones[i], text: i === last ? stage.result[locale] : ko ? "완료" : "Done" }),
      };
    }),
  }));

  const panels: ProjectBoardProps["panels"] = [
    { id: null, title: board.title[locale], node: <WholePanel locale={locale} /> },
    ...chipEntries.map(({ id, name, chips, stage }) => {
      const members = chips.map(byId), pair = members.filter((chip): chip is Pair => chip.pair !== undefined);
      return { id, title: name, node: pair.length > 1 ? <PairPanel locale={locale} name={name} stage={stage} chips={pair} /> : <ChipPanel locale={locale} project={members[0]} /> };
    }),
  ];

  return <Page locale={locale} path={`/programs/chip-design/${project.slug}`}>
    <PageHead id="projects-title" above={<WorkTabs locale={locale} current="projects" />}
      crumb={<><Link className={styles.back} href={`/${locale}/programs/chip-design`}>{ko ? "프로젝트" : "Projects"}</Link> / {project.name}</>}
      title={`${project.name} ${project.term[locale]}`} lead={project.summary[locale]}
      spec={[process, service, progress, students, advisor].map(({ k, v }) => [k[locale], v[locale]])} />
    <PageBody className={`st-stack ${styles.body} ${drawingFont.variable}`}>
      <ProjectBoard locale={locale} tracks={tracks} panels={panels} chipNames={Object.fromEntries(projects.map((p) => [p.id, p.code]))}
        disclaimer={ko
          ? `단계와 수치는 모두 설계 단계의 시뮬레이션·합성·검증 도구 결과이며, 실리콘 측정값이 아닙니다. 모아팹 심사 통과는 ${SUBMISSION_SOURCE.ko} 기준입니다.`
          : `Every step and number is a design-stage result from simulation, synthesis or a verification tool, not a silicon measurement. That the chips passed the MPW review was ${SUBMISSION_SOURCE.en}.`} />

      <section className={`st-sheet ${styles.sheet}`} aria-labelledby="pj-timeline-title">
        <h2 id="pj-timeline-title">{ko ? "진행 일정" : "Timeline"}</h2>
        <ol className={styles.timeline}>
          {timeline.map((item, i) => <li key={item.when.en} className={i === timeline.length - 1 ? styles.ahead : undefined}><b>{item.when[locale]}</b><span>{item.what[locale]}</span></li>)}
        </ol>
      </section>
    </PageBody>
  </Page>;
}
