"use client";

// The plan of the machines: the virtual machines inside the computer that runs them, the laptop below it, and the lines
// between the programs. lib/control-map.mjs knows the lines and their ways; this file only measures the boxes and draws.

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import styles from "@/app/[locale]/server/control/control-plan.module.css";
import { TONES } from "@/components/control-program";
import type { Fmt } from "@/components/server-control";
import type { ControlCopy } from "@/lib/control-copy";
import { GUESTS, HOST, OUTSIDE, splitPrograms, trace, wayOf, type Group, type LiveLine, type Point, type Rect } from "@/lib/control-map.mjs";
import { countStates, isOpenRequest, machineState, programState, versionState, waitingJobs } from "@/lib/control-model.mjs";
import { fill } from "@/lib/reserve-copy";
import type { ControlMachine, Program } from "@/lib/server/control-db";

type Pick = (key: string) => void;
type Shared = { copy: ControlCopy; fmt: Fmt; picked: string | null; hot: Set<string> | null; onPick: Pick; onPoint: (key: string | null) => void };

export function ControlPlan({ copy, fmt, machines, lines, group, picked, onPick }: {
  copy: ControlCopy; fmt: Fmt; machines: ControlMachine[]; lines: LiveLine[]; group: Group | null; picked: string | null; onPick: Pick;
}) {
  const root = useRef<HTMLDivElement>(null);
  const parts = machines.map((m) => `${m.id}:${m.programs.map((p) => p.name)}`).join(";");
  const rects = useRects(root, parts);
  const [pointed, setPointed] = useState<string | null>(null);
  const start = pointed ?? picked;
  const turns = useMemo(() => (start ? trace(lines, start) : null), [lines, start]);
  // a part that no line touches traces nothing, and then nothing has to step back for it
  const hot = turns && turns.size > 0 ? new Set([start!, ...lines.filter(({ id }) => turns.has(id)).flatMap(({ from, to }) => [from, to])]) : null;
  const shared: Shared = { copy, fmt, picked, hot, onPick, onPoint: setPointed };

  const host = machines.find(({ id }) => id === HOST);
  const guests = machines.filter(({ id }) => GUESTS.includes(id));
  const others = machines.filter((machine) => machine !== host && !guests.includes(machine));

  return <div ref={root} className={styles.plan} role="group" aria-label={copy.plan.label}>
    {rects && <Wires copy={copy} machines={machines} lines={lines} rects={rects} group={group} turns={hot && turns} start={start} />}
    <div className={styles.outside}>
      {OUTSIDE.map((id) => <Part key={id} part={`@${id}`} className={`st-btn ${styles.pad}`} style={{ gridArea: id }} {...shared}><strong>{copy.plan.outside[id].name}</strong></Part>)}
    </div>
    {(host || guests.length > 0) && <section className={`${styles.machine} ${styles.host}`} data-part={host && HOST} data-state={host && machineState(host)} aria-label={host?.name}>
      {host && <Head machine={host} {...shared} />}
      <div className={styles.halves}>{guests.map((machine) => <section key={machine.id} className={`${styles.machine} ${styles.guest}`} data-part={machine.id} data-state={machineState(machine)} aria-label={machine.name}>
        <Head machine={machine} {...shared} />
        <Cells machine={machine} {...shared} />
      </section>)}</div>
      {host && <div className={`${styles.halves} ${styles.strip}`}><Cells machine={host} isSplit {...shared} /></div>}
    </section>}
    {others.map((machine) => <section key={machine.id} className={`${styles.machine} ${styles.other}`} data-part={machine.id} data-state={machineState(machine)} aria-label={machine.name}>
      <div className={`${styles.halves} ${styles.strip}`}><Cells machine={machine} isSplit head={<Head machine={machine} {...shared} />} {...shared} /></div>
    </section>)}
  </div>;
}

/** Everything on the plan that can be picked. The box that is measured is the button itself, or for a machine the box around it. */
function Part({ part, isMeasured = true, className, style, children, picked, hot, onPick, onPoint, ...data }: Shared & {
  part: string; isMeasured?: boolean; className: string; style?: CSSProperties; children: ReactNode; "data-state"?: string; "data-wide"?: boolean;
}) {
  const { "data-state": state, "data-wide": isWide } = data;
  return <button type="button" className={className} style={style} data-pick={part} data-part={isMeasured ? part : undefined} data-state={state} data-wide={isWide || undefined}
    data-back={(hot && !hot.has(part)) || undefined} aria-pressed={picked === part} onClick={() => onPick(part)}
    onPointerEnter={(event) => { if (event.pointerType === "mouse") onPoint(part); }} onPointerLeave={() => onPoint(null)}>{children}</button>;
}

function Head({ machine, ...shared }: Shared & { machine: ControlMachine }) {
  const { copy, fmt } = shared;
  return <Part part={machine.id} isMeasured={false} className={styles.head} {...shared} hot={null}>
    <strong>{machine.name}</strong><MachineBadge copy={copy} fmt={fmt} machine={machine} />
  </Part>;
}

