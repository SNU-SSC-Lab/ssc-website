"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useActionState, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import type { ActionState } from "@/app/[locale]/server/reserve/actions";
import { HelpTip } from "@/components/help-tip";
import { fill, helpSection, type HelpTopic, type ReserveCopy } from "@/lib/reserve-copy";
import {
  DAY, HOUR, MIN, amountsFor, bundlesFor, ceilSlot, dateToKst, dayStatus, daySlots, earliestStarts, isStale,
  kstMidnight, kstToDate, minutesBetween, nextFit, phaseOf, scheduleBounds, scheduleRows, slotTimes, splitDuration, startFit, takeoverTargets, waitingAt,
} from "@/lib/reserve-model.mjs";
import type { ActionAnswer, Machine, MachinesAnswer, MyReservation, Reservation, Seat } from "@/lib/server/reserve-db";
import styles from "@/app/[locale]/server/reserve/reserve.module.css";

type Action = (prev: ActionState, data: FormData) => Promise<ActionState>;
type AnswerContext = "default" | "takeover" | "stop";

type Props = {
  locale: string;
  copy: ReserveCopy;
  data: MachinesAnswer;
  machine: Machine;
  isOperator: boolean;
  rules: string[];
  reserve: Action;
  changeEnd: Action;
  cancel: Action;
  takeOver: Action;
  opCancel: Action;
  opStopCalculation: Action;
};

const SLOTS = slotTimes();
const QUICK: Record<string, number> = { "2h": 2 * HOUR, "4h": 4 * HOUR, "8h": 8 * HOUR, "1d": DAY, "3d": 3 * DAY, "7d": 7 * DAY };
const TAKEOVER_QUICK = ["2h", "4h", "8h", "1d"];
/** The answers of the DB that this tab has shown. */
const shownAnswers = new Set<string>();

/** An action whose answer may get lost on the way. The page stays then, and can send the same request again. */
function useAnswer(send: Action) {
  return useActionState(async (prev: ActionState, data: FormData): Promise<ActionState> => {
    let answer: ActionAnswer = { result: "unreachable" };
    try {
      answer = (await send(prev, data))?.answer ?? answer;
    } catch (error) {
      unstable_rethrow(error); // a redirect
    }
    return { answer, at: Date.now() }; // always by the clock of the browser, because the newer of two answers counts
  }, null);
}

/** For onReset: React empties a form after its action, and a select would show another time than the one it sends. */
const keepFields = (event: FormEvent) => event.preventDefault();

