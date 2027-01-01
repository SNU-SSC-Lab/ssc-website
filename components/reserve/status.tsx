"use client";

import { useEffect, useMemo, useState } from "react";
import styles from "@/app/[locale]/server/reserve/reserve.module.css";
import { fill, type ReserveCopy } from "@/lib/reserve-copy";
import { DAY, HOUR, amountsFor, bundlesFor, ceilSlot, dateToKst, isStale, kstToDate, phaseOf } from "@/lib/reserve-model.mjs";
import type { Machine, MachinesAnswer, Reservation, Seat } from "@/lib/server/reserve-db";
import { EndFields, ReasonForm } from "./fields";
import { Notice, ReserveHelp, answerText, keepFields, useAnswer, type Action, type Fmt } from "./parts";

const QUICK: Record<string, number> = { "2h": 2 * HOUR, "4h": 4 * HOUR, "8h": 8 * HOUR, "1d": DAY };

/** What the PC does now: free seats, running reservations with their takeover, and how much is really in use. */
export function Status({ locale, copy, data, machine, isOperator, now, fmt, takeOver, opStopCalculation }: {
  locale: string; copy: ReserveCopy; data: MachinesAnswer; machine: Machine; isOperator: boolean; now: Date; fmt: Fmt;
  takeOver: Action; opStopCalculation: Action;
}) {
  const state = machine.state;
  const ramRes = machine.resources.find((r) => r.name === "ram_gib");
  const running = machine.reservations.filter((r) => phaseOf(r, now) === "running").sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const reservedRam = running.reduce((sum, r) => sum + Number(r.amounts.ram_gib ?? 0), 0);

  return <section className={`st-sheet ${styles.sheet}`} aria-labelledby="reserve-status">
    <div className={styles.between}>
      <h2 id="reserve-status">{copy.sections.status}</h2>
      <span className="st-tag" data-tone={machine.open ? undefined : "warn"}>{machine.name} · {machine.open ? copy.machineOpen : copy.machineClosed}</span>
    </div>
    {!machine.open && machine.closed_reason && <p className="st-note">{fill(copy.closedBecause, { reason: machine.closed_reason })}</p>}

    {isStale(state, now) || !state ? <p className="st-note" role="status">{copy.stale}</p> : <ul className={styles.seats} aria-label={copy.seatsTitle}>
      {machine.resources.filter((r) => r.name !== "ram_gib").map(({ name, capacity }) => {
        const held = state.seats.filter((s) => s.resource === name), free = Math.max(0, capacity - held.length);
        return <li key={name}>
          <div className={styles.between}>
            <b>{fmt.resource(name)}</b>
            <span className={styles.seat}>
              {free === 0 ? copy.seatNone : `${capacity > 1 ? `${fmt.amount(name, free)} ` : ""}${copy.seatFree}`}
              <span aria-hidden="true">{Array.from({ length: capacity }, (_, i) => <i key={i} className="st-slot" data-kind={!held[i] ? undefined : held[i].holder === "me" ? "mine" : "other"} />)}</span>
            </span>
          </div>
          {held.map((seat, i) => <SeatLine key={`${seat.linux_account}-${i - held.findIndex((s) => s.linux_account === seat.linux_account)}`}
            locale={locale} copy={copy} fmt={fmt} machine={machine.id} seat={seat} isOperator={isOperator} opStopCalculation={opStopCalculation} />)}
        </li>;
      })}
    </ul>}

    <div className={styles.label}><h3>{copy.runningTitle}</h3><ReserveHelp locale={locale} copy={copy.help} topic="takeover" /></div>
    {running.length === 0 ? <p className={styles.muted}>{copy.runningEmpty}</p> : <ul className={styles.running}>
      {running.map((r) => <RunningRow key={r.id} locale={locale} copy={copy} data={data} machine={machine} reservation={r} now={now} fmt={fmt} takeOver={takeOver} />)}
    </ul>}

    {!isStale(state, now) && state && <>
      <h3>{copy.usageTitle}</h3>
      <Meter label={copy.cpu} value={state.cpu_percent} max={100} text={`${Math.round(state.cpu_percent)}%`} />
      <Meter label={copy.ram} value={state.ram_used_gib} max={state.ram_total_gib} text={`${state.ram_used_gib.toFixed(1)} / ${state.ram_total_gib} GiB`} />
      {ramRes && <Meter label={copy.reserved} value={reservedRam} max={ramRes.capacity} text={`${reservedRam} / ${ramRes.capacity} GiB`} />}
      <p className={styles.muted}>{copy.usageNote} · {fill(copy.sampled, { t: fmt.time(state.sampled_at) })}</p>
    </>}
  </section>;
}

