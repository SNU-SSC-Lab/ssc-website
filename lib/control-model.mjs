// Pure helpers of the control screen. Who may look or press, and which machine is silent, is decided by ssc-db alone.
import { dateToKst } from "./reserve-model.mjs";

/** Portal visibility only. The database checks each visit. @param {string | null | undefined} role */
export const showControlLink = (role) => role === "superadmin";

/** The order in which states are listed and counted: what needs a person comes first. */
const STATES = /** @type {const} */ (["failed", "unknown", "stopped", "ok", "idle"]);

/**
 * A state that this page does not know yet is as good as one that the machine could not read. After a reboot the machine cannot
 * tell how a timer ended last. If it has not seen it end since, and the next run is ahead, the timer only waits for its turn.
 * @param {{ status: string, reason?: string | null, next_at?: string | null, last_ok_at?: string | null }} program
 */
export const programState = ({ status, reason, next_at, last_ok_at }) =>
  status === "unknown" && reason === "completion-unconfirmed" && next_at && !last_ok_at ? "idle" : STATES.find((state) => state === status) ?? "unknown";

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

/** @typedef {import("./server/control-db").ControlRequest} ControlRequest */

/** @type {Record<string, string[]>} */
const FITTING = { failed: ["restart"], unknown: [], stopped: ["start"], ok: ["restart", "stop"], idle: [] };

/** What can be asked of a program now: what fits its state, out of what its machine allows. @template {string} A
 *  @param {{ kind: string, status: string, actions?: A[] }} program @returns {A[]} */
export function fittingActions(program) {
  const fitting = program.kind === "timer" ? ["run"] : FITTING[programState(program)];
  return (program.actions ?? []).filter((action) => fitting.includes(action));
}

/** @param {{ state: string } | null | undefined} request */
export const isOpenRequest = (request) => request?.state === "pending" || request?.state === "taken";

/** @param {{ state: string } | null | undefined} apply */
export const isOpenApply = (apply) => apply?.state === "pending" || apply?.state === "taken";

/**
 * Whether the last apply ended well after the machine looked at itself the last time. What it says of its versions until the
 * next look is older than the installation.
 * @param {{ config?: { looked_at: string | null } | null, apply?: { state: string, finished_at?: string | null } | null }} machine
 */
export const isNewerThanLook = ({ config, apply }) =>
  apply?.state === "done" && !!apply.finished_at && !!config?.looked_at && Date.parse(apply.finished_at) > Date.parse(config.looked_at);

/**
 * Whether a machine is about to tell something new: a request or an apply is open, or one that ended is newer than its last word.
 * @param {{ seen_at: string | null, silent: boolean, programs: { request?: ControlRequest | null }[], apply?: { state: string, finished_at?: string | null } | null, config?: { looked_at: string | null } | null }} machine
 */
export const isAwaited = ({ seen_at, silent, programs, apply, config }) => isOpenApply(apply) || (!silent && isNewerThanLook({ config, apply })) || programs.some(({ request }) => isOpenRequest(request)
  || (!silent && !!seen_at && !!request?.finished_at && Date.parse(request.finished_at) > Date.parse(seen_at)));

/** The last request of a program, while it is news. The list of requests keeps the older ones.
 *  @param {{ request?: ControlRequest | null }} program @param {string} now */
export const lastRequest = ({ request }, now) => (request && Date.parse(now) - Date.parse(request.requested_at) < 864e5 ? request : null);

/** The answer with a request that the database accepted after it. @template {{ machines: { id: string, programs: { name: string }[] }[] }} D
 *  @param {D} data @param {string} machineId @param {string} name @param {ControlRequest} request @returns {D} */
export const withRequest = (data, machineId, name, request) => ({
  ...data,
  machines: data.machines.map((machine) => (machine.id !== machineId ? machine : {
    ...machine, programs: machine.programs.map((program) => (program.name === name ? { ...program, request } : program)),
  })),
});

