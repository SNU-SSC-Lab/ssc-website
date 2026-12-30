"use client";

// What a machine has against what is recorded for it, and the owner's approval to change that. The approval is a signature
// by a passkey over the exact text of the plan. The machine checks it itself, so nothing on this page has to be trusted for it.

import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { ApproveAnswer, applyAction } from "@/app/[locale]/server/control/actions";
import styles from "@/app/[locale]/server/control/control.module.css";
import portal from "@/app/[locale]/server/portal.module.css";
import { useKept } from "@/components/kept-state";
import type { Fmt, OnAnswer } from "@/components/server-control";
import type { ControlCopy } from "@/lib/control-copy";
import { base64url, compareLink, compareRecorded, isOpenApply, isPlanOfNow, listed, machineState, pem, readPlan, withApply } from "@/lib/control-model.mjs";
import { fill } from "@/lib/reserve-copy";
import type { Apply, Assertion, ControlMachine } from "@/lib/server/control-db";

const DAY_MS = 864e5;
const TOUCH_MS = 120_000;
const TONES = { pending: "blue", taken: "blue", done: "blue", failed: "amber", refused: "amber", expired: "muted", unanswered: "muted" };

/** How a machine is asked to apply its plan. Null while nothing may be pressed. */
export type Approve = { apply: typeof applyAction; onAnswer: OnAnswer } | null;

/** Why an approval did not go through. An apply that is newer than `after` ends it for good. */
type Refusal = { text: string; after: number | undefined };

export function Recorded({ copy, fmt, machine, approve }: { copy: ControlCopy; fmt: Fmt; machine: ControlMachine; approve: Approve }) {
  const [refusal, setRefusal] = useKept<Refusal | null>(`refusal ${machine.id}`, null); // here and not at the button, which goes away with the plan
  const last = machine.apply && Date.parse(fmt.now) - Date.parse(machine.apply.requested_at) < DAY_MS ? machine.apply : null;
  return <>
    {machineState(machine) === "reporting" && <Compared copy={copy} fmt={fmt} machine={machine} approve={approve} onRefusal={setRefusal} />}
    {refusal && refusal.after === machine.apply?.id && <p className={styles.refusal} role="alert">{refusal.text}</p>}
    {last && <LastApply copy={copy} fmt={fmt} apply={last} />}
  </>;
}

type ComparedProps = { copy: ControlCopy; machine: ControlMachine; onRefusal: (refusal: Refusal | null) => void };

function Compared({ copy, fmt, machine, approve, onRefusal }: ComparedProps & { fmt: Fmt; approve: Approve }) {
  const words = copy.recorded;
  const compared = compareRecorded(machine, fmt.now);
  if (!compared) return <p className={styles.note}>{words.none}</p>;
  const { state, modules } = compared;
  const lookedAt = machine.config?.looked_at;
  const nameOf = (module: string) => listed(words.modules, module) ?? module;
  return <>
    {state === "unread" && <p className={styles.note}>{lookedAt ? fill(words.unread, { age: fmt.passed(lookedAt) }) : words.neverRead}</p>}
    {state === "same" && <p className={styles.note}>{words.same}</p>}
    {/* a plan although nothing differs: the last apply failed, and nobody knows yet what runs there */}
    {state === "same" && machine.config?.plan && approve && !isOpenApply(machine.apply) && <Approval copy={copy} machine={machine} approve={approve} onRefusal={onRefusal} nameOf={nameOf} />}
    {state === "differs" && <details className={styles.recorded}>
      <summary>{fill(words.differs, { modules: modules.map(({ module }) => nameOf(module)).join(", ") })}</summary>
      <div className={styles.preview}>
        <ul>{modules.map(({ change, ...item }) => <li key={item.module}>
          <Move words={words} name={nameOf(item.module)} item={item} />
          {change && change.subjects.length > 0 && <ul>{change.subjects.map((subject, index) => <li key={index}>{subject}</li>)}</ul>}
          {change?.count != null && change.count > change.subjects.length && <span>{fill(words.more, { n: change.count - change.subjects.length })}</span>}
          {change && change.notes.length > 0 && <span className={styles.notes}>{change.notes.map((note) => listed(words.notes, note) ?? note).join(" · ")}</span>}
        </li>)}</ul>
        {approve && !isOpenApply(machine.apply) && <Approval copy={copy} machine={machine} approve={approve} onRefusal={onRefusal} nameOf={nameOf} />}
      </div>
    </details>}
  </>;
}

