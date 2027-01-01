"use client";

import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import styles from "@/app/[locale]/server/reserve/reserve.module.css";
import { fill, type ReserveCopy } from "@/lib/reserve-copy";
import {
  DAY, HOUR, MIN, amountsFor, bundlesFor, dateToKst, dayStatus, daySlots, earliestStarts, isStale, kstMidnight, kstToDate, nextFit,
  startFit, takeoverTargets, waitingAt,
} from "@/lib/reserve-model.mjs";
import type { Machine, MachinesAnswer, Reservation } from "@/lib/server/reserve-db";
import { DayLine, Legend } from "./band";
import { Notice, ReserveHelp, answerText, radioKeys, useAnswer, type Action, type Fmt } from "./parts";
import { Timeline } from "./timeline";

const LENGTH_MIN: Record<string, number> = { "2h": 120, "4h": 240, "8h": 480, "1d": 1440 };
const STRIP_DAYS = 14;

/** What a takeover could do about a time that someone is using right now. Only guidance: the button jumps to the
 *  reservation's own takeover form under "now", where web_take_over decides. */
function TakeoverHint({ copy, fmt, holders }: { copy: ReserveCopy; fmt: Fmt; holders: Reservation[] }) {
  const p = copy.plan;
  const first = holders[0];
  if (!first) return null;
  // a second press leaves the address as it is, so the browser sends no hashchange by itself
  const reopen = () => { if (window.location.hash === `#run-${first.id}`) window.dispatchEvent(new HashChangeEvent("hashchange")); };
  if (first.takeover_closes_at) return <p className="st-note">{fill(p.takeoverPending, { t: fmt.time(first.takeover_closes_at) })}</p>;
  if (!first.can_take_over) return <p className={styles.muted}>{p.takeoverLater}</p>;
  return <div className={`st-note ${styles.offer}`}>
    <p><strong>{p.takeoverCan}</strong> {p.takeoverHow}</p>
    <a className="st-btn st-btn--small" href={`#run-${first.id}`} onClick={reopen}>{p.takeoverGo}</a>
  </div>;
}

