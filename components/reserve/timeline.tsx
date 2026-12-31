"use client";

import { useState } from "react";
import styles from "@/app/[locale]/server/reserve/reserve.module.css";
import type { ReserveCopy } from "@/lib/reserve-copy";
import { DAY, dateToKst, kstMidnight, scheduleBounds } from "@/lib/reserve-model.mjs";
import type { Machine } from "@/lib/server/reserve-db";
import { Band, HOURS, Legend } from "./band";
import type { Fmt } from "./parts";

const WEEKS = 14;

/** Every program and the memory over one day or two weeks. */
export function Timeline({ copy, machine, now, fmt, pick, uses, onPickDay, focus }: {
  copy: ReserveCopy; machine: Machine; now: Date; fmt: Fmt; pick: { start: Date; end: Date } | null;
  uses: Set<string>; onPickDay: (day: Date) => void; focus: Date;
}) {
  const [view, setView] = useState<"day" | "weeks">("weeks");
  const [from, setFrom] = useState(() => kstMidnight(now)!);
  // follow the chosen start in day view, so the bars around it are on screen
  const focusDay = kstMidnight(focus)!.getTime();
  const [seenFocus, setSeenFocus] = useState(focusDay);
  if (focusDay !== seenFocus) {
    setSeenFocus(focusDay);
    if (view === "day") setFrom(new Date(focusDay));
  }

  const span = view === "day" ? DAY : WEEKS * DAY, step = view === "day" ? DAY : 7 * DAY;
  const first = scheduleBounds(now).from, to = new Date(from.getTime() + span);
  const isEmpty = machine.reservations.every((r) => new Date(r.starts_at) >= to || new Date(r.ends_at) <= from);
  const show = (next: typeof view, at: Date) => { setView(next); setFrom(kstMidnight(at)!); };

  return <>
    <div className={styles.between}>
      <div className={styles.chips} role="group" aria-label={copy.sections.schedule}>
        <button type="button" className={`st-chip ${styles.small}`} aria-pressed={view === "day"} onClick={() => show("day", focus)}>{copy.viewDay}</button>
        <button type="button" className={`st-chip ${styles.small}`} aria-pressed={view === "weeks"} onClick={() => show("weeks", now)}>{copy.viewTwoWeeks}</button>
      </div>
      <p className={styles.range} aria-live="polite">{fmt.day(from)} – {fmt.day(new Date(to.getTime() - 1))}</p>
      <div className={styles.chips}>
        <button type="button" className={`st-chip ${styles.small}`} onClick={() => setFrom(new Date(Math.max(first.getTime(), from.getTime() - step)))} disabled={from <= first} aria-label={copy.prev}>←</button>
        <button type="button" className={`st-chip ${styles.small}`} onClick={() => setFrom(kstMidnight(now)!)}>{copy.today}</button>
        <button type="button" className={`st-chip ${styles.small}`} onClick={() => setFrom(new Date(from.getTime() + step))} aria-label={copy.next}>→</button>
      </div>
    </div>
    <Band copy={copy} fmt={fmt} machine={machine} now={now} from={from} span={span} pick={pick} uses={uses}
      ticks={view === "day" ? HOURS : Array.from({ length: WEEKS }, (_, i) => {
        const at = new Date(from.getTime() + i * DAY);
        return <button key={i} type="button" className={styles.tickDay} data-today={dateToKst(at).day === dateToKst(now).day || undefined}
                       title={copy.startPick} onClick={() => onPickDay(at)}><span>{fmt.weekday(at)}</span>{fmt.date(at)}</button>;
      })} />
    <Legend copy={copy}><span><i className="st-slot" data-kind="choice" aria-hidden="true" />{copy.legendPick}</span></Legend>
    {isEmpty && <p className={styles.muted}>{copy.nothingBooked}</p>}
  </>;
}
