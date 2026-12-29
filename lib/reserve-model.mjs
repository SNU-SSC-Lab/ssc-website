// Pure helpers for the server reservation screen (no React, no DB), so they run in the browser, on the server and
// under `node --test`. Times on the wire are UTC ISO strings; the screen shows Korea time (UTC+9, no DST).
// Capacities, limits, and bundles always come from the DB answer (web_machines); nothing here hard-codes them.

export const KST_OFFSET_MIN = 9 * 60;
export const SLOT_MIN = 30;
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/**
 * Convert DB `machine.bundles` rows into picker options, keeping the machine's resource ordering and clamping the
 * suggested memory to what one reservation may take (`resources.per_reservation`).
 * @returns {Array<{ key: string, seats: string[], seatAmounts: Record<string, number>, ram: number }>}
 */
export function bundlesFor(bundles, resources) {
  const byName = new Map((resources ?? []).map((r, index) => [r.name, { ...r, index }]));
  const ramRes = byName.get("ram_gib");
  /** @type {Array<{ key: string, seats: string[], seatAmounts: Record<string, number>, ram: number }>} */
  const out = [];
  for (const b of bundles ?? []) {
    const raw = b?.amounts && typeof b.amounts === "object" ? b.amounts : {};
    /** @type {Array<[string, number]>} */
    const seatEntries = Object.entries(raw)
      .filter(([k, v]) => k !== "ram_gib" && Number(v) > 0)
      .map(([k, v]) => [k, Number(v)]);
    if (seatEntries.length === 0) continue;
    if (!seatEntries.every(([k]) => byName.has(k))) continue;
    seatEntries.sort(([a], [bName]) => byName.get(a).index - byName.get(bName).index);
    const defaultRam = Number(raw.ram_gib ?? 0);
    const ram = ramRes
      ? Math.max(Math.min(defaultRam || 1, ramRes.per_reservation), Math.min(1, ramRes.per_reservation))
      : 0;
    out.push({
      key: String(b.name),
      seats: seatEntries.map(([k]) => k),
      seatAmounts: Object.fromEntries(seatEntries),
      ram,
    });
  }
  return out;
}

/** The p_amounts JSON for a DB bundle and a RAM choice. */
export function amountsFor(bundle, ramGib) {
  const amounts = { ...(bundle.seatAmounts ?? Object.fromEntries((bundle.seats ?? []).map((s) => [s, 1]))) };
  if (ramGib > 0) amounts.ram_gib = ramGib;
  return amounts;
}

// ---------------------------------------------------------------- Korea-time conversion

/** "2026-12-29" + "14:30" in Korea time → Date (UTC instant). Returns null when either part is malformed. */
export function kstToDate(day, time) {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day ?? "");
  const t = /^(\d{2}):(\d{2})$/.exec(time ?? "");
  if (!d || !t) return null;
  const ms = Date.UTC(+d[1], +d[2] - 1, +d[3], +t[1], +t[2]) - KST_OFFSET_MIN * MIN;
  return Number.isNaN(ms) ? null : new Date(ms);
}

/** Date → { day: "YYYY-MM-DD", time: "HH:MM", weekday: 0-6 } in Korea time. */
export function dateToKst(date) {
  const k = new Date(date.getTime() + KST_OFFSET_MIN * MIN);
  const pad = (n) => String(n).padStart(2, "0");
  return {
    day: `${k.getUTCFullYear()}-${pad(k.getUTCMonth() + 1)}-${pad(k.getUTCDate())}`,
    time: `${pad(k.getUTCHours())}:${pad(k.getUTCMinutes())}`,
    weekday: k.getUTCDay(),
  };
}

/** Midnight (Korea time) of the day that contains `date`, as a UTC instant. */
export function kstMidnight(date) {
  return kstToDate(dateToKst(date).day, "00:00");
}

/**
 * The time that the page asks web_machines for: from yesterday, so running reservations show, to the last time the DB
 * takes. Reservations have no date limit, so any nearer end would show a taken week as free. The answer stays small,
 * because each member holds two reservations that have not started.
 * @returns {{ from: Date, to: Date }}
 */
export function scheduleBounds(now) {
  return { from: kstMidnight(new Date(now.getTime() - DAY)), to: new Date("9999-12-31T00:00:00Z") };
}

/** The next 30-minute boundary at or after `date`. */
export function ceilSlot(date) {
  const step = SLOT_MIN * MIN;
  return new Date(Math.ceil(date.getTime() / step) * step);
}

/** "00:00" … "23:30" for the time pickers. */
export function slotTimes() {
  const out = [];
  for (let m = 0; m < DAY / MIN; m += SLOT_MIN) out.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  return out;
}

/** Whole minutes between two instants, never negative. */
export function minutesBetween(a, b) {
  return Math.max(0, Math.round((b.getTime() - a.getTime()) / MIN));
}

