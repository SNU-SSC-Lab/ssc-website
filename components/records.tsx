"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import styles from "@/app/[locale]/server/records/records.module.css";
import type { ActionState } from "@/app/[locale]/server/records/actions";
import type { RecordsCopy } from "@/lib/records-copy";
import { bareLine, fieldRows, keyed, linesOf, listHref, sizeText, textParts } from "@/lib/records-model.mjs";
import { fill } from "@/lib/reserve-copy";
import type { ClubRecord, FileView, Team } from "@/lib/server/records-db";

type Action = (prev: ActionState, data: FormData) => Promise<ActionState>;

const MIN = 60_000;
const OK = new Set(["withdrawn", "already", "updated", "unchanged"]);

// ---------------------------------------------------------------- shared by the two screens

export function Section({ label, id, title, children }: { label: string; id: string; title: string; children: ReactNode }) {
  return <section className={styles.section} aria-labelledby={id}>
    <p className="eyebrow">{label}</p>
    <h2 id={id} className={styles.h2}>{title}</h2>
    {children}
  </section>;
}

function Notice({ copy, state, floating }: { copy: RecordsCopy; state: ActionState; floating?: boolean }) {
  const answer = state?.answer;
  const text = answer && (answer.removed ? fill(copy.results.updated_removed, { n: answer.removed })
    : copy.results[answer.result] ?? copy.results.unreachable);
  const look = [OK.has(answer?.result ?? "") ? styles.ok : styles.alert, floating && styles.floating].filter(Boolean).join(" ");
  return <p className={text ? look : styles.srOnly} role="status" aria-live="polite">{text ?? ""}</p>;
}

/** The step before something happens: what it does in plain words, a reason if one is needed, and a way back. */
function Confirm({ copy, action, pending, explain, submit, askReason, blocked, onClose, children }: {
  copy: RecordsCopy; action: (data: FormData) => void; pending: boolean; explain: string[]; submit: string;
  askReason?: boolean; blocked?: boolean; onClose: () => void; children: ReactNode;
}) {
  const [reason, setReason] = useState("");
  const explainId = useId();
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    (form.current?.querySelector<HTMLElement>("input[name=reason]") ?? form.current)?.focus();
  }, []);
  // while a Korean letter is being typed, Escape belongs to the letter
  const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.nativeEvent.isComposing) onClose(); };

  return <form ref={form} action={action} className={styles.confirm} tabIndex={-1} aria-describedby={explainId} aria-label={submit}
    onKeyDown={onKeyDown}>
    <div id={explainId} aria-live="polite">{explain.map((text) => <p key={text}>{text}</p>)}</div>
    {children}
    {askReason && <label className={styles.field}>
      <span>{copy.reasonLabel}</span>
      <input type="text" name="reason" value={reason} onChange={(event) => setReason(event.target.value)} aria-describedby={explainId}
        placeholder={copy.reasonPlaceholder} maxLength={500} autoComplete="off" required />
    </label>}
    <div className={styles.actions}>
      <button type="submit" className={styles.smallPrimary} disabled={pending || blocked || (askReason && !reason.trim())}>{submit}</button>
      <button type="button" className={styles.smallButton} onClick={onClose}>{copy.close}</button>
    </div>
  </form>;
}

// ---------------------------------------------------------------- one record

type Owner = {
  copy: RecordsCopy; locale: string; record: ClubRecord; action: (data: FormData) => void; pending: boolean;
  open: string | null; setOpen: (key: string | null) => void;
};
type Target = { what: "record" } | { what: "file"; sha256: string } | { what: "line"; line: string };

