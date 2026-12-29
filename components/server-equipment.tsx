"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useActionState, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { equipmentAction } from "@/app/[locale]/server/equipment/actions";
import styles from "@/app/[locale]/server/equipment/equipment.module.css";
import shared from "@/app/[locale]/server/records/records.module.css";
import { Section } from "@/components/records";
import type { EquipmentCopy } from "@/lib/equipment-copy";
import {
  addDays, boardNotes, choosePeriod, dayCount, dayParts, daysFrom, dayState, defaultReturnDay, equipmentActions, firstChoice,
  heldOn, isLate, readDay, startPeriod, type Period,
} from "@/lib/equipment-model.mjs";
import { fill } from "@/lib/reserve-copy";
import type { Board, Booking, EquipmentAnswer, Loan, Locker } from "@/lib/server/equipment-db";

type Fmt = ReturnType<typeof formatters>;
type Answer = { kind: string; result: string };
type Common = { copy: EquipmentCopy; locale: string; fmt: Fmt; onAnswer: (answer: Answer | null) => void };

const OK = new Set(["booked", "unchanged", "cancelled", "picked_up", "returned", "extended", "updated", "resolved"]);
const PRIMARY = new Set(["reserve", "pickup"]);

function formatters(copy: EquipmentCopy) {
  const day = (iso: string) => { const { m, d, weekday } = dayParts(iso); return fill(copy.dayFormat, { m, d, w: copy.weekdays[weekday] }); };
  return {
    day,
    period: (from: string, to: string) => fill(copy.period, { from: day(from), to: day(to) }),
    case: (board: Board) => fill(copy.case, { label: board.case_label }),
    board: (board: Board) => `${board.model} ${fill(copy.case, { label: board.case_label })}`,
  };
}

const answerText = (copy: EquipmentCopy, { kind, result }: Answer) =>
  copy.results[`${kind}_${result}`] ?? copy.results[result] ?? copy.results.unreachable;

export function ServerEquipment({ data, copy, locale, owner, admin, members, version }: {
  data: EquipmentAnswer; copy: EquipmentCopy; locale: string; owner: boolean; admin: boolean;
  members: { id: string; name: string }[]; version: string;
}) {
  const router = useRouter();
  const [answer, setAnswer] = useState<Answer | null>(null);
  const fmt = useMemo(() => formatters(copy), [copy]);
  const common = { copy, locale, fmt, onAnswer: setAnswer };

  return <>
    <div className={styles.head}>
      <p>{fill(copy.today, { day: fmt.day(data.today) })}</p>
      <button type="button" className={shared.smallButton} onClick={() => { setAnswer(null); router.refresh(); }}>{copy.refresh}</button>
    </div>
    <p className={answer ? `${OK.has(answer.result) ? shared.ok : shared.alert} ${styles.notice}` : shared.srOnly} role="status">
      {answer && answerText(copy, answer)}
    </p>
    <Section label="1 / MINE" id="equipment-mine" title={copy.sections.mine}>
      {data.my_reservations.length === 0 ? <p className={shared.muted}>{copy.empty}</p> : <ul className={shared.rows}>
        {data.my_reservations.map((loan) => <Mine key={loan.id} {...common} loan={loan} data={data} version={version} />)}
      </ul>}
    </Section>
    <Section label="2 / RESERVE" id="equipment-reserve" title={copy.sections.reserve}>
      <Reserve {...common} data={data} />
    </Section>
    {owner && <Section label="3 / ORGANIZER" id="equipment-owner" title={copy.sections.operator}>
      <Organizer {...common} data={data} admin={admin} members={members} />
    </Section>}
  </>;
}

// ---------------------------------------------------------------- forms

