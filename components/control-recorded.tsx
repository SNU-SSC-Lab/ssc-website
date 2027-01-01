"use client";

// What a machine has against what is recorded for it, and the owner's approval to change that. The approval is a signature
// by a passkey over the exact text of the plan. The machine checks it itself, so nothing on this page has to be trusted for it.

import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { ApproveAnswer, applyAction } from "@/app/[locale]/server/control/actions";
import styles from "@/app/[locale]/server/control/control.module.css";
import { useKept } from "@/components/kept-state";
import type { Fmt, OnAnswer } from "@/components/server-control";
import type { ControlCopy } from "@/lib/control-copy";
import { applySteps, base64url, compareLink, compareRecorded, isOpenApply, isPlanOfNow, isUsedPlan, listed, machineState, pem, programState, readPlan, versionState, withApply } from "@/lib/control-model.mjs";
import { fill } from "@/lib/reserve-copy";
import type { Apply, Assertion, ControlMachine } from "@/lib/server/control-db";

const DAY_MS = 864e5;
const TOUCH_MS = 120_000;
/** After this long an apply is no longer an ordinary one, and nothing is said about how long it takes. */
const USUAL_MS = 180_000;
const TONES = { pending: "news", taken: "news", done: "plain", failed: "warn", refused: "warn", expired: "muted", unanswered: "muted" };

/** How a machine is asked to apply its plan. Null while nothing may be pressed. */
export type Approve = { apply: typeof applyAction; onAnswer: OnAnswer } | null;

/** Why an approval did not go through. An apply that is newer than `after` ends it for good, and the end of the one that was in the way too. */
type Refusal = { text: string; after: number | undefined; isBusy?: boolean };

/** An approval that is open, over the text of its plan. It ends with the next apply, also with one from another device. */
type Opened = { plan: string; after: number | undefined };

export function Recorded({ copy, fmt, machine, approve }: { copy: ControlCopy; fmt: Fmt; machine: ControlMachine; approve: Approve }) {
  const [refusal, setRefusal] = useKept<Refusal | null>(`refusal ${machine.id}`, null); // here and not at the button, which goes away with the plan
  const { apply } = machine, last = apply && Date.parse(fmt.now) - Date.parse(apply.requested_at) < DAY_MS ? apply : null;
  const isRunning = isOpenApply(last);
  const told = refusal && refusal.after === apply?.id && (isRunning || !refusal.isBusy) && <p className={styles.refusal} role="alert">{refusal.text}</p>;
  if (isRunning) return <><Running copy={copy} fmt={fmt} machine={machine} apply={last!} />{told}</>;
  return <>
    {last && <LastApply copy={copy} fmt={fmt} apply={last} />}
    {machineState(machine) === "reporting" && <Version copy={copy} fmt={fmt} machine={machine} approve={approve} onRefusal={setRefusal} />}
    {told}
  </>;
}

type Item = { module: string; from: string | null; to: string };

