// Pure helpers of the board screen. Who may reserve, pick up and extend, and which days, is decided by ssc-db alone.
export { readDay } from "./records-model.mjs";

export function addDays(day, amount) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

export const daysFrom = (day, count) => Array.from({ length: count }, (_, n) => addDays(day, n));

/** Both ends count. */
export const dayCount = (from, to) => (Date.parse(to) - Date.parse(from)) / 864e5 + 1;

export function dayParts(day) {
  const date = new Date(`${day}T00:00:00Z`);
  return { m: date.getUTCMonth() + 1, d: date.getUTCDate(), weekday: date.getUTCDay() };
}

// ---------------------------------------------------------------- the table

/** @typedef {{ starts_on: string, ends_on: string, mine: boolean, name?: string | null }} Booking */
/** @typedef {{ id: number, refusal: string | null, reservations: Booking[] }} Board */

/**
 * The reservations of one cell. A board that did not come back comes with its old last day, and is taken until today.
 * @param {Board} board @param {string} day @param {string} today
 */
export const heldOn = (board, day, today) => board.reservations.filter((r) => r.starts_on <= day && (r.ends_on >= day || day === today));

/** @param {Board} board @param {string} day @param {string} today @returns {"free" | "other" | "mine" | "blocked"} */
export function dayState(board, day, today) {
  const held = heldOn(board, day, today);
  if (held.length > 0) return held.some((r) => r.mine) ? "mine" : "other";
  return board.refusal ? "blocked" : "free";
}

/** What differs from a board that is ready, as keys of the copy. */
export function boardNotes({ has_cable, condition, refusal }) {
  return [has_cable ? null : "no_cable", condition === "available" ? refusal : condition].filter(Boolean);
}

// ---------------------------------------------------------------- the period in the form

/** @typedef {{ item: number, starts_on: string, ends_on: string, choosingEnd: boolean }} Period */

/** Only a suggestion: the seventh day, or the day before the next reservation. @param {string} start @param {Booking[]} bookings */
export function defaultReturnDay(start, bookings) {
  return bookings.reduce((end, r) => (r.starts_on > start && r.starts_on <= end ? addDays(r.starts_on, -1) : end), addDays(start, 6));
}

/** @param {Board | undefined} board @param {string} day @returns {Period} */
export function startPeriod(board, day, choosingEnd = false) {
  return { item: board?.id ?? 0, starts_on: day, ends_on: defaultReturnDay(day, board?.reservations ?? []), choosingEnd };
}

/** @param {Board[]} items @param {string} today */
export function firstChoice(items, today) {
  const open = items.filter((board) => !board.refusal);
  return startPeriod(open.find((board) => dayState(board, today, today) === "free") ?? open[0], today);
}

/**
 * A press on a free cell. The first one is the pickup day. The next one in the same row is the return day, unless it is
 * earlier or somebody's reservation lies between: then it is a new pickup day.
 * @param {Period} period @param {Board} board @param {string} day
 */
export function choosePeriod(period, board, day) {
  const { item, starts_on, choosingEnd } = period;
  const isReturn = choosingEnd && item === board.id && day >= starts_on
    && !board.reservations.some((r) => r.starts_on > starts_on && r.starts_on <= day);
  return isReturn ? { ...period, ends_on: day, choosingEnd: false } : startPeriod(board, day, true);
}

// ---------------------------------------------------------------- my reservations, and the locker

/** Whether to show a reservation as overdue. What follows from it is in the refusals of ssc-db. */
export const isLate = ({ status, ends_on }, today) => status === "picked_up" && ends_on < today;

/** @param {{ status: string, pickup_refusal?: string | null }} reservation @param {string | null} refusal */
export function equipmentActions(reservation, refusal = null) {
  if (reservation.status === "reserved") return reservation.pickup_refusal === null ? ["pickup", "cancel"] : ["cancel"];
  if (reservation.status === "picked_up") return refusal === "has_overdue" ? ["return"] : ["extend", "return"];
  return [];
}

/** Never send a locker value in HTML, RSC data or an ordinary refresh. */
export function publicEquipment(answer) {
  return {
    ...answer,
    my_reservations: answer.my_reservations.map(({ locker, ...reservation }) => ({
      ...reservation, locker_available: locker !== null && locker !== undefined,
    })),
  };
}

/** The members an owner can assign to. The server account tells two of one name apart, and without it the email. */
export function memberOptions(members) {
  const active = members.filter((m) => m.active);
  const isShared = (name) => active.filter((m) => m.display_name === name).length > 1;
  return active.map((m) => ({
    id: m.member_id, name: [m.display_name, m.linux_account ?? (isShared(m.display_name) ? m.email : null)].filter(Boolean).join(" · "),
  }));
}

export function readLockerInput(location, passcode) {
  if (location.includes("\0") || passcode.includes("\0")) return null;
  return { location, passcode };                                           // the DB normalizes and validates the values
}
