"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { applyAction } from "@/app/[locale]/server/control/actions";
import styles from "@/app/[locale]/server/control/control.module.css";
import plan from "@/app/[locale]/server/control/control-plan.module.css";
import { ControlInspector } from "@/components/control-inspector";
import { ControlLog } from "@/components/control-log";
import { ControlPlan, WaveLegend } from "@/components/control-plan";
import { ProgramControl, RequestNote, RequestState, TONES, type Press, type RequestAction } from "@/components/control-program";
import { Passkeys, Recorded, type Approve } from "@/components/control-recorded";
import { KeepState } from "@/components/kept-state";
import type { ControlCopy } from "@/lib/control-copy";
import { GROUPS, findPart, placeOf, readLines, type Group } from "@/lib/control-map.mjs";
import { ageOf, countStates, dayOf, isAwaited, lastRequest, listed, machineState, programState, reasonOf, sortPrograms, versionState, waitingJobs } from "@/lib/control-model.mjs";
import { fill } from "@/lib/reserve-copy";
import type { ControlAnswer, ControlMachine, ControlVisit, Incident, Program, RecentRequest } from "@/lib/server/control-db";

const REFRESH_MS = 30_000;
/** While a request is on its way: the machine looks for one every 10 seconds, and the owner waits for 20 at most. */
const AWAITED_MS = 3_000;
const TICK_MS = 1000;
/** Two refreshes are missing. A tab that was hidden for longer also says so until its first new answer. */
const OLD_MS = 60_000;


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

/** After a press: what the database said puts right on the screen, or null. The next refresh confirms it. */
export type OnAnswer = (update: ((data: ControlAnswer) => ControlAnswer) | null) => void;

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
        gotAt = Date.now();
        data = visit.data;
        setLatest({ data, ageMs: 0, isFailed: false });
      },
    });
    pressed.current = (update) => {
      if (update) {
        const next = data = update(data);
        setLatest((was) => ({ ...was, data: next }));
      }
      void askNow();
    };
    return stop;
  }, [initial]);
  const onAnswer: OnAnswer = (update) => pressed.current(update);
  return { ...latest, isOld: latest.isFailed || latest.ageMs >= OLD_MS, onAnswer };
}

/** How many faults are open by the last answer. The plate at the top of the page stands outside of the screen that asks. */
const told = { open: null as number | null, listeners: new Set<() => void>() };
function tellOpen(open: number | null) {
  told.open = open;
  for (const listener of told.listeners) listener();
}
const onTold = (listener: () => void) => { told.listeners.add(listener); return () => { told.listeners.delete(listener); }; };

export function OpenFaults({ copy, initial }: { copy: ControlCopy["spec"]; initial: number }) {
  const open = useSyncExternalStore(onTold, () => told.open ?? initial, () => initial);
  return open === 0 ? copy.none : fill(copy.count, { n: open });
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
  return <p className="st-note" role="alert">{message}</p>;
}

// ---------------------------------------------------------------- the screen

function formatters(copy: ControlCopy, now: string) {
  const at = (time: string) => { const { day, ...parts } = dayOf(time, now); return fill(copy.days[day], parts); };
  const age = (ms: number) => { const { n, unit } = ageOf(ms); return fill(copy.ages[unit], { n }); };
  const reason = (word: string | null) => {
    const ended = word && listed(copy.apply.messages, /^[a-z]+: ([a-z-]+)$/.exec(word)?.[1] ?? ""); // how an apply failed: "back: went-back"
    if (ended) return ended;
    const found = word && reasonOf(word, copy.reasons);
    return found ? fill(copy.reasons[found.key], found.parts) : word;
  };
  return { now, at, age, reason, passed: (time: string) => age(Date.parse(now) - Date.parse(time)) };
}
export type Fmt = ReturnType<typeof formatters>;

/** Below this there is no room for the details beside the plan, so they come up over it. */
const BESIDE_PX = 900;

