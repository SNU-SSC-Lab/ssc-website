"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { equipmentAction } from "@/app/[locale]/server/equipment/actions";
import styles from "@/app/[locale]/server/equipment/equipment.module.css";
import type { EquipmentCopy } from "@/lib/equipment-copy";
import {
  addDays, boardNotes, choosePeriod, dayCount, dayParts, daysFrom, dayState, defaultReturnDay, equipmentActions, firstChoice,
  heldOn, isLate, readDay, startPeriod, type Period,
} from "@/lib/equipment-model.mjs";
import { fill } from "@/lib/reserve-copy";
import type { Board, Booking, EquipmentAnswer, Loan, Locker } from "@/lib/server/equipment-db";

type Fmt = ReturnType<typeof formatters>;
type Answer = { kind: string; result: string };
type Common = { copy: EquipmentCopy; locale: string; fmt: Fmt; isReady: boolean; onAnswer: (answer: Answer | null) => void };

const OK = new Set(["booked", "unchanged", "cancelled", "picked_up", "returned", "extended", "updated", "resolved"]);
/** The present return day sent as the new one extends nothing, so it must not look like a success. */
const isDone = ({ kind, result }: Answer) => OK.has(result) && !(kind === "extend" && result === "unchanged");
const NOTE = 500;                                                          // what ssc-db keeps of a free text

function formatters(copy: EquipmentCopy) {
  const day = (iso: string) => { const { m, d, weekday } = dayParts(iso); return fill(copy.dayFormat, { m, d, w: copy.weekdays[weekday] }); };
  return {
    day,
    short: (iso: string) => { const { m, d } = dayParts(iso); return `${m}/${d}`; },
    period: (from: string, to: string) => fill(copy.period, { from: day(from), to: day(to) }),
    range: (from: string, to: string) => `${day(from)}–${day(to)}`,
    case: (board: Board) => fill(copy.case, { label: board.case_label }),
    board: (board: Board) => `${board.model} ${fill(copy.case, { label: board.case_label })}`,
  };
}

const answerText = (copy: EquipmentCopy, { kind, result }: Answer) =>
  copy.results[`${kind}_${result}`] ?? copy.results[result] ?? copy.results.unreachable;

const noSubscription = () => () => {};

export function ServerEquipment({ data, copy, locale, owner, admin, members, version }: {
  data: EquipmentAnswer; copy: EquipmentCopy; locale: string; owner: boolean; admin: boolean;
  members: { id: string; name: string }[]; version: string;
}) {
  const router = useRouter();
  const [answer, setAnswer] = useState<Answer | null>(null);
  const fmt = useMemo(() => formatters(copy), [copy]);
  // False until the script has taken over the page. That render also puts the state back into a field that a browser filled in.
  const isReady = useSyncExternalStore(noSubscription, () => true, () => false);
  const common = { copy, locale, fmt, isReady, onAnswer: setAnswer };

  // the new reservation appears further up, with what comes next
  const isNew = answer?.kind === "reserve" && answer.result === "booked" && data.my_reservations.length > 0;
  useEffect(() => { if (isNew) document.getElementById("equipment-mine")?.scrollIntoView({ block: "center" }); }, [isNew]);

  return <div className={styles.screen}>
    {data.my_reservations.length > 0 && <section className="st-gun" aria-labelledby="equipment-mine">
      {data.my_reservations.map((loan, i) => <Mine key={loan.id} {...common} loan={loan} data={data} version={version} isFirst={i === 0} />)}
    </section>}
    <p className={answer ? `st-note ${styles.notice}` : "sr-only"} data-tone={answer && isDone(answer) ? "ok" : undefined} role="status">
      {answer && answerText(copy, answer)}
    </p>
    <section className="st-sheet" aria-labelledby="equipment-reserve">
      <div className={styles.head}>
        <h2 id="equipment-reserve">{copy.sections.reserve}</h2>
        <span>{fill(copy.today, { day: fmt.day(data.today) })}
          <button type="button" className="st-btn st-btn--small" onClick={() => { setAnswer(null); router.refresh(); }}>{copy.refresh}</button></span>
      </div>
      <p className={styles.lead}>{copy.rules}</p>
      <Reserve {...common} data={data} />
    </section>
    {owner && <section className="st-sheet" aria-labelledby="equipment-owner">
      <div className={styles.head}><h2 id="equipment-owner">{copy.sections.operator}</h2><span className="st-tag">{copy.operators}</span></div>
      <Organizer {...common} data={data} admin={admin} members={members} />
    </section>}
  </div>;
}

