"use client";

// What can be asked of a program, and what became of the last request. The database and the machine decide what is allowed.

import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";
import { useRef, useTransition, type FormEvent, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import type { PressAnswer, requestAction } from "@/app/[locale]/server/control/actions";
import styles from "@/app/[locale]/server/control/control.module.css";
import portal from "@/app/[locale]/server/portal.module.css";
import { useKept } from "@/components/kept-state";
import type { Fmt, OnAnswer } from "@/components/server-control";
import type { ControlCopy } from "@/lib/control-copy";
import { fittingActions, isOpenRequest, lastRequest, withRequest } from "@/lib/control-model.mjs";
import { fill } from "@/lib/reserve-copy";
import type { ControlAction, ControlMachine, ControlRequest, Program } from "@/lib/server/control-db";

export const TONES: Record<string, string> = { failed: "amber", unknown: "muted", stopped: "muted", ok: "blue", idle: "muted" };
export const REQUEST_TONES = { pending: "blue", taken: "blue", done: "blue", failed: "amber", expired: "muted", unanswered: "muted" };
/** As much as the database keeps. */
const REASON_LENGTH = 160;

export type RequestAction = typeof requestAction;
/** How something is asked of a program. Null while nothing may be pressed. */
export type Press = { request: RequestAction; onAnswer: OnAnswer } | null;

export function RequestState({ copy, request: { state } }: { copy: ControlCopy; request: ControlRequest }) {
  return <span className={`${portal.badge} ${styles.request}`} data-tone={REQUEST_TONES[state]} data-status={state}>{copy.requestStates[state]}</span>;
}

/** The short word of the machine after a failure, or what it means that there is no result. */
export function RequestNote({ copy, fmt, request: { state, message } }: { copy: ControlCopy; fmt: Fmt; request: ControlRequest }) {
  const note = state === "failed" ? fmt.reason(message) : state === "expired" || state === "unanswered" ? copy.requestNotes[state] : null;
  return note && <span>{note}</span>;
}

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
export function ProgramControl({ copy, fmt, machine, program, press }: {
  copy: ControlCopy; fmt: Fmt; machine: ControlMachine; program: Program; press: Press;
}) {
  const [draft, setDraft] = useKept<Draft | null>(`draft ${machine.id}/${program.name}`, null);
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
  const leave = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault(); // this Escape is for the form, and not for what it stands in
    if (!isSending) cancel();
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
      press.onAnswer(request && ((data) => withRequest(data, machine.id, program.name, request)));
    });
  };

  return <div ref={box} className={styles.control} role="group" aria-label={`${program.label}: ${copy.columns.action}`} tabIndex={-1}>
    {actions.length > 0 && <div className={styles.buttons}>
      {actions.map((action) => <button key={action} type="button" className={portal.ghostButton} aria-expanded={open?.action === action}
        disabled={isSending} onClick={() => toggle(action)}>{copy.actions[action]}</button>)}
    </div>}

    {open && <form className={styles.form} onSubmit={submit} onKeyDown={leave}>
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