function Move({ words, name, item }: { words: ControlCopy["recorded"]; name: string; item: { module: string; from: string | null; to: string } }) {
  const { from, to } = item, link = compareLink(item);
  return <>
    <strong>{name}</strong>
    <span className={portal.mono}>{from ? `${from.slice(0, 7)} → ${to.slice(0, 7)}` : fill(words.noRecord, { to: to.slice(0, 7) })}</span>
    {link && <a href={link} target="_blank" rel="noopener noreferrer" aria-label={`${name}: ${words.github}`}>{words.github}</a>}
  </>;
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

/** The button, and then what exactly gets signed. The plan stays the one that was opened, also when the page refreshes behind it. */
function Approval({ copy, machine, approve, onRefusal, nameOf }: ComparedProps & { approve: NonNullable<Approve>; nameOf: (module: string) => string }) {
  const { recorded: words, apply: say } = copy;
  const [opened, setOpened] = useKept<string | null>(`approval ${machine.id}`, null);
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
    if (answer.result !== "ok") onRefusal({ text: fill(say.refusals[answer.result], { code: "code" in answer ? answer.code : "" }), after: apply?.id ?? machine.apply?.id });
    if (answer.result !== "touch_cancelled" && answer.result !== "no_passkeys") {
      setOpened(null);
      approve.onAnswer(apply && ((data) => withApply(data, machine.id, apply)));
    }
  });

  return <div className={styles.approval}>
    {opened === null
      ? <button ref={button} type="button" className={portal.ghostButton} onClick={open}>{say.open}</button>
      : <div className={styles.form} role="group" aria-label={say.open} onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); if (!isBusy) close(); } }}>
        <p>{fill(say.target, { machine: machine.name })}</p>
        <ul>{read.modules.map((item) => <li key={item.module}><Move words={words} name={nameOf(item.module)} item={item} /></li>)}</ul>
        <div className={styles.buttons}>
          <button type="button" className={portal.saveButton} autoFocus disabled={isBusy} onClick={confirm}>{isBusy ? say.busy : say.confirm}</button>
          <button type="button" className={portal.ghostButton} disabled={isBusy} onClick={close}>{copy.cancel}</button>
        </div>
      </div>}
  </div>;
}

function LastApply({ copy, fmt, apply }: { copy: ControlCopy; fmt: Fmt; apply: Apply }) {
  const { apply: say } = copy;
  const isOpen = isOpenApply(apply);
  const step = apply.step && (listed(say.steps, apply.step) ?? apply.step);
  const note: ReactNode = apply.state === "expired" || apply.state === "unanswered" ? say.notes[apply.state]
    : apply.message && (listed(say.messages, apply.message) ?? fmt.reason(apply.message));
  return <p className={styles.note} role="status">
    <span className={portal.badge} data-tone={TONES[apply.state]} data-status={apply.state}>{say.states[apply.state]}</span>{" "}
    {[step && (isOpen || apply.state === "failed") ? step : null, isOpen ? fill(say.running, { age: fmt.passed(apply.requested_at) }) : fmt.at(apply.finished_at ?? apply.requested_at), note]
      .filter(Boolean).join(" · ")}
  </p>;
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
  return <details className={styles.ended}>
    <summary>{say.title} <span className={styles.note}>{say.note}</span></summary>
    <div className={styles.passkey}>
      <button type="button" className={portal.ghostButton} disabled={isBusy} onClick={create}>{say.create}</button>
      {isRefused && <p className={styles.refusal} role="alert">{say.refused}</p>}
      {key && <>
        <p>{say.made}</p>
        <pre className={portal.mono} tabIndex={0}>{key}</pre>
        <button type="button" className={portal.ghostButton} onClick={() => navigator.clipboard.writeText(key).then(() => setCopied(true), () => {})}>{isCopied ? say.copied : say.copy}</button>
      </>}
    </div>
  </details>;
}