/** What is installed, or the version that waits: what it is, what it changes, what it stops, and the one thing to press. */
function Version({ copy, fmt, machine, approve, onRefusal }: { copy: ControlCopy; fmt: Fmt; machine: ControlMachine; approve: Approve; onRefusal: (refusal: Refusal | null) => void }) {
  const words = copy.recorded;
  const [kept, setKept] = useKept<Opened | null>(`approval ${machine.id}`, null);
  const keptPlan = kept && kept.after === machine.apply?.id ? readPlan(kept.plan, machine.id) : null;
  const opened = kept && keptPlan && isPlanOfNow(keptPlan, Date.parse(fmt.now)) ? kept.plan : null;
  const setOpened = (plan: string | null) => setKept(plan === null ? null : { plan, after: machine.apply?.id });
  const compared = compareRecorded(machine, fmt.now);
  if (!compared) return <p className={styles.note}>{words.none}</p>;
  const lookedAt = machine.config?.looked_at, isUsed = isUsedPlan(machine), plan = readPlan(opened ?? (isUsed ? null : machine.config?.plan), machine.id);
  if (compared.state === "unread") return <p className={styles.note}>{lookedAt ? fill(words.unread, { age: fmt.passed(lookedAt) }) : words.neverRead}</p>;
  // a plan although nothing differs: the last apply failed, and nobody knows yet what runs there
  const isAgain = compared.state === "same" && Boolean(machine.config?.plan) && plan !== null;
  if (compared.state === "same" && !isAgain) return <p className={styles.note}>{isUsed && machine.apply?.state === "failed" ? words.renewing : words.same}</p>;
  if (versionState(machine, fmt.now) === "settling") return <p className={styles.note}>{words.settling}</p>;
  const hasFailed = machine.apply?.state === "failed" || machine.apply?.state === "unanswered";
  const isWell = !hasFailed && machine.programs.every((program) => ["ok", "idle"].includes(programState(program)));
  // what is on the screen while a finger is asked for is what gets signed, also when the page refreshes behind it
  const items: Item[] = plan && (opened !== null || isAgain) ? plan.modules : compared.modules;
  const changeOf = ({ module, to }: Item) => compared.modules.find((m) => m.module === module && m.to === to)?.change;
  return <section className={styles.update} aria-label={isAgain ? words.again : words.due}>
    <p><strong>{isAgain ? words.again : words.due}</strong></p>
    <p>{isAgain ? words.againNote : isWell ? words.dueNote : words.keepsNote}</p>
    {items.map((item) => {
      const change = changeOf(item), more = (change?.count ?? 0) - (change?.subjects.length ?? 0);
      return <dl key={item.module}>
        <div><dt>{words.target}</dt><dd><strong>{listed(words.modules, item.module) ?? item.module}</strong></dd></div>
        <div><dt>{words.version}</dt><dd><Move words={words} item={item} /></dd></div>
        {change && change.subjects.length > 0 && <div><dt>{words.changes}</dt><dd><ul>{change.subjects.map((subject, index) => <li key={index}>{subject}</li>)}{more > 0 && <li>{fill(words.more, { n: more })}</li>}</ul></dd></div>}
        {change && change.notes.length > 0 && <div><dt>{words.effect}</dt><dd>{change.notes.map((note) => listed(words.notes, note) ?? note).join(" · ")}</dd></div>}
        {plan && !plan.modules.some(({ module }) => module === item.module) && <div><dt>{copy.apply.open}</dt><dd>{words.apart}</dd></div>}
      </dl>;
    })}
    {!plan && approve && <p className={styles.note}>{isUsed ? words.renewing : words.byHand}</p>}
    {plan && approve && <Approval copy={copy} machine={machine} approve={approve} onRefusal={onRefusal} opened={opened} setOpened={setOpened} />}
  </section>;
}

function Move({ words, item }: { words: ControlCopy["recorded"]; item: Item }) {
  const { from, to } = item, link = compareLink(item);
  return <>
    <span className={from ? styles.commits : undefined}>{from ? `${from.slice(0, 7)} → ${to.slice(0, 7)}` : fill(words.noRecord, { to: to.slice(0, 7) })}</span>
    {link && <>{" "}<a href={link} target="_blank" rel="noopener noreferrer" aria-label={`${listed(words.modules, item.module) ?? item.module}: ${words.github}`}>{words.github}</a></>}
  </>;
}

/** An apply under way: every step, where it stands, and that the stop in between is meant. */
function Running({ copy: { apply: say, recorded: words }, fmt, machine, apply }: { copy: ControlCopy; fmt: Fmt; machine: ControlMachine; apply: Apply }) {
  const steps = applySteps(machine.id, apply), now = steps.find(({ is }) => is === "now")?.step ?? "";
  const isUsual = machineState(machine) === "reporting" && now !== "back" && Date.parse(fmt.now) - Date.parse(apply.requested_at) < USUAL_MS;
  return <section className={styles.update} aria-label={say.states.taken}>
    <p className="sr-only" role="status">{say.states[apply.state]} · {listed(say.steps, now) ?? now}</p>
    <p data-status={apply.state}><strong>{say.states[apply.state]}</strong> {fill(say.running, { age: fmt.passed(apply.requested_at) })}</p>
    <ol className={styles.steps}>{steps.map(({ step, is }) =>
      <li key={step} data-is={is} aria-current={is === "now" ? "step" : undefined}>{listed(say.steps, step) ?? step}<span className="sr-only"> {say.stepIs[is]}</span></li>)}</ol>
    {isUsual && listed(say.usual, machine.id) && <p className={styles.note}>{listed(say.usual, machine.id)}</p>}
    <p className={styles.note}>{words.mayLeave}</p>
  </section>;
}