/** The member's reservation screen: rules, new reservation with schedule, live state with takeovers, and own list. */
export function ServerReservation({
  locale, copy, data, machine, isOperator, rules, reserve, changeEnd, cancel, takeOver, opCancel, opStopCalculation,
}: Props) {
  // the DB's clock, moved on by the time that passed since its answer: the browser's own clock may be wrong
  const answeredAt = new Date(data.now).getTime();
  const [passed, setPassed] = useState({ since: answeredAt, ms: 0 });
  useEffect(() => {
    const start = Date.now();
    const tick = () => setPassed({ since: answeredAt, ms: Math.max(0, Date.now() - start) });
    const timer = window.setInterval(tick, MIN);
    document.addEventListener("visibilitychange", tick); // a tab in the background may have stood still
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [answeredAt]);
  // Back inside the site shows an old answer again, with the time and the reservations of then
  const router = useRouter();
  useEffect(() => {
    if (shownAnswers.has(data.now)) router.refresh();
    shownAnswers.add(data.now);
  }, [data.now, router]);
  const now = new Date(answeredAt + (passed.since === answeredAt ? passed.ms : 0));
  const fmt = useFormatters(copy, machine.resources);
  const rulesLabel = isOperator ? "5 / RULES" : "4 / RULES";

  return <div className={styles.screen}>

    <Section label="1 / NEW" id="reserve-new" title={copy.sections.reserve}>
      <Planner locale={locale} copy={copy} data={data} machine={machine} now={now} fmt={fmt} reserve={reserve} />
    </Section>

    <div className={styles.pair}>
      <Section label="2 / NOW" id="reserve-status" title={copy.sections.status}>
        <Status locale={locale} copy={copy} data={data} machine={machine} isOperator={isOperator} now={now} fmt={fmt}
          takeOver={takeOver} opStopCalculation={opStopCalculation} />
      </Section>
      <Section label="3 / MINE" id="reserve-mine" title={copy.sections.mine}>
        <Mine locale={locale} copy={copy} items={data.my_reservations} now={now} fmt={fmt} changeEnd={changeEnd} cancel={cancel} />
      </Section>
    </div>

    {isOperator && <Section label="4 / ORGANIZER" id="reserve-operator" title={copy.sections.operator}>
      <OperatorReservations locale={locale} copy={copy} machine={machine} now={now} fmt={fmt} opCancel={opCancel} />
    </Section>}

    <Section label={rulesLabel} id="reserve-rules" title={copy.sections.rules}>
      <ol className={styles.rules}>
        {rules.map((rule, i) => <li key={i} data-key={i < 2 ? "true" : undefined}>
          <span className={styles.ruleNo} aria-hidden="true">{String(i + 1).padStart(2, "0")}</span><p>{rule}</p>
        </li>)}
      </ol>
    </Section>
  </div>;
}

function Section({ label, id, title, children }: { label: string; id: string; title: string; children: ReactNode }) {
  return <section className={styles.section} aria-labelledby={id}>
    <p className="eyebrow">{label}</p>
    <h2 id={id} className={styles.h2}>{title}</h2>
    {children}
  </section>;
}

/** The help icon for one word of this screen. `max` is the limit that the DB gives for it. */
export function ReserveHelp({ locale, copy, topic, max = 0 }: { locale: string; copy: ReserveCopy["help"]; topic: HelpTopic; max?: number }) {
  const { name, text } = copy.topics[topic];
  return <HelpTip label={fill(copy.label, { name })} text={fill(text, { max })} more={copy.more} href={`/${locale}/server/guides/${helpSection[topic]}`} />;
}

// ---------------------------------------------------------------- formatting

type Fmt = ReturnType<typeof useFormatters>;

function useFormatters(copy: ReserveCopy, resources: Machine["resources"]) {
  return useMemo(() => {
    const order = new Map(resources.map((r, index) => [r.name, index]));
    const parts = (date: Date) => {
      const k = dateToKst(date);
      const [, m, d] = k.day.split("-").map(Number);
      return { m, d, w: copy.weekdays[k.weekday], time: k.time };
    };
    return {
      at: (date: Date | string) => fill(copy.dateFormat, parts(new Date(date))),
      day: (date: Date) => fill(copy.dayFormat, parts(date)),
      date: (date: Date) => { const { m, d } = parts(date); return `${m}/${d}`; },
      weekday: (date: Date) => parts(date).w,
      time: (date: Date | string) => dateToKst(new Date(date)).time,
      duration: (min: number) => {
        const { days, hours, minutes } = splitDuration(min);
        return [days && fill(copy.days, { n: days }), hours && fill(copy.hours, { n: hours }),
                minutes && fill(copy.minutes, { n: minutes })].filter(Boolean).join(" ") || fill(copy.minutes, { n: 0 });
      },
      resource: (name: string) => copy.resourceNames[name] ?? name,
      amount: (name: string, n: number) => name === "ram_gib" ? `${n} ${copy.gib}` : fill(copy.seatCount, { n }),
      bundleName: (name: string) => copy.bundles[name]?.name ?? name,
      amounts: (amounts: Record<string, number>) => Object.entries(amounts)
        .filter(([, v]) => Number(v) > 0)
        .sort(([a], [b]) => (order.get(a) ?? 999) - (order.get(b) ?? 999))
        .map(([k, v]) => k === "ram_gib" ? `${copy.resourceNames.ram_gib} ${v} GiB` : copy.resourceNames[k] ?? k).join(" · "),
    };
  }, [copy, resources]);
}

/** One message for the answer of any action; unknown results fall back to "try again". */
function answerText(
  copy: ReserveCopy,
  fmt: Fmt,
  state: ActionState,
  extra: Record<string, string | number> = {},
  context: AnswerContext = "default",
): string | null {
  if (!state) return null;
  const a = state.answer;
  let key = a.result;
  if (context === "stop" && (key === "asked" || key === "already_asked")) {
    key = `stop_${key}`;
  } else if (context === "takeover" && key === "booked") {
    key = "takeover_booked";
  } else if (key === "in_use" && typeof a.last_used_at !== "string") {
    key = "in_use_recent_start";
  }
  const template = copy.results[key];
  if (!template) return copy.retry;
  return fill(template, {
    ...extra,
    at: typeof a.at === "string" ? fmt.at(a.at) : "",
    resource: typeof a.resource === "string" ? fmt.resource(a.resource) : "",
    missing: typeof a.missing === "number" ? fmt.amount(String(a.resource), a.missing) : "",
    reason: typeof a.reason === "string" ? a.reason : "",
    closes_at: typeof a.closes_at === "string" ? fmt.time(a.closes_at) : "",
    last_used_at: typeof a.last_used_at === "string" ? fmt.at(a.last_used_at) : "",
  }).trim();
}

const OK = new Set(["booked", "unchanged", "changed", "cancelled", "asked"]);

function Notice({ text, state }: { text: string | null; state: ActionState }) {
  return <p className={text ? (OK.has(state?.answer.result ?? "") ? styles.ok : styles.alert) : styles.srOnly}
            role="status" aria-live="polite">{text ?? ""}</p>;
}

// ---------------------------------------------------------------- new reservation

const LENGTH_MIN: Record<string, number> = { "2h": 120, "4h": 240, "8h": 480, "1d": 1440 };
const STRIP_DAYS = 14;

type StepState = "done" | "now" | "locked";

function StepHead({ no, title, state, id }: { no: number; title: string; state: StepState; id: string }) {
  return <h3 className={styles.stepHead} id={id} data-state={state}>
    <span className={styles.stepBadge} aria-hidden="true">{state === "done" ? "✓" : no}</span>
    {title}
  </h3>;
}

/** What a takeover could do about a time that someone is using right now. Only guidance: the button jumps to the
 *  reservation's own takeover form under "now", where web_take_over decides. */
function TakeoverHint({ copy, fmt, holders }: { copy: ReserveCopy; fmt: Fmt; holders: Reservation[] }) {
  const p = copy.plan;
  const first = holders[0];
  if (!first) return null;
  // a second press leaves the address as it is, so the browser sends no hashchange by itself
  const reopen = () => { if (window.location.hash === `#run-${first.id}`) window.dispatchEvent(new HashChangeEvent("hashchange")); };
  if (first.takeover_closes_at) return <p className={styles.takeover}>{fill(p.takeoverPending, { t: fmt.time(first.takeover_closes_at) })}</p>;
  if (!first.can_take_over) return <p className={styles.takeoverMuted}>{p.takeoverLater}</p>;
  return <div className={styles.takeover} data-can="true">
    <p><strong>{p.takeoverCan}</strong> {p.takeoverHow}</p>
    <a href={`#run-${first.id}`} onClick={reopen}>{p.takeoverGo} →</a>
  </div>;
}

function Planner({ locale, copy, data, machine, now, fmt, reserve }: {
  locale: string; copy: ReserveCopy; data: MachinesAnswer; machine: Machine; now: Date; fmt: Fmt; reserve: Action;
}) {
  const p = copy.plan;
  const bundles = useMemo(() => bundlesFor(machine.bundles, machine.resources), [machine.bundles, machine.resources]);
  const ramRes = machine.resources.find((r) => r.name === "ram_gib");
  // nothing is picked at first: step 2 and 3 stay locked until the member says what they will do
  const [bundleKey, setBundleKey] = useState("");
  const bundle = bundles.find((b) => b.key === bundleKey) ?? null;
  const [ram, setRam] = useState(0);
  const [lengthKey, setLengthKey] = useState("4h");
  const [custom, setCustom] = useState({ days: 1, hours: 0 });
  const todayKey = dateToKst(now).day;
  const [pickedDay, setDay] = useState(todayKey);
  const day = pickedDay < todayKey ? todayKey : pickedDay;                 // the page stayed open over midnight
  // undefined: not picked yet; null: start now; Date: a half-hour start
  const [start, setStart] = useState<Date | null | undefined>(undefined);
  const [explain, setExplain] = useState<Date | null>(null);
  const [answered, setAnswered] = useState(false); // false again once another choice is made
  const [id, setId] = useState(() => crypto.randomUUID());
  const [sent, setSent] = useState(""); // what the summary said when it was sent: a start from now moves with the clock
  const [done, setDone] = useState<string | null>(null);
  const [state, action, pending] = useAnswer(reserve);

  const durationMin = lengthKey === "custom" ? custom.days * 1440 + custom.hours * 60 : LENGTH_MIN[lengthKey];
  const waiting = waitingAt(data.my_reservations, now);
  const ctxFor = (amounts: Record<string, number>) => ({
    resources: machine.resources, reservations: machine.reservations, amounts, now,
    waiting, waitingMax: data.my_waiting_max, open: machine.open,
  });
  const amounts = bundle ? amountsFor(bundle, ram) : {};
  const ctx = ctxFor(amounts);
  const startFitNow = bundle && start !== undefined ? startFit(ctx, start, durationMin) : null;
  const startOk = Boolean(startFitNow?.ok);
  const startAt = start === undefined ? null : start ?? now;
  const endAt = startAt ? new Date(startAt.getTime() + durationMin * MIN) : null;

  // a new p_id after a success or a clash, so the next request is a new reservation (spec: web_reserve).
  // Done while rendering, once per answer, instead of in an effect.
  const [handled, setHandled] = useState(0);
  if (state && state.at !== handled) {
    setHandled(state.at);
    setAnswered(true);
    if (["booked", "unchanged", "id_taken"].includes(state.answer.result)) setId(crypto.randomUUID());
    if (["booked", "unchanged"].includes(state.answer.result)) {
      setDone(sent);
      setStart(undefined);
    }
  }

  function pickBundle(key: string) {
    const next = bundles.find((b) => b.key === key);
    if (!next) return;
    setBundleKey(key);
    setRam(next.ram);
    setDone(null);
    setAnswered(false);
  }
  function pickStart(at: Date | null) {
    setStart(at);
    setExplain(null);
    setDone(null);
    setAnswered(false);
    if (at) setDay(dateToKst(at).day);
  }
  function summaryText() {
    if (!bundle || !startAt || !endAt) return "";
    const end = dateToKst(endAt).day === dateToKst(startAt).day ? fmt.time(endAt) : fmt.at(endAt);
    const when = start === null ? fill(p.nowRange, { end: fmt.at(endAt) })
      : fill(p.range, { start: fmt.at(startAt), end });
    return fill(p.sentence, { when, what: fmt.bundleName(bundle.key), ram });
  }

  const step1: StepState = bundle ? "done" : "now";
  const step2: StepState = !bundle ? "locked" : startOk ? "done" : "now";
  const step3: StepState = bundle && startOk ? "now" : "locked";
  const message = answerText(copy, fmt, state, { max: data.my_waiting_max });
  const durLabel = fmt.duration(durationMin);

  if (bundles.length === 0) return <p className="empty-state">{p.noBundles}</p>;

  const today = kstMidnight(now)!;
  const stripDays = Array.from({ length: STRIP_DAYS }, (_, i) => dateToKst(new Date(today.getTime() + i * DAY + 12 * HOUR)).day);
  const earliest = bundle ? earliestStarts(ctx, durationMin, 3) : [];
  const slots = bundle ? daySlots(ctx, day, durationMin) : [];
  // the start that needs a reason: one that was pressed though it does not fit, or the chosen one when it fits no more
  const refused = explain ?? (startFitNow && !startFitNow.ok ? startAt : null);
  const explainFit = refused && bundle ? startFit(ctx, refused, durationMin) : null;
  // without news from the PC nobody knows who is idle, and the DB refuses every takeover
  const canAsk = bundle && !isStale(machine.state, now);
  const nowHolders: Reservation[] = canAsk ? takeoverTargets(ctx, null, durationMin) : [];
  const explainHolders: Reservation[] = canAsk && refused ? takeoverTargets(ctx, refused, durationMin) : [];
  const explainNext = explainFit && !explainFit.ok && explainFit.reason !== "limit" && explainFit.reason !== "closed"
    ? nextFit(ctx, refused!, durationMin) : null;
  const dayLabel = (d: string) => {
    const at = kstToDate(d, "12:00")!;
    return fill(copy.dayFormat, { m: Number(d.slice(5, 7)), d: Number(d.slice(8, 10)), w: copy.weekdays[dateToKst(at).weekday] });
  };
  // an end at exactly midnight still belongs to the day before
  const plusDays = (s: Date, e: Date) => Math.round((kstMidnight(new Date(e.getTime() - 1))!.getTime() - kstMidnight(s)!.getTime()) / DAY);
  const relDay = (at: Date) => {
    const k = Math.round((kstMidnight(at)!.getTime() - today.getTime()) / DAY);
    return k === 0 ? p.today : k === 1 ? p.tomorrow : dayLabel(dateToKst(at).day);
  };

  return <div className={styles.planner}>
    <div className={styles.steps} inert={pending}>
      {/* ---------- 1. what */}
      <section className={styles.card} aria-labelledby="plan-what" data-state={step1}>
        <StepHead no={1} id="plan-what" title={p.what} state={step1} />
        <div className={styles.tasks} role="radiogroup" aria-labelledby="plan-what">
          {bundles.map((b, i) => {
            const on = b.key === bundle?.key;
            const freeNow = startFit(ctxFor(amountsFor(b, b.ram)), null, durationMin).ok;
            const flowLen = p.flowFor[b.key] ?? p.flow.length;
            return <div key={b.key} className={styles.task} data-on={on || undefined}>
              <button type="button" role="radio" aria-checked={on} className={styles.taskPick} onClick={() => pickBundle(b.key)}>
                <span className={styles.taskTags}>
                  {i === 0 && <span className={styles.tag}>{p.recommended}</span>}
                  {b.seats.includes("sde") && b.seats.length > 1 && <span className={styles.tag} data-tone="strong">✓ {p.includesEdit}</span>}
                  {freeNow && <span className={styles.tag}>{p.nowFree}</span>}
                </span>
                <strong>{fmt.bundleName(b.key)}</strong>
                <span className={styles.taskBody}>{copy.bundles[b.key]?.body}</span>
                <span className={styles.flow}>
                  {p.flow.map((f, k) => <span key={f} data-dim={k >= flowLen || undefined}>{f}</span>)}
                </span>
                <span className={styles.check} aria-hidden="true" />
              </button>
              <details className={styles.programs}>
                <summary>{p.programsShow}</summary>
                <dl>{b.seats.map((s) => <div key={s}><dt>{s === "sde" ? "SDE" : fmt.resource(s)}</dt><dd>{p.programs[s] ?? ""}</dd></div>)}</dl>
              </details>
            </div>;
          })}
        </div>
        {bundle && ramRes && <div className={styles.field}>
          <div className={styles.labelRow}><h4>{copy.stepMemory}</h4><ReserveHelp locale={locale} copy={copy.help} topic="memory" max={ramRes.per_reservation} /></div>
          <details className={styles.memoryBox}>
            <summary><span>{fill(p.memory, { n: ram })}{ram === bundle.ram && ` · ${p.memoryDefault}`}</span><span className={styles.linkLike}>{p.memoryChange}</span></summary>
            <div className={styles.memory}>
              <input type="range" min={1} max={ramRes.per_reservation} step={1} value={ram} onChange={(e) => setRam(Number(e.target.value))}
                     aria-label={copy.stepMemory} />
              <label className={styles.memoryValue}>
                <input type="number" min={1} max={ramRes.per_reservation} value={ram}
                       onChange={(e) => setRam(Math.max(1, Math.min(ramRes.per_reservation, Math.round(Number(e.target.value)) || 1)))}
                       aria-label={`${copy.stepMemory} (GiB)`} />
                <span>{copy.gib}</span>
              </label>
            </div>
            <small className={styles.hint}>{fill(copy.memoryHint, { max: ramRes.per_reservation })}</small>
          </details>
        </div>}
      </section>

      {/* ---------- 2. when (locked until a task is picked) */}
      <section className={styles.card} aria-labelledby="plan-when" data-state={step2}>
        <StepHead no={2} id="plan-when" title={p.when} state={step2} />
        {step2 === "locked" && <p className={styles.lockNote}>{p.lockedWhen}</p>}
        <div className={styles.lockable} inert={step2 === "locked"} aria-disabled={step2 === "locked" || undefined}>
          <div className={styles.earliest}>
            <div className={styles.rowHead}><h4>{p.earliest}</h4><span className={styles.hint}>{fill(p.earliestHint, { dur: durLabel })}</span></div>
            {bundle && earliest.length === 0 ? <p className={styles.muted}>{!machine.open ? fill(copy.results.closed, { reason: machine.closed_reason ?? "" })
                : waiting >= data.my_waiting_max ? fill(p.why.limit, { max: data.my_waiting_max }) : fill(p.earliestNone, { dur: durLabel })}</p>
              : <div className={styles.reco}>
                {(bundle ? earliest : [undefined, undefined, undefined]).map((at, k) => {
                  const on = at !== undefined && start !== undefined && (at === null ? start === null : start?.getTime() === at.getTime());
                  const end = at === undefined ? null : new Date((at ?? now).getTime() + durationMin * MIN);
                  return <button key={k} type="button" className={styles.recoBtn} aria-pressed={on} disabled={at === undefined}
                                 onClick={() => at !== undefined && pickStart(at)}>
                    <small>{at === null ? p.startNow : at ? relDay(at) : "—"}</small>
                    <span className={styles.mono}>{at === undefined ? "—" : `${fmt.time(at ?? now)} – ${fmt.time(end!)}`}
                      {at !== undefined && plusDays(at ?? now, end!) > 0 && <sup>{fill(p.plusDay, { n: plusDays(at ?? now, end!) })}</sup>}</span>
                  </button>;
                })}
              </div>}
          </div>

          {nowHolders.length > 0 && explainHolders.length === 0 && <TakeoverHint copy={copy} fmt={fmt} holders={nowHolders} />}

          <p className={styles.orPick}>{p.orPick}</p>

          <div className={styles.field}>
            <h4>{p.date}</h4>
            <div className={styles.dates} role="radiogroup" aria-label={p.date}>
              {stripDays.map((d, k) => {
                const status = bundle ? dayStatus(ctx, d, durationMin) : "free";
                const wd = dateToKst(kstToDate(d, "12:00")!).weekday;
                return <button key={d} type="button" role="radio" aria-checked={d === day} className={styles.date}
                               data-status={status}
                               onClick={() => { setDay(d); setStart(undefined); setExplain(null); }}>
                  <span className={styles.dateW}>{k === 0 ? p.today : k === 1 ? p.tomorrow : copy.weekdays[wd]}</span>
                  <span className={styles.dateD}>{Number(d.slice(8, 10))}</span>
                  <span className={styles.dateS}>{bundle ? p.dayStatus[status] : "\u00a0"}</span>
                </button>;
              })}
              <label className={styles.otherDate}>
                <span>{p.otherDate}</span>
                <input type="date" min={stripDays[0]} max="9998-12-31" value={day} autoComplete="off"
                       onChange={(e) => { if (e.target.value) { setDay(e.target.value); setStart(undefined); setExplain(null); } }} />
              </label>
            </div>
          </div>

          <div className={styles.field}>
            <div className={styles.labelRow}><h4>{p.length}</h4><ReserveHelp locale={locale} copy={copy.help} topic="calculation" /></div>
            <div className={styles.chips} role="radiogroup" aria-label={p.length}>
              {p.lengths.map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={lengthKey === key}
                onClick={() => { setLengthKey(key); setExplain(null); }}>{label}</button>)}
            </div>
            {lengthKey === "custom" && <div className={styles.custom}>
              <label><select value={custom.days} onChange={(e) => setCustom({ days: Number(e.target.value), hours: custom.hours || (e.target.value === "0" ? 1 : 0) })}>
                {Array.from({ length: 31 }, (_, n) => <option key={n} value={n}>{n}</option>)}
              </select>{p.customDays}</label>
              <label><select value={custom.hours} onChange={(e) => setCustom({ ...custom, hours: Number(e.target.value) })}>
                {Array.from({ length: 48 }, (_, n) => n / 2).filter((h) => h > 0 || custom.days > 0).map((h) => <option key={h} value={h}>{h}</option>)}
              </select>{p.customHours}</label>
            </div>}
          </div>

          <div className={styles.field}>
            <h4>{p.start}</h4>
            <p className={styles.hint}>{fill(p.startHint, { day: dayLabel(day), dur: durLabel })}</p>
            {explainFit && !explainFit.ok && <div className={styles.why} role="status">
              <span>{fill(p.why[explainFit.reason], { max: data.my_waiting_max, at: fmt.at(explainFit.at ?? now),
                resource: fmt.resource(explainFit.resource ?? ""), missing: fmt.amount(explainFit.resource ?? "", explainFit.missing ?? 0) })}{" "}
                {explainFit.reason === "taken" || explainFit.reason === "mine"
                  ? explainNext ? fill(p.nextFrom, { at: fmt.at(explainNext) }) : p.nextNone : ""}</span>
              {explainNext && (explainFit.reason === "taken" || explainFit.reason === "mine") &&
                <button type="button" onClick={() => pickStart(explainNext)}>{fill(p.nextPick, { t: fmt.time(explainNext) })}</button>}
            </div>}
            {explainHolders.length > 0 && <TakeoverHint copy={copy} fmt={fmt} holders={explainHolders} />}
            {bundle && slots.every((s) => !s.fit.ok && s.fit.reason === "past") ? <p className={styles.muted}>{p.allPast}</p> : null}
            <div className={styles.parts}>
              {p.parts.map(([label, from], k) => {
                const to = p.parts[k + 1]?.[1] ?? 24;
                const inPart = slots.filter((s) => { const h = Number(s.time.slice(0, 2)); return h >= from && h < to; })
                  .filter((s) => s.fit.ok || s.fit.reason !== "past");
                if (inPart.length === 0) return null;
                return <div key={label} className={styles.part}>
                  <h5>{label}</h5>
                  <div className={styles.slots}>
                    {inPart.map((s) => {
                      const on = start instanceof Date && start.getTime() === s.at.getTime();
                      const n = plusDays(s.at, s.end);
                      return <button key={s.time} type="button" className={styles.slot} aria-pressed={on}
                                     aria-disabled={!s.fit.ok || undefined}
                                     aria-label={`${s.time}${s.fit.ok ? "" : ` · ${p.legendOff}`}`}
                                     onClick={() => s.fit.ok ? pickStart(s.at) : setExplain(s.at)}>
                        {s.time}{n > 0 && <sup>{fill(p.plusDay, { n })}</sup>}
                      </button>;
                    })}
                  </div>
                </div>;
              })}
            </div>
            <div className={styles.slotLegend}>
              <span><i className={styles.swFree} aria-hidden="true" />{p.legendFree}</span>
              <span><i className={styles.swOn} aria-hidden="true" />{p.legendPicked}</span>
              <span><i className={styles.swOff} aria-hidden="true" />{p.legendOff}</span>
            </div>
          </div>
        </div>
      </section>

      <details className={styles.timeline}>
        <summary>{p.timeline}</summary>
        <Schedule copy={copy} machine={machine} now={now} fmt={fmt}
                  pick={startOk && startAt && endAt ? { start: startAt, end: endAt } : null}
                  highlight={new Set(Object.keys(amounts))} onPickDay={(d) => { setDay(dateToKst(d).day); setStart(undefined); }}
                  focus={startAt ?? now} />
      </details>
    </div>

    {/* ---------- 3. confirm (locked until a task and a start fit) */}
    <aside className={styles.summaryCard} aria-labelledby="plan-confirm" data-state={step3}>
      <form action={action} onSubmit={() => setSent(summaryText())} className={styles.summaryForm}>
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="machine" value={machine.id} />
        <input type="hidden" name="starts_at" value={start === null ? "now" : start?.toISOString() ?? ""} />
        <input type="hidden" name="ends_at" value={endAt?.toISOString() ?? ""} />
        <input type="hidden" name="amounts" value={JSON.stringify(amounts)} />
        <StepHead no={3} id="plan-confirm" title={p.summaryTitle} state={step3} />
        {done ? <div className={styles.done}>
          <p className={styles.doneTitle}>✓ {p.doneTitle}</p>
          <p className={styles.sentence}>{done}</p>
          <p className={styles.hint}>{p.doneNext}</p>
          <div className={styles.doneLinks}>
            <a href={`/${locale}/server`}>{p.doneConnect}</a>
            <a href="#reserve-mine">{p.doneMine}</a>
          </div>
        </div> : step3 === "locked"
          ? <p className={styles.lockNote}>{p.lockedConfirm}</p>
          : <p className={styles.sentence} aria-live="polite">{summaryText()}</p>}
        <dl className={styles.facts}>
          {step3 !== "locked" && !done && <div><dt>{p.dur}</dt><dd className={styles.mono}>{durLabel}</dd></div>}
          <div><dt>{p.upcoming}</dt><dd className={styles.mono}>{fill(p.upcomingValue, { n: waiting, max: data.my_waiting_max })}</dd></div>
        </dl>
        <Notice text={done || !answered ? null : message} state={state} />
        <button className={styles.submit} type="submit" disabled={pending || step3 === "locked" || !machine.open}>
          {pending ? copy.submitting : !machine.open ? copy.machineClosed : !bundle ? p.needWhat : !startOk ? p.needStart : copy.submit}
        </button>
        <small className={styles.hint}>{copy.previewNote}</small>
      </form>
      <div className={styles.keyRules}>
        <h4>{p.keyRulesTitle}</h4>
        <ol>{p.keyRules.map((r, i) => <li key={i}>{fill(r, { max: data.my_waiting_max })}</li>)}</ol>
        <a href="#reserve-rules">{p.allRules}</a>
      </div>
    </aside>
  </div>;
}