/** The button that takes something out of the copies, and under it the form that asks for the reason. */
function Withdraw({ owner, id, label, name, explain, target }: {
  owner: Owner; id: string; label: string; name?: string; explain: string; target: Target;
}) {
  const { copy, open, setOpen } = owner;
  const button = useRef<HTMLButtonElement>(null);
  const close = () => { setOpen(null); button.current?.focus(); };
  return <>
    <button ref={button} type="button" className={styles.smallButton} aria-expanded={open === id}
      onClick={() => (open === id ? close() : setOpen(id))}>
      {label}{name && <span className={styles.srOnly}>: {name}</span>}
    </button>
    {open === id && <Confirm copy={copy} action={owner.action} pending={owner.pending} explain={[explain]} submit={label} askReason onClose={close}>
      <input type="hidden" name="locale" value={owner.locale} />
      <input type="hidden" name="record" value={owner.record.id} />
      <input type="hidden" name="generation" value={owner.record.generation ?? ""} />
      {Object.entries(target).map(([key, value]) => <input key={key} type="hidden" name={key} value={value} />)}
    </Confirm>}
  </>;
}

/** Signed addresses last an hour. A page that stays open longer asks for new ones when somebody looks at it. */
function useFreshAddresses(files: FileView[]) {
  const router = useRouter();
  useEffect(() => {
    if (!files.some((file) => file.href)) return;
    const since = Date.now();
    const check = () => { if (document.visibilityState === "visible" && Date.now() - since > 50 * MIN) router.refresh(); };
    const timer = window.setInterval(check, MIN);
    document.addEventListener("visibilitychange", check);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", check); };
  }, [files, router]);
}

/** Letters as they are, with links on http and https addresses. */
function Plain({ text }: { text: string }) {
  return textParts(text).map((part, i) => part.href
    ? <a key={i} href={part.href} target="_blank" rel="noopener noreferrer nofollow">{part.text}</a>
    : part.text);
}

