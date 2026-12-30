"use client";

import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { PressAnswer, requestAction } from "@/app/[locale]/server/control/actions";
import styles from "@/app/[locale]/server/control/control.module.css";
import portal from "@/app/[locale]/server/portal.module.css";
import type { ControlCopy } from "@/lib/control-copy";
import {
  ageOf, compareLink, compareRecorded, countStates, dayOf, fittingActions, isAwaited, isOpenRequest, lastRequest, listed, machineState, offersActions,
  programState, reasonOf, sortPrograms, waitingJobs, withRequest,
} from "@/lib/control-model.mjs";
import { fill } from "@/lib/reserve-copy";
import type {
  ControlAction, ControlAnswer, ControlMachine, ControlRequest, ControlVisit, Incident, Program, RecentRequest,
} from "@/lib/server/control-db";

const REFRESH_MS = 30_000;
/** While a request is on its way: the machine looks for one every 10 seconds, and the owner waits for 20 at most. */
const AWAITED_MS = 3_000;
const TICK_MS = 1000;
/** Two refreshes are missing. A tab that was hidden for longer also says so until its first new answer. */
const OLD_MS = 60_000;

const TONES: Record<string, string> = { failed: "amber", unknown: "muted", stopped: "muted", ok: "blue" };
const REQUEST_TONES = { pending: "blue", taken: "blue", done: "blue", failed: "amber", expired: "muted", unanswered: "muted" };
/** As much as the database keeps. */
const REASON_LENGTH = 160;

// ---------------------------------------------------------------- the refresh

/** Null means that the site itself does not answer. */
async function ask(): Promise<ControlVisit | null> {
  try {
    const response = await fetch("/api/control", { cache: "no-store", signal: AbortSignal.timeout(15_000) });
    if (response.status === 404) return { kind: "hidden" };
    return response.ok || response.status === 503 ? await response.json() : null;
  } catch {
    return null;
  }
}

/** Asks every 30 seconds, or as often as `everyMs` says, while the page is visible, and at once when it comes into sight later than that. */
function poll({ askedAt, everyMs = () => REFRESH_MS, onTick, onVisit }: {
  askedAt: number; everyMs?: () => number; onTick?: () => void; onVisit: (visit: ControlVisit | null) => void;
}) {
  let isAsking = false, turn = 0;
  const askNow = async () => {
    const mine = ++turn;
    isAsking = true;
    askedAt = Date.now();
    const visit = await ask();
    if (mine !== turn) return; // stopped, or asked again: this answer may be older than what the page knows by now
    isAsking = false;
    onVisit(visit);
  };
  const tick = () => {
    if (document.visibilityState !== "visible") return;
    onTick?.();
    // abs: somebody may set the clock back. Half a tick: a tick that comes a moment early must not wait for the next one.
    if (!isAsking && Math.abs(Date.now() - askedAt) >= everyMs() - TICK_MS / 2) void askNow();
  };
  tick();
  const timer = window.setInterval(tick, TICK_MS);
  document.addEventListener("visibilitychange", tick);
  const stop = () => {
    turn++;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", tick);
  };
  return { askNow, stop };
}

/** When this tab got the answers that came with a page. "Back" inside the site shows such an answer again. */
const arrivedAt = new Map<string, number>();

const refreshMs = ({ machines }: ControlAnswer) => (machines.some(isAwaited) ? AWAITED_MS : REFRESH_MS);

/** After a press: the request that is open now, or null. */
type OnAnswer = (machine: string, program: string, request: ControlRequest | null) => void;

function useLatest(initial: ControlAnswer) {
  const [latest, setLatest] = useState({ data: initial, ageMs: 0, isFailed: false });
  const pressed = useRef<OnAnswer>(() => {});
  useEffect(() => {
    let data = initial;
    let gotAt = arrivedAt.get(initial.now) ?? Date.now();
    arrivedAt.set(initial.now, gotAt);
    const { askNow, stop } = poll({
      askedAt: gotAt,
      everyMs: () => refreshMs(data),
      onTick: () => {
        const ageMs = Math.floor(Math.max(0, Date.now() - gotAt) / 10_000) * 10_000; // the screen is drawn again only then
        setLatest((was) => (was.ageMs === ageMs ? was : { ...was, ageMs }));
      },
      onVisit: (visit) => {
        if (visit?.kind === "hidden") return window.location.reload();
        if (visit?.kind !== "ok") return setLatest((was) => ({ ...was, isFailed: true }));
        // the line under the title comes from the server, and it says whether this page only shows
        if (offersActions(visit.data.machines) !== offersActions(initial.machines)) return window.location.reload();
        gotAt = Date.now();
        data = visit.data;
        setLatest({ data, ageMs: 0, isFailed: false });
      },
    });
    pressed.current = (machine, program, request) => {
      if (request) {
        const next = data = withRequest(data, machine, program, request);
        setLatest((was) => ({ ...was, data: next }));
      }
      void askNow();
    };
    return stop;
  }, [initial]);
  const onAnswer: OnAnswer = (...answer) => pressed.current(...answer);
  return { ...latest, isOld: latest.isFailed || latest.ageMs >= OLD_MS, onAnswer };
}