// ---------------------------------------------------------------- schedule

type ScheduleBar = { id: string; mine: boolean; name: string | null; amount: number; starts_at: string; ends_at: string;
                     lane: number; left: number; width: number };
type ScheduleRow = { resource: string; capacity: number; lanes: number; bars: ScheduleBar[] };

function Schedule({ copy, machine, now, fmt, pick, highlight, onPickDay, focus }: {
  copy: ReserveCopy; machine: Machine; now: Date; fmt: Fmt; pick: { start: Date; end: Date } | null;
  highlight: Set<string>; onPickDay: (day: Date) => void; focus: Date;
}) {
  const [view, setView] = useState<"day" | "weeks">("weeks");
  const [anchor, setAnchor] = useState(() => kstMidnight(now)!);
  // follow the chosen start in day view, so the bars around it are on screen
  const focusDay = kstMidnight(focus)!.getTime();
  const [seenFocus, setSeenFocus] = useState(focusDay);
  if (focusDay !== seenFocus) {
    setSeenFocus(focusDay);
    if (view === "day") setAnchor(new Date(focusDay));
  }

  const span = view === "day" ? DAY : 14 * DAY;
  const from = anchor;
  const first = scheduleBounds(now).from;
  const back = new Date(Math.max(first.getTime(), from.getTime() - (view === "day" ? DAY : 7 * DAY)));
  const to = new Date(from.getTime() + span);
  const rows = scheduleRows(machine.resources, machine.reservations, from, to) as ScheduleRow[];
  const pos = (d: Date) => (d.getTime() - from.getTime()) / span;
  const ticks = view === "day"
    ? Array.from({ length: 8 }, (_, i) => new Date(from.getTime() + i * 3 * HOUR))
    : Array.from({ length: 14 }, (_, i) => new Date(from.getTime() + i * DAY));
  const empty = rows.every((r) => r.bars.length === 0);
  const nowPos = pos(now);
  const pickLeft = pick ? Math.max(0, pos(pick.start)) : 0;
  const pickRight = pick ? Math.min(1, pos(pick.end)) : 0;

  return <div className={styles.schedule} aria-label={copy.sections.schedule}>
    <div className={styles.scheduleBar}>
      <h3 className={styles.h3}>{copy.sections.schedule}</h3>
      <div className={styles.segment} role="radiogroup" aria-label={copy.sections.schedule}>
        <button type="button" role="radio" aria-checked={view === "day"} onClick={() => { setView("day"); setAnchor(kstMidnight(focus)!); }}>{copy.viewDay}</button>
        <button type="button" role="radio" aria-checked={view === "weeks"} onClick={() => { setView("weeks"); setAnchor(kstMidnight(now)!); }}>{copy.viewTwoWeeks}</button>
      </div>
      <div className={styles.pager}>
        <button type="button" onClick={() => setAnchor(back)} disabled={from <= first} aria-label={copy.prev}>←</button>
        <button type="button" onClick={() => setAnchor(kstMidnight(now)!)}>{copy.today}</button>
        <button type="button" onClick={() => setAnchor(new Date(from.getTime() + (view === "day" ? DAY : 7 * DAY)))} aria-label={copy.next}>→</button>
      </div>
    </div>
    <p className={styles.range}>{fmt.day(from)} – {fmt.day(new Date(to.getTime() - 1))}</p>

    <div className={styles.chart}>
      <div className={styles.axis}>
        <span className={styles.rowLabel} aria-hidden="true" />
        <div className={styles.axisTrack}>
          {ticks.map((t) => view === "weeks"
            ? <button key={t.getTime()} type="button" className={styles.tickDay} style={{ left: `${pos(t) * 100}%`, width: `${100 / 14}%` }}
                      data-today={dateToKst(t).day === dateToKst(now).day || undefined}
                      onClick={() => onPickDay(t)} title={copy.startPick}>
                <span>{fmt.date(t)}</span><span>{fmt.weekday(t)}</span>
              </button>
            : <span key={t.getTime()} className={styles.tick} style={{ left: `${pos(t) * 100}%` }}>{fmt.time(t)}</span>)}
        </div>
      </div>

      {rows.map((row) => <div key={row.resource} className={styles.row} data-on={highlight.has(row.resource) || undefined}>
        <span className={styles.rowLabel}>
          {fmt.resource(row.resource)}
          <small>{row.resource === "ram_gib" ? `${row.capacity} GiB` : `× ${row.capacity}`}</small>
        </span>
        <div className={styles.track} style={{ minHeight: `${Math.max(1, row.lanes) * 18 + 8}px` }}>
          {view === "weeks" && ticks.map((t) => <span key={t.getTime()} className={styles.gridLine} style={{ left: `${pos(t) * 100}%` }} aria-hidden="true" />)}
          {row.bars.map((bar) => <span key={bar.id} className={styles.bar} data-mine={bar.mine || undefined}
                                       style={{ left: `${bar.left * 100}%`, width: `${bar.width * 100}%`, top: `${4 + bar.lane * 18}px` }}
                                       role="img"
                                       aria-label={`${bar.mine ? copy.legendMine : copy.legendOther} · ${fmt.at(bar.starts_at)} → ${fmt.at(bar.ends_at)}${row.resource === "ram_gib" ? ` · ${bar.amount} GiB` : ""}${bar.name ? ` · ${bar.name}` : ""}`}
                                       title={`${fmt.at(bar.starts_at)} → ${fmt.at(bar.ends_at)}${row.resource === "ram_gib" ? ` · ${bar.amount} GiB` : ""}${bar.name ? ` · ${bar.name}` : ""}`}>
            {row.resource === "ram_gib" && bar.width > 0.06 ? `${bar.amount}` : ""}
          </span>)}
        </div>
      </div>)}

      <div className={styles.overlay} aria-hidden="true">
        <span className={styles.rowLabel} />
        <div className={styles.overlayTrack}>
          {nowPos >= 0 && nowPos <= 1 && <span className={styles.now} style={{ left: `${nowPos * 100}%` }} />}
          {pick && pickRight > 0 && pickLeft < 1 && <span className={styles.pick} style={{ left: `${pickLeft * 100}%`, width: `${Math.max(pickRight - pickLeft, 0.004) * 100}%` }} />}
        </div>
      </div>
    </div>

    <div className={styles.legend}>
      <span><i className={styles.swatchMine} aria-hidden="true" />{copy.legendMine}</span>
      <span><i className={styles.swatchOther} aria-hidden="true" />{copy.legendOther}</span>
      <span><i className={styles.swatchPick} aria-hidden="true" />{copy.legendPick}</span>
    </div>
    {empty && <p className="empty-state">{copy.nothingBooked}</p>}
  </div>;
}