/** The answer with an apply that the database knows after it. @template {{ machines: { id: string }[] }} D
 *  @param {D} data @param {string} machineId @param {import("./server/control-db").Apply} apply @returns {D} */
export const withApply = (data, machineId, apply) => ({ ...data, machines: data.machines.map((machine) => (machine.id === machineId ? { ...machine, apply } : machine)) });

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

/** The waiting jobs of a program that tells them. @param {{ numbers?: Record<string, number> }} program
 *  @returns {{ waiting: number, oldestMs: number | null } | null} */
export function waitingJobs({ numbers = {} }) {
  const { waiting, oldest_wait_seconds: oldest } = numbers;
  return waiting === undefined ? null : { waiting, oldestMs: waiting > 0 && oldest !== undefined ? oldest * 1000 : null };
}

/** The value that a list has for a word of a machine. A word such as "constructor" is in every object, but in no list.
 *  @param {Record<string, string>} list @param {string} word @returns {string | null} */
export const listed = (list, word) => (Object.hasOwn(list, word) ? list[word] : null);

/** A machine reads the recorded commits every 3 minutes. After this long its last look proves nothing. */
const LOOK_MS = 15 * 60_000;
/** The clock of a machine may run ahead of the database by this much. */
const AHEAD_MS = 5 * 60_000;

/** The order on the screen. The database keeps none. A module that is not here comes last. */
const MODULES = ["list", "control", "tcad", "worker", "db"];

/** @typedef {import("./server/control-db").Change} Change */

/**
 * What a machine has against what is recorded for it. Null: the machine does not compare itself.
 * "unread": it could not read the recorded commits lately, so nobody may say that it is the same.
 * @param {{ commits?: Record<string, string>, config?: import("./server/control-db").Config | null }} machine @param {string} now
 * @returns {{ state: "same" | "differs" | "unread", modules: { module: string, from: string | null, to: string, change: Change | null }[] } | null}
 */
export function compareRecorded({ commits = {}, config }, now) {
  if (!config) return null;
  const { looked_at, recorded, changes } = config;
  const modules = Object.entries(recorded)
    .filter(([module, to]) => listed(commits, module) !== to)
    .sort(([a], [b]) => MODULES.indexOf(b) - MODULES.indexOf(a))
    .map(([module, to]) => ({ module, from: listed(commits, module), to, change: changes.find((c) => c.module === module) ?? null }));
  const age = looked_at === null ? NaN : Date.parse(now) - Date.parse(looked_at);
  const isRead = age < LOOK_MS && age > -AHEAD_MS && Object.keys(recorded).length > 0;
  return { state: !isRead ? "unread" : modules.length > 0 ? "differs" : "same", modules };
}

/** What ssc-apply does on a machine, in its order. "sent" is ours: the approval is on its way. The one for the database also makes a backup. */
/** @type {Record<string, string[]>} */
const APPLY_STEPS = { worker: ["sent", "check", "install"], db: ["sent", "check", "backup", "install"] };

/**
 * The steps of an apply that is running, each with where it stands. One that this page does not know, as the way back, comes last.
 * @param {string} machineId @param {{ state: string, step: string | null }} apply
 * @returns {{ step: string, is: "past" | "now" | "next" | "broken" }[]}
 */
export function applySteps(machineId, { state, step }) {
  const known = APPLY_STEPS[machineId] ?? ["sent"], now = state === "pending" ? "sent" : step ?? "check";
  const steps = known.includes(now) ? known : [...known, now], at = steps.indexOf(now);
  return steps.map((name, i) => ({ step: name, is: now === "back" && name === "install" ? "broken" : i < at ? "past" : i === at ? "now" : "next" }));
}

/** Whether the last apply was of the plan that the machine still shows. Nobody can approve that one again; the next look makes a new one.
 *  @param {{ id: string, config?: { plan?: string | null } | null, apply?: { plan_id?: string } | null }} machine */
