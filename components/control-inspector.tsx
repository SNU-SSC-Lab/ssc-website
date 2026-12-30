"use client";

// What is told beside the plan: the whole club, or the one part that is picked, with what goes in and out of it and what
// can be asked of it. On a narrow screen it comes up from the bottom edge.

import type { KeyboardEvent, ReactNode, Ref } from "react";
import styles from "@/app/[locale]/server/control/control-plan.module.css";
import control from "@/app/[locale]/server/control/control.module.css";
import portal from "@/app/[locale]/server/portal.module.css";
import { MachineBadge, Wave } from "@/components/control-plan";
import { ProgramControl, TONES, type Press } from "@/components/control-program";
import { Recorded, type Approve } from "@/components/control-recorded";
import type { Fmt } from "@/components/server-control";
import type { ControlCopy } from "@/lib/control-copy";
import { endsOf, findPart, type LiveLine, type Outside } from "@/lib/control-map.mjs";
import { lastRequest, machineState, programState, sortPrograms, waitingJobs } from "@/lib/control-model.mjs";
import { fill } from "@/lib/reserve-copy";
import type { ControlMachine, Program } from "@/lib/server/control-db";

type Common = { copy: ControlCopy; fmt: Fmt; machines: ControlMachine[]; lines: LiveLine[]; onPick: (key: string | null) => void };
type Asking = { press: Press; approve: Approve; isCompared: boolean };

export function ControlInspector({ ref, isOver, picked, press, approve, isCompared, ...common }: Common & Asking & { ref: Ref<HTMLElement>; isOver: boolean; picked: string | null }) {
  const { copy, machines, onPick } = common;
  const part = picked && !picked.startsWith("@") ? findPart(machines, picked) : null;
  return <aside ref={ref} className={styles.inspector} data-open={picked !== null || undefined} tabIndex={-1} aria-label={copy.plan.details} onKeyDown={isOver ? stayInside : undefined}>
    {picked !== null && <div className={styles.top}>
      {part?.program ? <button type="button" onClick={() => onPick(part.machine.id)}>{part.machine.name}</button> : <span>{part ? copy.plan.machine : copy.plan.beyond}</span>}
      <button type="button" onClick={() => onPick(null)}>{copy.plan.close}</button>
    </div>}
    {picked === null ? <Overview {...common} />
      : part?.program ? <ProgramDetails key={picked} machine={part.machine} program={part.program} press={press} {...common} />
      : part ? <MachineDetails key={picked} machine={part.machine} approve={approve} isCompared={isCompared} {...common} />
      : <OutsideDetails id={picked.slice(1) as Outside} {...common} />}
  </aside>;
}

/** What lies over the page keeps the focus: Tab goes around in it, and not to what it hides. */
function stayInside(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== "Tab") return;
  const stops = [...event.currentTarget.querySelectorAll<HTMLElement>("a[href], button:enabled, input, summary, [tabindex='0']")].filter((stop) => stop.checkVisibility());
  const edge = event.shiftKey ? stops[0] : stops.at(-1);
  if (document.activeElement !== edge && !(event.shiftKey && document.activeElement === event.currentTarget)) return;
  event.preventDefault();
  (event.shiftKey ? stops.at(-1) : stops[0])?.focus();
}

function Overview({ copy, fmt, machines, onPick }: Common) {
  const { waves } = copy.plan;
  return <>
    <h3>{copy.plan.overview}</h3>
    <ul className={styles.list}>{machines.map((machine) => <li key={machine.id}>
      <button type="button" onClick={() => onPick(machine.id)}><span>{machine.name}</span><MachineBadge copy={copy} fmt={fmt} machine={machine} /></button>
    </li>)}</ul>
    <h4>{copy.plan.legend}</h4>
    <dl className={styles.legend}>
      {([["service", "ok", "service"], ["timer", "ok", "timer"], ["stopped", "stopped", ""], ["failed", "failed", ""], ["unknown", "unknown", ""], ["idle", "idle", ""]] as const).map(([name, state, kind]) =>
        <div key={name}><dt><Wave state={state} kind={kind} /></dt><dd>{waves[name]}</dd></div>)}
    </dl>
    <p className={control.note}>{copy.plan.hint}</p>
  </>;
}

function OutsideDetails({ id, ...common }: Common & { id: Outside }) {
  const { name, note } = common.copy.plan.outside[id];
  return <>
    <h3>{name}</h3>
    <p className={control.note}>{note}</p>
    <p className={control.note}>{common.copy.plan.outsideNote}</p>
    <Signals part={`@${id}`} {...common} />
  </>;
}