// ---------------------------------------------------------------- live state & takeovers

function Status({ locale, copy, data, machine, isOperator, now, fmt, takeOver, opStopCalculation }: {
  locale: string; copy: ReserveCopy; data: MachinesAnswer; machine: Machine; isOperator: boolean; now: Date; fmt: Fmt;
  takeOver: Action; opStopCalculation: Action;
}) {
  const state = machine.state;
  const stale = isStale(state, now);
  const seatResources = machine.resources.filter((r) => r.name !== "ram_gib");
  const ramRes = machine.resources.find((r) => r.name === "ram_gib");
  const running = machine.reservations
    .filter((r) => phaseOf(r, now) === "running")
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const reservedRam = running.reduce((sum, r) => sum + Number(r.amounts.ram_gib ?? 0), 0);

  return <div className={styles.status}>
    <div className={styles.statusHead}>
      <span className={styles.badge} data-tone={machine.open ? "ink" : "signal"}>{machine.open ? copy.machineOpen : copy.machineClosed}</span>
      <strong>{machine.name}</strong>
    </div>
    {!machine.open && machine.closed_reason && <p className={styles.note}>{fill(copy.closedBecause, { reason: machine.closed_reason })}</p>}

    <div className={styles.labelRow}><h3 className={styles.h3}>{copy.runningTitle}</h3><ReserveHelp locale={locale} copy={copy.help} topic="takeover" /></div>
    {running.length === 0 ? <p className={styles.muted}>{copy.runningEmpty}</p> : <ul className={styles.seats}>
      {running.map((r) => <RunningRow key={r.id} locale={locale} copy={copy} data={data} machine={machine}
        reservation={r} now={now} fmt={fmt} takeOver={takeOver} />)}
    </ul>}

    {stale || !state ? <p className={styles.alert} role="status">{copy.stale}</p> : <>
      <h3 className={styles.h3}>{copy.seatsTitle}</h3>
      <ul className={styles.seats}>
        {seatResources.map((res) => {
          const held = state.seats.filter((s) => s.resource === res.name);
          return <li key={res.name}>
            <div className={styles.seatHead}>
              <strong>{fmt.resource(res.name)}</strong>
              <span className={styles.mono}>{res.capacity - held.length} / {res.capacity}</span>
            </div>
            {held.length === 0 ? <span className={styles.muted}>{copy.seatFree}</span>
              : held.map((seat, i) => <SeatLine key={`${seat.linux_account}-${i - held.findIndex((s) => s.linux_account === seat.linux_account)}`}
                  locale={locale} copy={copy} fmt={fmt} machine={machine.id} seat={seat} isOperator={isOperator} opStopCalculation={opStopCalculation} />)}
          </li>;
        })}
      </ul>

      <h3 className={styles.h3}>{copy.usageTitle}</h3>
      <Meter label={copy.cpu} value={state.cpu_percent} max={100} text={`${Math.round(state.cpu_percent)}%`} />
      <Meter label={copy.ram} value={state.ram_used_gib} max={state.ram_total_gib} text={`${state.ram_used_gib.toFixed(1)} / ${state.ram_total_gib} GiB`} />
      {ramRes && <Meter label={copy.reserved} value={reservedRam} max={ramRes.capacity} text={`${reservedRam} / ${ramRes.capacity} GiB`} reserved />}
      <small className={styles.hint}>{copy.usageNote} · {fill(copy.sampled, { t: fmt.time(state.sampled_at) })}</small>
    </>}
  </div>;
}

