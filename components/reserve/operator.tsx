"use client";

import { useState } from "react";
import styles from "@/app/[locale]/server/reserve/reserve.module.css";
import { fill, type ReserveCopy } from "@/lib/reserve-copy";
import { phaseOf } from "@/lib/reserve-model.mjs";
import type { Machine, Reservation } from "@/lib/server/reserve-db";
import { ReasonForm } from "./fields";
import { Notice, answerText, useAnswer, type Action, type Fmt } from "./parts";

type Common = { locale: string; copy: ReserveCopy; now: Date; fmt: Fmt; opCancel: Action };

/** Every running and coming reservation, for the operators, who may end one with a reason. */
export function OperatorReservations({ machine, ...common }: Common & { machine: Machine }) {
  const { copy, now } = common;
  const live = machine.reservations.filter((r) => phaseOf(r, now) !== "done").sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  return <section className={`st-sheet ${styles.sheet}`} aria-labelledby="reserve-operator">
    <h2 id="reserve-operator">{copy.sections.operator}</h2>
    {live.length === 0 ? <p className={styles.muted}>{copy.opAllEmpty}</p> : <ul className={styles.rows} aria-label={copy.opAllTitle}>
      {live.map((r) => <OperatorRow key={r.id} reservation={r} {...common} />)}
    </ul>}
  </section>;
}

function OperatorRow({ locale, copy, reservation, now, fmt, opCancel }: Common & { reservation: Reservation }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useAnswer(opCancel);
  const [handled, setHandled] = useState(0);
  if (state && state.at !== handled) {
    setHandled(state.at);
    if (["cancelled", "unchanged"].includes(state.answer.result)) setOpen(false);
  }

  return <li>
    <div className={styles.operatorRow}>
      <span className="st-tag">{phaseOf(reservation, now) === "running" ? copy.running : copy.waiting}</span>
      <b>{reservation.name ?? copy.otherMember}</b>
      <span className={styles.muted}>{fmt.span(reservation.starts_at, reservation.ends_at, now)} · {fmt.what(reservation)}</span>
      {reservation.takeover_closes_at && <span className="st-tag" data-tone="warn">
        {copy.takeOverPending} · {fill(copy.takeOverUntil, { t: fmt.time(reservation.takeover_closes_at) })}
      </span>}
      {!open && <button type="button" className="st-btn st-btn--small" onClick={() => setOpen(true)}>{copy.opCancel}</button>}
    </div>
    {open && <ReasonForm locale={locale} copy={copy} action={action} pending={pending} explain={copy.opCancelExplain} submit={copy.opCancelSubmit}
      hidden={{ id: reservation.id }} onClose={() => setOpen(false)} />}
    <Notice text={answerText(copy, fmt, state)} state={state} />
  </li>;
}