/**
 * Shown instead of the screen. It loads the page again as soon as there is something else to say.
 * While the database is away nobody knows who looks, so it gets its one message and not the words of the screen.
 */
export function WaitForControl({ kind, message }: { kind: "away" | "not_ready"; message: string }) {
  useEffect(() => poll({
    askedAt: Date.now(),
    onVisit: (next) => { if (next && next.kind !== kind) window.location.reload(); },
  }).stop, [kind]);
  return <p className={portal.alert} role="alert">{message}</p>;
}

// ---------------------------------------------------------------- the screen

function formatters(copy: ControlCopy, now: string) {
  const at = (time: string) => { const { day, ...parts } = dayOf(time, now); return fill(copy.days[day], parts); };
  const age = (ms: number) => { const { n, unit } = ageOf(ms); return fill(copy.ages[unit], { n }); };
  const reason = (word: string | null) => {
    const found = word && reasonOf(word, copy.reasons);
    return found ? fill(copy.reasons[found.key], found.parts) : word;
  };
  return { now, at, age, reason, passed: (time: string) => age(Date.parse(now) - Date.parse(time)) };
}
type Fmt = ReturnType<typeof formatters>;

type RequestAction = typeof requestAction;
/** How a row asks for something. Null while nothing may be pressed. */
type Press = { request: RequestAction; onAnswer: OnAnswer } | null;

/** Every machine, its programs, and the faults of the club. Which machine is silent, and what may be pressed, is the DB's answer. */
export function ServerControl({ copy, initial, request }: { copy: ControlCopy; initial: ControlAnswer; request: RequestAction }) {
  const { data, ageMs, isOld, onAnswer } = useLatest(initial);
  const fmt = formatters(copy, data.now);
  const shownAt = `${fmt.at(data.now)}:${data.now.slice(17, 19)}`; // seconds are the same in every time zone
  const silent = new Set(data.machines.filter((m) => machineState(m) === "silent").map((m) => m.id));
  const { open_incidents: open, recent_resolved: ended, recent_requests: requests } = data;
  const isCompared = data.machines.some((machine) => machine.config);

  return <div className={`${styles.screen} ${isOld ? styles.faded : ""}`}>
    <p className={isOld ? portal.alert : portal.ok}>
      <span role="status">{isOld && copy.old}</span>{" "}
      {isOld ? fill(copy.oldAt, { time: shownAt, age: fmt.age(ageMs) }) : fill(copy.shownAt, { time: shownAt, n: refreshMs(data) / 1000 })}
    </p>

    <section className={styles.section} aria-labelledby="control-faults">
      <h2 id="control-faults">{open.length > 0 ? fill(copy.openFaults, { n: open.length }) : copy.noOpenFaults}</h2>
      {open.length > 0 && <Faults copy={copy} fmt={fmt} incidents={open} silent={silent} labelledBy="control-faults" />}
    </section>

    {data.machines.map((machine) => <Machine key={machine.id} copy={copy} fmt={fmt} machine={machine} isCompared={isCompared} press={isOld ? null : { request, onAnswer }} />)}

    <details className={styles.ended}>
      <summary><span id="control-ended">{fill(copy.endedFaults, { n: ended.length })}</span> <span className={styles.note}>{copy.endedNote}</span></summary>
      {ended.length > 0 && <Faults copy={copy} fmt={fmt} incidents={ended} silent={silent} labelledBy="control-ended" isEnded />}
    </details>

    {requests && <details className={styles.ended}>
      <summary><span id="control-requests">{fill(copy.requests, { n: requests.length })}</span> <span className={styles.note}>{copy.requestsNote}</span></summary>
      {requests.length > 0 && <Requests copy={copy} fmt={fmt} requests={requests} />}
    </details>}
  </div>;
}