function RunningRow({ locale, copy, data, machine, reservation, now, fmt, takeOver }: {
  locale: string; copy: ReserveCopy; data: MachinesAnswer; machine: Machine; reservation: Reservation; now: Date;
  fmt: Fmt; takeOver: Action;
}) {
  const bundles = useMemo(() => bundlesFor(machine.bundles, machine.resources), [machine.bundles, machine.resources]);
  const ramRes = machine.resources.find((r) => r.name === "ram_gib");
  const initialBundle = bundles.find((b) => b.key === reservation.bundle) ?? bundles[0];

  const [open, setOpen] = useState(false);
  const [bundleKey, setBundleKey] = useState(initialBundle?.key ?? "");
  const bundle = bundles.find((b) => b.key === bundleKey) ?? bundles[0];
  const [ram, setRam] = useState(initialBundle?.ram ?? 0);
  const [end, setEnd] = useState(() => dateToKst(ceilSlot(new Date(new Date(data.now).getTime() + 2 * HOUR))));
  const [reqId, setReqId] = useState(() => crypto.randomUUID());
  const [state, action, pending] = useAnswer(takeOver);

  const [handled, setHandled] = useState(0);
  if (state && state.at !== handled) {
    setHandled(state.at);
    if (["asked", "booked", "unchanged", "id_taken"].includes(state.answer.result)) {
      setReqId(crypto.randomUUID());
    }
    if (["asked", "booked", "unchanged"].includes(state.answer.result)) {
      setOpen(false);
    }
  }

  const endAt = kstToDate(end.day, end.time);
  const amounts = bundle ? amountsFor(bundle, ram) : {};

  function openForm() {
    const def = bundles.find((b) => b.key === reservation.bundle) ?? bundles[0];
    if (def) {
      setBundleKey(def.key);
      setRam(def.ram);
    }
    setEnd(dateToKst(ceilSlot(new Date(now.getTime() + 2 * HOUR))));
    setOpen(true);
  }
  function pickBundle(key: string) {
    const next = bundles.find((b) => b.key === key);
    if (!next) return;
    setBundleKey(key);
    setRam(next.ram);
  }

  // the planner's "request a takeover" link lands here (#run-<id>) and opens this form
  useEffect(() => {
    const anchor = `#run-${reservation.id}`;
    const onHash = () => { if (window.location.hash === anchor && reservation.can_take_over) openForm(); };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  });

  return <li id={`run-${reservation.id}`}>
    <div className={styles.between}>
      <b>{reservation.mine ? copy.legendMine : reservation.name ?? copy.otherMember} · {fmt.bundleName(reservation.bundle)}</b>
      {reservation.takeover_closes_at && <span className="st-tag" data-tone="warn">
        {copy.takeOverPending} · {fill(copy.takeOverUntil, { t: fmt.time(reservation.takeover_closes_at) })}
      </span>}
    </div>
    <p className={styles.muted}>{fmt.span(reservation.starts_at, reservation.ends_at, now)} · {fmt.amounts(reservation.amounts)}</p>
    {reservation.takeover_closes_at && <p className={styles.muted}>{reservation.mine ? copy.takeOverAskedNote : copy.takeOverWaitingNote}</p>}
    {reservation.can_take_over && !open && <button type="button" className="st-btn st-btn--small" onClick={openForm}>{copy.takeOver}</button>}

    {reservation.can_take_over && open && bundle && <form action={action} onReset={keepFields} className={styles.form}>
      <p>{copy.takeOverExplain}</p>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="target" value={reservation.id} />
      <input type="hidden" name="id" value={reqId} />
      <input type="hidden" name="ends_at" value={endAt?.toISOString() ?? ""} />
      <input type="hidden" name="amounts" value={JSON.stringify(amounts)} />
      <div className={styles.fields}>
        <label>{copy.stepBundle}
          <select className="st-field" value={bundle.key} onChange={(e) => pickBundle(e.target.value)}>
            {bundles.map((b) => <option key={b.key} value={b.key}>{fmt.bundleName(b.key)}</option>)}
          </select>
        </label>
        {ramRes && <label>{copy.stepMemory} ({copy.gib})
          <input className="st-field" type="number" min={1} max={ramRes.per_reservation} value={ram}
            onChange={(e) => setRam(Math.max(1, Math.min(ramRes.per_reservation, Math.round(Number(e.target.value)) || 1)))} />
        </label>}
        <EndFields copy={copy} end={end} min={dateToKst(now).day} onChange={setEnd} />
      </div>
      <div className={styles.chips} role="group" aria-label={copy.quick}>
        {copy.quickItems.filter(([key]) => key in QUICK).map(([key, label]) =>
          <button key={key} type="button" className={`st-chip ${styles.small}`} onClick={() => setEnd(dateToKst(new Date(ceilSlot(now).getTime() + QUICK[key])))}>{label}</button>)}
      </div>
      <div className={styles.actions}>
        <button type="submit" className="st-btn st-btn--small st-btn--primary" disabled={pending || !endAt}>{copy.takeOverSubmit}</button>
        <button type="button" className="st-btn st-btn--small" onClick={() => setOpen(false)}>{copy.takeOverKeep}</button>
      </div>
    </form>}

    <Notice text={answerText(copy, fmt, state, { max: data.my_waiting_max }, "takeover")} state={state} />
  </li>;
}

