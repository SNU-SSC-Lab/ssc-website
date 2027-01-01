"use client";

import styles from "@/app/[locale]/server/control/control-plan.module.css";
import control from "@/app/[locale]/server/control/control.module.css";
import type { Fmt } from "@/components/server-control";
import type { ControlCopy } from "@/lib/control-copy";
import { findPart, happenings, placeOf, type Happening } from "@/lib/control-map.mjs";
import type { ControlAnswer } from "@/lib/server/control-db";

/** What happened, the newest first: faults, requests and applies in one list. */
export function ControlLog({ copy, fmt, data, onPick }: { copy: ControlCopy; fmt: Fmt; data: ControlAnswer; onPick: (key: string) => void }) {
  const { plan } = copy, all = happenings(data);
  const tell = (what: Happening): { part: string | null; where: string | null; label: string; note: string | null } => {
    if (what.kind === "request") {
      const { machine_id, machine_name, program, label, action, state, requested_by } = what.request;
      const part = [`${machine_id}/${program}`, machine_id].find((key) => findPart(data.machines, key)) ?? null;
      return { part, where: machine_name, label: `${label} ${copy.actions[action]}`, note: `${copy.requestStates[state]} · ${requested_by}` };
    }
    if (what.kind === "apply") return { part: what.machine.id, where: what.machine.name, label: plan.logKinds.apply, note: copy.apply.states[what.apply.state] };
    const { incident } = what;
    return {
      part: placeOf(data.machines, incident), where: incident.machine_name ?? (incident.source === "bot" ? copy.bot : null),
      label: incident.kind === "machine_silent" ? copy.silentMachine : incident.label, note: what.kind === "opened" ? fmt.reason(incident.reason) : null,
    };
  };
  return <section className={`st-sheet ${styles.log}`} aria-labelledby="control-log">
    <div className={control.head}><h2 id="control-log">{plan.log}</h2><p className={control.live}>{plan.logNote}</p></div>
    {all.length === 0 ? <p className={control.note}>{plan.noLog}</p> : <ol tabIndex={0} aria-labelledby="control-log">{all.map((what) => {
      const { part, where, label, note } = tell(what);
      return <li key={what.id} data-kind={what.kind}>
        <time dateTime={what.at}>{fmt.at(what.at)}</time>
        <span className={styles.kind}>{plan.logKinds[what.kind]}</span>
        <span>{part ? <button type="button" onClick={() => onPick(part)}>{[where, label].filter(Boolean).join(" · ")}</button> : label}</span>
        <span className={control.note}>{note}</span>
      </li>;
    })}</ol>}
  </section>;
}
