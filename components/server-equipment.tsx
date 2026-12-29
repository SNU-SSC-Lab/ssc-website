"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useActionState, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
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
type Common = { copy: EquipmentCopy; locale: string; fmt: Fmt; isReady: boolean; onAnswer: (answer: Answer | null) => void };

const OK = new Set(["booked", "unchanged", "cancelled", "picked_up", "returned", "extended", "updated", "resolved"]);
/** The present return day sent as the new one extends nothing, so it must not look like a success. */
const isDone = ({ kind, result }: Answer) => OK.has(result) && !(kind === "extend" && result === "unchanged");
const PRIMARY = new Set(["reserve", "pickup", "cancel"]);
const NOTE = 500;                                                          // what ssc-db keeps of a free text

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

  return <>
    <div className={styles.head}>
      <p>{fill(copy.today, { day: fmt.day(data.today) })}</p>
      <button type="button" className={shared.smallButton} onClick={() => { setAnswer(null); router.refresh(); }}>{copy.refresh}</button>
    </div>
    <p className={answer ? `${isDone(answer) ? shared.ok : shared.alert} ${styles.notice}` : shared.srOnly} role="status">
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
function EquipmentForm({ copy, locale, isReady, onAnswer, kind, submit, target = {}, values = {}, summary, children, makeId = false }: Common & {
  kind: string; submit: string; target?: Values; values?: Values; summary?: ReactNode; children?: ReactNode; makeId?: boolean;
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
  const button = <button type="submit" className={PRIMARY.has(kind) ? shared.smallPrimary : shared.smallButton}>
    {pending ? copy.pending : submit}
  </button>;

  return <form action={act} autoComplete="off" onReset={(event) => event.preventDefault()} data-equipment-action={kind}>
    {Object.entries(target).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
    <fieldset disabled={pending || isEarly} aria-busy={isEarly} className={styles.fields}>
      {children}
      {summary ? <div className={styles.bar}><p role="status">{summary}</p>{button}</div> : button}
    </fieldset>
  </form>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className={shared.field}><span>{label}</span>{children}</label>;
}

type Option = { id: string | number; text: string; off?: boolean };

/** When the chosen one leaves the list, nothing is chosen, and never its neighbour. */
function Choice({ copy, label, options, value, ...field }: {
  copy: EquipmentCopy; label: string; options: Option[]; name: string; value: string | number;
  onChange: (event: { target: { value: string } }) => void;
}) {
  const listed = options.some((option) => String(option.id) === String(value) && !option.off);
  return <Field label={label}>
    <select {...field} value={listed ? value : ""} required>
      <option value="" disabled>{copy.choose}</option>
      {options.map((option) => <option key={option.id} value={option.id} disabled={option.off}>{option.text}</option>)}
    </select>
  </Field>;
}

const yesNo = ([yes, no]: string[]): Option[] => [{ id: "true", text: yes }, { id: "false", text: no }];
const boardOptions = (items: Board[], copy: EquipmentCopy, fmt: Fmt): Option[] => items.map((board) => ({
  id: board.id, off: Boolean(board.refusal), text: [fmt.board(board), ...boardNotes(board).map((note) => copy.notes[note])].join(" · "),
}));

function Status({ booking, copy, today }: { booking: Loan | Booking; copy: EquipmentCopy; today: string }) {
  return isLate(booking, today) ? <b className={styles.late}>{copy.overdue}</b> : <span>{copy.statuses[booking.status ?? ""]}</span>;
}

// ---------------------------------------------------------------- my reservations

function Mine({ loan, data, version, ...common }: Common & { loan: Loan; data: EquipmentAnswer; version: string }) {
  const { copy, fmt } = common;
  const board = data.items.find((b) => b.id === loan.item_id);
  const actions = equipmentActions(loan, data.refusal);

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
      {actions.includes("pickup") && <EquipmentForm {...common} kind="pickup" submit={copy.pickup} target={{ id: loan.id }} />}
      <Cancel {...common} loan={loan} />
    </div>}
    {actions.includes("return") && <details>
      <summary>{copy.return}</summary>
      <Return {...common} loan={loan} />
    </details>}
    {actions.includes("extend") && <details>
      <summary>{copy.extend}</summary>
      <p className={shared.muted}>{copy.extendHint}</p>
      <Extend {...common} loan={loan} board={board} />
    </details>}
  </li>;
}

/** The question opens under the button, so a second press at the same place closes it again. */
function Cancel({ loan, ...common }: Common & { loan: Loan }) {
  const { copy } = common;
  const [asks, setAsks] = useState(false);
  return <>
    <button type="button" className={shared.smallButton} aria-expanded={asks} onClick={() => setAsks(!asks)}>{copy.cancel}</button>
    {asks && <div className={shared.confirm}>
      <p>{copy.cancelAsk}</p>
      <div className={shared.actions}>
        <EquipmentForm {...common} kind="cancel" submit={copy.cancelNow} target={{ id: loan.id }} />
        <button type="button" className={shared.smallButton} onClick={() => setAsks(false)}>{copy.close}</button>
      </div>
    </div>}
  </>;
}

function Return({ loan, ...common }: Common & { loan: Loan }) {
  const { copy } = common;
  const { values, field } = useFields({ has_cable: "", usable: "", note: "" });
  const isBroken = values.usable === "false";
  return <EquipmentForm {...common} kind="return" submit={copy.return} target={{ id: loan.id }} values={{ ...values, note: isBroken ? values.note : "" }}>
    <Choice copy={copy} label={copy.cable} options={yesNo(copy.cableChoices)} {...field("has_cable")} />
    <Choice copy={copy} label={copy.usable} options={yesNo(copy.usableChoices)} {...field("usable")} />
    {isBroken && <Field label={copy.returnNote}><textarea {...field("note")} rows={1} maxLength={NOTE} required /></Field>}
  </EquipmentForm>;
}

/** The day that was sent stays in the field. The next suggestion there would extend twice on a second press. */
function Extend({ loan, board, ...common }: Common & { loan: Loan; board?: Board }) {
  const { copy } = common;
  const { values, field } = useFields({ ends_on: defaultReturnDay(addDays(loan.ends_on, 1), board?.reservations ?? []) });
  return <EquipmentForm {...common} kind="extend" submit={copy.extend} target={{ id: loan.id }} values={values}>
    <Field label={copy.newEnd}><input type="date" {...field("ends_on")} required /></Field>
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
    <EquipmentForm {...common} onAnswer={onAnswer} kind="reserve" submit={copy.reserve} makeId values={{ item: period.item, starts_on, ends_on }} summary={isWhole
      ? <><span>{fmt.board(board)}</span> · <span>{fmt.period(starts_on, ends_on)} · {fill(copy.days[days === 1 ? 0 : 1], { n: days })}</span></>
      : copy.noChoice}>
      <Choice copy={copy} label={copy.board} name="item" options={boardOptions(data.items, copy, fmt)} value={period.item}
        onChange={(e) => choose(startPeriod(data.items.find((b) => String(b.id) === e.target.value), readDay(starts_on) ?? data.today))} />
      <Field label={copy.from}><input type="date" name="starts_on" value={starts_on} onChange={(e) => setStart(e.target.value)} required /></Field>
      <Field label={copy.to}>
        <input type="date" name="ends_on" value={ends_on} onChange={(e) => choose({ ...period, ends_on: e.target.value, choosingEnd: false })} required />
      </Field>
      <p className={styles.hint}>{copy.hint} <span>{copy.hintKeys}</span></p>
      <Calendar data={data} copy={copy} fmt={fmt} period={board && period} onPick={(picked, day) => choose(choosePeriod(period, picked, day))} />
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
  return <div className={styles.organizer}>
    <Fold summary={copy.assign}>
      <p className={shared.muted}>{copy.assignHint}</p>
      <Assign {...common} data={data} members={members} />
    </Fold>
    {data.items.map((board) => <Fold key={`${board.id}:${board.updated_at}`} board={board.id} summary={<span className={styles.line}>
      <span>{fmt.board(board)}</span>
      {boardNotes(board).filter((note) => note !== "item_overdue").map((note) => <small key={note}>{copy.notes[note]}</small>)}
      {board.reservations.map((r) => <small key={r.id}>{r.name} · {fmt.period(r.starts_on, r.ends_on)} · <Status booking={r} copy={copy} today={data.today} /></small>)}
    </span>}>
      {board.reservations.map((r) => <Resolve key={`${r.id}:${r.status}`} {...common} booking={r} today={data.today} />)}
      <Correct {...common} board={board} />
    </Fold>)}
    {admin && <Fold summary={copy.lockerSet}>
      <p className={shared.muted}>{copy.lockerSetHint}</p>
      <SetLocker {...common} />
    </Fold>}
  </div>;
}

/** Its forms are made when it is first opened. All of them at once would double the page of an owner. */
function Fold({ summary, board, children }: { summary: ReactNode; board?: number; children: ReactNode }) {
  const details = useRef<HTMLDetailsElement>(null);
  const [wasOpen, setWasOpen] = useState(false);
  const look = () => setWasOpen((before) => before || Boolean(details.current?.open));
  useEffect(look, []);                                                     // opened before the script was there
  return <details ref={details} onToggle={look} data-board={board}>
    <summary>{summary}</summary>
    {wasOpen && children}
  </details>;
}

function Assign({ data, members, ...common }: Common & { data: EquipmentAnswer; members: { id: string; name: string }[] }) {
  const { copy, fmt } = common;
  const { values, field } = useFields({ member: "", item: "", starts_on: data.today, ends_on: defaultReturnDay(data.today, []), reason: "" });
  return <EquipmentForm {...common} kind="assign" submit={copy.assign} makeId values={values}>
    <Choice copy={copy} label={copy.member} options={members.map(({ id, name }) => ({ id, text: name }))} {...field("member")} />
    <Choice copy={copy} label={copy.board} options={boardOptions(data.items, copy, fmt)} {...field("item")} />
    <Field label={copy.from}><input type="date" {...field("starts_on")} required /></Field>
    <Field label={copy.to}><input type="date" {...field("ends_on")} required /></Field>
    <Field label={copy.reason}><input {...field("reason")} maxLength={NOTE} required /></Field>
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
    <Field label={copy.asset}><input {...field("asset_code")} maxLength={200} /></Field>
    <Field label={copy.note}><textarea {...field("note")} rows={1} maxLength={NOTE} /></Field>
  </EquipmentForm>;
}

/** Never shows the present values, and empties itself after every answer. No password field: a browser would offer to save the number. */
function SetLocker(common: Common) {
  const { copy } = common;
  const { values, field, clear } = useFields({ location: "", passcode: "" });
  return <EquipmentForm {...common} onAnswer={(answer) => { clear(); common.onAnswer(answer); }} kind="locker" submit={copy.lockerSave} values={values}>
    <Field label={copy.location}><input {...field("location")} maxLength={200} spellCheck={false} required /></Field>
    <Field label={copy.passcode}><input {...field("passcode")} className={styles.masked} maxLength={200} spellCheck={false} required /></Field>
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
      <Field label={copy.reason}><input {...field("reason")} maxLength={NOTE} required /></Field>
    </EquipmentForm>
  </div>;
}