function SeatLine({ locale, copy, fmt, machine, seat, isOperator, opStopCalculation }: {
  locale: string; copy: ReserveCopy; fmt: Fmt; machine: string; seat: Seat; isOperator: boolean; opStopCalculation: Action;
}) {
  const [confirming, setConfirming] = useState(false);
  const [state, action, pending] = useAnswer(opStopCalculation);
  const [handled, setHandled] = useState(0);
  if (state && state.at !== handled) {
    setHandled(state.at);
    if (state.answer.result === "asked") setConfirming(false);
  }
  const showAccount = isOperator && seat.linux_account && seat.linux_account !== seat.holder_name;

  return <>
    <div className={`${styles.between} ${styles.holder}`}>
      <span>
        {seat.holder === "me" ? copy.seatMe : copy.seatOther}
        {seat.holder_name ? ` · ${seat.holder_name}` : ""}
        {showAccount ? ` (${seat.linux_account})` : ""}
      </span>
      {seat.idle_minutes > 0 && <span className="st-tag">{fill(copy.seatIdle, { t: fmt.duration(seat.idle_minutes) })}</span>}
      {seat.can_stop === true && !confirming && <button type="button" className="st-btn st-btn--small" onClick={() => setConfirming(true)}>{copy.opStopCalc}</button>}
    </div>
    {seat.can_stop === true && confirming && <ReasonForm locale={locale} copy={copy} action={action} pending={pending} explain={copy.opStopExplain} submit={copy.opStopSubmit}
      hidden={{ machine, account: seat.linux_account ?? "" }} onClose={() => setConfirming(false)} />}
    <Notice text={answerText(copy, fmt, state, {}, "stop")} state={state} />
  </>;
}

function Meter({ label, value, max, text }: { label: string; value: number; max: number; text: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return <div className={styles.meter}>
    <div className={styles.between}><span>{label}</span><b>{text}</b></div>
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-valuetext={text}><span style={{ width: `${pct}%` }} /></div>
  </div>;
}