function useIsNarrow() {
  const [isNarrow, setNarrow] = useState(false);
  const stage = useCallback((box: HTMLDivElement | null) => {
    if (!box) return;
    const observer = new ResizeObserver(([{ contentRect }]) => setNarrow(contentRect.width < BESIDE_PX));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  return [isNarrow, stage] as const;
}

type View = "plan" | "table";

/** Every machine, its programs, and the faults of the club. Which machine is silent, and what may be pressed, is the DB's answer. */
export function ServerControl({ copy, initial, request, apply }: { copy: ControlCopy; initial: ControlAnswer; request: RequestAction; apply: typeof applyAction }) {
  const { data, ageMs, isOld, onAnswer } = useLatest(initial);
  const [view, setView] = useState<View>("plan");
  const [group, setGroup] = useState<Group | null>(null);
  const [asked, setPicked] = useState<string | null>(null);
  const details = useRef<HTMLElement>(null);
  const opener = useRef<Element | null>(null);
  const [isNarrow, stage] = useIsNarrow();
  const fmt = formatters(copy, data.now);
  const shownAt = `${fmt.at(data.now)}:${data.now.slice(17, 19)}`; // seconds are the same in every time zone
  const { machines, open_incidents: open } = data;
  useEffect(() => { tellOpen(open.length); return () => tellOpen(null); }, [open.length]);
  const lines = useMemo(() => readLines(machines), [machines]);
  const picked = asked !== null && (asked.startsWith("@") || findPart(machines, asked)) ? asked : null; // a program may leave the list
  const isCompared = machines.some((machine) => machine.config);
  const press: Press = isOld ? null : { request, onAnswer }, approve = isOld ? null : { apply, onAnswer };

  const pick = (key: string | null) => {
    // what lies over the plan is left to where it was opened, and a cell beside the details to itself
    if (picked === null || !details.current?.contains(document.activeElement)) opener.current = document.activeElement;
    flushSync(() => setPicked(key));
    details.current?.scrollTo({ top: 0 });                                 // another part begins at its name
    // the focus goes into details that lie over the plan, and back to what opened them
    if (key === null) {
      const back = opener.current?.isConnected ? opener.current : document.querySelector(`[data-pick="${CSS.escape(picked ?? "")}"]`);
      if (back instanceof HTMLElement) back.focus();
    }
    else if (isNarrow) details.current?.focus();
  };
  const leave = (event: KeyboardEvent) => {
    if (event.key === "Escape" && !event.defaultPrevented && picked !== null && view === "plan") pick(null);
  };

  return <KeepState><div className={`${styles.screen} ${isOld ? styles.faded : ""}`} onKeyDown={leave}>
    <section className="st-sheet" aria-labelledby="control-faults">
      <div className={styles.head}>
        <h2 id="control-faults">{open.length > 0 ? fill(copy.openFaults, { n: open.length }) : copy.noOpenFaults}</h2>
        {!isOld && <p className={styles.live}>{fill(copy.shownAt, { time: shownAt, n: refreshMs(data) / 1000 })}</p>}
      </div>
      <p className={isOld ? `st-note ${styles.old}` : "sr-only"}>
        <span role="status">{isOld && copy.old}</span>{" "}{isOld && fill(copy.oldAt, { time: shownAt, age: fmt.age(ageMs) })}
      </p>
      {view === "plan" && open.length > 0 && <Alarms copy={copy} fmt={fmt} data={data} onPick={pick} />}
      {view === "plan" && <News copy={copy} fmt={fmt} machines={machines} onPick={pick} />}
      {view === "table" && open.length > 0 && <Faults copy={copy} fmt={fmt} incidents={open} silent={silentOf(machines)} labelledBy="control-faults" />}
    </section>

    {view === "plan" ? <div ref={stage} className={plan.stage} data-narrow={isNarrow || undefined}>
      <section className={`st-sheet ${plan.sheet}`} aria-label={copy.plan.label}>
        <Views copy={copy} view={view} setView={setView}>
          {[null, ...GROUPS].map((id) => <button key={id ?? "all"} type="button" className="st-chip" aria-pressed={group === id} onClick={() => setGroup(id)}>
            <svg className={plan.sample} data-group={id ?? "all"} viewBox="0 0 26 3" aria-hidden="true"><path d="M0 1.5H26" /></svg>{copy.plan.groups[id ?? "all"]}
          </button>)}
        </Views>
        <ControlPlan copy={copy} fmt={fmt} machines={machines} lines={lines} group={group} picked={picked} onPick={(key) => pick(key === picked ? null : key)} />
        <WaveLegend copy={copy} />
      </section>
      <ControlInspector ref={details} isOver={isNarrow && picked !== null} copy={copy} fmt={fmt} machines={machines} lines={lines} picked={picked} onPick={pick} press={press} approve={approve} isCompared={isCompared} />
    </div> : <div className={`st-sheet ${plan.alone}`}><Views copy={copy} view={view} setView={setView} /></div>}

    {view === "plan" ? <ControlLog copy={copy} fmt={fmt} data={data} onPick={pick} />
      : <Tables copy={copy} fmt={fmt} data={data} isCompared={isCompared} press={press} approve={approve} />}

    {isCompared && <Passkeys copy={copy} />}
  </div></KeepState>;
}

/** The plan or the tables, and beside the choice whatever belongs to the plan alone. */
function Views({ copy, view, setView, children }: { copy: ControlCopy; view: View; setView: (view: View) => void; children?: ReactNode }) {
  return <div className={plan.bar}>
    {children && <div className={`${plan.choices} ${plan.groups}`} role="group" aria-label={copy.plan.groupsLabel}>{children}</div>}
    <div className={plan.choices} role="group" aria-label={copy.plan.viewLabel}>
      {(["plan", "table"] as const).map((id) => <button key={id} type="button" className="st-chip" aria-pressed={view === id} onClick={() => setView(id)}>{copy.plan.views[id]}</button>)}
    </div>
  </div>;
}

const silentOf = (machines: ControlMachine[]) => new Set(machines.filter((m) => machineState(m) === "silent").map((m) => m.id));

/** The open faults over the plan. Each leads to the place where it is. */
function Alarms({ copy, fmt, data: { machines, open_incidents }, onPick }: { copy: ControlCopy; fmt: Fmt; data: ControlAnswer; onPick: (key: string) => void }) {
  return <ul className={styles.alarms}>{open_incidents.map((incident) => {
    const part = placeOf(machines, incident);
    const words = <><strong>{[incident.machine_name ?? copy.bot, incident.kind === "machine_silent" ? copy.silentMachine : incident.label].join(" · ")}</strong>
      {incident.reason && <span>{fmt.reason(incident.reason)}</span>}</>;
    return <li key={incident.id}><button type="button" disabled={!part} onClick={() => part && onPick(part)}>{words}</button></li>;
  })}</ul>;
}

/** What waits for the owner or is being installed, on which machine. No fault, so it has its own colour. */
function News({ copy, fmt, machines, onPick }: { copy: ControlCopy; fmt: Fmt; machines: ControlMachine[]; onPick: (key: string) => void }) {
  const news = machines.flatMap((machine) => {
    const state = versionState(machine, fmt.now);
    return state === "due" || state === "running" ? [{ machine, state }] : [];
  });
  if (news.length === 0) return null;
  return <ul className={styles.alarms}>{news.map(({ machine, state }) => <li key={machine.id}><button type="button" data-news onClick={() => onPick(machine.id)}>
    <strong>{machine.name}</strong>
    <span>{state === "due" ? copy.recorded.due : `${copy.apply.states.taken} · ${fill(copy.apply.running, { age: fmt.passed(machine.apply!.requested_at) })}`}</span>
  </button></li>)}</ul>;
}

/** Everything in full, for whoever wants to read and compare. */
function Tables({ copy, fmt, data, isCompared, press, approve }: { copy: ControlCopy; fmt: Fmt; data: ControlAnswer; isCompared: boolean; press: Press; approve: Approve }) {
  const { machines, recent_resolved: ended, recent_requests: requests } = data;
  return <>
    {machines.map((machine) => <Machine key={machine.id} copy={copy} fmt={fmt} machine={machine} isCompared={isCompared} press={press} approve={approve} />)}

    <section className="st-sheet">
      <details className={styles.ended}>
        <summary><span id="control-ended">{fill(copy.endedFaults, { n: ended.length })}</span> <span className={styles.note}>{copy.endedNote}</span></summary>
        {ended.length > 0 && <Faults copy={copy} fmt={fmt} incidents={ended} silent={silentOf(machines)} labelledBy="control-ended" isEnded />}
      </details>

      {requests && <details className={styles.ended}>
        <summary><span id="control-requests">{fill(copy.requests, { n: requests.length })}</span> <span className={styles.note}>{copy.requestsNote}</span></summary>
        {requests.length > 0 && <Requests copy={copy} fmt={fmt} requests={requests} />}
      </details>}
    </section>
  </>;
}

function Table({ columns, labelledBy, isFaded, children }: { columns: string[]; labelledBy: string; isFaded?: boolean; children: ReactNode }) {
  return <div className={`${styles.tableWrap} ${isFaded ? styles.faded : ""}`}>
    <table className={styles.table} aria-labelledby={labelledBy}>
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
      <td><div className={styles.who}><strong>{incident.label}</strong><span>{place(incident)}</span></div></td>
      <td data-label={columns.reason}>{fmt.reason(incident.reason)}</td>
      <td data-label={columns.opened}><div className={styles.who}>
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
      <td data-label={columns.program}><div className={styles.who}><strong>{request.label}</strong><span>{request.machine_name}</span></div></td>
      <td data-label={columns.action}>{copy.actions[request.action]}</td>
      <td data-label={columns.reason}>{request.reason}</td>
      <td data-label={columns.result}><div className={styles.who}><RequestState copy={copy} request={request} /><RequestNote copy={copy} fmt={fmt} request={request} /></div></td>
    </tr>)}
  </Table>;
}

