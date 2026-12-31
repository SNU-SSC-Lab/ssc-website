"use client";

import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { Suspense, useRef, type MouseEvent, type ReactNode } from "react";
import outlines from "@/public/images/projects/mychip-board.json";
import type { Locale } from "@/lib/site-data";
import styles from "./projects.module.css";

type EntryId = string;
export type ProjectBoardProps = {
  locale: Locale;
  /** one table for each track; a cell without a tone is a step still to do */
  tracks: { title: string; steps: string[]; rows: { id: EntryId; name: string; short: string; cells: { tone?: number; text: string }[] }[] }[];
  /** made on the server; the one with id null is the whole board */
  panels: { id: EntryId | null; title: string; node: ReactNode }[];
  /** by chip, not by entry: Ternary8 has two on the board */
  chipNames: Record<string, string>;
  disclaimer: string;
};

const shapes = outlines.chips as Record<string, number[][]>;
const chipsOf = outlines.entries as Record<EntryId, string[]>;
const points = (chip: string) => shapes[chip].map(([x, y]) => `${x},${y}`).join(" ");
/** The shade over everything but the chips of one entry: the whole picture with their outlines cut out. */
const shade = (chips: string[]) => `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${chips.map((chip) => `${[...shapes[chip], shapes[chip][0]].map(([x, y]) => `${x}% ${y}%`).join(", ")}, 0 0`).join(", ")})`;
const area = (chip: string) => {
  const xs = shapes[chip].map(([x]) => x), ys = shapes[chip].map(([, y]) => y), left = Math.min(...xs), top = Math.min(...ys);
  return { left: `${left}%`, top: `${top}%`, width: `${Math.max(...xs) - left}%`, height: `${Math.max(...ys) - top}%` };
};

const text = {
  ko: { board: "시험 보드", boardAlt: "FPGA 시험기와 칩 여섯 개가 올라간 시험 보드의 3D 그림", caption: "시험 보드 예상 그림. 칩을 누르면 구조도와 결과가 나옵니다.", all: "전체 보기",
    more: "구조도와 결과", title: "칩별 진행 현황", lead: "칩 이름을 누르면 보드에서 그 칩이 켜지고 설명이 바뀝니다.", chip: "칩", shown: "설명 표시" },
  en: { board: "Test board", boardAlt: "3D picture of the test board with an FPGA tester and six chips on it", caption: "The planned test board. Press a chip to see its block diagram and results.", all: "Show all",
    more: "block diagram and results", title: "Progress of each chip", lead: "Press a chip's name to light it up on the board and read about it.", chip: "Chip", shown: "shown below" },
};

/** The picked chip is in the address (?chip=ternary8), so a link or the back button leads to it. The page is static and
 *  cannot know the address: it is made with no chip picked, and the browser reads the address. */
export function ProjectBoard(props: ProjectBoardProps) {
  return <Suspense fallback={<Board {...props} picked={null} />}><FromAddress {...props} /></Suspense>;
}

function FromAddress(props: ProjectBoardProps) {
  const chip = useSearchParams().get("chip");
  return <Board {...props} picked={chip && Object.hasOwn(chipsOf, chip) ? chip : null} />;
}

function Board({ locale, tracks, panels, chipNames, disclaimer, picked }: ProjectBoardProps & { picked: EntryId | null }) {
  const t = text[locale];
  const panel = useRef<HTMLDivElement>(null);
  const pick = (id: EntryId | null) => {
    if (id !== picked) window.history.pushState(null, "", id ? `?chip=${id}` : window.location.pathname);
  };
  const follow = (event: MouseEvent, id: EntryId) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;   // a new tab opens the same address
    event.preventDefault();
    pick(id);
    panel.current?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const lit = picked ? chipsOf[picked] : [];

  return <>
    <section aria-label={t.board}>
      <figure className={styles.board}>
        <div className={styles.picture}>
          <Image src="/images/projects/mychip-board.webp" alt={t.boardAlt} fill preload sizes="(max-width: 1280px) 100vw, 1200px" />
          {picked && <>
            <div className={styles.shade} style={{ clipPath: shade(lit) }} aria-hidden="true" />
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{lit.map((chip) => <polygon key={chip} points={points(chip)} vectorEffect="non-scaling-stroke" />)}</svg>
          </>}
          {Object.entries(chipsOf).flatMap(([id, chips]) => chips.map((chip) =>
            <a key={chip} className={styles.hot} style={area(chip)} href={`?chip=${id}`} aria-label={`${chipNames[chip]} ${t.more}`} aria-current={id === picked ? "true" : undefined}
              onClick={(event) => follow(event, id)} />))}
        </div>
        <figcaption>
          <span>{t.caption}</span>
          <button type="button" className="st-btn st-btn--small" aria-pressed={!picked} onClick={() => pick(null)}>{t.all}</button>
        </figcaption>
      </figure>
    </section>

    <section className={`st-sheet ${styles.sheet}`} aria-labelledby="pj-stage-title">
      <h2 id="pj-stage-title">{t.title}</h2>
      <p className={styles.hint}>{t.lead}</p>
      <div className={styles.tracks}>
        {tracks.map((track, i) => <div key={track.title}>
          <h3>{track.title}</h3>
          <div className={styles.scroll}>
            <table className={styles.steps}>
              <thead><tr><th scope="col">{t.chip}</th>{track.steps.map((step) => <th key={step} scope="col">{step}</th>)}</tr></thead>
              <tbody>{track.rows.map((row) => <tr key={row.id}>
                <th scope="row"><button type="button" aria-pressed={row.id === picked} onClick={() => pick(row.id)}><b>{row.name}</b><span>{row.short}</span></button></th>
                {row.cells.map((cell, step) => <td key={track.steps[step]}><div className="st-step" data-step={cell.tone ?? "left"}>
                  {cell.tone && <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 7.5 L5.5 11 L12 3" fill="none" stroke="currentColor" strokeWidth="2" /></svg>}
                  {cell.text}
                </div></td>)}
              </tr>)}</tbody>
            </table>
          </div>
          {i === tracks.length - 1 && <p className={styles.disclaimer}>{disclaimer}</p>}
        </div>)}
      </div>

      <p className="sr-only" role="status">{picked && `${panels.find((item) => item.id === picked)?.title} ${t.shown}`}</p>
      <div ref={panel} className={styles.panels} tabIndex={-1}>
        {panels.map((item) => <article key={item.id ?? "all"} className={`st-gun ${styles.panel}`} aria-label={item.title} hidden={item.id !== picked}>{item.node}</article>)}
      </div>
    </section>
  </>;
}