/** What the browser says when somebody closes its window, when no passkey is on this device, or when it knows none at all. */
const touchRefusal = (error: unknown): "touch_cancelled" | "no_passkeys" =>
  (error instanceof DOMException && ["NotAllowedError", "AbortError"].includes(error.name) ? "touch_cancelled" : "no_passkeys");

async function sign(plan: string): Promise<Assertion> {
  const challenge = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(plan));
  const answer = await navigator.credentials.get({
    publicKey: { challenge, rpId: window.location.hostname, userVerification: "required", allowCredentials: [], timeout: TOUCH_MS },
  }) as PublicKeyCredential;
  const { clientDataJSON, authenticatorData, signature } = answer.response as AuthenticatorAssertionResponse;
  return { credential_id: answer.id, client_data: base64url(clientDataJSON), authenticator_data: base64url(authenticatorData), signature: base64url(signature) };
}

/** Runs one at a time. A second click may come before the button is drawn as disabled, and it would open a second window for the finger. */
function useOnce() {
  const isRunning = useRef(false);
  const [isBusy, setBusy] = useState(false);
  const once = (run: () => Promise<void>) => async () => {
    if (isRunning.current) return;
    isRunning.current = true;
    setBusy(true);
    try { await run(); } finally {
      isRunning.current = false;
      setBusy(false);
    }
  };
  return [isBusy, once] as const;
}

/** The button, and then the finger. What gets signed stands above it. */
function Approval({ copy, machine, approve, onRefusal, opened, setOpened }: {
  copy: ControlCopy; machine: ControlMachine; approve: NonNullable<Approve>; onRefusal: (refusal: Refusal | null) => void; opened: string | null; setOpened: (plan: string | null) => void;
}) {
  const { apply: say } = copy;
  const [isBusy, startOnce] = useOnce();
  const button = useRef<HTMLButtonElement>(null);
  const plan = machine.config?.plan;
  const read = readPlan(opened ?? plan, machine.id);
  if (!read) return null;

  const open = () => {
    if (!plan || !isPlanOfNow(read)) return onRefusal({ text: say.refusals.not_of_now, after: machine.apply?.id });
    setOpened(plan);
    onRefusal(null);
  };
  const close = () => {
    flushSync(() => setOpened(null)); // the button is back only then
    button.current?.focus();
  };
  const confirm = startOnce(async () => {
    if (!opened) return;
    onRefusal(null);
    let answer: ApproveAnswer | { result: "old_page" } | { result: ReturnType<typeof touchRefusal> };
    try {
      const assertion = await sign(opened);
      try {
        answer = await approve.apply(machine.id, opened, assertion);
      } catch (error) {
        unstable_rethrow(error); // the page that does not exist, for somebody who may not be here any more
        answer = { result: unstable_isUnrecognizedActionError(error) ? "old_page" : "unreachable" };
      }
    } catch (error) {
      unstable_rethrow(error);
      answer = { result: touchRefusal(error) };
    }
    const apply = "apply" in answer ? answer.apply : null;
    if (answer.result !== "ok") onRefusal({ text: fill(say.refusals[answer.result], { code: "code" in answer ? answer.code : "" }), after: apply?.id ?? machine.apply?.id, isBusy: answer.result === "busy" });
    if (answer.result !== "touch_cancelled" && answer.result !== "no_passkeys") {
      setOpened(null);
      approve.onAnswer(apply && ((data) => withApply(data, machine.id, apply)));
    }
  });

  return <div className={styles.approval}>
    {opened === null
      ? <button ref={button} type="button" className="st-btn st-btn--primary" onClick={open}>{say.open}</button>
      : <div role="group" aria-label={say.open} onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); if (!isBusy) close(); } }}>
        <p>{fill(say.target, { machine: machine.name })}</p>
        <div className={styles.buttons}>
          <button type="button" className="st-btn st-btn--primary" autoFocus disabled={isBusy} onClick={confirm}>{isBusy ? say.busy : say.confirm}</button>
          <button type="button" className="st-btn" disabled={isBusy} onClick={close}>{copy.cancel}</button>
        </div>
      </div>}
  </div>;
}