/** { days, hours, minutes } for a duration in minutes, for labels such as "2일 4시간". */
export function splitDuration(totalMin) {
  const days = Math.floor(totalMin / (24 * 60));
  const hours = Math.floor((totalMin % (24 * 60)) / 60);
  return { days, hours, minutes: totalMin % 60 };
}

// ---------------------------------------------------------------- availability preview

/**
 * The first moment in [start, end) where `amounts` would not fit next to the reservations already booked.
 * Same rule as the DB (sum of overlapping reservations ≤ capacity), but only a preview: web_reserve decides.
 * `reservations` must be the machine's list from web_machines (UTC strings). Returns null when everything fits,
 * else { resource, at: Date, missing }.
 */
export function firstShortage(resources, reservations, amounts, start, end) {
  if (!(start < end)) return null;
  let first = null;
  for (const [name, want] of Object.entries(amounts)) {
    const res = resources.find((r) => r.name === name);
    if (!res || want <= 0) continue;
    const overlapping = reservations
      .map((r) => ({ s: new Date(r.starts_at), e: new Date(r.ends_at), n: Number(r.amounts?.[name] ?? 0) }))
      .filter((r) => r.n > 0 && r.s < end && r.e > start);
    // usage only rises at a start, so checking the window start and every start inside it is enough
    const points = [start, ...overlapping.map((r) => r.s).filter((s) => s > start)].sort((a, b) => a - b);
    for (const t of points) {
      const used = overlapping.filter((r) => r.s <= t && r.e > t).reduce((sum, r) => sum + r.n, 0);
      if (used + want > res.capacity) {
        // several at the same moment: the first by name, like the DB
        const isFirst = !first || t < first.at || (t.getTime() === first.at.getTime() && name < first.resource);
        if (isFirst) first = { resource: name, at: t, missing: used + want - res.capacity };
        break;
      }
    }
  }
  return first;
}

/**
 * Preview check for whether [start, end) overlaps one of the member's own live reservations on this machine.
 * Returns the earliest overlapping reservation or null; web_reserve / web_change_end remain authoritative.
 */
export function ownOverlap(reservations, start, end, skipId = null) {
  if (!(start < end)) return null;
  const mine = (reservations ?? [])
    .filter((r) => r.mine && r.id !== skipId)
    .map((r) => ({ r, s: new Date(r.starts_at), e: new Date(r.ends_at) }))
    .filter(({ s, e }) => s < end && e > start)
    .sort((a, b) => a.s - b.s);
  return mine[0]?.r ?? null;
}

/**
 * Bars for the schedule: for each resource row, the reservations that use it inside [from, to), placed in lanes so
 * overlapping bars (resources with several seats, or memory) never sit on top of each other.
 */
export function scheduleRows(resources, reservations, from, to) {
  const span = to.getTime() - from.getTime();
  return resources.map((res) => {
    const bars = reservations
      .filter((r) => Number(r.amounts?.[res.name] ?? 0) > 0)
      .map((r) => ({ r, s: new Date(r.starts_at), e: new Date(r.ends_at) }))
      .filter(({ s, e }) => s < to && e > from)
      .sort((a, b) => a.s - b.s);
    const laneEnds = [];
    const placed = bars.map(({ r, s, e }) => {
      let lane = laneEnds.findIndex((end) => end <= s);
      if (lane === -1) { lane = laneEnds.length; laneEnds.push(e); } else laneEnds[lane] = e;
      const left = Math.max(0, (s.getTime() - from.getTime()) / span);
      const right = Math.min(1, (e.getTime() - from.getTime()) / span);
      return { id: r.id, mine: Boolean(r.mine), name: r.name ?? null, amount: Number(r.amounts[res.name]),
               starts_at: r.starts_at, ends_at: r.ends_at, lane, left, width: Math.max(right - left, 0.004) };
    });
    return { resource: res.name, capacity: res.capacity, lanes: Math.max(1, laneEnds.length), bars: placed };
  });
}

/** True when the machine state is missing or older than five minutes (the screen then hides the numbers). */
export function isStale(state, now) {
  if (!state?.sampled_at) return true;
  return now.getTime() - new Date(state.sampled_at).getTime() > 5 * MIN;
}

/** "running" when now is inside the reservation, "waiting" before it, "done" after. */
export function phaseOf(reservation, now) {
  const s = new Date(reservation.starts_at);
  const e = new Date(reservation.ends_at);
  if (now < s) return "waiting";
  return now < e ? "running" : "done";
}

/** How many reservations have not started at `now`. The DB counts the same way, and a page that stays open goes on counting. */
export function waitingAt(reservations, now) {
  return reservations.filter((r) => phaseOf(r, now) === "waiting").length;
}