export const isUsedPlan = ({ id, config, apply }) => Boolean(apply?.plan_id) && readPlan(config?.plan, id)?.id === apply?.plan_id;

/**
 * Where the version of a machine stands, so that the plan, the list and the details say the same thing. "settling": the apply
 * ended well, and the machine has not looked at itself since.
 * @param {Parameters<typeof compareRecorded>[0] & Parameters<typeof isUsedPlan>[0] & { seen_at: string | null, silent: boolean, apply?: { state: string, finished_at?: string | null } | null }} machine @param {string} now
 * @returns {"running" | "settling" | "due" | null}
 */
export function versionState(machine, now) {
  if (machineState(machine) !== "reporting") return null;
  if (isOpenApply(machine.apply)) return "running";
  if (compareRecorded(machine, now)?.state !== "differs") return null;
  return isNewerThanLook(machine) || (machine.apply?.state === "done" && isUsedPlan(machine)) ? "settling" : "due";
}

/** ssc-apply takes a plan for this long after it was made. */
const PLAN_MS = 30 * 60_000;

/**
 * Whether a plan was made just now, by the clock of this device, which no machine can set. One with a date ahead is as bad
 * as an old one: signed today, it would open the machine on that day.
 * @param {{ madeAt: number }} plan
 */
export const isPlanOfNow = ({ madeAt }, now = Date.now()) => now - madeAt > -AHEAD_MS && now - madeAt < PLAN_MS;

/**
 * What a plan would install, read from the very text that gets signed: the screen must not show one thing and sign another.
 * Null: not a plan that this page understands, and then it offers nothing to sign.
 * @param {string | null | undefined} plan @param {string} machineId
 * @returns {{ id: string, madeAt: number, modules: { module: string, from: string | null, to: string }[] } | null}
 */
export function readPlan(plan, machineId) {
  /** @type {unknown} */
  let read;
  try { read = JSON.parse(plan ?? ""); } catch { return null; }
  const { v, id, machine, made_at, from, to } = /** @type {Record<string, unknown>} */ (read ?? {});
  if (v !== 1 || typeof id !== "string" || machine !== machineId || !isRecord(from) || !isRecord(to)) return null;
  const modules = Object.entries(to).map(([module, commit]) => ({ module, from: listed(from, module), to: commit }));
  return modules.length > 0 ? { id, madeAt: Date.parse(String(made_at)), modules } : null;
}
/** @param {unknown} value @returns {value is Record<string, string>} */
const isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value) && Object.values(value).every((v) => typeof v === "string");

/** @param {ArrayBuffer} buffer */
export const base64url = (buffer) => toBase64(buffer).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
/** @param {ArrayBuffer} buffer */
const toBase64 = (buffer) => btoa(Array.from(new Uint8Array(buffer), (byte) => String.fromCharCode(byte)).join(""));
/** A public key as the file that root puts on a machine. @param {ArrayBuffer} key */
export const pem = (key) => `-----BEGIN PUBLIC KEY-----\n${toBase64(key).match(/.{1,64}/g)?.join("\n")}\n-----END PUBLIC KEY-----\n`;

const GITHUB = "https://github.com/SNU-SSC-Lab";
/** @type {Record<string, string>} */
const REPOSITORIES = { db: "ssc-db", worker: "ssc-worker", control: "ssc-control", tcad: "ssc-tcad" };

/** Where to read the change. Built here from known names and checked commits: a machine sends no address.
 *  @param {{ module: string, from: string | null, to: string }} item @returns {string | null} */
export function compareLink({ module, from, to }) {
  const isCommit = (/** @type {string | null} */ id) => /^[0-9a-f]{7,40}$/.test(id ?? "");
  if (!Object.hasOwn(REPOSITORIES, module) || !isCommit(to)) return null;
  return `${GITHUB}/${REPOSITORIES[module]}/${isCommit(from) ? `compare/${from}...${to}` : `commit/${to}`}`;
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