/** The one thing to know about a machine: that it is silent, that a new version goes in or waits, or how many programs are in the state that needs a person most. */
export function MachineBadge({ copy, fmt, machine }: { copy: ControlCopy; fmt: Fmt; machine: ControlMachine }) {
  const state = machineState(machine);
  if (state === "waiting") return <span className="st-tag" data-tone="muted">{copy.waiting}</span>;
  if (state === "silent") return <span className="st-tag" data-tone="warn">{fill(copy.silent, { age: fmt.age((machine.silent_seconds ?? 0) * 1000) })}</span>;
  const [first] = countStates(machine.programs), version = versionState(machine, fmt.now);
  const isWell = !first || first[0] === "ok" || first[0] === "idle";
  if (version === "running" || (version === "due" && isWell)) return <span className="st-tag" data-tone="news">{version === "due" ? copy.recorded.due : copy.apply.states.taken}</span>;
  return first ? <span className="st-tag" data-tone={TONES[first[0]]} data-status={first[0]}>{fill(copy.counts[first[0]], { n: first[1] })}</span> : null;
}

function Cells({ machine, isSplit = false, head, ...shared }: Shared & { machine: ControlMachine; isSplit?: boolean; head?: ReactNode }) {
  const { own, upkeep } = splitPrograms(machine.programs);
  const isSilent = machineState(machine) === "silent";
  const cell = (program: Program, className: string, isShort = false) => <Part key={program.name} part={`${machine.id}/${program.name}`} className={className}
    data-state={isSilent ? "past" : programState(program)} data-wide={waitingJobs(program) !== null} {...shared}>
    <strong>{program.label}</strong>
    <CellState copy={shared.copy} fmt={shared.fmt} program={program} isSilent={isSilent} isShort={isShort} />
  </Part>;
  const first = <div className={styles.cells}>{head}{own.map((program) => cell(program, `st-btn ${styles.cell}`))}
    {machine.programs.length === 0 && <span className={styles.none}>{machineState(machine) === "waiting" ? shared.copy.waitingNote : shared.copy.noPrograms}</span>}</div>;
  const last = upkeep.length > 0 && <div className={`${styles.cells} ${styles.basics}`}>{upkeep.map((program) => cell(program, `st-btn ${styles.upkeep}`, true))}</div>;
  return isSplit ? <>{first}{last}</> : <div className={styles.stack}>{first}{last}</div>;
}

function CellState({ copy, fmt, program, isSilent, isShort }: { copy: ControlCopy; fmt: Fmt; program: Program; isSilent: boolean; isShort: boolean }) {
  const state = programState(program), jobs = waitingJobs(program), { request } = program;
  const word = (isSilent ? copy.states.was : copy.states[program.kind] ?? copy.states.service)[state];
  const news = isSilent ? null
    : state === "idle" ? program.next_at && fmt.at(program.next_at)
    : state !== "ok" ? null
    : jobs ? (jobs.waiting === 0 ? copy.noJobs : fill(copy.jobs, { n: jobs.waiting }))
    : program.kind === "timer" ? program.last_ok_at && fmt.at(program.last_ok_at)
    : program.since && fill(copy.plan.lasting, { age: fmt.passed(program.since) });
  const more = isOpenRequest(request) ? `${copy.actions[request!.action]} ${copy.requestStates[request!.state]}` : isShort ? null : news;
  return <span className={styles.says}>
    <Wave state={state} kind={program.kind} isPast={isSilent} />
    <span className={state === "ok" && !isSilent ? "sr-only" : undefined}>{word}{more && ","}</span>
    {more && <span className={isOpenRequest(request) ? undefined : styles.news}>{more}</span>}
  </span>;
}

const WAVES = {
  service: "M1 10H6V2H25", timer: "M1 10H4V2H9V10H14V2H19V10H25",
  stopped: "M1 2H9V10H25", idle: "M1 10H25", failed: "M1 2H8L18 10H25M1 10H8L18 2H25", unknown: "M1 6H25",
};
export type WaveName = keyof typeof WAVES;

/** The state as a logic signal: high, a clock, low, two values at once (X), or nobody drives it (Z). The word always stands beside it. */
export function Wave({ state, kind, isPast = false }: { state: string; kind: string; isPast?: boolean }) {
  const name: WaveName = state === "ok" ? (kind === "timer" ? "timer" : "service") : state in WAVES ? state as WaveName : "unknown";
  return <svg className={styles.wave} data-wave={name} data-past={isPast || undefined} viewBox="0 0 26 12" aria-hidden="true"><path d={WAVES[name]} /></svg>;
}

/** What the waves mean, under the plan. */
export function WaveLegend({ copy }: { copy: ControlCopy }) {
  return <dl className={styles.legend} aria-label={copy.plan.legend}>
    {([["service", "ok", "service"], ["timer", "ok", "timer"], ["stopped", "stopped", ""], ["failed", "failed", ""], ["unknown", "unknown", ""], ["idle", "idle", ""]] as const).map(([name, state, kind]) =>
      <div key={name}><dt><Wave state={state} kind={kind} /></dt><dd>{copy.plan.waves[name]}</dd></div>)}
  </dl>;
}