function Machine({ copy, fmt, machine, isCompared, press, approve }: {
  copy: ControlCopy; fmt: Fmt; machine: ControlMachine; isCompared: boolean; press: Press; approve: Approve;
}) {
  const state = machineState(machine);
  const id = `control-${machine.id}`;
  const isSilent = state === "silent";
  const hasControl = (program: Program) => Boolean(program.actions?.length || lastRequest(program, fmt.now));
  const isControlled = machine.programs.some(hasControl);
  const { columns } = copy;
  return <section className={`st-sheet ${styles.machine}`} aria-labelledby={id}>
    <header className={styles.head}>
      <h2 id={id}>{machine.name}</h2>
      {state === "waiting" && <span className="st-tag" data-tone="muted">{copy.waiting}</span>}
      {isSilent && <span className="st-tag" data-tone="warn">{fill(copy.silent, { age: fmt.age((machine.silent_seconds ?? 0) * 1000) })}</span>}
      {state === "reporting" && countStates(machine.programs).map(([status, n]) =>
        <span key={status} className="st-tag" data-tone={TONES[status]} data-status={status}>{fill(copy.counts[status], { n })}</span>)}
    </header>
    <p className={styles.note}>
      {machine.seen_at === null ? copy.waitingNote : fill(copy.seen, { time: fmt.at(machine.seen_at), age: fmt.passed(machine.seen_at) })}
      {isSilent && machine.programs.length > 0 && ` · ${copy.lastKnown}`}
    </p>
    {isCompared && state !== "waiting" && <Recorded copy={copy} fmt={fmt} machine={machine} approve={approve} />}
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

function ProgramRow({ copy, fmt, program, isSilent, children }: { copy: ControlCopy; fmt: Fmt; program: Program; isSilent: boolean; children: ReactNode }) {
  const { columns } = copy;
  const state = programState(program);
  // what a silent machine said last is told as the past, and without how long it has lasted
  const words = isSilent ? copy.states.was : copy.states[program.kind] ?? copy.states.service;
  const jobs = waitingJobs(program);
  const since = program.since && (isSilent ? fmt.at(program.since) : fill(copy.since, { time: fmt.at(program.since), age: fmt.passed(program.since) }));
  return <tr>
    <td><div className={styles.who}><strong>{program.label}</strong><span>{program.name}</span></div></td>
    <td data-label={columns.state}><div className={styles.who}>
      <span className="st-tag" data-tone={TONES[state]} data-status={state}>{words[state]}</span>
      {state !== "ok" && program.reason && <span>{fmt.reason(program.reason)}</span>}
      {jobs && <span>{jobs.waiting === 0 ? copy.noJobs : fill(copy.jobs, { n: jobs.waiting })}{jobs.oldestMs !== null && ` · ${fill(copy.oldestJob, { age: fmt.age(jobs.oldestMs) })}`}</span>}
    </div></td>
    <td data-label={columns.since}>{since}</td>
    <td data-label={columns.lastOk}>{program.last_ok_at && fmt.at(program.last_ok_at)}</td>
    <td data-label={columns.next}>{program.next_at && fmt.at(program.next_at)}</td>
    {children}
  </tr>;
}
