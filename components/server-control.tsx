"use client";

import { useEffect, useState, type ReactNode } from "react";
import styles from "@/app/[locale]/server/control/control.module.css";
import portal from "@/app/[locale]/server/portal.module.css";
import type { ControlCopy } from "@/lib/control-copy";
import { ageOf, countStates, dayOf, machineState, programState, reasonOf, sortPrograms } from "@/lib/control-model.mjs";
import { fill } from "@/lib/reserve-copy";
import type { ControlAnswer, ControlMachine, ControlVisit, Incident, Program } from "@/lib/server/control-db";

const REFRESH_MS = 30_000;
/** Two refreshes are missing. A tab that was hidden for longer also says so until its first new answer. */
const OLD_MS = 60_000;

const TONES: Record<string, string> = { failed: "amber", unknown: "muted", stopped: "muted", ok: "blue" };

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

/** Asks every 30 seconds while the page is visible, and at once when it comes into sight later than that. */
function poll({ askedAt, onTick, onVisit }: {
  askedAt: number; onTick?: () => void; onVisit: (visit: ControlVisit | null) => void;
}) {
  let isAsking = false, isStopped = false;
  const tick = async () => {
    if (document.visibilityState !== "visible") return;
    onTick?.();
    if (isAsking || Math.abs(Date.now() - askedAt) < REFRESH_MS) return; // abs: somebody may set the clock back
    isAsking = true;
    const visit = await ask();
    isAsking = false;
    askedAt = Date.now();
    if (!isStopped) onVisit(visit);
  };
  void tick();
  const timer = window.setInterval(tick, 1000);
  document.addEventListener("visibilitychange", tick);
  return () => {
    isStopped = true;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", tick);
  };
}

/** When this tab got the answers that came with a page. "Back" inside the site shows such an answer again. */
const arrivedAt = new Map<string, number>();

function useLatest(initial: ControlAnswer) {
  const [latest, setLatest] = useState({ data: initial, ageMs: 0, isFailed: false });
  useEffect(() => {
    let gotAt = arrivedAt.get(initial.now) ?? Date.now();
    arrivedAt.set(initial.now, gotAt);
    return poll({
      askedAt: gotAt,
      onTick: () => {
        const ageMs = Math.floor(Math.max(0, Date.now() - gotAt) / 10_000) * 10_000; // the screen is drawn again only then
        setLatest((was) => (was.ageMs === ageMs ? was : { ...was, ageMs }));
      },
      onVisit: (visit) => {
        if (visit?.kind === "hidden") return window.location.reload();
        if (visit?.kind !== "ok") return setLatest((was) => ({ ...was, isFailed: true }));
        gotAt = Date.now();
        setLatest({ data: visit.data, ageMs: 0, isFailed: false });
      },
    });
  }, [initial]);
  return { ...latest, isOld: latest.isFailed || latest.ageMs >= OLD_MS };
}

/**
 * Shown instead of the screen. It loads the page again as soon as there is something else to say.
 * While the database is away nobody knows who looks, so it gets its one message and not the words of the screen.
 */
export function WaitForControl({ kind, message }: { kind: "away" | "not_ready"; message: string }) {
  useEffect(() => poll({
    askedAt: Date.now(),
    onVisit: (next) => { if (next && next.kind !== kind) window.location.reload(); },
  }), [kind]);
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
  return { at, age, reason, passed: (time: string) => age(Date.parse(now) - Date.parse(time)) };
}
type Fmt = ReturnType<typeof formatters>;

/** Every machine, its programs, and the faults of the club. It only shows. Which machine is silent is the DB's answer. */
export function ServerControl({ copy, initial }: { copy: ControlCopy; initial: ControlAnswer }) {
  const { data, ageMs, isOld } = useLatest(initial);
  const fmt = formatters(copy, data.now);
  const shownAt = `${fmt.at(data.now)}:${data.now.slice(17, 19)}`; // seconds are the same in every time zone
  const silent = new Set(data.machines.filter((m) => machineState(m) === "silent").map((m) => m.id));
  const { open_incidents: open, recent_resolved: ended } = data;

  return <div className={`${styles.screen} ${isOld ? styles.faded : ""}`}>
    <p className={isOld ? portal.alert : portal.ok}>
      <span role="status">{isOld && copy.old}</span>{" "}
      {isOld ? fill(copy.oldAt, { time: shownAt, age: fmt.age(ageMs) }) : fill(copy.shownAt, { time: shownAt })}
    </p>

    <section className={styles.section} aria-labelledby="control-faults">
      <h2 id="control-faults">{open.length > 0 ? fill(copy.openFaults, { n: open.length }) : copy.noOpenFaults}</h2>
      {open.length > 0 && <Faults copy={copy} fmt={fmt} incidents={open} silent={silent} labelledBy="control-faults" />}
    </section>

    {data.machines.map((machine) => <Machine key={machine.id} copy={copy} fmt={fmt} machine={machine} />)}

    <details className={styles.ended}>
      <summary><span id="control-ended">{fill(copy.endedFaults, { n: ended.length })}</span> <span className={styles.note}>{copy.endedNote}</span></summary>
      {ended.length > 0 && <Faults copy={copy} fmt={fmt} incidents={ended} silent={silent} labelledBy="control-ended" isEnded />}
    </details>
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

function Machine({ copy, fmt, machine }: { copy: ControlCopy; fmt: Fmt; machine: ControlMachine }) {
  const state = machineState(machine);
  const id = `control-${machine.id}`;
  const isSilent = state === "silent";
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
    {machine.programs.length > 0
      ? <Table labelledBy={id} isFaded={isSilent} columns={[columns.program, columns.state, columns.since, columns.lastOk, columns.next]}>
        {sortPrograms(machine.programs).map((program) => <ProgramRow key={program.name} copy={copy} fmt={fmt} program={program} isSilent={isSilent} />)}
      </Table>
      : state !== "waiting" && <p className={styles.note}>{copy.noPrograms}</p>}
  </section>;
}

function ProgramRow({ copy, fmt, program, isSilent }: { copy: ControlCopy; fmt: Fmt; program: Program; isSilent: boolean }) {
  const { columns } = copy;
  const state = programState(program);
  // what a silent machine said last is told as the past, and without how long it has lasted
  const words = isSilent ? copy.states.was : copy.states[program.kind] ?? copy.states.service;
  const since = program.since && (isSilent ? fmt.at(program.since) : fill(copy.since, { time: fmt.at(program.since), age: fmt.passed(program.since) }));
  return <tr>
    <td><div className={portal.who}><strong>{program.label}</strong><span>{program.name}</span></div></td>
    <td data-label={columns.state}><div className={portal.who}>
      <span className={portal.badge} data-tone={TONES[state]} data-status={state}>{words[state]}</span>
      {state !== "ok" && program.reason && <span>{fmt.reason(program.reason)}</span>}
    </div></td>
    <td data-label={columns.since}>{since}</td>
    <td data-label={columns.lastOk}>{program.last_ok_at && fmt.at(program.last_ok_at)}</td>
    <td data-label={columns.next}>{program.next_at && fmt.at(program.next_at)}</td>
  </tr>;
}