/** How the last apply ended, for a day. */
function LastApply({ copy: { apply: say }, fmt, apply }: { copy: ControlCopy; fmt: Fmt; apply: Apply }) {
  const { state, step, message, requested_at, finished_at } = apply;
  const note = state === "expired" || state === "unanswered" ? say.notes[state] : message && (listed(say.messages, message) ?? fmt.reason(message));
  const took = state === "done" && finished_at && fill(say.took, { age: fmt.age(Date.parse(finished_at) - Date.parse(requested_at)) });
  return <div className={styles.ending} data-state={state}>
    <p role="status"><span className="st-tag" data-tone={TONES[state]} data-status={state}>{say.states[state]}</span>{" "}
      {[fmt.at(finished_at ?? requested_at), took].filter(Boolean).join(" · ")}</p>
    {note && <p>{[state === "failed" && step && step !== "back" && (listed(say.steps, step) ?? step), note].filter(Boolean).join(" · ")}</p>}
  </div>;
}

/** A passkey of this device, and its public key as the text that root puts on the machines. This site keeps neither. */
export function Passkeys({ copy: { passkey: say } }: { copy: ControlCopy }) {
  const [key, setKey] = useState<string | null>(null);
  const [isRefused, setRefused] = useState(false);
  const [isCopied, setCopied] = useState(false);
  const [isBusy, startOnce] = useOnce();
  const create = startOnce(async () => {
    setRefused(false);
    try {
      const day = new Date().toISOString().slice(0, 10);
      const made = await navigator.credentials.create({
        publicKey: {
          rp: { id: window.location.hostname, name: "SNU SSC" },
          user: { id: crypto.getRandomValues(new Uint8Array(16)), name: `ssc-apply ${day}`, displayName: `ssc-apply ${day}` },
          challenge: crypto.getRandomValues(new Uint8Array(32)), // nobody checks it: the key counts only once root has put it on a machine
          pubKeyCredParams: [{ type: "public-key", alg: -7 }],
          authenticatorSelection: { residentKey: "required", userVerification: "required" },
          timeout: TOUCH_MS,
        },
      }) as PublicKeyCredential;
      const publicKey = (made.response as AuthenticatorAttestationResponse).getPublicKey();
      if (!publicKey) throw new Error("this browser does not show the key");
      setKey(pem(publicKey));
      setCopied(false);
    } catch {
      setRefused(true);
    }
  });
  return <section className="st-sheet" aria-labelledby="control-passkeys">
    <div className={styles.head}>
      <div><h2 id="control-passkeys">{say.title}</h2><p className={styles.note}>{say.note}</p></div>
      <button type="button" className="st-btn" disabled={isBusy} onClick={create}>{say.create}</button>
    </div>
    {(isRefused || key) && <div className={styles.passkey}>
      {isRefused && <p className={styles.refusal} role="alert">{say.refused}</p>}
      {key && <>
        <p>{say.made}</p>
        <pre className={styles.mono} tabIndex={0}>{key}</pre>
        <button type="button" className="st-btn st-btn--small" onClick={() => navigator.clipboard.writeText(key).then(() => setCopied(true), () => {})}>{isCopied ? say.copied : say.copy}</button>
      </>}
    </div>}
  </section>;
}