// ---------------------------------------------------------------- the lines

/** Where every part stands inside the plan. Measured again when the layout or the list of programs changes. */
function useRects(root: RefObject<HTMLDivElement | null>, parts: string) {
  const [rects, setRects] = useState<Map<string, Rect> | null>(null);
  useEffect(() => {
    const plan = root.current;
    if (!plan) return;
    const boxes = [...plan.querySelectorAll<HTMLElement>("[data-part]")];
    const measure = () => {
      const base = plan.getBoundingClientRect(), edge = plan.clientLeft; // the lines are placed inside the border
      const next = new Map(boxes.map((box) => {
        const { left, top, width, height } = box.getBoundingClientRect();
        return [box.dataset.part!, { x: left - base.left - edge, y: top - base.top - edge, w: width, h: height }] as const;
      }));
      setRects((was) => (was && JSON.stringify([...was]) === JSON.stringify([...next]) ? was : next));
    };
    const observer = new ResizeObserver(measure);
    for (const box of [plan, ...boxes]) observer.observe(box);
    return () => observer.disconnect();
  }, [root, parts]);
  return rects;
}

const crisp = (n: number) => Math.round(n) + 0.5;
const pathOf = (points: Point[]) => `M${points.map(([x, y]) => `${crisp(x)} ${crisp(y)}`).join("L")}`;
/** How long a signal takes for one line. The next line of the trace starts when it is through. */
const STEP_S = 0.28;

function Wires({ copy, machines, lines, rects, group, turns, start }: {
  copy: ControlCopy; machines: ControlMachine[]; lines: LiveLine[]; rects: Map<string, Rect>; group: Group | null; turns: Map<string, number> | null; start: string | null;
}) {
  const [first] = useState(() => new Map(machines.map(({ id, seen_at }) => [id, seen_at])));
  return <svg className={styles.wires} aria-hidden="true">
    {lines.map((line) => {
      const way = wayOf(line.id, rects);
      if (!way) return null;
      const { points, pads, label, anchor } = way, d = pathOf(points), turn = turns?.get(line.id);
      const isBack = turns ? turn === undefined : group !== null && group !== line.group;
      const beat = line.group === "report" ? machines.find(({ id }) => id === line.from)?.seen_at : null;
      return <g key={line.id} data-line={line.id} data-group={line.group} data-state={line.state} data-hot={turn !== undefined || undefined} data-back={isBack || undefined}>
        <path className={styles.wire} d={d} pathLength={line.group === "service" && line.state === "ok" ? 1 : undefined} />
        <Arrow points={points} />
        {line.isBoth && <Arrow points={[...points].reverse()} />}
        {pads.map(([x, y]) => <rect key={`${x} ${y}`} className={styles.pin} x={crisp(x) - 3} y={crisp(y) - 3} width={6} height={6} />)}
        {line.state === "cut" && <Cut points={points} />}
        {label && <text className={styles.name} x={label[0]} y={label[1]} dy=".35em" textAnchor={anchor}>{copy.plan.lines[line.id as keyof typeof copy.plan.lines]}</text>}
        {/* a report that has just come, and the way that is being traced: each runs once */}
        {beat && beat !== first.get(line.from) && line.state === "ok" && <path key={beat} className={styles.pulse} d={d} pathLength={1} />}
        {turn !== undefined && line.state === "ok" && <path key={`${start} ${turn}`} className={styles.pulse} style={{ animationDelay: `${turn * STEP_S}s` }} d={d} pathLength={1} />}
      </g>;
    })}
  </svg>;
}

function Arrow({ points }: { points: Point[] }) {
  const [[x0, y0], [x1, y1]] = points.slice(-2);
  const [ux, uy] = [Math.sign(x1 - x0), Math.sign(y1 - y0)], x = crisp(x1), y = crisp(y1);
  return <path className={styles.arrow} d={`M${x} ${y}L${x - ux * 7 - uy * 3.5} ${y - uy * 7 - ux * 3.5}L${x - ux * 7 + uy * 3.5} ${y - uy * 7 + ux * 3.5}Z`} />;
}

/** On the middle of the longest piece of the line. */
function Cut({ points }: { points: Point[] }) {
  const length = (i: number) => Math.abs(points[i + 1][0] - points[i][0]) + Math.abs(points[i + 1][1] - points[i][1]);
  const at = points.slice(1).reduce((best, _, i) => (length(i) > length(best) ? i : best), 0);
  const x = crisp((points[at][0] + points[at + 1][0]) / 2), y = crisp((points[at][1] + points[at + 1][1]) / 2);
  return <path className={styles.cut} d={`M${x - 5} ${y - 5}L${x + 5} ${y + 5}M${x + 5} ${y - 5}L${x - 5} ${y + 5}`} />;
}
