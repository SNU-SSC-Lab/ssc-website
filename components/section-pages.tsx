"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { LineFigure, programFigure } from "@/components/line-figures";
import { Page, PageHead } from "@/components/steel";
import { landing, type Locale } from "@/lib/landing-data";
import { filterPrograms } from "@/lib/program-filter.mjs";
import { getPrograms } from "@/lib/program-data";
import { getHomeUiCopy } from "@/lib/home-ui-copy.mjs";

export function ProgramsPage({ locale }: { locale: Locale }) {
  const copy = landing[locale];
  const ui = getHomeUiCopy(locale);
  const [program, setProgram] = useState("All");
  const [active, setActive] = useState(0);
  const programs = getPrograms(locale);
  const filteredPrograms = filterPrograms(programs, program) as typeof programs;
  return <Page locale={locale} path="/programs">
        <PageHead id="programs-title" title={copy.programSection.title} lead={copy.programSection.description}
          spec={[["PROGRAMS", String(programs.length).padStart(2, "0")], ["CATEGORIES", copy.categories.slice(1).join(" · ")]]} />
        <section id="programs" className="section-v2 programs-v2">
          <div className="container">
            <div className="filter-row" aria-label={ui.programFilter}>
              {copy.categories.map((category) => (
                <button
                  key={category}
                  className={program === category ? "is-active" : ""}
                  aria-pressed={program === category}
                  onClick={() => { setProgram(category); setActive(0); }}
                >
                  {category}
                </button>
              ))}
            </div>
            {/* vertical tabs: the list on the left, a figure of the chip on the right that follows the pointer */}
            <div className="prog-split">
              <ol className="prog-list">
                {filteredPrograms.map((item, i) => (
                  <li key={item.slug}>
                    <Link className={`prog-row${i === Math.min(active, filteredPrograms.length - 1) ? " is-active" : ""}`} href={`/${locale}/programs/${item.slug}`}
                          onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)}>
                      <span className="prog-row__n">2.{i + 1}</span>
                      <span className="prog-row__body"><small>{item.category} · {item.tag}</small><b>{item.title}</b><span>{item.summary}</span></span>
                      <i aria-hidden="true">→</i>
                    </Link>
                  </li>
                ))}
              </ol>
              <figure className="prog-fig" aria-hidden="true">
                {filteredPrograms.map((item, i) => (
                  /* the program's own photo (program-data images[0]); until one exists, its line drawing */
                  <div key={item.slug} className={`prog-fig__panel${item.images?.[0] ? "" : " prog-fig__panel--empty"}${i === Math.min(active, filteredPrograms.length - 1) ? " is-active" : ""}`}>
                    {item.images?.[0]
                      ? <Image src={item.images[0].src} alt="" fill sizes="(max-width: 900px) 0px, 46vw" />
                      : programFigure[item.slug]
                        ? <LineFigure name={programFigure[item.slug]} />
                        : <span>{locale === "ko" ? "활동 사진 준비 중" : "Photo to come"}</span>}
                    <b>{item.index}</b>
                  </div>
                ))}
                <figcaption>Fig. 2.{Math.min(active, filteredPrograms.length - 1) + 1} — {filteredPrograms[Math.min(active, filteredPrograms.length - 1)]?.title}</figcaption>
              </figure>
            </div>
          </div>
        </section></Page>;
}
