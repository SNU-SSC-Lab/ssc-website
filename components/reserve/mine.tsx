"use client";

import { useState, type ReactNode } from "react";
import styles from "@/app/[locale]/server/reserve/reserve.module.css";
import type { ReserveCopy } from "@/lib/reserve-copy";
import { HOUR, dateToKst, kstToDate, minutesBetween, phaseOf } from "@/lib/reserve-model.mjs";
import type { MyReservation } from "@/lib/server/reserve-db";
import { EndFields } from "./fields";
import { Notice, OK, answerText, keepFields, useAnswer, type Action, type Fmt } from "./parts";

type Own = { locale: string; copy: ReserveCopy; now: Date; fmt: Fmt; changeEnd: Action; cancel: Action };

/** The member's running and coming reservations. */
export function Mine({ items, ...own }: Own & { items: MyReservation[] }) {
  const { copy, now, fmt } = own;
  const live = items.filter((r) => phaseOf(r, now) !== "done").sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  return <section className={`st-sheet ${styles.sheet}`} aria-labelledby="reserve-mine">
    <h2 id="reserve-mine">{copy.sections.mine}</h2>
    {live.length === 0 ? <p className={styles.muted}>{copy.myEmpty}</p> : <ul className={styles.rows}>
      {live.map((r) => <li key={r.id}>
        <div className={styles.between}>
          <b className={styles.when19}>{fmt.span(r.starts_at, r.ends_at, now)}</b>
          <span className="st-tag">{phaseOf(r, now) === "running" ? copy.running : copy.waiting}</span>
        </div>
        <p className={styles.muted}>{fmt.what(r)} · {fmt.duration(minutesBetween(new Date(r.starts_at), new Date(r.ends_at)))}</p>
        <MineControls item={r} {...own} />
      </li>)}
    </ul>}
  </section>;
}

/** Change the end, end now or cancel. On the navy plate of the home `lead` comes first, and the hour buttons are left out. */
export function MineControls({ locale, copy, item, now, fmt, changeEnd, cancel, lead }: Own & { item: MyReservation; lead?: ReactNode }) {
  const isRunning = phaseOf(item, now) === "running", onPlate = lead !== undefined;
  const [mode, setMode] = useState<"idle" | "edit" | "cancel" | "end">("idle");
  const [end, setEnd] = useState(() => dateToKst(new Date(item.ends_at)));
  const [endState, endAction, endPending] = useAnswer(changeEnd);
  const [cancelState, cancelAction, cancelPending] = useAnswer(cancel);
  const last = [endState, cancelState].filter(Boolean).sort((a, b) => b!.at - a!.at)[0] ?? null;
  const [handled, setHandled] = useState(0);
  if (last && last.at !== handled) {
    setHandled(last.at);
    if (OK.has(last.answer.result)) setMode("idle");
  }
  const newEnd = kstToDate(end.day, end.time);
  const isPast = newEnd !== null && newEnd <= now; // the DB would end a running reservation at once
  const pending = endPending || cancelPending;
  const [plain, primary] = onPlate ? ["st-btn st-btn--ghost", "st-btn st-btn--bright"] : ["st-btn st-btn--small", "st-btn st-btn--small st-btn--primary"];
  const ids = <><input type="hidden" name="locale" value={locale} /><input type="hidden" name="id" value={item.id} /></>;
  const close = <button type="button" className={plain} onClick={() => setMode("idle")}>{copy.no}</button>;

  /** One hour less or more, at once. Never an end that has passed, because that would end a running reservation. */
  const hour = (by: 1 | -1) => {
    const at = new Date(new Date(item.ends_at).getTime() + by * HOUR);
    return <button className={plain} type="submit" name="ends_at" value={at.toISOString()} disabled={pending || at <= now || at <= new Date(item.starts_at)}
                   aria-label={by < 0 ? copy.hourLessName : copy.hourMoreName}>{by < 0 ? copy.hourLess : copy.hourMore}</button>;
  };

  return <div className={onPlate ? styles.onPlate : undefined}>
    {(mode === "idle" || onPlate) && <div className={styles.actions}>
      {lead}
      {!onPlate && <form action={endAction} className={styles.hoursBy}>{ids}{hour(-1)}{hour(1)}</form>}
      {mode === "idle" && <>
        <button type="button" className={plain} disabled={pending} onClick={() => { setEnd(dateToKst(new Date(item.ends_at))); setMode("edit"); }}>{copy.changeEnd}</button>
        {isRunning
          ? <button type="button" className={plain} disabled={pending} onClick={() => setMode("end")}>{copy.endNow}</button>
          : <button type="button" className={plain} disabled={pending} onClick={() => setMode("cancel")}>{copy.cancel}</button>}
      </>}
    </div>}

    {mode === "edit" && <form action={endAction} onReset={keepFields} className={styles.form}>
      {ids}
      <input type="hidden" name="ends_at" value={newEnd?.toISOString() ?? ""} />
      <div className={styles.fields}><EndFields copy={copy} end={end} min={dateToKst(now).day} onChange={setEnd} /></div>
      {isPast && <p role="status">{copy.plan.why.past}</p>}
      <div className={styles.actions}><button type="submit" className={primary} disabled={pending || !newEnd || isPast}>{copy.save}</button>{close}</div>
    </form>}

    {mode === "end" && <form action={endAction} className={styles.form}>
      <p>{copy.endConfirm}</p>
      {ids}
      <input type="hidden" name="ends_at" value="now" />
      <div className={styles.actions}><button type="submit" className={primary} disabled={pending}>{copy.yes}</button>{close}</div>
    </form>}

    {mode === "cancel" && <form action={cancelAction} className={styles.form}>
      <p>{copy.cancelConfirm}</p>
      {ids}
      <div className={styles.actions}><button type="submit" className={primary} disabled={pending}>{copy.yes}</button>{close}</div>
    </form>}

    <Notice text={answerText(copy, fmt, last)} state={last} />
  </div>;
}