/** The UUID of a request that got no answer stays, so that sending it again is safe. Any answer of the DB ends it. */
function EquipmentForm({ copy, locale, onAnswer, kind, submit, summary, children, makeId = false, reset = false }: Common & {
  kind: string; submit: string; summary?: ReactNode; children?: ReactNode; makeId?: boolean; reset?: boolean;
}) {
  const request = useRef({ signature: "", id: "" });
  const form = useRef<HTMLFormElement>(null);
  const [, act, pending] = useActionState(async (_: null, data: FormData) => {
    if (makeId) {
      const signature = JSON.stringify([...data.entries()]);
      if (request.current.signature !== signature) request.current = { signature, id: crypto.randomUUID() };
      data.set("id", request.current.id);
    }
    let result = "unreachable";                                            // what stays when the answer gets lost on the way
    try {
      ({ result } = await equipmentAction(data));
    } catch (error) {
      unstable_rethrow(error);                                             // a redirect
    }
    onAnswer({ kind, result });
    if (result !== "unreachable") request.current = { signature: "", id: "" };
    if (reset) form.current?.reset();
    return null;
  }, null);
  const button = <button type="submit" className={PRIMARY.has(kind) ? shared.smallPrimary : shared.smallButton}>
    {pending ? copy.pending : submit}
  </button>;

  return <form ref={form} action={act} onReset={reset ? undefined : (event) => event.preventDefault()} data-equipment-action={kind}>
    <Hidden name="locale" value={locale} />
    <Hidden name="kind" value={kind} />
    <fieldset disabled={pending} className={styles.fields}>
      {children}
      {summary ? <div className={styles.bar}><p role="status">{summary}</p>{button}</div> : button}
    </fieldset>
  </form>;
}

const Hidden = ({ name, value }: { name: string; value: string | number }) => <input type="hidden" name={name} value={value} />;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className={shared.field}><span>{label}</span>{children}</label>;
}

/** Its value is an ID. When that one leaves the list, nothing is chosen, and never its neighbour. */
function Choice({ copy, label, name, options, value, onChange }: {
  copy: EquipmentCopy; label: string; name: string; options: { id: string | number; text: string; off?: boolean }[];
  value: string | number; onChange: (value: string) => void;
}) {
  const listed = options.some((option) => String(option.id) === String(value) && !option.off);
  return <Field label={label}>
    <select name={name} value={listed ? value : ""} onChange={(event) => onChange(event.target.value)} required>
      <option value="" disabled>{copy.choose}</option>
      {options.map((option) => <option key={option.id} value={option.id} disabled={option.off}>{option.text}</option>)}
    </select>
  </Field>;
}

const boardOptions = (items: Board[], copy: EquipmentCopy, fmt: Fmt) => items.map((board) => ({
  id: board.id, off: Boolean(board.refusal), text: [fmt.board(board), ...boardNotes(board).map((note) => copy.notes[note])].join(" · "),
}));

function YesNo({ copy, label, name, choices, value }: { copy: EquipmentCopy; label: string; name: string; choices: string[]; value?: boolean }) {
  return <Field label={label}>
    <select name={name} defaultValue={value === undefined ? "" : String(value)} required>
      <option value="" disabled>{copy.choose}</option>
      <option value="true">{choices[0]}</option>
      <option value="false">{choices[1]}</option>
    </select>
  </Field>;
}

function Status({ booking, copy, today }: { booking: Loan | Booking; copy: EquipmentCopy; today: string }) {
  return isLate(booking, today) ? <b className={styles.late}>{copy.overdue}</b> : <span>{copy.statuses[booking.status ?? ""]}</span>;
}

// ---------------------------------------------------------------- my reservations

