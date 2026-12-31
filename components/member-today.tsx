"use client";

import Link from "next/link";
import { Band, HOURS, Legend } from "@/components/reserve/band";
import { MineControls } from "@/components/reserve/mine";
import { useDbClock, useFormatters, type Action } from "@/components/reserve/parts";
import { fill, type ReserveCopy } from "@/lib/reserve-copy";
import { DAY, kstMidnight, phaseOf } from "@/lib/reserve-model.mjs";
import type { Machine, MachinesAnswer } from "@/lib/server/reserve-db";
import styles from "@/app/[locale]/server/home.module.css";

type Props = {
  locale: string;
  copy: ReserveCopy;
  words: { today: string; next: string; now: string };
  data: MachinesAnswer;
  machine: Machine;
  changeEnd: Action;
  cancel: Action;
};

/** The member's next reservation on the navy plate, and what the PC has reserved today. One answer of the DB, one clock. */
export function MemberToday({ locale, copy, words, data, machine, changeEnd, cancel }: Props) {
  const now = useDbClock(data.now);
  const fmt = useFormatters(copy, machine.resources);
  const next = data.my_reservations.filter((r) => phaseOf(r, now) !== "done").sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
  const today = kstMidnight(now)!;
  const book = <Link className="st-btn st-btn--bright" prefetch={false} href={`/${locale}/server/reserve`}>{copy.sections.reserve}</Link>;

  return <>
    <section className={`st-gun ${styles.next}`} aria-labelledby="home-next">
      <div>
        <h2 id="home-next" className="st-label">{next && phaseOf(next, now) === "running" ? copy.runningTitle : words.next}</h2>
        <p className={styles.when}>{next ? fmt.span(next.starts_at, next.ends_at, now) : copy.myEmpty}</p>
        {next && <p className="st-muted">{machine.name} · {fmt.what(next)}</p>}
      </div>
      {next ? <MineControls key={next.id} locale={locale} copy={copy} item={next} now={now} fmt={fmt} changeEnd={changeEnd} cancel={cancel} lead={book} />
        : <div className={styles.book}>{book}</div>}
    </section>

    <section className="st-sheet" aria-labelledby="home-pc">
      <div className={styles.head}>
        <h2 id="home-pc">{fill(words.today, { machine: machine.name })}</h2>
        <Legend copy={copy}><span><i className={styles.nowMark} aria-hidden="true" />{fill(words.now, { t: fmt.time(now) })}</span></Legend>
      </div>
      {!machine.open && <p className="st-note">{copy.machineClosed}{machine.closed_reason && ` · ${machine.closed_reason}`}</p>}
      <Band copy={copy} fmt={fmt} machine={machine} now={now} from={today} span={DAY} ticks={HOURS} />
    </section>
  </>;
}