/** The new reservation: 1 what, 2 when, 3 confirm. `children` stand under the confirmation. */
export function Planner({ locale, copy, data, machine, now, fmt, reserve, children }: {
  locale: string; copy: ReserveCopy; data: MachinesAnswer; machine: Machine; now: Date; fmt: Fmt; reserve: Action; children: ReactNode;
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
  const [minute, setMinute] = useState<"00" | "30">("00");                 // which of the 48 starts the buttons show
  // undefined: not picked yet; null: start now; Date: a half-hour start
  const [start, setStart] = useState<Date | null | undefined>(undefined);
  const [explain, setExplain] = useState<Date | null>(null);
  const [answered, setAnswered] = useState(false); // false again once another choice is made
  const [id, setId] = useState(() => crypto.randomUUID());
  const [sent, setSent] = useState<[string, string] | null>(null); // what the summary said when it was sent: a start from now moves with the clock
  const [done, setDone] = useState<[string, string] | null>(null);
  const [state, action, pending] = useAnswer(reserve);

  const durationMin = lengthKey === "custom" ? custom.days * 1440 + custom.hours * 60 : LENGTH_MIN[lengthKey];
  const maxDays = data.max_days ?? 30;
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
  const pick = startOk && startAt && endAt ? { start: startAt, end: endAt } : null;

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
    if (at) {
      const { day: on, time } = dateToKst(at);
      setDay(on);
      setMinute(time.endsWith("30") ? "30" : "00");
    }
  }
  function pickDays(days: number) {
    setCustom({ days, hours: Math.min(custom.hours || (days === 0 ? 1 : 0), (maxDays - days) * 24) });
  }
  function pickDay(key: string) {
    setDay(key);
    setStart(undefined);
    setExplain(null);
  }
  const summary = (): [string, string] | null => bundle && startAt && endAt ? [
    start === null ? fill(p.nowRange, { end: fmt.at(endAt) }) : fmt.span(startAt, endAt, now),
    fill(p.sentence, { what: fmt.bundleName(bundle.key), ram }),
  ] : null;

  const isLocked = !startOk;
  const message = answerText(copy, fmt, state, { max: data.my_waiting_max });
  const durLabel = fmt.duration(durationMin);

  if (bundles.length === 0) return <><p className={`st-sheet ${styles.empty}`}>{p.noBundles}</p>{children}</>;

  const today = kstMidnight(now)!, dayAt = kstToDate(day, "00:00")!;
  const stripDays = Array.from({ length: STRIP_DAYS }, (_, i) => dateToKst(new Date(today.getTime() + i * DAY + 12 * HOUR)).day);
  const earliest = bundle ? earliestStarts(ctx, durationMin, 3) : [];
  const slots = daySlots(ctx, day, durationMin);
  // the start that needs a reason: one that was pressed though it does not fit, or the chosen one when it fits no more
  const refused = explain ?? (startFitNow && !startFitNow.ok ? startAt : null);
  const explainFit = refused && bundle ? startFit(ctx, refused, durationMin) : null;
  // without news from the PC nobody knows who is idle, and the DB refuses every takeover
  const canAsk = bundle && !isStale(machine.state, now);
  const nowHolders: Reservation[] = canAsk ? takeoverTargets(ctx, null, durationMin) : [];
  const explainHolders: Reservation[] = canAsk && refused ? takeoverTargets(ctx, refused, durationMin) : [];
  const hasNext = explainFit && !explainFit.ok && explainFit.reason !== "limit" && explainFit.reason !== "closed";
  const explainNext = hasNext ? nextFit(ctx, refused!, durationMin) : null;
  // an end at exactly midnight still belongs to the day before
  const plusDays = (s: Date, e: Date) => Math.round((kstMidnight(new Date(e.getTime() - 1))!.getTime() - kstMidnight(s)!.getTime()) / DAY);
  const plus = (n: number) => n > 0 && <sup>{fill(p.plusDay, { n })}</sup>;

  return <>
    <div className={styles.planner}>
      <div className={styles.steps} inert={pending}>
        {/* ---------- 1. what */}
        <section className="st-sheet" aria-labelledby="plan-what">
          <h2 id="plan-what">1. {p.what}</h2>
          <div className={styles.tasks} role="radiogroup" aria-labelledby="plan-what" onKeyDown={radioKeys}>
            {bundles.map((b, i) => {
              const freeNow = startFit(ctxFor(amountsFor(b, b.ram)), null, durationMin).ok;
              const flowLen = p.flowFor[b.key] ?? p.flow.length;
              return <button key={b.key} type="button" role="radio" aria-checked={b.key === bundle?.key} className={styles.task} onClick={() => pickBundle(b.key)}>
                <span className={styles.tags}>
                  {i === 0 && <span className="st-tag">{p.recommended}</span>}
                  {freeNow && <span className="st-tag">{p.nowFree}</span>}
                </span>
                <b>{fmt.bundleName(b.key)}</b>
                <span className={styles.taskBody}>{copy.bundles[b.key]?.body}</span>
                <span className={styles.flow}>{p.flow.map((f, k) => <span key={f} data-dim={k >= flowLen || undefined}>{f}</span>)}</span>
              </button>;
            })}
          </div>
          <details className={styles.fold}>
            <summary>{p.programsShow}</summary>
            <div className={styles.programs}>{bundles.map((b) => <dl key={b.key}>
              <dt>{fmt.bundleName(b.key)}</dt>
              {b.seats.map((s) => <dd key={s}><b>{s === "sde" ? "SDE" : fmt.resource(s)}</b> {p.programs[s] ?? ""}</dd>)}
            </dl>)}</div>
          </details>
          {bundle && ramRes && <div className={styles.memory}>
            <div className={styles.between}>
              <span className={styles.label}><h3 id="plan-memory">{copy.stepMemory}</h3><ReserveHelp locale={locale} copy={copy.help} topic="memory" max={ramRes.per_reservation} /></span>
              <label className={styles.gib}>
                <input className="st-field" type="number" min={1} max={ramRes.per_reservation} value={ram}
                       onChange={(e) => setRam(Math.max(1, Math.min(ramRes.per_reservation, Math.round(Number(e.target.value)) || 1)))}
                       aria-label={`${copy.stepMemory} (GiB)`} />
                <b>{copy.gib}</b>
                <span className={styles.muted}>{ram === bundle.ram ? p.memoryDefault : fill(p.memoryUsual, { n: bundle.ram })}</span>
              </label>
            </div>
            <input type="range" min={1} max={ramRes.per_reservation} step={1} value={ram} onChange={(e) => setRam(Number(e.target.value))} aria-labelledby="plan-memory" />
            <div className={`${styles.between} ${styles.muted}`}><span aria-hidden="true">1</span><span>{fill(copy.memoryHint, { max: ramRes.per_reservation })}</span></div>
          </div>}
        </section>

        {/* ---------- 2. when (locked until a task is picked) */}
        <section className="st-sheet" aria-labelledby="plan-when">
          <h2 id="plan-when">2. {p.when}</h2>
          {!bundle && <p className="st-note">{p.lockedWhen}</p>}
          <div className={styles.when} inert={!bundle}>
            <div>
              <div className={styles.label}><h3>{p.length}</h3><ReserveHelp locale={locale} copy={copy.help} topic="calculation" /></div>
              <div className={styles.chips} role="radiogroup" aria-label={p.length} onKeyDown={radioKeys}>
                {p.lengths.map(([key, label]) => <button key={key} type="button" role="radio" className="st-chip" aria-checked={lengthKey === key}
                  onClick={() => { setLengthKey(key); setExplain(null); }}>{label}</button>)}
              </div>
              {lengthKey === "custom" && <div className={styles.custom}>
                <label><select className="st-field" value={custom.days} onChange={(e) => pickDays(Number(e.target.value))}>
                  {Array.from({ length: maxDays + 1 }, (_, n) => <option key={n} value={n}>{n}</option>)}
                </select>{p.customDays}</label>
                <label><select className="st-field" value={custom.hours} onChange={(e) => setCustom({ ...custom, hours: Number(e.target.value) })}>
                  {Array.from({ length: 48 }, (_, n) => n / 2).filter((h) => (h > 0 || custom.days > 0) && h <= (maxDays - custom.days) * 24).map((h) => <option key={h} value={h}>{h}</option>)}
                </select>{p.customHours}</label>
              </div>}
            </div>

            <div>
              <div className={styles.label}><h3>{p.earliest}</h3><span className={styles.muted}>{fill(p.earliestHint, { dur: durLabel })}</span></div>
              {bundle && earliest.length === 0 ? <p className="st-note">{!machine.open ? fill(copy.results.closed, { reason: machine.closed_reason ?? "" })
                  : waiting >= data.my_waiting_max ? fill(p.why.limit, { max: data.my_waiting_max }) : fill(p.earliestNone, { dur: durLabel })}</p>
                : <div className={styles.earliest}>
                  {(bundle ? earliest : [undefined, undefined, undefined]).map((at, k) => {
                    if (at === undefined) return <button key={k} type="button" className="st-chip" disabled><small>—</small>—</button>;
                    const from = at ?? now, end = new Date(from.getTime() + durationMin * MIN);
                    return <button key={k} type="button" className="st-chip" onClick={() => pickStart(at)}
                                   aria-pressed={start !== undefined && (at === null ? start === null : start?.getTime() === at.getTime())}>
                      <small>{at === null ? p.startNow : fmt.dayName(at, now)}</small>
                      <span>{fmt.time(from)}–{fmt.time(end)}{plus(plusDays(from, end))}</span>
                    </button>;
                  })}
                </div>}
              {nowHolders.length > 0 && explainHolders.length === 0 && <TakeoverHint copy={copy} fmt={fmt} holders={nowHolders} />}
            </div>

            <div>
              <div className={styles.between}>
                <h3>{p.date}</h3>
                <label className={styles.otherDate}>{p.otherDate}
                  <input className="st-field" type="date" min={stripDays[0]} max="9998-12-31" value={day} autoComplete="off"
                         onChange={(e) => { if (e.target.value) pickDay(e.target.value); }} />
                </label>
              </div>
              <div className={styles.dates} role="radiogroup" aria-label={p.date} onKeyDown={radioKeys}>
                {stripDays.map((d) => {
                  const at = kstToDate(d, "12:00")!, status = dayStatus(ctx, d, durationMin);
                  const share = bundle ? daySlots(ctx, d, durationMin).filter((s) => s.fit.ok).length / 48 : 0;
                  return <button key={d} type="button" role="radio" aria-checked={d === day} className={styles.date} onClick={() => pickDay(d)}>
                    <span>{d <= stripDays[1] ? fmt.dayName(at, now) : fmt.weekday(at)}</span>
                    <b>{Number(d.slice(8, 10))}</b>
                    <i aria-hidden="true" style={{ "--share": `${share * 100}%` } as CSSProperties} />
                    <small>{bundle ? p.dayStatus[status] : "\u00a0"}</small>
                  </button>;
                })}
              </div>
            </div>

            <div>
              <div className={styles.between}>
                <h3>{p.start} · {fmt.dayName(dayAt, now)}</h3>
                <div className={styles.chips} role="radiogroup" aria-label={p.minute} onKeyDown={radioKeys}>
                  {(["00", "30"] as const).map((m, i) => <button key={m} type="button" role="radio" className={`st-chip ${styles.small}`} aria-checked={minute === m}
                    onClick={() => setMinute(m)}>{p.minutes[i]}</button>)}
                </div>
              </div>
              <DayLine copy={copy} fmt={fmt} reservations={machine.reservations} day={dayAt} pick={pick} />
              {bundle && slots.every((s) => !s.fit.ok && s.fit.reason === "past") && <p className={styles.muted}>{p.allPast}</p>}
              <div className={styles.hours}>
                {slots.filter((s) => s.time.endsWith(minute)).map((s) => <button key={s.time} type="button"
                    aria-pressed={start instanceof Date && start.getTime() === s.at.getTime()} aria-disabled={!s.fit.ok || undefined}
                    aria-label={`${s.time}${s.fit.ok ? "" : ` · ${p.off}`}`} onClick={() => s.fit.ok ? pickStart(s.at) : setExplain(s.at)}>
                  {s.time}{plus(plusDays(s.at, s.end))}
                </button>)}
              </div>
              <div role="status">{explainFit && !explainFit.ok && <div className={`st-note ${styles.offer}`}>
                <p>{fill(p.why[explainFit.reason], { max: data.my_waiting_max, at: fmt.at(explainFit.at ?? now),
                  resource: fmt.resource(explainFit.resource ?? ""), missing: fmt.amount(explainFit.resource ?? "", explainFit.missing ?? 0) })}{" "}
                  {hasNext && (explainNext ? fill(p.nextFrom, { at: fmt.at(explainNext) }) : p.nextNone)}</p>
                {explainNext && <button type="button" className="st-btn st-btn--small" onClick={() => pickStart(explainNext)}>{fill(p.nextPick, { t: fmt.time(explainNext) })}</button>}
              </div>}</div>
              {explainHolders.length > 0 && <TakeoverHint copy={copy} fmt={fmt} holders={explainHolders} />}
              <Legend copy={copy}><span><i className="st-slot" data-kind="choice" aria-hidden="true" />{copy.legendPick}</span><span>{p.legendOff}</span></Legend>
            </div>
          </div>
        </section>
      </div>

      <div className={styles.side}>
        {/* ---------- 3. confirm (locked until a task and a start fit) */}
        <aside className={`st-gun ${styles.confirm}`} aria-labelledby="plan-confirm">
          <form action={action} onSubmit={() => setSent(summary())}>
            <input type="hidden" name="locale" value={locale} />
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="machine" value={machine.id} />
            <input type="hidden" name="starts_at" value={start === null ? "now" : start?.toISOString() ?? ""} />
            <input type="hidden" name="ends_at" value={endAt?.toISOString() ?? ""} />
            <input type="hidden" name="amounts" value={JSON.stringify(amounts)} />
            <h2 id="plan-confirm">3. {p.confirm}</h2>
            <div aria-live="polite">
              {done ? <>
                <p className={styles.booked}>{p.doneTitle}</p>
                <Sentence of={done} />
                <p className={styles.next}>{p.doneNext}</p>
                <p className={styles.links}>
                  <a className="st-btn st-btn--small st-btn--ghost" href={`/${locale}/server/guides/tcad#first`}>{p.doneConnect}</a>
                  <a className="st-btn st-btn--small st-btn--ghost" href="#reserve-mine">{p.doneMine}</a>
                </p>
              </> : isLocked ? <p className={styles.locked}>{p.lockedConfirm}</p> : <Sentence of={summary()!} />}
            </div>
            <dl>
              {!isLocked && !done && <div><dt>{p.dur}</dt><dd>{durLabel}</dd></div>}
              <div><dt>{p.upcoming}</dt><dd>{fill(p.upcomingValue, { n: waiting, max: data.my_waiting_max })}</dd></div>
            </dl>
            <Notice text={done || !answered ? null : message} state={state} />
            <button className="st-btn st-btn--large st-btn--bright" type="submit" disabled={pending || isLocked || !machine.open}>
              {pending ? copy.submitting : !machine.open ? copy.machineClosed : !bundle ? p.needWhat : isLocked ? p.needStart : copy.submit}
            </button>
            <small>{copy.previewNote}</small>
          </form>
          <div className={styles.keyRules}>
            <h3>{p.keyRulesTitle}</h3>
            <ul>{p.keyRules.map((r, i) => <li key={i}>{fill(r, { max: data.my_waiting_max })}</li>)}</ul>
            <a href="#reserve-rules">{p.allRules}</a>
          </div>
        </aside>
        {children}
      </div>
    </div>

    <details className={`st-sheet ${styles.fold} ${styles.timeline}`}>
      <summary>{p.timeline}</summary>
      <Timeline copy={copy} machine={machine} now={now} fmt={fmt} pick={pick} uses={new Set(Object.keys(amounts))}
                onPickDay={(d) => pickDay(dateToKst(d).day)} focus={startAt ?? now} />
    </details>
  </>;
}

const Sentence = ({ of: [when, what] }: { of: [string, string] }) => <><p className={styles.time}>{when}</p><p className={styles.what}>{what}</p></>;