// ---------------------------------------------------------------- start-time picker (preview only)
// Built on firstShortage and ownOverlap, so the screen judges a start the same way as the preview above. The DB
// (web_reserve) still decides; these only decide which buttons may be pressed and what to suggest.

/**
 * @typedef {{ resources: any[], reservations: any[], amounts: Record<string, number>, now: Date,
 *             waiting: number, waitingMax: number, open: boolean }} FitContext
 */

/**
 * Whether a reservation of `durationMin` minutes from `start` would be taken now. `start === null` means "start
 * now" (the DB starts it at its own clock and does not count it against the waiting limit).
 * @param {FitContext} ctx
 * @returns {{ ok: true } | { ok: false, reason: "closed" | "past" | "limit" | "mine" | "taken", at?: Date, resource?: string, missing?: number }}
 */
export function startFit(ctx, start, durationMin) {
  const s = start ?? ctx.now;
  const e = new Date(s.getTime() + durationMin * MIN);
  if (!ctx.open) return { ok: false, reason: "closed" };
  if (durationMin <= 0) return { ok: false, reason: "past" };
  if (start && start < ctx.now) return { ok: false, reason: "past" };
  if (start && start > ctx.now && ctx.waiting >= ctx.waitingMax) return { ok: false, reason: "limit" };
  if (ownOverlap(ctx.reservations, s, e)) return { ok: false, reason: "mine" };
  const short = firstShortage(ctx.resources, ctx.reservations, ctx.amounts, s, e);
  if (short) return { ok: false, reason: "taken", ...short };
  return { ok: true };
}

/** The half-hour starts of one Korea-time day ("YYYY-MM-DD"), each with its fit. */
export function daySlots(ctx, day, durationMin) {
  return slotTimes().map((time) => {
    const at = /** @type {Date} */ (kstToDate(day, time));
    return { time, at, end: new Date(at.getTime() + durationMin * MIN), fit: startFit(ctx, at, durationMin) };
  });
}

/** "free" when every start still ahead fits, "some" when a few do, "full" when none do, "past" when none is ahead. */
export function dayStatus(ctx, day, durationMin) {
  const ahead = daySlots(ctx, day, durationMin).filter((s) => s.fit.ok || s.fit.reason !== "past");
  if (ahead.length === 0) return "past";
  const fits = ahead.filter((s) => s.fit.ok).length;
  return fits === 0 ? "full" : fits === ahead.length ? "free" : "some";
}

/** The first half-hour start at or after `from` that fits, looking `horizonDays` ahead; null when none does. */
export function nextFit(ctx, from, durationMin, horizonDays = 14) {
  const last = from.getTime() + horizonDays * DAY;
  for (let t = ceilSlot(from < ctx.now ? ctx.now : from).getTime(); t <= last; t += SLOT_MIN * MIN) {
    const at = new Date(t);
    if (startFit(ctx, at, durationMin).ok) return at;
  }
  return null;
}

/**
 * Up to `count` earliest starts that do not overlap one another: "now" first when it fits (as null), then half-hour
 * starts, each at or after the end of the one before.
 * @returns {Array<Date | null>}
 */
export function earliestStarts(ctx, durationMin, count = 3, horizonDays = 14) {
  /** @type {Array<Date | null>} */
  const out = [];
  let from = ctx.now;
  if (startFit(ctx, null, durationMin).ok) {
    out.push(null);
    from = new Date(ctx.now.getTime() + durationMin * MIN);
  }
  while (out.length < count) {
    const at = nextFit(ctx, from, durationMin, horizonDays);
    if (!at) break;
    out.push(at);
    from = new Date(at.getTime() + durationMin * MIN);
  }
  return out;
}

/**
 * Other members' reservations that hold, at `at`, a resource that `amounts` needs: the ones a takeover could free.
 * Those the DB lets the member take over (`can_take_over`) come first. The DB (web_take_over) still decides.
 */
export function holdersAt(reservations, amounts, at) {
  const need = Object.entries(amounts ?? {}).filter(([, v]) => Number(v) > 0).map(([k]) => k);
  return (reservations ?? [])
    .filter((r) => !r.mine && new Date(r.starts_at) <= at && new Date(r.ends_at) > at)
    .filter((r) => need.some((k) => Number(r.amounts?.[k] ?? 0) > 0))
    .sort((a, b) => Number(Boolean(b.can_take_over)) - Number(Boolean(a.can_take_over)));
}

/** Whose running reservation stands in the way of a start that `startFit` refused: the ones a takeover could free. */
export function runningBlockers(ctx, fit) {
  if (!fit || fit.ok || fit.reason !== "taken") return [];
  return holdersAt(ctx.reservations, { [fit.resource]: 1 }, fit.at).filter((r) => new Date(r.starts_at) <= ctx.now);
}

export { MIN, HOUR, DAY };