function MachineDetails({ machine, approve, isCompared, ...common }: Common & Pick<Asking, "approve" | "isCompared"> & { machine: ControlMachine }) {
  const { copy, fmt, onPick } = common, state = machineState(machine);
  return <>
    <h3>{machine.name}</h3>
    <p className={styles.state}><MachineBadge copy={copy} fmt={fmt} machine={machine} /></p>
    <p className={control.note}>{machine.seen_at === null ? copy.waitingNote : fill(copy.seen, { time: fmt.at(machine.seen_at), age: fmt.passed(machine.seen_at) })}</p>
    {isCompared && state !== "waiting" && <Recorded copy={copy} fmt={fmt} machine={machine} approve={approve} />}
    <Signals part={machine.id} {...common} />
    {machine.programs.length > 0 && <>
      <h4>{state === "silent" ? copy.lastKnown : copy.columns.program}</h4>
      <ul className={styles.list}>{sortPrograms(machine.programs).map((program) => <li key={program.name}>
        <button type="button" onClick={() => onPick(`${machine.id}/${program.name}`)}><span>{program.label}</span>
          <Wave state={programState(program)} kind={program.kind} isPast={state === "silent"} /><span className="sr-only">{wordOf(copy, program, state === "silent")}</span></button>
      </li>)}</ul>
    </>}
  </>;
}

const wordOf = (copy: ControlCopy, program: Program, isSilent: boolean) =>
  (isSilent ? copy.states.was : copy.states[program.kind] ?? copy.states.service)[programState(program)];

function ProgramDetails({ machine, program, press, ...common }: Common & Pick<Asking, "press"> & { machine: ControlMachine; program: Program }) {
  const { copy, fmt } = common, { columns } = copy;
  const isSilent = machineState(machine) === "silent", state = programState(program), jobs = waitingJobs(program);
  const facts: [string, ReactNode][] = [
    [columns.reason, state !== "ok" && fmt.reason(program.reason)],
    [columns.since, program.since && (isSilent ? fmt.at(program.since) : fill(copy.since, { time: fmt.at(program.since), age: fmt.passed(program.since) }))],
    [columns.lastOk, program.last_ok_at && fmt.at(program.last_ok_at)],
    [columns.next, program.next_at && fmt.at(program.next_at)],
    [copy.plan.queue, jobs && `${jobs.waiting === 0 ? copy.noJobs : fill(copy.jobs, { n: jobs.waiting })}${jobs.oldestMs === null ? "" : ` · ${fill(copy.oldestJob, { age: fmt.age(jobs.oldestMs) })}`}`],
  ];
  return <>
    <h3>{program.label}</h3>
    <p className={styles.state}>
      <Wave state={state} kind={program.kind} isPast={isSilent} />
      <span className={portal.badge} data-tone={isSilent ? "muted" : TONES[state]} data-status={state}>{wordOf(copy, program, isSilent)}</span>
      <span className={portal.mono}>{program.name}</span>
    </p>
    <dl className={styles.facts}>{facts.map(([name, value]) => value && <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
    {Boolean(program.actions?.length || lastRequest(program, fmt.now)) && <ProgramControl copy={copy} fmt={fmt} machine={machine} program={program} press={isSilent ? null : press} />}
    <Signals part={`${machine.id}/${program.name}`} {...common} />
  </>;
}

/** What comes in and what goes out, in words. On a narrow screen, where no lines are drawn, this is where they are told. */
function Signals({ part, copy, machines, lines, onPick }: Common & { part: string }) {
  const { incoming, outgoing } = endsOf(lines, part);
  const nameOf = (key: string) => {
    if (key.startsWith("@")) return copy.plan.outside[key.slice(1) as Outside].name;
    const found = findPart(machines, key);
    return found ? [found.machine.name, found.program?.label].filter(Boolean).join(" · ") : key;
  };
  const list = (title: string, ends: LiveLine[], end: "from" | "to") => ends.length > 0 && <>
    <h4>{title}</h4>
    <ul className={styles.list}>{ends.map((line) => <li key={line.id}>
      <button type="button" onClick={() => onPick(line[end])}>
        <span><strong>{copy.plan.lines[line.id as keyof typeof copy.plan.lines]}</strong> {nameOf(line[end])}</span>
        {line.state !== "ok" && <span className={portal.badge} data-tone={line.state === "cut" ? "amber" : "muted"}>{copy.plan.lineStates[line.state]}</span>}
      </button>
    </li>)}</ul>
  </>;
  return <>{list(copy.plan.incoming, incoming, "from")}{list(copy.plan.outgoing, outgoing, "to")}</>;
}
