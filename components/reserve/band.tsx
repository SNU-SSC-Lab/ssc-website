"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { DAY, HOUR, scheduleRows } from "@/lib/reserve-model.mjs";
import { fill, type ReserveCopy } from "@/lib/reserve-copy";
import type { Machine, Reservation } from "@/lib/server/reserve-db";
import type { Fmt } from "./parts";
import styles from "./band.module.css";

type Bar = { id: string; mine: boolean; name: string | null; amount: number; starts_at: string; ends_at: string; lane: number; left: number; width: number };
type Row = { resource: string; capacity: number; lanes: number; bars: Bar[] };
type Period = { start: Date; end: Date };

type BandProps = {
  copy: ReserveCopy;
  fmt: Fmt;
  machine: Machine;
  now: Date;
  from: Date;
  span: number;                                      // ms that the band shows
  ticks: ReactNode[];                                // one over each of the equal columns
  pick?: Period | null;                              // the time that is being chosen, on the rows of `uses`
  uses?: Set<string>;
};

/** One row for each program and for the memory, with the reservations as bars on a line of time. */
export function Band({ copy, fmt, machine, now, from, span, ticks, pick, uses }: BandProps) {
  const rows = scheduleRows(machine.resources, machine.reservations, from, new Date(from.getTime() + span)) as Row[];
  const pos = (d: Date) => (d.getTime() - from.getTime()) / span;
  const [left, right] = pick ? [Math.max(0, pos(pick.start)), Math.min(1, pos(pick.end))] : [0, 0];
  const isNowHere = pos(now) >= 0 && pos(now) <= 1;

  // a phone shows a part of the band: at first the one with the present time
  const scroll = useRef<HTMLDivElement>(null), shown = `${from.getTime()} ${span}`, at = isNowHere ? pos(now) : 0;
  const start = useRef(at);
  useEffect(() => { start.current = at; });
  useEffect(() => {
    const box = scroll.current!;
    box.scrollLeft = start.current * (box.scrollWidth - 116) - 40;
  }, [shown]);

  return <div ref={scroll} className={styles.scroll}><div className={styles.band} style={{ "--columns": ticks.length } as CSSProperties}>
    <div className={styles.axis}>{ticks.map((tick, i) => <span key={i}>{tick}</span>)}</div>
    {rows.map(({ resource, capacity, lanes, bars }) => <div key={resource} className={styles.row} data-used={uses?.has(resource) || undefined}>
      <div className={styles.name}><b>{fmt.resource(resource)}</b><small>{resource === "ram_gib" ? fmt.amount(resource, capacity) : fill(copy.seats, { n: capacity })}</small></div>
      <div className={styles.track} style={{ "--lanes": lanes } as CSSProperties} data-single={lanes === 1 || undefined}>
        {bars.map((bar) => {
          const said = `${fmt.at(bar.starts_at)} → ${fmt.at(bar.ends_at)}${resource === "ram_gib" ? ` · ${fmt.amount(resource, bar.amount)}` : ""}${bar.name ? ` · ${bar.name}` : ""}`;
          return <span key={bar.id} className={`st-slot ${styles.bar}`} data-kind={bar.mine ? "mine" : "other"} role="img" title={said}
                       aria-label={`${bar.mine ? copy.legendMine : copy.legendOther} · ${said}`}
                       style={{ left: `${bar.left * 100}%`, width: `${bar.width * 100}%`, "--lane": bar.lane } as CSSProperties}>
            {bar.width < (bar.mine || resource === "ram_gib" ? .06 : .12) ? "" : resource === "ram_gib" ? fmt.amount(resource, bar.amount) : bar.mine ? copy.legendMine : `${fmt.time(bar.starts_at)}–${fmt.time(bar.ends_at)}`}
          </span>;
        })}
        {pick && uses?.has(resource) && right > 0 && left < 1 &&
          <span className={`st-slot ${styles.pick}`} data-kind="choice" aria-hidden="true" style={{ left: `${left * 100}%`, width: `${Math.max(right - left, .004) * 100}%` }} />}
        {isNowHere && <span className={styles.now} aria-hidden="true" style={{ left: `${pos(now) * 100}%` }} />}
      </div>
    </div>)}
  </div></div>;
}

/** The hours over a band of one day. */
export const HOURS = [0, 3, 6, 9, 12, 15, 18, 21];

/** One line of time for the day in the form: everything that is reserved on it, and the time that is being chosen. */
export function DayLine({ copy, fmt, reservations, day, pick }: { copy: ReserveCopy; fmt: Fmt; reservations: Reservation[]; day: Date; pick: Period | null }) {
  // scheduleRows gives bars that overlap lanes of their own, whatever they reserve
  const all = [...reservations, ...(pick ? [{ id: "pick", mine: false, name: null, bundle: "", starts_at: pick.start.toISOString(), ends_at: pick.end.toISOString() }] : [])];
  const [{ lanes, bars }] = scheduleRows([{ name: "day", capacity: 1 }], all.map((r) => ({ ...r, amounts: { day: 1 } })), day, new Date(day.getTime() + DAY)) as Row[];
  return <div className={styles.day} aria-hidden="true" style={{ "--lanes": lanes, "--columns": DAY / HOUR / 3 } as CSSProperties}>
    {bars.map((bar) => {
      const kind = bar.id === "pick" ? "choice" : bar.mine ? "mine" : "other";
      const text = kind === "choice" ? copy.plan.picked : kind === "mine" ? copy.legendMine : fmt.bundleName(all.find((r) => r.id === bar.id)!.bundle);
      return <span key={bar.id} className="st-slot" data-kind={kind} title={`${fmt.at(bar.starts_at)} → ${fmt.at(bar.ends_at)}${bar.name ? ` · ${bar.name}` : ""}`}
                   style={{ left: `${bar.left * 100}%`, width: `${bar.width * 100}%`, "--lane": bar.lane } as CSSProperties}>{text}</span>;
    })}
  </div>;
}

/** What the looks of the bars mean. */
export function Legend({ copy, children }: { copy: ReserveCopy; children?: ReactNode }) {
  return <p className={styles.legend}>
    <span><i className="st-slot" data-kind="mine" aria-hidden="true" />{copy.legendMine}</span>
    <span><i className="st-slot" data-kind="other" aria-hidden="true" />{copy.legendOther}</span>
    {children}
  </p>;
}