function Table({ columns, labelledBy, isFaded, children }: { columns: string[]; labelledBy: string; isFaded?: boolean; children: ReactNode }) {
  return <div className={`${portal.tableWrap} ${styles.table} ${isFaded ? styles.faded : ""}`}>
    <table className={portal.table} aria-labelledby={labelledBy}>
      <thead><tr>{columns.map((name) => <th key={name} scope="col">{name}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>;
}

function Faults({ copy, fmt, incidents, silent, labelledBy, isEnded = false }: {
  copy: ControlCopy; fmt: Fmt; incidents: Incident[]; silent: Set<string>; labelledBy: string; isEnded?: boolean;
}) {
  const { columns } = copy;
  const place = ({ kind, machine_name }: Incident) => (kind === "machine_silent" ? copy.silentMachine : machine_name ?? copy.bot);
  const isUnseen = ({ kind, machine_id }: Incident) => !isEnded && kind === "program" && machine_id !== null && silent.has(machine_id);
  return <Table labelledBy={labelledBy} columns={[columns.fault, columns.reason, columns.opened, ...(isEnded ? [columns.ended] : []), columns.times]}>
    {incidents.map((incident) => <tr key={incident.id}>
      <td><div className={portal.who}><strong>{incident.label}</strong><span>{place(incident)}</span></div></td>
      <td data-label={columns.reason}>{fmt.reason(incident.reason)}</td>
      <td data-label={columns.opened}><div className={portal.who}>
        {fmt.at(incident.opened_at)}
        {isUnseen(incident) && <span>{fill(copy.lastSeen, { time: fmt.at(incident.last_seen_at) })}</span>}
      </div></td>
      {isEnded && <td data-label={columns.ended}>{incident.resolved_at && fmt.at(incident.resolved_at)}</td>}
      <td data-label={columns.times}>{fill(copy.times, { n: incident.occurrences })}</td>
    </tr>)}
  </Table>;
}

function Requests({ copy, fmt, requests }: { copy: ControlCopy; fmt: Fmt; requests: RecentRequest[] }) {
  const { columns } = copy;
  return <Table labelledBy="control-requests" columns={[columns.requested, columns.requester, columns.program, columns.action, columns.reason, columns.result]}>
    {requests.map((request) => <tr key={request.id}>
      <td>{fmt.at(request.requested_at)}</td>
      <td data-label={columns.requester}>{request.requested_by}</td>
      <td data-label={columns.program}><div className={portal.who}><strong>{request.label}</strong><span>{request.machine_name}</span></div></td>
      <td data-label={columns.action}>{copy.actions[request.action]}</td>
      <td data-label={columns.reason}>{request.reason}</td>
      <td className={styles.resultCell} data-label={columns.result}><div className={portal.who}><RequestState copy={copy} request={request} /><RequestNote copy={copy} fmt={fmt} request={request} /></div></td>
    </tr>)}
  </Table>;
}

function RequestState({ copy, request: { state } }: { copy: ControlCopy; request: ControlRequest }) {
  return <span className={`${portal.badge} ${styles.request}`} data-tone={REQUEST_TONES[state]} data-status={state}>{copy.requestStates[state]}</span>;
}

/** The short word of the machine after a failure, or what it means that there is no result. */
function RequestNote({ copy, fmt, request: { state, message } }: { copy: ControlCopy; fmt: Fmt; request: ControlRequest }) {
  const note = state === "failed" ? fmt.reason(message) : state === "expired" || state === "unanswered" ? copy.requestNotes[state] : null;
  return note && <span>{note}</span>;
}

function Machine({ copy, fmt, machine, isCompared, press }: { copy: ControlCopy; fmt: Fmt; machine: ControlMachine; isCompared: boolean; press: Press }) {
  const state = machineState(machine);
  const id = `control-${machine.id}`;
  const isSilent = state === "silent";
  const hasControl = (program: Program) => Boolean(program.actions?.length || lastRequest(program, fmt.now));
  const isControlled = machine.programs.some(hasControl);
  const { columns } = copy;
  return <section className={styles.section} aria-labelledby={id}>
    <header className={styles.head}>
      <h2 id={id}>{machine.name}</h2>
      {state === "waiting" && <span className={portal.badge} data-tone="muted">{copy.waiting}</span>}
      {isSilent && <span className={portal.badge} data-tone="amber">{fill(copy.silent, { age: fmt.age((machine.silent_seconds ?? 0) * 1000) })}</span>}
      {state === "reporting" && countStates(machine.programs).map(([status, n]) =>
        <span key={status} className={portal.badge} data-tone={TONES[status]} data-status={status}>{fill(copy.counts[status], { n })}</span>)}
    </header>
    <p className={styles.note}>
      {machine.seen_at === null ? copy.waitingNote : fill(copy.seen, { time: fmt.at(machine.seen_at), age: fmt.passed(machine.seen_at) })}
      {isSilent && machine.programs.length > 0 && ` · ${copy.lastKnown}`}
    </p>
    {isCompared && state === "reporting" && <Recorded copy={copy} fmt={fmt} machine={machine} />}
    {machine.programs.length > 0
      ? <Table labelledBy={id} isFaded={isSilent} columns={[columns.program, columns.state, columns.since, columns.lastOk, columns.next, ...(isControlled ? [columns.action] : [])]}>
        {sortPrograms(machine.programs).map((program) => <ProgramRow key={program.name} copy={copy} fmt={fmt} program={program} isSilent={isSilent}>
          {isControlled && <td className={styles.controlCell} data-label={columns.action}>
            {hasControl(program) && <ProgramControl copy={copy} fmt={fmt} machine={machine} program={program} press={isSilent ? null : press} />}
          </td>}
        </ProgramRow>)}
      </Table>
      : state !== "waiting" && <p className={styles.note}>{copy.noPrograms}</p>}
  </section>;
}

/** Whether the machine has what is recorded for it, and what would change. Nothing here changes the machine. */
function Recorded({ copy: { recorded: words }, fmt, machine }: { copy: ControlCopy; fmt: Fmt; machine: ControlMachine }) {
  const compared = compareRecorded(machine, fmt.now);
  if (!compared) return <p className={styles.note}>{words.none}</p>;
  const { state, modules } = compared;
  const lookedAt = machine.config?.looked_at;
  if (state === "unread") return <p className={styles.note}>{lookedAt ? fill(words.unread, { age: fmt.passed(lookedAt) }) : words.neverRead}</p>;
  if (state === "same") return <p className={styles.note}>{words.same}</p>;
  const nameOf = (module: string) => listed(words.modules, module) ?? module;
  return <details className={styles.recorded}>
    <summary>{fill(words.differs, { modules: modules.map(({ module }) => nameOf(module)).join(", ") })}</summary>
    <ul>{modules.map((item) => {
      const { module, from, to, change } = item;
      const link = compareLink(item);
      return <li key={module}>
        <strong>{nameOf(module)}</strong>
        <span className={portal.mono}>{from ? `${from.slice(0, 7)} → ${to.slice(0, 7)}` : fill(words.noRecord, { to: to.slice(0, 7) })}</span>
        {link && <a href={link} target="_blank" rel="noopener noreferrer" aria-label={`${nameOf(module)}: ${words.github}`}>{words.github}</a>}
        {change && change.subjects.length > 0 && <ul>{change.subjects.map((subject, index) => <li key={index}>{subject}</li>)}</ul>}
        {change?.count != null && change.count > change.subjects.length && <span>{fill(words.more, { n: change.count - change.subjects.length })}</span>}
        {change && change.notes.length > 0 && <span className={styles.notes}>{change.notes.map((note) => listed(words.notes, note) ?? note).join(" · ")}</span>}
      </li>;
    })}</ul>
  </details>;
}

function ProgramRow({ copy, fmt, program, isSilent, children }: { copy: ControlCopy; fmt: Fmt; program: Program; isSilent: boolean; children: ReactNode }) {
  const { columns } = copy;
  const state = programState(program);
  // what a silent machine said last is told as the past, and without how long it has lasted
  const words = isSilent ? copy.states.was : copy.states[program.kind] ?? copy.states.service;
  const jobs = waitingJobs(program);
  const since = program.since && (isSilent ? fmt.at(program.since) : fill(copy.since, { time: fmt.at(program.since), age: fmt.passed(program.since) }));
  return <tr>
    <td><div className={portal.who}><strong>{program.label}</strong><span>{program.name}</span></div></td>
    <td data-label={columns.state}><div className={portal.who}>
      <span className={portal.badge} data-tone={TONES[state]} data-status={state}>{words[state]}</span>
      {state !== "ok" && program.reason && <span>{fmt.reason(program.reason)}</span>}
      {jobs && <span>{jobs.waiting === 0 ? copy.noJobs : fill(copy.jobs, { n: jobs.waiting })}{jobs.oldestMs !== null && ` · ${fill(copy.oldestJob, { age: fmt.age(jobs.oldestMs) })}`}</span>}
    </div></td>
    <td data-label={columns.since}>{since}</td>
    <td data-label={columns.lastOk}>{program.last_ok_at && fmt.at(program.last_ok_at)}</td>
    <td data-label={columns.next}>{program.next_at && fmt.at(program.next_at)}</td>
    {children}
  </tr>;
}

// ---------------------------------------------------------------- the buttons

async function send(request: RequestAction, ...what: Parameters<RequestAction>): Promise<PressAnswer | { result: "old_page" }> {
  try {
    return await request(...what);
  } catch (error) {
    unstable_rethrow(error); // the page that does not exist, for somebody who may not be here any more
    return { result: unstable_isUnrecognizedActionError(error) ? "old_page" : "unreachable" };
  }
}

/** What somebody is about to ask, and why it was refused. A request that is newer than `after` ends it for good. */
type Draft = { action: ControlAction; after: number | undefined; reason: string; refusal: string | null };

/** What can be asked of a program, and what became of the last request. */
function ProgramControl({ copy, fmt, machine, program, press }: {
  copy: ControlCopy; fmt: Fmt; machine: ControlMachine; program: Program; press: Press;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [isSending, startSending] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  const last = lastRequest(program, fmt.now);
  const isWaiting = isOpenRequest(last);
  const actions = press && !isWaiting ? fittingActions(program) : [];
  const current = draft?.after === program.request?.id ? draft : null;
  const open = current && actions.includes(current.action) ? current : null;

  const toggle = (action: ControlAction) => {
    flushSync(() => setDraft(open?.action === action ? null : { action, after: program.request?.id, reason: "", refusal: null }));
    if (action === "stop") box.current?.querySelector("input")?.focus(); // here and not by autoFocus: a form that comes back must not take the focus
  };
  const cancel = () => {
    setDraft(null);
    box.current?.focus(); // the form had it
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!open || !press) return;
    setDraft({ ...open, refusal: null });
    startSending(async () => {
      const answer = await send(press.request, machine.id, program.name, open.action, open.reason);
      const request = "request" in answer ? answer.request : null;
      if (answer.result !== "ok") {
        const refusal = fill(copy.refusals[answer.result], {
          action: copy.actions[open.action], other: request ? copy.actions[request.action] : "", code: "code" in answer ? answer.code : "",
        });
        // "busy" is said beside the request that is in the way, and the form waits behind it
        setDraft((was) => was && { ...was, after: request?.id ?? was.after, refusal });
      }
      if (request) box.current?.focus(); // the form goes away
      press.onAnswer(machine.id, program.name, request);
    });
  };

  return <div ref={box} className={styles.control} role="group" aria-label={`${program.label}: ${copy.columns.action}`} tabIndex={-1}>
    {actions.length > 0 && <div className={styles.buttons}>
      {actions.map((action) => <button key={action} type="button" className={portal.ghostButton} aria-expanded={open?.action === action}
        disabled={isSending} onClick={() => toggle(action)}>{copy.actions[action]}</button>)}
    </div>}

    {open && <form className={styles.form} onSubmit={submit} onKeyDown={(event) => { if (event.key === "Escape" && !isSending) cancel(); }}>
      <p>{fill(copy.targets[open.action], { program: program.label, machine: machine.name })}</p>
      <label>
        <span>{open.action === "stop" ? copy.reasonRequired : copy.reasonOptional}</span>
        <input type="text" autoComplete="off" maxLength={REASON_LENGTH} required={open.action === "stop"}
          value={open.reason} onChange={(event) => setDraft({ ...open, reason: event.target.value })} />
      </label>
      <div className={styles.buttons}>
        <button type="submit" className={portal.saveButton} disabled={isSending || (open.action === "stop" && !open.reason.trim())}>
          {isSending ? copy.sending : fill(copy.confirm, { action: copy.actions[open.action] })}
        </button>
        <button type="button" className={portal.ghostButton} disabled={isSending} onClick={cancel}>{copy.cancel}</button>
      </div>
    </form>}
    {current?.refusal && <p className={styles.refusal} role="alert">{current.refusal}</p>}

    <div className={portal.who}>
      <span role="status">{last && <RequestState copy={copy} request={last} />}</span>
      {last && <span>{isWaiting
        ? fill(copy.waited, { action: copy.actions[last.action], age: fmt.passed(last.requested_at) })
        : fill(copy.ended, { action: copy.actions[last.action], time: fmt.at(last.finished_at ?? last.requested_at) })}</span>}
      {last && <RequestNote copy={copy} fmt={fmt} request={last} />}
    </div>
  </div>;
}