// ---------------------------------------------------------------- forms

type Values = Record<string, string | number>;

/** The fields of a form. After Back or in a reopened tab a browser fills in old values by their order, so none is read from the page. */
function useFields<Name extends string>(start: Record<Name, string>) {
  const [values, setValues] = useState(start);
  const field = (name: Name) => ({
    name, value: values[name],
    onChange: ({ target: { value } }: { target: { value: string } }) => setValues((now) => ({ ...now, [name]: value })),
  });
  return { values, field, clear: () => setValues(start) };
}

/**
 * Sends the target and the values it is given, and nothing that only stands in the page.
 * The UUID of a request that got no answer stays, so that sending it again is safe. Any answer of the DB ends it.
 */
function EquipmentForm({ copy, locale, isReady, onAnswer, kind, submit, look = "st-btn--small", target = {}, values = {}, summary, after, children, makeId = false }: Common & {
  kind: string; submit: string; look?: string; target?: Values; values?: Values; summary?: ReactNode; after?: ReactNode; children?: ReactNode; makeId?: boolean;
}) {
  const request = useRef({ signature: "", id: "" });
  const [, act, pending] = useActionState(async () => {
    const send = { ...target, ...values };
    if (makeId) {
      const signature = JSON.stringify(send);
      if (request.current.signature !== signature) request.current = { signature, id: crypto.randomUUID() };
      send.id = request.current.id;
    }
    let result = "unreachable";                                            // what stays when the answer gets lost on the way
    try {
      ({ result } = await equipmentAction(locale, kind, send));
    } catch (error) {
      unstable_rethrow(error);                                             // a redirect
    }
    onAnswer({ kind, result });
    if (result !== "unreachable") request.current = { signature: "", id: "" };
    return null;
  }, null);
  // What is chosen before the script is there never gets into the state. A press on a form without a field is safe: React sends it later.
  const isEarly = !isReady && Boolean(children);
  const button = <button type="submit" className={`st-btn ${look}`}>{pending ? copy.pending : submit}</button>;

  return <form action={act} autoComplete="off" onReset={(event) => event.preventDefault()} data-equipment-action={kind}>
    {Object.entries(target).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
    <fieldset disabled={pending || isEarly} aria-busy={isEarly} className={styles.fields}>
      {children}
      {summary ? <div className={styles.bar}><p role="status">{summary}</p>{button}</div> : button}
      {after}
    </fieldset>
  </form>;
}

function Field({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return <label className={wide ? `${styles.field} ${styles.wide}` : styles.field}><span>{label}</span>{children}</label>;
}

type Option = { id: string | number; text: string; off?: boolean };

/** When the chosen one leaves the list, nothing is chosen, and never its neighbour. */
function Choice({ copy, label, wide, options, value, ...field }: {
  copy: EquipmentCopy; label: string; wide?: boolean; options: Option[]; name: string; value: string | number;
  onChange: (event: { target: { value: string } }) => void;
}) {
  const listed = options.some((option) => String(option.id) === String(value) && !option.off);
  return <Field label={label} wide={wide}>
    <select {...field} className="st-field" value={listed ? value : ""} required>
      <option value="" disabled>{copy.choose}</option>
      {options.map((option) => <option key={option.id} value={option.id} disabled={option.off}>{option.text}</option>)}
    </select>
  </Field>;
}

/** One of two answers on the navy plate, both in sight. */
function Options({ label, options, value, ...field }: {
  label: string; options: Option[]; name: string; value: string; onChange: (event: { target: { value: string } }) => void;
}) {
  return <fieldset className={styles.options}>
    <legend>{label}</legend>
    <span>{options.map(({ id, text }) => <label key={id}>
      <input type="radio" {...field} value={id} checked={value === id} required />{text}
    </label>)}</span>
  </fieldset>;
}

const yesNo = ([yes, no]: string[]): Option[] => [{ id: "true", text: yes }, { id: "false", text: no }];
const boardOptions = (items: Board[], copy: EquipmentCopy, fmt: Fmt): Option[] => items.map((board) => ({
  id: board.id, off: Boolean(board.refusal), text: [fmt.board(board), ...boardNotes(board).map((note) => copy.notes[note])].join(" · "),
}));

function Status({ booking, copy, today }: { booking: Loan | Booking; copy: EquipmentCopy; today: string }) {
  return isLate(booking, today) ? <b className={styles.late}>{copy.overdue}</b> : copy.statuses[booking.status ?? ""];
}

// ---------------------------------------------------------------- my reservations

/** What is left of a loan, or until it. */
function leftText(copy: EquipmentCopy, { status, starts_on, ends_on }: Loan, today: string) {
  const [text, n] = status === "reserved" ? [starts_on > today ? copy.untilPickup : copy.pickupNow, dayCount(today, starts_on) - 1]
    : ends_on < today ? [copy.lateBy, dayCount(ends_on, today) - 1]
    : [ends_on === today ? copy.returnToday : copy.untilReturn, dayCount(today, ends_on) - 1];
  return fill(text[n === 1 ? 0 : 1], { n });
}

type Panel = "return" | "extend" | "cancel";

function Mine({ loan, data, version, isFirst, ...common }: Common & { loan: Loan; data: EquipmentAnswer; version: string; isFirst: boolean }) {
  const { copy, fmt } = common;
  const { today } = data;
  const [panel, setPanel] = useState<Panel | null>(null);
  const panelId = useId();
  const board = data.items.find((b) => b.id === loan.item_id);
  const actions = equipmentActions(loan, data.refusal);
  const total = dayCount(loan.starts_on, loan.ends_on), isOut = loan.status === "picked_up";
  const toggle = (name: Panel, text: string, look: string) =>
    <button type="button" className={`st-btn ${look}`} aria-expanded={panel === name} aria-controls={panel === name ? panelId : undefined}
      onClick={() => setPanel(panel === name ? null : name)}>{text}</button>;

  return <article className={styles.loan} data-loan={loan.id} aria-label={board && fmt.board(board)}>
    <div className={styles.loan__top}>
      <div className={styles.loan__what}>
        <div className={styles.state}>
          {isFirst && <h2 id="equipment-mine" className="st-label">{copy.sections.mine}</h2>}
          <span data-late={isLate(loan, today) || undefined}>{isLate(loan, today) ? copy.overdue : copy.statuses[loan.status]}</span>
        </div>
        <p className={styles.board}>{board && fmt.board(board)}</p>
        <p className={styles.period}>{fmt.period(loan.starts_on, loan.ends_on)}</p>
        {/* a day each; an assignment of months would leave no room between them */}
        {total <= 31 && <div className={styles.days} aria-hidden="true">
          {daysFrom(loan.starts_on, total).map((day) => <i key={day} data-gone={(isOut && day <= today) || undefined} />)}
        </div>}
        <p className={styles.span}>
          <span>{copy.marks.start} {fmt.short(loan.starts_on)}</span><b>{leftText(copy, loan, today)}</b><span>{copy.marks.end} {fmt.day(loan.ends_on)}</span>
        </p>
        {loan.pickup_until && <p className={styles.pickup}>
          {loan.pickup_refusal && <><b>{copy.pickupRefusals[loan.pickup_refusal]}</b> · </>}{fill(copy.pickupUntil, { day: fmt.day(loan.pickup_until) })}
        </p>}
      </div>
      {loan.locker_available && <LockerView key={version} loan={loan} copy={copy} />}
    </div>
    <div className={styles.actions}>
      {actions.includes("pickup") && <EquipmentForm {...common} kind="pickup" submit={copy.pickup} look="st-btn--bright" target={{ id: loan.id }} />}
      {actions.includes("cancel") && toggle("cancel", copy.cancel, "st-btn--ghost")}
      {actions.includes("return") && toggle("return", copy.return, "st-btn--bright")}
      {actions.includes("extend") && <>{toggle("extend", copy.extend, "st-btn--ghost")}<p>{copy.extendHint}</p></>}
    </div>
    {panel && actions.includes(panel) && <div id={panelId} className={styles.panel}>
      {panel === "return" && <Return {...common} loan={loan} />}
      {panel === "extend" && <Extend {...common} loan={loan} board={board} />}
      {panel === "cancel" && <>
        <p>{copy.cancelAsk}</p>
        <div className={styles.confirm}>
          <EquipmentForm {...common} kind="cancel" submit={copy.cancelNow} look="st-btn--bright" target={{ id: loan.id }} />
          <button type="button" className="st-btn st-btn--ghost" onClick={() => setPanel(null)}>{copy.close}</button>
        </div>
      </>}
    </div>}
  </article>;
}

function Return({ loan, ...common }: Common & { loan: Loan }) {
  const { copy } = common;
  const { values, field } = useFields({ has_cable: "", usable: "", note: "" });
  const isBroken = values.usable === "false";
  return <EquipmentForm {...common} kind="return" submit={copy.returnNow} look="st-btn--bright" target={{ id: loan.id }} values={{ ...values, note: isBroken ? values.note : "" }}>
    <Options label={copy.cable} options={yesNo(copy.cableChoices)} {...field("has_cable")} />
    <Options label={copy.usable} options={yesNo(copy.usableChoices)} {...field("usable")} />
    {isBroken && <Field label={copy.returnNote} wide><textarea {...field("note")} className="st-field" rows={1} maxLength={NOTE} required /></Field>}
  </EquipmentForm>;
}

/** The day that was sent stays in the field. The next suggestion there would extend twice on a second press. */
function Extend({ loan, board, ...common }: Common & { loan: Loan; board?: Board }) {
  const { copy } = common;
  const { values, field } = useFields({ ends_on: defaultReturnDay(addDays(loan.ends_on, 1), board?.reservations ?? []) });
  return <EquipmentForm {...common} kind="extend" submit={copy.extendNow} look="st-btn--bright" target={{ id: loan.id }} values={values}>
    <Field label={copy.newEnd}><input type="date" className="st-field" {...field("ends_on")} required /></Field>
  </EquipmentForm>;
}

/** The only place that asks for the locker. It hides again after a minute, and when the page is refreshed, left or put in the background. */
function LockerView({ loan, copy }: { loan: Loan; copy: EquipmentCopy }) {
  const fetching = useRef<AbortController | null>(null);
  const [locker, setLocker] = useState<Locker | null>(null);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const hide = () => { fetching.current?.abort(); setLocker(null); };
    const visibility = () => { if (document.hidden) hide(); };
    window.addEventListener("pagehide", hide);
    window.addEventListener("popstate", hide);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      fetching.current?.abort();
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("popstate", hide);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  useEffect(() => {
    if (!locker) return;
    const timer = window.setTimeout(() => setLocker(null), 60_000);
    return () => window.clearTimeout(timer);
  }, [locker]);
  async function show() {
    const request = new AbortController();
    fetching.current = request;
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(`/api/equipment/locker/${loan.id}`, { cache: "no-store", credentials: "same-origin", signal: request.signal });
      const data = await response.json();
      if (request.signal.aborted) return;
      if (response.ok && data.locker) setLocker(data.locker);
      else setMessage(answerText(copy, { kind: "show", result: data.result }));
    } catch {
      if (!request.signal.aborted) setMessage(answerText(copy, { kind: "show", result: "unreachable" }));
    } finally {
      setPending(false);
    }
  }

  return <div className={styles.locker}>
    <div className={styles.locker__head}>
      <h3>{copy.locker}</h3>
      <button type="button" className="st-btn st-btn--ghost" disabled={pending} aria-expanded={Boolean(locker)}
        onClick={() => (locker ? setLocker(null) : void show())}>
        {pending ? copy.pending : locker ? copy.hide : copy.show}
      </button>
    </div>
    <dl>
      <div><dt>{copy.location}</dt><dd>{locker ? locker.location : copy.masked}</dd></div>
      <div><dt>{copy.passcode}</dt><dd>{locker ? locker.passcode : <><span aria-hidden="true">••••</span><span className="sr-only">{copy.masked}</span></>}</dd></div>
    </dl>
    <p>{copy.lockerHint}</p>
    {message && <p role="status">{message}</p>}
  </div>;
}

// ---------------------------------------------------------------- a new reservation

function Reserve({ data, ...common }: Common & { data: EquipmentAnswer }) {
  const { copy, fmt } = common;
  const [period, setPeriod] = useState<Period>(() => firstChoice(data.items, data.today));
  if (data.refusal || data.items.every((b) => b.refusal)) return <>
    <p className={`st-note ${styles.refusal}`}>{data.refusal ? answerText(copy, { kind: "reserve", result: data.refusal }) : copy.noBoards}</p>
    <Calendar data={data} copy={copy} fmt={fmt} />
  </>;

  const { starts_on, ends_on } = period;
  const board = data.items.find((b) => b.id === period.item && !b.refusal);
  const isWhole = board && readDay(starts_on) && readDay(ends_on) && starts_on <= ends_on;
  const choose = (next: Period) => { setPeriod(next); common.onAnswer(null); };
  const setStart = (day: string) => choose(readDay(day) ? startPeriod(board, day) : { ...period, starts_on: day });
  const days = isWhole ? dayCount(starts_on, ends_on) : 0;

  return <EquipmentForm {...common} kind="reserve" submit={copy.reserve} look="st-btn--primary" makeId values={{ item: period.item, starts_on, ends_on }} summary={isWhole
    ? <><span>{fmt.board(board)}</span> · <span>{fmt.period(starts_on, ends_on)} · {fill(copy.days[days === 1 ? 0 : 1], { n: days })}</span></>
    : copy.noChoice} after={<Calendar data={data} copy={copy} fmt={fmt} period={board && period} onPick={(picked, day) => choose(choosePeriod(period, picked, day))} />}>
    <Choice copy={copy} label={copy.board} name="item" wide options={boardOptions(data.items, copy, fmt)} value={period.item}
      onChange={(e) => choose(startPeriod(data.items.find((b) => String(b.id) === e.target.value), readDay(starts_on) ?? data.today))} />
    <Field label={copy.from}><input type="date" name="starts_on" className="st-field" value={starts_on} onChange={(e) => setStart(e.target.value)} required /></Field>
    <Field label={copy.to}>
      <input type="date" name="ends_on" className="st-field" value={ends_on} onChange={(e) => choose({ ...period, ends_on: e.target.value, choosingEnd: false })} required />
    </Field>
    <p className={styles.hint}>{copy.hint} <span>{copy.hintKeys}</span></p>
  </EquipmentForm>;
}

/** 28 days of every board. With onPick the free cells are buttons: one stop for Tab, and the arrow keys go on from there. */
function Calendar({ data, copy, fmt, period, onPick }: {
  data: EquipmentAnswer; copy: EquipmentCopy; fmt: Fmt; period?: Period; onPick?: (board: Board, day: string) => void;
}) {
  const [at, setAt] = useState("");
  const days = daysFrom(data.today, 28);
  const rows = data.items.map((board) => ({
    board, cells: days.map((day) => ({ day, key: `${board.id}:${day}`, state: dayState(board, day, data.today) })),
  }));
  const free = rows.flatMap((row) => row.cells.filter((cell) => cell.state === "free").map((cell) => cell.key));
  const stop = [at, `${period?.item}:${period?.starts_on}`].find((key) => free.includes(key)) ?? free[0];

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const here = (event.target as HTMLElement).closest<HTMLElement>("[data-day]");
    const along = { ArrowLeft: -1, ArrowRight: 1 }[event.key], across = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!here || !(along ?? across) || event.altKey || event.ctrlKey || event.metaKey) return;     // Alt+Left is the browser's Back
    event.preventDefault();
    const line = [...event.currentTarget.querySelectorAll<HTMLElement>(along ? `[data-item="${here.dataset.item}"]` : `[data-day="${here.dataset.day}"]`)];
    line[line.indexOf(here) + (along ?? across ?? 0)]?.focus();
  }

  return <div className={styles.table}>
    <div className={styles.calendar} tabIndex={0} role="region" aria-label={copy.calendar} onKeyDown={onKeyDown}>
      <table>
        <thead><tr>
          <th scope="col">{copy.board}</th>
          {days.map((day, i) => {
            const { m, d, weekday } = dayParts(day);
            return <th key={day} scope="col" data-sunday={weekday === 0 || undefined}>
              <span>{(i === 0 || d === 1) && fill(copy.month, { m: copy.months[m - 1] })}</span>{d}<small>{copy.weekdays[weekday]}</small>
            </th>;
          })}
        </tr></thead>
        <tbody>{rows.map(({ board, cells }) => <tr key={board.id}>
          <th scope="row"><small>{board.model}</small>{fmt.case(board)}{boardNotes(board).map((note) => <small key={note} data-note>{copy.notes[note]}</small>)}</th>
          {cells.map(({ day, key, state }) => {
            const chosen = Boolean(onPick) && period?.item === board.id && day >= period.starts_on && day <= period.ends_on;
            const isStart = chosen && day === period?.starts_on, isEnd = chosen && day === period?.ends_on;
            const name = heldOn(board, day, data.today).find((r) => r.name)?.name;        // only an owner gets names
            return <td key={day} className="st-slot" data-kind={state === "free" && chosen ? "choice" : KINDS[state]} title={name ?? undefined}>
              {onPick && state === "free" ? <button type="button" data-item={board.id} data-day={day} tabIndex={key === stop ? 0 : -1}
                aria-pressed={chosen} onFocus={() => setAt(key)} onClick={() => onPick(board, day)}>
                <span className="sr-only">{fmt.board(board)} · {fmt.day(day)} · {copy.states.free} </span>
                {isStart && isEnd ? copy.marks.one : isStart ? copy.marks.start : isEnd ? copy.marks.end : null}
              </button> : <span className="sr-only">{copy.states[state]}{name && ` · ${name}`}</span>}
            </td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>
    <ul className={styles.legend}>
      {(["free", "other", "mine", "blocked"] as const).map((state) => <li key={state}><i className="st-slot" data-kind={KINDS[state] ?? "free"} />{copy.states[state]}</li>)}
      {onPick && <li><i className="st-slot" data-kind="choice" />{copy.chosen}</li>}
    </ul>
  </div>;
}

/** The look of a day in the table, as app/steel.css names them. */
const KINDS = { free: undefined, other: "other", mine: "mine", blocked: "off" };

// ---------------------------------------------------------------- the owners' part

function Organizer({ data, admin, members, ...common }: Common & {
  data: EquipmentAnswer; admin: boolean; members: { id: string; name: string }[];
}) {
  const { copy, fmt } = common;
  const [tool, setTool] = useState<"assign" | "locker" | null>(null);
  const button = (name: "assign" | "locker", text: string) =>
    <button type="button" className="st-btn st-btn--small" aria-expanded={tool === name} onClick={() => setTool(tool === name ? null : name)}>{text}</button>;
  return <>
    <div className={styles.boards}>
      {data.items.map((board) => <Fold key={`${board.id}:${board.updated_at}`} board={board.id} summary={<>
        <b>{fmt.case(board)}<small>{board.model}</small></b>
        <span>
          {board.reservations.map((r) => <small key={r.id}>{r.name} · {fmt.range(r.starts_on, r.ends_on)} · <Status booking={r} copy={copy} today={data.today} /></small>)}
          {(board.note || board.reservations.length === 0) && <small>{board.note || copy.noBooking}</small>}
          {!board.has_cable && <small>{copy.notes.no_cable}</small>}
        </span>
        <BoardTag board={board} copy={copy} today={data.today} />
      </>}>
        {board.reservations.map((r) => <Resolve key={`${r.id}:${r.status}`} {...common} booking={r} today={data.today} />)}
        <Correct {...common} board={board} />
      </Fold>)}
    </div>
    <div className={styles.tools}>{button("assign", copy.assign)}{admin && button("locker", copy.lockerSet)}</div>
    {tool === "assign" && <div className={styles.tool}>
      <p>{copy.assignHint}</p>
      <Assign {...common} data={data} members={members} />
    </div>}
    {admin && tool === "locker" && <div className={styles.tool}>
      <p>{copy.lockerSetHint}</p>
      <SetLocker {...common} />
    </div>}
  </>;
}

/** In a word where the board is: broken or gone, with somebody, or free to be reserved. */
function BoardTag({ board, copy, today }: { board: Board; copy: EquipmentCopy; today: string }) {
  const out = board.reservations.find((r) => r.status === "picked_up");
  const isOff = board.condition !== "available", isOverdue = Boolean(out && isLate(out, today));
  return <span className="st-tag" data-tone={isOff || isOverdue ? "warn" : undefined}>
    {isOff ? copy.conditions[board.condition] : isOverdue ? copy.overdue : out ? copy.statuses.picked_up : copy.conditions.available}
  </span>;
}

/** Its forms are made when it is first opened. All of them at once would double the page of an owner. */
function Fold({ summary, board, children }: { summary: ReactNode; board: number; children: ReactNode }) {
  const details = useRef<HTMLDetailsElement>(null);
  const [wasOpen, setWasOpen] = useState(false);
  const look = () => setWasOpen((before) => before || Boolean(details.current?.open));
  useEffect(look, []);                                                     // opened before the script was there
  return <details ref={details} className={styles.fold} onToggle={look} data-board={board}>
    <summary>{summary}</summary>
    {wasOpen && <div>{children}</div>}
  </details>;
}

function Assign({ data, members, ...common }: Common & { data: EquipmentAnswer; members: { id: string; name: string }[] }) {
  const { copy, fmt } = common;
  const { values, field } = useFields({ member: "", item: "", starts_on: data.today, ends_on: defaultReturnDay(data.today, []), reason: "" });
  return <EquipmentForm {...common} kind="assign" submit={copy.assign} makeId values={values}>
    <Choice copy={copy} label={copy.member} options={members.map(({ id, name }) => ({ id, text: name }))} {...field("member")} />
    <Choice copy={copy} label={copy.board} options={boardOptions(data.items, copy, fmt)} {...field("item")} />
    <Field label={copy.from}><input type="date" className="st-field" {...field("starts_on")} required /></Field>
    <Field label={copy.to}><input type="date" className="st-field" {...field("ends_on")} required /></Field>
    <Field label={copy.reason}><input className="st-field" {...field("reason")} maxLength={NOTE} required /></Field>
  </EquipmentForm>;
}

function Correct({ board, ...common }: Common & { board: Board }) {
  const { copy } = common;
  const { values, field } = useFields({
    condition: board.condition, has_cable: String(board.has_cable), asset_code: board.asset_code ?? "", note: board.note ?? "",
  });
  return <EquipmentForm {...common} kind="update" submit={copy.save} target={{ item: board.id, updated_at: board.updated_at ?? "" }} values={values}>
    <Choice copy={copy} label={copy.state} options={Object.entries(copy.conditions).map(([id, text]) => ({ id, text }))} {...field("condition")} />
    <Choice copy={copy} label={copy.cable} options={yesNo(copy.cableChoices)} {...field("has_cable")} />
    <Field label={copy.asset}><input className="st-field" {...field("asset_code")} maxLength={200} /></Field>
    <Field label={copy.note}><textarea className="st-field" {...field("note")} rows={1} maxLength={NOTE} /></Field>
  </EquipmentForm>;
}

/** Never shows the present values, and empties itself after every answer. No password field: a browser would offer to save the number. */
function SetLocker(common: Common) {
  const { copy } = common;
  const { values, field, clear } = useFields({ location: "", passcode: "" });
  return <EquipmentForm {...common} onAnswer={(answer) => { clear(); common.onAnswer(answer); }} kind="locker" submit={copy.lockerSave} values={values}>
    <Field label={copy.location}><input className="st-field" {...field("location")} maxLength={200} spellCheck={false} required /></Field>
    <Field label={copy.passcode}><input {...field("passcode")} className={`st-field ${styles.masked}`} maxLength={200} spellCheck={false} required /></Field>
  </EquipmentForm>;
}

/** Ends somebody's reservation: cancelled before the pickup, returned or lost after it. */
function Resolve({ booking, today, ...common }: Common & { booking: Booking; today: string }) {
  const { copy, fmt } = common;
  const isWaiting = booking.status === "reserved";
  const { values, field } = useFields({ action: isWaiting ? "cancel" : "return", has_cable: "", reason: "" });
  return <div className={styles.resolve}>
    <p><strong>{booking.name}</strong> · {fmt.period(booking.starts_on, booking.ends_on)} · <Status booking={booking} copy={copy} today={today} /></p>
    <EquipmentForm {...common} kind="resolve" submit={isWaiting ? copy.cancel : copy.action} target={{ id: booking.id ?? "" }} values={values}>
      {!isWaiting && <Choice copy={copy} label={copy.action} options={[{ id: "return", text: copy.takeBack }, { id: "lost", text: copy.lost }]} {...field("action")} />}
      {values.action === "return" && <Choice copy={copy} label={copy.cable} options={yesNo(copy.cableChoices)} {...field("has_cable")} />}
      <Field label={copy.reason}><input className="st-field" {...field("reason")} maxLength={NOTE} required /></Field>
    </EquipmentForm>
  </div>;
}