function Mine({ loan, data, version, ...common }: Common & { loan: Loan; data: EquipmentAnswer; version: string }) {
  const { copy, fmt } = common;
  const board = data.items.find((b) => b.id === loan.item_id);
  const actions = equipmentActions(loan, data.refusal);
  const nextEnd = defaultReturnDay(addDays(loan.ends_on, 1), board?.reservations ?? []);

  return <li className={styles.loan} data-loan={loan.id}>
    <div className={styles.head}>
      <strong>{board && fmt.board(board)}</strong>
      <Status booking={loan} copy={copy} today={data.today} />
    </div>
    <p>{fmt.period(loan.starts_on, loan.ends_on)}</p>
    {loan.pickup_until && <p className={shared.muted}>
      {loan.pickup_refusal && <><b>{copy.pickupRefusals[loan.pickup_refusal]}</b> · </>}{fill(copy.pickupUntil, { day: fmt.day(loan.pickup_until) })}
    </p>}
    {loan.locker_available && <LockerView key={version} loan={loan} copy={copy} />}
    {actions.includes("cancel") && <div className={styles.actions}>
      {actions.includes("pickup") && <EquipmentForm {...common} kind="pickup" submit={copy.pickup}><Hidden name="id" value={loan.id} /></EquipmentForm>}
      <EquipmentForm {...common} kind="cancel" submit={copy.cancel}><Hidden name="id" value={loan.id} /></EquipmentForm>
    </div>}
    {actions.includes("return") && <details>
      <summary>{copy.return}</summary>
      <EquipmentForm {...common} kind="return" submit={copy.return}>
        <Hidden name="id" value={loan.id} />
        <YesNo copy={copy} label={copy.cable} name="has_cable" choices={copy.cableChoices} />
        <YesNo copy={copy} label={copy.usable} name="usable" choices={copy.usableChoices} />
        <Field label={copy.returnNote}><textarea name="note" rows={1} maxLength={1000} /></Field>
      </EquipmentForm>
    </details>}
    {actions.includes("extend") && <details>
      <summary>{copy.extend}</summary>
      <p className={shared.muted}>{copy.extendHint}</p>
      <EquipmentForm key={loan.ends_on} {...common} kind="extend" submit={copy.extend}>
        <Hidden name="id" value={loan.id} />
        <Field label={copy.newEnd}><input name="ends_on" type="date" defaultValue={nextEnd} required /></Field>
      </EquipmentForm>
    </details>}
  </li>;
}

/** The only place that asks for the locker. It hides again when the page is refreshed, left or put in the background. */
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
      else setMessage(copy.results[data.result] ?? copy.results.hidden);
    } catch {
      if (!request.signal.aborted) setMessage(copy.results.unreachable);
    } finally {
      setPending(false);
    }
  }

  return <div className={styles.locker}>
    <strong>{copy.locker}</strong>
    {locker ? <dl>
      <div><dt>{copy.location}</dt><dd>{locker.location}</dd></div>
      <div><dt>{copy.passcode}</dt><dd>{locker.passcode}</dd></div>
    </dl> : <span className={shared.muted}>{copy.masked}</span>}
    <button type="button" className={shared.smallButton} disabled={pending} aria-expanded={Boolean(locker)}
      onClick={() => (locker ? setLocker(null) : void show())}>
      {pending ? copy.pending : locker ? copy.hide : copy.show}
    </button>
    <small>{copy.lockerHint}</small>
    {message && <p role="status">{message}</p>}
  </div>;
}

// ---------------------------------------------------------------- a new reservation