export function RecordView({ locale, copy, record, files, isOwner, withdraw }: {
  locale: string; copy: RecordsCopy; record: ClubRecord; files: FileView[]; isOwner: boolean; withdraw: Action;
}) {
  useFreshAddresses(files);
  const [open, setOpen] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [state, action, pending] = useActionState(withdraw, null);
  const [handled, setHandled] = useState(0);
  const [read, setRead] = useState(0);                                     // the answer that the next confirmation took off the screen
  if (state && state.at !== handled) {
    setHandled(state.at);
    if (OK.has(state.answer.result)) setOpen(null);
  }
  const ask = (key: string | null) => { setOpen(key); if (key) setRead(handled); };
  const owner = isOwner ? { copy, locale, record, action, pending, open, setOpen: ask } : null;
  const fields = fieldRows(record.fields);
  const lines = useMemo(() => linesOf(record.body), [record.body]);
  const namedFiles = keyed(files, (file) => file.sha256 ?? file.name);
  const photos = namedFiles.filter(({ item }) => item.state === "photo");
  const others = namedFiles.filter(({ item }) => item.state !== "photo");
  const hasText = /\S/.test(record.body);

  const fileWithdrawal = (file: FileView, key: string) => owner && file.sha256
    && <Withdraw owner={owner} id={key} label={copy.withdraw} name={file.name} explain={fill(copy.confirmFile, { name: file.name })}
      target={{ what: "file", sha256: file.sha256 }} />;

  const sections: [string, string, string, ReactNode][] = [];
  if (fields.length > 0) sections.push(["DETAILS", "record-fields", copy.sections.fields,
    <dl key="fields" className={styles.fields}>
      {fields.map(([name, text]) => <div key={name}><dt>{name}</dt><dd><Plain text={text} /></dd></div>)}
    </dl>]);
  if (hasText || files.length === 0) sections.push(["TEXT", "record-text", copy.sections.text,
    hasText ? <div key="text" className={styles.text}>
      {owner && <button type="button" className={styles.smallButton} aria-pressed={picking}
        onClick={() => { setPicking(!picking); setOpen(null); }}>{picking ? copy.donePicking : copy.pickLines}</button>}
      <div className={styles.lines} data-picking={picking || undefined}>
        {lines.map(({ text, key, same }) => <div key={key} className={styles.line}>
          <p><Plain text={text} /></p>
          {owner && picking && /\S/.test(text) && <Withdraw owner={owner} id={`line ${key}`} label={copy.withdraw} name={bareLine(text)}
            explain={same > 1 ? fill(copy.confirmLines, { n: same }) : copy.confirmLine} target={{ what: "line", line: bareLine(text) }} />}
        </div>)}
      </div>
    </div> : <p key="text" className="empty-state">{copy.emptyText}</p>]);
  if (files.length > 0) sections.push(["FILES", "record-files", copy.sections.files,
    <div key="files" className={styles.files}>
      {photos.length > 0 && <ul className={styles.photos} aria-label={copy.photos}>
        {photos.map(({ item: file, key }) => <li key={key}>
          <a href={file.href!} target="_blank" rel="noopener noreferrer">
            {/* next/image would carry the bytes through Vercel */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={file.href!} alt={file.caption || file.name} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
          </a>
          {file.caption && <p>{file.caption}</p>}
          {fileWithdrawal(file, `file ${key}`)}
        </li>)}
      </ul>}
      {others.length > 0 && <ul className={styles.rows}>
        {others.map(({ item: file, key }) => <li key={key}>
          <div className={styles.what}>
            <strong>{file.name}</strong>
            {file.caption && <p>{file.caption}</p>}
          </div>
          {file.bytes !== null && <span className={styles.mono}>{sizeText(file.bytes)}</span>}
          {file.href
            ? <a className={styles.smallButton} href={file.href} rel="noopener noreferrer" target={file.state === "open" ? "_blank" : undefined}>
                {copy.fileStates[file.state]}<span className={styles.srOnly}>: {file.name}{file.state === "open" ? ` (${copy.newTab})` : ""}</span>
              </a>
            : <span className={styles.muted}>{copy.fileStates[file.state]}</span>}
          {fileWithdrawal(file, `file ${key}`)}
        </li>)}
      </ul>}
    </div>]);
  if (record.related.length > 0) sections.push(["RELATED", "record-related", copy.sections.related,
    <ul key="related" className={styles.rows}>
      {record.related.map((other) => <li key={other.id}>
        <Link className={styles.textLink} prefetch={false} href={`/${locale}/server/records/${other.id}`}>{other.title}</Link>
      </li>)}
    </ul>]);
  if (owner) sections.push(["ORGANIZER", "record-owner", copy.sections.owner,
    <div key="owner" className={styles.owner}>
      <p className={styles.muted}>{copy.ownerNote}</p>
      <Withdraw owner={owner} id="record" label={copy.withdrawRecord} explain={copy.confirmRecord} target={{ what: "record" }} />
    </div>]);

  return <div className={styles.screen}>
    {sections.map(([label, id, title, content], i) => <Section key={id} label={`${i + 1} / ${label}`} id={id} title={title}>{content}</Section>)}
    {owner && <Notice copy={copy} state={state?.at === read ? null : state} floating />}
  </div>;
}

// ---------------------------------------------------------------- the last day of a team

type CountDays = (team: string, day: string) => Promise<number | null>;

/** How many days of the chat leave. Undefined while the database is asked, null when it cannot tell. */
function useDaysAfter(countDays: CountDays, team: string, day: string, wanted: boolean): number | null | undefined {
  const [told, setTold] = useState<{ day: string; days: number | null } | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let asked = true;
    const tell = (days: number | null) => { if (asked) setTold({ day, days }); };
    countDays(team, day).then(tell, () => tell(null));
    return () => { asked = false; setTold(null); };
  }, [countDays, team, day, wanted]);
  return wanted && told?.day === day ? told.days : undefined;
}