function RunningRow({ locale, copy, data, machine, reservation, now, fmt, takeOver }: {
  locale: string; copy: ReserveCopy; data: MachinesAnswer; machine: Machine; reservation: Reservation; now: Date;
  fmt: Fmt; takeOver: Action;
}) {
  const bundles = useMemo(() => bundlesFor(machine.bundles, machine.resources), [machine.bundles, machine.resources]);
  const ramRes = machine.resources.find((r) => r.name === "ram_gib");
  const initialBundle = bundles.find((b) => b.key === reservation.bundle) ?? bundles[0];

  const [open, setOpen] = useState(false);
  const [bundleKey, setBundleKey] = useState(initialBundle?.key ?? "");
  const bundle = bundles.find((b) => b.key === bundleKey) ?? bundles[0];
  const [ram, setRam] = useState(initialBundle?.ram ?? 0);
  const [end, setEnd] = useState(() => dateToKst(ceilSlot(new Date(new Date(data.now).getTime() + 2 * HOUR))));
  const [reqId, setReqId] = useState(() => crypto.randomUUID());
  const [state, action, pending] = useAnswer(takeOver);

  const [handled, setHandled] = useState(0);
  if (state && state.at !== handled) {
    setHandled(state.at);
    if (["asked", "booked", "unchanged", "id_taken"].includes(state.answer.result)) {
      setReqId(crypto.randomUUID());
    }
    if (["asked", "booked", "unchanged"].includes(state.answer.result)) {
      setOpen(false);
    }
  }

  const endAt = kstToDate(end.day, end.time);
  const amounts = bundle ? amountsFor(bundle, ram) : {};
  const today = dateToKst(now).day;
  const quickItems = copy.quickItems.filter(([k]) => TAKEOVER_QUICK.includes(k));

  function openForm() {
    const def = bundles.find((b) => b.key === reservation.bundle) ?? bundles[0];
    if (def) {
      setBundleKey(def.key);
      setRam(def.ram);
    }
    setEnd(dateToKst(ceilSlot(new Date(now.getTime() + 2 * HOUR))));
    setOpen(true);
  }
  function pickBundle(key: string) {
    const next = bundles.find((b) => b.key === key);
    if (!next) return;
    setBundleKey(key);
    setRam(next.ram);
  }
  function quick(key: string) {
    setEnd(dateToKst(new Date(ceilSlot(now).getTime() + QUICK[key])));
  }

  // the planner's "request a takeover" link lands here (#run-<id>) and opens this form
  useEffect(() => {
    const anchor = `#run-${reservation.id}`;
    const onHash = () => { if (window.location.hash === anchor && reservation.can_take_over) openForm(); };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  });

  return <li id={`run-${reservation.id}`} className={styles.runRow}>
    <div className={styles.seatHead}>
      <strong>{fmt.bundleName(reservation.bundle)}</strong>
      <span className={styles.badge} data-tone={reservation.mine ? "ink" : "muted"}>
        {reservation.mine ? copy.legendMine : copy.otherMember}
        {reservation.name && !reservation.mine ? ` · ${reservation.name}` : ""}
      </span>
    </div>
    <p className={styles.muted}>{fmt.at(reservation.starts_at)} → {fmt.at(reservation.ends_at)}</p>
    <p className={styles.muted}>{fmt.amounts(reservation.amounts)}</p>

    <div className={styles.seatLine}>
      {reservation.takeover_closes_at && <span className={styles.badge} data-tone="signal">
        {copy.takeOverPending} · {fill(copy.takeOverUntil, { t: fmt.time(reservation.takeover_closes_at) })}
      </span>}
      {reservation.can_take_over && !open && <button type="button" className={styles.smallButton} onClick={openForm}>
        {copy.takeOver}
      </button>}
    </div>
    {reservation.takeover_closes_at && <p className={styles.muted}>{reservation.mine ? copy.takeOverAskedNote : copy.takeOverWaitingNote}</p>}

    {reservation.can_take_over && open && bundle && <form action={action} onReset={keepFields} className={styles.confirm}>
      <p>{copy.takeOverExplain}</p>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="target" value={reservation.id} />
      <input type="hidden" name="id" value={reqId} />
      <input type="hidden" name="ends_at" value={endAt?.toISOString() ?? ""} />
      <input type="hidden" name="amounts" value={JSON.stringify(amounts)} />

      <div className={styles.takeoverFields}>
        <label className={styles.takeoverField}>
          <span className={styles.fieldLabel}>{copy.stepBundle}</span>
          <select value={bundle.key} onChange={(e) => pickBundle(e.target.value)}>
            {bundles.map((b) => <option key={b.key} value={b.key}>{fmt.bundleName(b.key)}</option>)}
          </select>
        </label>

        {ramRes && <label className={styles.takeoverField}>
          <span className={styles.fieldLabel}>{copy.stepMemory} ({copy.gib})</span>
          <input type="number" min={1} max={ramRes.per_reservation} value={ram}
            onChange={(e) => setRam(Math.max(1, Math.min(ramRes.per_reservation, Math.round(Number(e.target.value)) || 1)))} />
        </label>}
      </div>

      <div className={styles.pickers}>
        <label><span className={styles.srOnly}>{copy.end} {copy.date}</span>
          <input type="date" value={end.day} min={today} onChange={(e) => setEnd({ ...end, day: e.target.value })} required />
        </label>
        <label><span className={styles.srOnly}>{copy.end} {copy.time}</span>
          <select value={end.time} onChange={(e) => setEnd({ ...end, time: e.target.value })}>
            {SLOTS.includes(end.time) ? null : <option value={end.time}>{end.time}</option>}
            {SLOTS.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
      </div>

      <div className={styles.quick} role="group" aria-label={copy.quick}>
        {quickItems.map(([key, label]) => <button key={key} type="button" onClick={() => quick(key)}>{label}</button>)}
      </div>

      <div>
        <button type="submit" className={styles.smallPrimary} disabled={pending || !endAt}>{copy.takeOverSubmit}</button>
        <button type="button" className={styles.smallButton} onClick={() => setOpen(false)}>{copy.takeOverKeep}</button>
      </div>
    </form>}

    <Notice text={answerText(copy, fmt, state, { max: data.my_waiting_max }, "takeover")} state={state} />
  </li>;
}

function SeatLine({ locale, copy, fmt, machine, seat, isOperator, opStopCalculation }: {
  locale: string; copy: ReserveCopy; fmt: Fmt; machine: string; seat: Seat; isOperator: boolean; opStopCalculation: Action;
}) {
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [state, action, pending] = useAnswer(opStopCalculation);
  const [handled, setHandled] = useState(0);
  if (state && state.at !== handled) {
    setHandled(state.at);
    if (state.answer.result === "asked") {
      setConfirming(false);
      setReason("");
    }
  }
  const showAccount = isOperator && seat.linux_account && seat.linux_account !== seat.holder_name;

  return <div className={styles.seatBlock}>
    <div className={styles.seatLine}>
      <span>
        {seat.holder === "me" ? copy.seatMe : copy.seatOther}
        {seat.holder_name ? ` · ${seat.holder_name}` : ""}
        {showAccount ? ` (${seat.linux_account})` : ""}
      </span>
      {seat.idle_minutes > 0 && <span className={styles.muted}>{fill(copy.seatIdle, { t: fmt.duration(seat.idle_minutes) })}</span>}
      {seat.can_stop === true && !confirming && <button type="button" className={styles.smallButton} onClick={() => setConfirming(true)}>
        {copy.opStopCalc}
      </button>}
    </div>

    {seat.can_stop === true && confirming && <form action={action} className={styles.confirm}>
      <p>{copy.opStopExplain}</p>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="machine" value={machine} />
      <input type="hidden" name="account" value={seat.linux_account ?? ""} />
      <label className={styles.takeoverField}>
        <span className={styles.fieldLabel}>{copy.reasonLabel}</span>
        <input type="text" name="reason" className={styles.reasonInput} value={reason} onChange={(e) => setReason(e.target.value)}
          placeholder={copy.reasonPlaceholder} maxLength={500} required />
      </label>
      <div>
        <button type="submit" className={styles.smallPrimary} disabled={pending || !reason.trim()}>{copy.opStopSubmit}</button>
        <button type="button" className={styles.smallButton} onClick={() => setConfirming(false)}>{copy.takeOverKeep}</button>
      </div>
    </form>}

    <Notice text={answerText(copy, fmt, state, {}, "stop")} state={state} />
  </div>;
}

function Meter({ label, value, max, text, reserved }: { label: string; value: number; max: number; text: string; reserved?: boolean }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return <div className={styles.meter}>
    <div className={styles.meterHead}><span>{label}</span><span className={styles.mono}>{text}</span></div>
    <div className={styles.meterTrack} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-valuetext={text}>
      <span className={reserved ? styles.meterReserved : styles.meterFill} style={{ width: `${pct}%` }} />
    </div>
  </div>;
}

// ---------------------------------------------------------------- my reservations

function Mine({ locale, copy, items, now, fmt, changeEnd, cancel }: {
  locale: string; copy: ReserveCopy; items: MyReservation[]; now: Date; fmt: Fmt; changeEnd: Action; cancel: Action;
}) {
  const live = items.filter((r) => phaseOf(r, now) !== "done").sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  if (live.length === 0) return <p className="empty-state">{copy.myEmpty}</p>;
  return <ul className={styles.mine}>
    {live.map((r) => <MineRow key={r.id} locale={locale} copy={copy} item={r} now={now} fmt={fmt} changeEnd={changeEnd} cancel={cancel} />)}
  </ul>;
}

function MineRow({ locale, copy, item, now, fmt, changeEnd, cancel }: {
  locale: string; copy: ReserveCopy; item: MyReservation; now: Date; fmt: Fmt; changeEnd: Action; cancel: Action;
}) {
  const phase = phaseOf(item, now);
  const [mode, setMode] = useState<"idle" | "edit" | "cancel" | "end">("idle");
  const [end, setEnd] = useState(() => dateToKst(new Date(item.ends_at)));
  const [endState, endAction, endPending] = useAnswer(changeEnd);
  const [cancelState, cancelAction, cancelPending] = useAnswer(cancel);
  const last = [endState, cancelState].filter(Boolean).sort((a, b) => b!.at - a!.at)[0] ?? null;
  const [handled, setHandled] = useState(0);
  if (last && last.at !== handled) {
    setHandled(last.at);
    if (OK.has(last.answer.result)) setMode("idle");
  }
  const newEnd = kstToDate(end.day, end.time);
  const isPast = newEnd !== null && newEnd <= now; // the DB would end a running reservation at once

  return <li className={styles.mineRow}>
    <div className={styles.mineHead}>
      <span className={styles.badge} data-tone={phase === "running" ? "ink" : "muted"}>{phase === "running" ? copy.running : copy.waiting}</span>
      <strong>{fmt.at(item.starts_at)} → {fmt.at(item.ends_at)}</strong>
    </div>
    <p className={styles.muted}>{fmt.bundleName(item.bundle)} · {fmt.amounts(item.amounts)} · {fmt.duration(minutesBetween(new Date(item.starts_at), new Date(item.ends_at)))}</p>

    {mode === "idle" && <div className={styles.mineActions}>
      <button type="button" className={styles.smallButton} onClick={() => { setEnd(dateToKst(new Date(item.ends_at))); setMode("edit"); }}>{copy.changeEnd}</button>
      {phase === "running"
        ? <button type="button" className={styles.smallButton} onClick={() => setMode("end")}>{copy.endNow}</button>
        : <button type="button" className={styles.smallButton} onClick={() => setMode("cancel")}>{copy.cancel}</button>}
    </div>}

    {mode === "edit" && <form action={endAction} onReset={keepFields} className={styles.inlineForm}>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={item.id} />
      <input type="hidden" name="ends_at" value={newEnd?.toISOString() ?? ""} />
      <label><span className={styles.srOnly}>{copy.end} {copy.date}</span>
        <input type="date" value={end.day} min={dateToKst(now).day} onChange={(e) => setEnd({ ...end, day: e.target.value })} />
      </label>
      <label><span className={styles.srOnly}>{copy.end} {copy.time}</span>
        <select value={end.time} onChange={(e) => setEnd({ ...end, time: e.target.value })}>
          {SLOTS.includes(end.time) ? null : <option value={end.time}>{end.time}</option>}
          {SLOTS.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </label>
      <button type="submit" className={styles.smallPrimary} disabled={endPending || !newEnd || isPast}>{copy.save}</button>
      <button type="button" className={styles.smallButton} onClick={() => setMode("idle")}>{copy.no}</button>
      {isPast && <small className={styles.hint} role="status">{copy.plan.why.past}</small>}
    </form>}

    {mode === "end" && <form action={endAction} className={styles.confirm}>
      <p>{copy.endConfirm}</p>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={item.id} />
      <input type="hidden" name="ends_at" value="now" />
      <div>
        <button type="submit" className={styles.smallPrimary} disabled={endPending}>{copy.yes}</button>
        <button type="button" className={styles.smallButton} onClick={() => setMode("idle")}>{copy.no}</button>
      </div>
    </form>}

    {mode === "cancel" && <form action={cancelAction} className={styles.confirm}>
      <p>{copy.cancelConfirm}</p>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={item.id} />
      <div>
        <button type="submit" className={styles.smallPrimary} disabled={cancelPending}>{copy.yes}</button>
        <button type="button" className={styles.smallButton} onClick={() => setMode("idle")}>{copy.no}</button>
      </div>
    </form>}

    <Notice text={answerText(copy, fmt, last)} state={last} />
  </li>;
}

// ---------------------------------------------------------------- organizer controls

function OperatorReservations({ locale, copy, machine, now, fmt, opCancel }: {
  locale: string; copy: ReserveCopy; machine: Machine; now: Date; fmt: Fmt; opCancel: Action;
}) {
  const live = machine.reservations
    .filter((r) => phaseOf(r, now) !== "done")
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  return <div className={styles.status}>
    <h3 className={styles.h3}>{copy.opAllTitle}</h3>
    {live.length === 0 ? <p className="empty-state">{copy.opAllEmpty}</p> : <ul className={styles.mine}>
      {live.map((r) => <OperatorRow key={r.id} locale={locale} copy={copy} reservation={r} now={now} fmt={fmt} opCancel={opCancel} />)}
    </ul>}
  </div>;
}

function OperatorRow({ locale, copy, reservation, now, fmt, opCancel }: {
  locale: string; copy: ReserveCopy; reservation: Reservation; now: Date; fmt: Fmt; opCancel: Action;
}) {
  const phase = phaseOf(reservation, now);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [state, action, pending] = useAnswer(opCancel);
  const [handled, setHandled] = useState(0);
  if (state && state.at !== handled) {
    setHandled(state.at);
    if (["cancelled", "unchanged"].includes(state.answer.result)) {
      setOpen(false);
      setReason("");
    }
  }

  return <li className={styles.mineRow}>
    <div className={styles.mineHead}>
      <span className={styles.badge} data-tone={phase === "running" ? "ink" : "muted"}>
        {phase === "running" ? copy.running : copy.waiting}
      </span>
      <strong>{reservation.name ?? copy.otherMember}</strong>
      <span>{fmt.at(reservation.starts_at)} → {fmt.at(reservation.ends_at)}</span>
      {reservation.takeover_closes_at && <span className={styles.badge} data-tone="signal">
        {copy.takeOverPending} · {fill(copy.takeOverUntil, { t: fmt.time(reservation.takeover_closes_at) })}
      </span>}
    </div>
    <p className={styles.muted}>{fmt.bundleName(reservation.bundle)} · {fmt.amounts(reservation.amounts)}</p>

    {!open && <div className={styles.mineActions}>
      <button type="button" className={styles.smallButton} onClick={() => setOpen(true)}>{copy.opCancel}</button>
    </div>}

    {open && <form action={action} className={styles.confirm}>
      <p>{copy.opCancelExplain}</p>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={reservation.id} />
      <label className={styles.takeoverField}>
        <span className={styles.fieldLabel}>{copy.reasonLabel}</span>
        <input type="text" name="reason" className={styles.reasonInput} value={reason} onChange={(e) => setReason(e.target.value)}
          placeholder={copy.reasonPlaceholder} maxLength={500} required />
      </label>
      <div>
        <button type="submit" className={styles.smallPrimary} disabled={pending || !reason.trim()}>{copy.opCancelSubmit}</button>
        <button type="button" className={styles.smallButton} onClick={() => setOpen(false)}>{copy.takeOverKeep}</button>
      </div>
    </form>}

    <Notice text={answerText(copy, fmt, state)} state={state} />
  </li>;
}
