"use client";

// What the parts of the reservation screen share: the answer of an action, the clock of the database, and how times and
// amounts are written. The member home uses the same ones for the next reservation.

import { unstable_rethrow, useRouter } from "next/navigation";
import { useActionState, useEffect, useMemo, useState, type FormEvent, type KeyboardEvent } from "react";
import type { ActionState } from "@/app/[locale]/server/reserve/actions";
import { HelpTip } from "@/components/help-tip";
import { fill, helpSection, type HelpTopic, type ReserveCopy } from "@/lib/reserve-copy";
import { DAY, MIN, dateToKst, kstMidnight, splitDuration } from "@/lib/reserve-model.mjs";
import type { ActionAnswer, Amounts, Resource } from "@/lib/server/reserve-db";

export type Action = (prev: ActionState, data: FormData) => Promise<ActionState>;
type AnswerContext = "default" | "takeover" | "stop";

/** An action whose answer may get lost on the way. The page stays then, and can send the same request again. */
export function useAnswer(send: Action) {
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
export const keepFields = (event: FormEvent) => event.preventDefault();

/** The answers of the DB that this tab has shown. */
const shownAnswers = new Set<string>();

/** The DB's clock, moved on by the time that passed since its answer: the browser's own clock may be wrong. Once a page. */
export function useDbClock(answered: string) {
  const answeredAt = new Date(answered).getTime();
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
    if (shownAnswers.has(answered)) router.refresh();
    shownAnswers.add(answered);
  }, [answered, router]);
  return new Date(answeredAt + (passed.since === answeredAt ? passed.ms : 0));
}

/** The arrow keys go through the choices of a radiogroup, and choose. */
export function radioKeys(event: KeyboardEvent<HTMLElement>) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  const all = [...event.currentTarget.querySelectorAll<HTMLElement>("[role=radio]")], at = all.indexOf(event.target as HTMLElement);
  if (!step || at < 0) return;
  event.preventDefault();
  const next = all[(at + step + all.length) % all.length];
  next.focus();
  next.click();
}

/** The help icon for one word of this screen. `max` is the limit that the DB gives for it. */
export function ReserveHelp({ locale, copy, topic, max = 0 }: { locale: string; copy: ReserveCopy["help"]; topic: HelpTopic; max?: number }) {
  const { name, text } = copy.topics[topic];
  return <HelpTip label={fill(copy.label, { name })} text={fill(text, { max })} more={copy.more} href={`/${locale}/server/guides/${helpSection[topic]}`} />;
}

export type Fmt = ReturnType<typeof useFormatters>;

export function useFormatters(copy: ReserveCopy, resources: Resource[]) {
  return useMemo(() => {
    const order = new Map(resources.map((r, index) => [r.name, index]));
    const parts = (date: Date) => {
      const k = dateToKst(date);
      const [, m, d] = k.day.split("-").map(Number);
      return { m, d, w: copy.weekdays[k.weekday], time: k.time };
    };
    const amounts = (given: Amounts) => Object.entries(given)
      .filter(([, v]) => Number(v) > 0)
      .sort(([a], [b]) => (order.get(a) ?? 999) - (order.get(b) ?? 999))
      .map(([k, v]) => k === "ram_gib" ? `${copy.resourceNames.ram_gib} ${v} ${copy.gib}` : copy.resourceNames[k] ?? k).join(" · ");
    const time = (date: Date | string) => dateToKst(new Date(date)).time;
    /** Today, tomorrow or the date. */
    const dayName = (date: Date, now: Date) => {
      const ahead = Math.round((kstMidnight(date)!.getTime() - kstMidnight(now)!.getTime()) / DAY);
      return ahead === 0 ? copy.plan.today : ahead === 1 ? copy.plan.tomorrow : fill(copy.dayFormat, parts(date));
    };
    return {
      at: (date: Date | string) => fill(copy.dateFormat, parts(new Date(date))),
      day: (date: Date) => fill(copy.dayFormat, parts(date)),
      date: (date: Date) => { const { m, d } = parts(date); return `${m}/${d}`; },
      weekday: (date: Date) => parts(date).w,
      time,
      dayName,
      /** "오늘 20:00–24:00": the day is said again only when the end is on another one. */
      span: (from: Date | string, to: Date | string, now: Date) => {
        const start = new Date(from), end = new Date(to), last = new Date(end.getTime() - 1); // midnight belongs to the day before it
        const until = time(end) === "00:00" ? "24:00" : time(end);
        return `${dayName(start, now)} ${time(start)}–${dateToKst(start).day === dateToKst(last).day ? until : `${dayName(last, now)} ${until}`}`;
      },
      duration: (min: number) => {
        const { days, hours, minutes } = splitDuration(min);
        return [days && fill(copy.days, { n: days }), hours && fill(copy.hours, { n: hours }),
                minutes && fill(copy.minutes, { n: minutes })].filter(Boolean).join(" ") || fill(copy.minutes, { n: 0 });
      },
      resource: (name: string) => copy.resourceNames[name] ?? name,
      amount: (name: string, n: number) => name === "ram_gib" ? `${n} ${copy.gib}` : fill(copy.seatCount, { n }),
      bundleName: (name: string) => copy.bundles[name]?.name ?? name,
      amounts,
      /** The task and its memory. A set of programs that is no task of this screen is listed. */
      what: ({ bundle, amounts: given }: { bundle: string; amounts: Amounts }) =>
        `${copy.bundles[bundle]?.name ?? bundle} · ${amounts(copy.bundles[bundle] ? { ram_gib: given.ram_gib ?? 0 } : given)}`,
    };
  }, [copy, resources]);
}

/** One message for the answer of any action; unknown results fall back to "try again". */
export function answerText(copy: ReserveCopy, fmt: Fmt, state: ActionState, extra: Record<string, string | number> = {}, context: AnswerContext = "default"): string | null {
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
    max_days: typeof a.max_days === "number" ? a.max_days : "",
    missing: typeof a.missing === "number" ? fmt.amount(String(a.resource), a.missing) : "",
    reason: typeof a.reason === "string" ? a.reason : "",
    closes_at: typeof a.closes_at === "string" ? fmt.time(a.closes_at) : "",
    last_used_at: typeof a.last_used_at === "string" ? fmt.at(a.last_used_at) : "",
  }).trim();
}

export const OK = new Set(["booked", "unchanged", "changed", "cancelled", "asked"]);

/** Always in the page, so that a screen reader hears the text when it comes. */
export function Notice({ text, state }: { text: string | null; state: ActionState }) {
  return <p className={text ? "st-note" : "sr-only"} data-tone={OK.has(state?.answer.result ?? "") ? "ok" : undefined} role="status" aria-live="polite">{text ?? ""}</p>;
}