export function Teams({ locale, copy, teams, today, endTeam, countDays }: {
  locale: string; copy: RecordsCopy; teams: Team[]; today: string; endTeam: Action; countDays: CountDays;
}) {
  if (teams.length === 0) return <p className="empty-state">{copy.teamsEmpty}</p>;
  return <>
    <p className={styles.muted}>{copy.teamsNote}</p>
    <ul className={styles.rows}>
      {teams.map((team) => <TeamRow key={team.name} locale={locale} copy={copy} team={team} today={today} endTeam={endTeam} countDays={countDays} />)}
    </ul>
  </>;
}

function TeamRow({ locale, copy, team, today, endTeam, countDays }: {
  locale: string; copy: RecordsCopy; team: Team; today: string; endTeam: Action; countDays: CountDays;
}) {
  const [day, setDay] = useState(team.ended_on ?? "");
  const [mode, setMode] = useState<"idle" | "open" | "close">("idle");
  const [state, action, pending] = useActionState(endTeam, null);
  const [handled, setHandled] = useState(0);
  if (state && state.at !== handled) {
    setHandled(state.at);
    if (OK.has(state.answer.result)) {
      if (mode === "close") setDay("");
      setMode("idle");
    }
  }
  const openButton = useRef<HTMLButtonElement>(null), closeButton = useRef<HTMLButtonElement>(null);
  const back = () => { setMode("idle"); (mode === "close" ? closeButton : openButton).current?.focus(); };

  const running = team.ended_on === null;
  const canSet = day !== "" && day <= today && day !== team.ended_on;
  // chat after the last day is not copied, so only an earlier day than before has something to delete
  const deletes = mode === "open" && canSet && day < today && (running || day < team.ended_on!);
  const days = useDaysAfter(countDays, team.name, day, deletes);
  const leaves = days === undefined ? copy.counting : days === null ? copy.cannotCount : fill(days ? copy.confirmPast : copy.confirmNone, { day, n: days });
  const explain = mode === "close" ? [fill(copy.confirmClose, { team: team.name })]
    : [running ? fill(copy.confirmOpen, { team: team.name }) : fill(copy.confirmChange, { day }), ...(deletes ? [leaves] : [])];
  const setLabel = running ? copy.openTeam : copy.changeDay;

  return <li className={styles.team}>
    <div className={styles.what}>
      <strong>{team.name}</strong>
      <span className={styles.muted}>{[team.generation && fill(copy.generation, { n: team.generation }),
        running ? copy.teamRunning : fill(copy.teamEnded, { day: team.ended_on! })].filter(Boolean).join(" · ")}</span>
    </div>
    <div className={styles.actions}>
      <label className={styles.field}>
        <span>{copy.lastDay}<span className={styles.srOnly}>: {team.name}</span></span>
        <input type="date" value={day} max={today} autoComplete="off" onChange={(event) => setDay(event.target.value)} />
      </label>
      <button ref={openButton} type="button" className={styles.smallButton} aria-expanded={mode === "open"} disabled={!canSet}
        onClick={() => setMode("open")}>{setLabel}<span className={styles.srOnly}>: {team.name}</span></button>
      {!running && <button ref={closeButton} type="button" className={styles.smallButton} aria-expanded={mode === "close"}
        onClick={() => setMode("close")}>{copy.closeTeam}<span className={styles.srOnly}>: {team.name}</span></button>}
    </div>
    {running && <p className={styles.readFirst}>{copy.readFirst}{" "}
      <Link className={styles.textLink} prefetch={false} href={listHref(locale, { generation: team.generation, kind: "chat" })}>{copy.readTalk}</Link>
    </p>}
    {mode !== "idle" && (mode === "close" || canSet) && <Confirm key={mode} copy={copy} action={action} pending={pending} explain={explain}
      blocked={deletes && days == null} submit={mode === "close" ? copy.closeTeam : setLabel} onClose={back}>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="team" value={team.name} />
      <input type="hidden" name="what" value={mode} />
      <input type="hidden" name="ended_on" value={mode === "close" ? "" : day} />
    </Confirm>}
    <Notice copy={copy} state={state} />
  </li>;
}