function Reserve({ data, ...common }: Common & { data: EquipmentAnswer }) {
  const { copy, fmt } = common;
  const [period, setPeriod] = useState<Period>(() => firstChoice(data.items, data.today));
  if (data.refusal || data.items.every((b) => b.refusal)) return <>
    <p className={shared.alert}>{data.refusal ? answerText(copy, { kind: "reserve", result: data.refusal }) : copy.noBoards}</p>
    <Calendar data={data} copy={copy} fmt={fmt} />
  </>;

  const { starts_on, ends_on } = period;
  const board = data.items.find((b) => b.id === period.item && !b.refusal);
  const isWhole = board && readDay(starts_on) && readDay(ends_on) && starts_on <= ends_on;
  const choose = (next: Period) => { setPeriod(next); common.onAnswer(null); };
  const setStart = (day: string) => choose(readDay(day) ? startPeriod(board, day) : { ...period, starts_on: day });
  const days = isWhole ? dayCount(starts_on, ends_on) : 0;
  // the new reservation appears further up, with what comes next
  const onAnswer = (answer: Answer | null) => {
    common.onAnswer(answer);
    if (answer?.result === "booked") document.getElementById("equipment-mine")?.scrollIntoView();
  };

  return <>
    <p className={shared.muted}>{copy.rules}</p>
    <EquipmentForm {...common} onAnswer={onAnswer} kind="reserve" submit={copy.reserve} makeId summary={isWhole
      ? <><span>{fmt.board(board)}</span> · <span>{fmt.period(starts_on, ends_on)} · {fill(copy.days[days === 1 ? 0 : 1], { n: days })}</span></>
      : copy.noChoice}>
      <Choice copy={copy} label={copy.board} name="item" options={boardOptions(data.items, copy, fmt)} value={period.item}
        onChange={(id) => choose(startPeriod(data.items.find((b) => String(b.id) === id), readDay(starts_on) ?? data.today))} />
      <Field label={copy.from}><input type="date" name="starts_on" value={starts_on} onChange={(e) => setStart(e.target.value)} required /></Field>
      <Field label={copy.to}>
        <input type="date" name="ends_on" value={ends_on} onChange={(e) => choose({ ...period, ends_on: e.target.value, choosingEnd: false })} required />
      </Field>
      <p className={styles.hint}>{copy.hint} <span>{copy.hintKeys}</span></p>
      <Calendar data={data} copy={copy} fmt={fmt} period={period} onPick={(picked, day) => choose(choosePeriod(period, picked, day))} />
    </EquipmentForm>
  </>;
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
    if (!here || !(along ?? across)) return;
    event.preventDefault();
    const line = [...event.currentTarget.querySelectorAll<HTMLElement>(along ? `[data-item="${here.dataset.item}"]` : `[data-day="${here.dataset.day}"]`)];
    line[line.indexOf(here) + (along ?? across ?? 0)]?.focus();
  }

  return <div className={styles.table}>
    <div className={styles.calendar} tabIndex={0} role="region" aria-label={copy.calendar} onKeyDown={onKeyDown}>
      <table>
        <thead><tr>
          <th scope="col">{copy.board}</th>
          {days.map((day) => { const { m, d, weekday } = dayParts(day); return <th key={day} scope="col">{m}/{d}<br />{copy.weekdays[weekday]}</th>; })}
        </tr></thead>
        {[...new Set(data.items.map((board) => board.model))].map((model) => <tbody key={model}>
          <tr><th colSpan={days.length + 1} scope="rowgroup"><span>{model}</span></th></tr>
          {rows.filter((row) => row.board.model === model).map(({ board, cells }) => <tr key={board.id}>
            <th scope="row">{fmt.case(board)}{boardNotes(board).map((note) => <small key={note}>{copy.notes[note]}</small>)}</th>
            {cells.map(({ day, key, state }) => {
              const chosen = Boolean(onPick) && period?.item === board.id && day >= period.starts_on && day <= period.ends_on;
              const isStart = chosen && day === period?.starts_on, isEnd = chosen && day === period?.ends_on;
              const name = heldOn(board, day, data.today).find((r) => r.name)?.name;        // only an owner gets names
              return <td key={day} data-state={state} data-chosen={chosen || undefined} title={name ?? undefined}>
                {onPick && state === "free" ? <button type="button" data-item={board.id} data-day={day} tabIndex={key === stop ? 0 : -1}
                  aria-pressed={chosen} onFocus={() => setAt(key)} onClick={() => onPick(board, day)}>
                  <span className={shared.srOnly}>{fmt.case(board)} · {fmt.day(day)} · {copy.states.free} </span>
                  {isStart && isEnd ? copy.marks.one : isStart ? copy.marks.start : isEnd ? copy.marks.end : null}
                </button> : <span className={shared.srOnly}>{copy.states[state]}{name && ` · ${name}`}</span>}
              </td>;
            })}
          </tr>)}
        </tbody>)}
      </table>
    </div>
    <ul className={styles.legend}>
      {(["free", "other", "mine", "blocked"] as const).map((state) => <li key={state}><i data-state={state} />{copy.states[state]}</li>)}
      {onPick && <li><i data-chosen />{copy.chosen}</li>}
    </ul>
  </div>;
}

// ---------------------------------------------------------------- the owners' part

