// Pure helpers of the control screen. Who may look, and which machine is silent, is decided by ssc-db alone.
import { dateToKst } from "./reserve-model.mjs";

/** Portal visibility only. The database checks each visit. @param {string | null | undefined} role */
export const showControlLink = (role) => role === "superadmin";

/** The order in which states are listed and counted: what needs a person comes first. */
const STATES = /** @type {const} */ (["failed", "unknown", "stopped", "ok"]);

/** A state that this page does not know yet is as good as one that the machine could not read. @param {{ status: string }} program */
export const programState = ({ status }) => STATES.find((state) => state === status) ?? "unknown";

/** @param {{ seen_at: string | null, silent: boolean }} machine @returns {"waiting" | "silent" | "reporting"} */
export function machineState({ seen_at, silent }) {
  if (seen_at === null) return "waiting";
  return silent ? "silent" : "reporting";
}

/** How many programs are in each state, without the states that no program has. @param {{ status: string }[]} programs */
export function countStates(programs) {
  return STATES.map((state) => /** @type {const} */ ([state, programs.filter((p) => programState(p) === state).length])).filter(([, n]) => n > 0);
}

/** @template {{ status: string }} P @param {P[]} programs @returns {P[]} */
export function sortPrograms(programs) {
  const rank = (program) => STATES.indexOf(programState(program));
  return [...programs].sort((a, b) => rank(a) - rank(b));
}

/**
 * The word of a machine as the copy to look up and what fills its holes. Null: show the word as it came.
 * @param {string} reason @param {Record<string, string>} known
 * @returns {{ key: string, parts: Record<string, string> } | null}
 */
export function reasonOf(reason, known) {
  const [, disk, place, count] = /^disk-full:(\d+)%(?::([^()\s]+))?(?:\((\d+)\))?$/.exec(reason) ?? [];
  if (disk) return { key: count ? "disk-full-more" : place ? "disk-full-at" : "disk-full", parts: { n: disk, place: place ?? "", count: count ?? "" } };
  const [, word, n] = /^(exit-code|signal):(\d+)$/.exec(reason) ?? [];
  if (word) return { key: word, parts: { n } };
  return Object.hasOwn(known, reason) && !known[reason].includes("{") ? { key: reason, parts: {} } : null;
}

/** @param {number} ms @returns {{ n: number, unit: "seconds" | "minutes" | "hours" | "days" }} */
export function ageOf(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 60) return { n: seconds, unit: "seconds" };
  if (seconds < 3600) return { n: Math.floor(seconds / 60), unit: "minutes" };
  if (seconds < 86_400) return { n: Math.floor(seconds / 3600), unit: "hours" };
  return { n: Math.floor(seconds / 86_400), unit: "days" };
}

/**
 * A time as it is told on the screen, in Korea time.
 * @param {string} at @param {string} now
 * @returns {{ day: "today" | "yesterday" | "tomorrow" | "other", date: string, time: string }}
 */
export function dayOf(at, now) {
  const { day, time } = dateToKst(new Date(at));
  const today = dateToKst(new Date(now)).day;
  const [year, month, date] = day.split("-").map(Number);
  const away = (Date.parse(day) - Date.parse(today)) / 864e5;
  return {
    day: away === 0 ? "today" : away === -1 ? "yesterday" : away === 1 ? "tomorrow" : "other",
    date: `${today.startsWith(`${year}-`) ? "" : `${year}/`}${month}/${date}`,
    time,
  };
}