function Organizer({ data, admin, members, ...common }: Common & {
  data: EquipmentAnswer; admin: boolean; members: { id: string; name: string }[];
}) {
  const { copy, fmt } = common;
  const [member, setMember] = useState("");
  const [item, setItem] = useState("");
  return <div className={styles.organizer}>
    <details>
      <summary>{copy.assign}</summary>
      <p className={shared.muted}>{copy.assignHint}</p>
      <EquipmentForm {...common} kind="assign" submit={copy.assign} makeId>
        <Choice copy={copy} label={copy.member} name="member" options={members.map(({ id, name }) => ({ id, text: name }))} value={member} onChange={setMember} />
        <Choice copy={copy} label={copy.board} name="item" options={boardOptions(data.items, copy, fmt)} value={item} onChange={setItem} />
        <Field label={copy.from}><input type="date" name="starts_on" defaultValue={data.today} required /></Field>
        <Field label={copy.to}><input type="date" name="ends_on" defaultValue={defaultReturnDay(data.today, [])} required /></Field>
        <Field label={copy.reason}><input name="reason" maxLength={1000} required /></Field>
      </EquipmentForm>
    </details>
    {data.items.map((board) => <details key={`${board.id}:${board.updated_at}`} data-board={board.id}>
      <summary><span className={styles.line}>
        <span>{fmt.board(board)}</span>
        {boardNotes(board).filter((note) => note !== "item_overdue").map((note) => <small key={note}>{copy.notes[note]}</small>)}
        {board.reservations.map((r) => <small key={r.id}>{r.name} · {fmt.period(r.starts_on, r.ends_on)} · <Status booking={r} copy={copy} today={data.today} /></small>)}
      </span></summary>
      {board.reservations.map((r) => <Resolve key={`${r.id}:${r.status}`} {...common} booking={r} today={data.today} />)}
      <EquipmentForm {...common} kind="update" submit={copy.save}>
        <Hidden name="item" value={board.id} />
        <Hidden name="updated_at" value={board.updated_at ?? ""} />
        <Field label={copy.state}>
          <select name="condition" defaultValue={board.condition}>
            {Object.entries(copy.conditions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </Field>
        <YesNo copy={copy} label={copy.cable} name="has_cable" choices={copy.cableChoices} value={board.has_cable} />
        <Field label={copy.asset}><input name="asset_code" defaultValue={board.asset_code ?? ""} maxLength={200} /></Field>
        <Field label={copy.note}><textarea name="note" rows={1} defaultValue={board.note ?? ""} maxLength={1000} /></Field>
      </EquipmentForm>
    </details>)}
    {admin && <details>
      <summary>{copy.lockerSet}</summary>
      <p className={shared.muted}>{copy.lockerSetHint}</p>
      <EquipmentForm {...common} kind="locker" submit={copy.lockerSave} reset>
        <Field label={copy.location}><input name="location" maxLength={200} autoComplete="off" required /></Field>
        <Field label={copy.passcode}><input name="passcode" type="password" maxLength={200} autoComplete="new-password" required /></Field>
      </EquipmentForm>
    </details>}
  </div>;
}

/** Ends somebody's reservation: cancelled before the pickup, returned or lost after it. */
function Resolve({ booking, today, ...common }: Common & { booking: Booking; today: string }) {
  const { copy, fmt } = common;
  const isWaiting = booking.status === "reserved";
  const [action, setAction] = useState(isWaiting ? "cancel" : "return");
  return <div className={styles.resolve}>
    <p><strong>{booking.name}</strong> · {fmt.period(booking.starts_on, booking.ends_on)} · <Status booking={booking} copy={copy} today={today} /></p>
    <EquipmentForm {...common} kind="resolve" submit={isWaiting ? copy.cancel : copy.action}>
      <Hidden name="id" value={booking.id ?? ""} />
      {isWaiting ? <Hidden name="action" value="cancel" /> : <Field label={copy.action}>
        <select name="action" value={action} onChange={(event) => setAction(event.target.value)}>
          <option value="return">{copy.takeBack}</option>
          <option value="lost">{copy.lost}</option>
        </select>
      </Field>}
      {action === "return" && <YesNo copy={copy} label={copy.cable} name="has_cable" choices={copy.cableChoices} />}
      <Field label={copy.reason}><input name="reason" maxLength={1000} required /></Field>
    </EquipmentForm>
  </div>;
}
