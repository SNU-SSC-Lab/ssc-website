// The plan of the control screen: where a machine stands, what really runs between the programs, and which of it still
// gets through. Pure, so that the drawing never decides what is true. The programs themselves come from the machines;
// a line whose end no machine reports is not drawn.
import { machineState, programState } from "./control-model.mjs";

/** @typedef {import("./server/control-db").ControlMachine} ControlMachine */
/** @typedef {import("./server/control-db").ControlAnswer} ControlAnswer */
/** @typedef {import("./server/control-db").Incident} Incident */
/** @typedef {"service" | "backup" | "report"} Group */
/** @typedef {"site" | "slack" | "github"} Outside */
/** An end is "@site" (nobody measures it), "db" (a machine) or "db/nginx" (a program).
 *  @typedef {{ id: string, group: Group, from: string, to: string, isBoth?: boolean }} Line */
/** @typedef {Line & { state: "ok" | "cut" | "unknown" | "paused" | "idle" }} LiveLine */

export const GROUPS = /** @type {const} */ (["service", "backup", "report"]);
export const OUTSIDE = /** @type {const} */ (["site", "slack", "github"]);

/** The virtual machines run on this one. If it stops, they stop. */
export const HOST = "pc";
export const GUESTS = ["db", "worker"];

/** What every machine has. It gets a small cell of its own row. */
const UPKEEP = ["tailscaled", "disk", "reboot"];

/** What an apply takes down and up again on a machine. @type {Record<string, string>} */
const RESTARTED = { worker: "ax-server", db: "ssc-postgrest" };

/** @type {Line[]} */
const LINES = [
  { id: "visit", group: "service", from: "@site", to: "db/nginx" },
  { id: "ask", group: "service", from: "db/nginx", to: "db/ssc-postgrest" },
  { id: "query", group: "service", from: "db/ssc-postgrest", to: "db/postgresql" },
  { id: "talk", group: "service", from: "@slack", to: "worker/ax-server", isBoth: true },
  { id: "projects", group: "service", from: "@github", to: "worker/ax-a06" },
  { id: "news", group: "service", from: "db/postgresql", to: "worker/ax-server", isBoth: true },
  { id: "license", group: "service", from: "laptop/tcad-license", to: "pc" },
  { id: "copy", group: "backup", from: "db/ssc-db-backup", to: "pc/ssc-backup-pull" },
  { id: "copy-worker", group: "backup", from: "worker/ssc-worker-backup", to: "pc/ssc-backup-pull" },
  { id: "second", group: "backup", from: "pc/ssc-backup-pull", to: "laptop/ssc-backup-pull" },
  { id: "report-worker", group: "report", from: "worker", to: "db/postgresql" },
  { id: "report-pc", group: "report", from: "pc", to: "db/postgresql" },
  { id: "report-laptop", group: "report", from: "laptop", to: "db/postgresql" },
];

/** @template {{ name: string }} P @param {P[]} programs @returns {{ own: P[], upkeep: P[] }} */
export const splitPrograms = (programs) => ({
  own: programs.filter(({ name }) => !UPKEEP.includes(name)),
  upkeep: programs.filter(({ name }) => UPKEEP.includes(name)),
});

/** @param {string} key */
export function partsOf(key) {
  const [machine, program = null] = key.split("/");
  return { machine, program };
}

/** The machine and the program of a key, or null when no machine reports it any more. @param {ControlMachine[]} machines @param {string} key */
export function findPart(machines, key) {
  const { machine: id, program: name } = partsOf(key);
  const machine = machines.find((m) => m.id === id);
  const program = name === null ? null : machine?.programs.find((p) => p.name === name);
  return machine && program !== undefined ? { machine, program } : null;
}

/** The state of one end, or null when it is not there. @param {ControlMachine[]} machines @param {string} key */
function endState(machines, key) {
  if (key.startsWith("@")) return "ok";
  const part = findPart(machines, key);
  if (!part || machineState(part.machine) === "waiting") return null;
  if (machineState(part.machine) === "silent") return "silent";
  if (!part.program) return "ok";
  const state = programState(part.program);
  const { id, apply } = part.machine;
  return state === "stopped" && apply?.state === "taken" && RESTARTED[id] === part.program.name ? "paused" : state; // it is only down for the new version
}

/**
 * The lines that are there, and whether something gets through. A report is cut when the machine that sends it is silent:
 * that is what silent means. If it is not, its report has arrived, also when the machine of the database is silent about
 * itself. For the others a silent machine only means that nobody knows. A program that is off while a new version goes in
 * pauses its lines: that stop is meant, and no fault. Over the lines of a timer that waits for its first run nothing has gone yet.
 * @param {ControlMachine[]} machines @returns {LiveLine[]}
 */
export function readLines(machines) {
  return LINES.flatMap((line) => {
    const ends = [endState(machines, line.from), endState(machines, line.to)];
    if (ends.includes(null)) return [];
    const isReport = line.group === "report";
    const isCut = ends.includes("failed") || ends.includes("stopped") || (isReport && ends[0] === "silent");
    const isUnknown = ends.includes("unknown") || (!isReport && ends.includes("silent"));
    return [{ ...line, state: isCut ? "cut" : isUnknown ? "unknown" : ends.includes("paused") ? "paused" : ends.includes("idle") ? "idle" : "ok" }];
  });
}

/** Whether a line ends at a part. A machine has the ends of its programs too. @param {string} end @param {string} key */
const isAt = (end, key) => end === key || end.startsWith(`${key}/`);

/** What comes in and what goes out of a part, without what stays inside it. @param {LiveLine[]} lines @param {string} key */
export const endsOf = (lines, key) => ({
  incoming: lines.filter(({ from, to }) => isAt(to, key) && !isAt(from, key)),
  outgoing: lines.filter(({ from, to }) => isAt(from, key) && !isAt(to, key)),
});

/**
 * The way of a signal through a part: the lines before it and after it, each with its turn, starting at 0.
 * It stays in its group, because a report does not travel on as an answer.
 * @param {LiveLine[]} lines @param {string} key @returns {Map<string, number>}
 */
export function trace(lines, key) {
  /** @type {Map<string, number>} */
  const turns = new Map();
  /** @param {LiveLine} line @param {number} turn @param {1 | -1} way */
  const follow = (line, turn, way) => {
    if (turns.has(line.id)) return;
    turns.set(line.id, turn);
    for (const next of lines) {
      if (next.group === line.group && (way > 0 ? next.from === line.to : next.to === line.from)) follow(next, turn + way, way);
    }
  };
  const { incoming, outgoing } = endsOf(lines, key);
  for (const line of outgoing) follow(line, 0, 1);
  for (const line of incoming) follow(line, -1, -1);
  const first = Math.min(0, ...turns.values());
  return new Map([...turns].map(([id, turn]) => [id, turn - first]));
}

/** Where the plan shows a fault. The bot tells of its own modules, and it runs in one program. @param {ControlMachine[]} machines @param {Incident} incident */
export function placeOf(machines, { machine_id, kind, label }) {
  if (machine_id === null) return findPart(machines, "worker/ax-server") ? "worker/ax-server" : null;
  const machine = machines.find((m) => m.id === machine_id);
  if (!machine) return null;
  const program = kind === "program" && machine.programs.find((p) => p.label === label);
  return program ? `${machine_id}/${program.name}` : machine_id;
}

/**
 * @typedef {{ at: string, id: string } & (
 *   | { kind: "opened" | "ended", incident: Incident }
 *   | { kind: "request", request: import("./server/control-db").RecentRequest }
 *   | { kind: "apply", machine: ControlMachine, apply: import("./server/control-db").Apply })} Happening
 */

/** Everything that happened, the newest first. @param {ControlAnswer} data @returns {Happening[]} */
export function happenings({ machines, open_incidents, recent_resolved, recent_requests = [] }) {
  /** @type {Happening[]} */
  const all = [
    ...[...open_incidents, ...recent_resolved].map((incident) => /** @type {const} */ ({ at: incident.opened_at, id: `opened-${incident.id}`, kind: "opened", incident })),
    ...recent_resolved.flatMap((incident) => (incident.resolved_at ? [/** @type {const} */ ({ at: incident.resolved_at, id: `ended-${incident.id}`, kind: "ended", incident })] : [])),
    ...recent_requests.map((request) => /** @type {const} */ ({ at: request.requested_at, id: `request-${request.id}`, kind: "request", request })),
    ...machines.flatMap((machine) => (machine.apply ? [/** @type {const} */ ({ at: machine.apply.requested_at, id: `apply-${machine.apply.id}`, kind: "apply", machine, apply: machine.apply })] : [])),
  ];
  return all.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

// ---------------------------------------------------------------- the way of a line on the plan

/** @typedef {{ x: number, y: number, w: number, h: number }} Rect */
/** @typedef {[number, number]} Point */
/** What is drawn of a line: its corners, the pads where it goes through the edge of a machine, and where its name stands.
 *  @typedef {{ points: Point[], pads: Point[], label: Point | null, anchor?: "middle" | "end" }} Way */

const midX = (/** @type {Rect} */ r) => r.x + r.w / 2, midY = (/** @type {Rect} */ r) => r.y + r.h / 2;
const right = (/** @type {Rect} */ r) => r.x + r.w, bottom = (/** @type {Rect} */ r) => r.y + r.h;
/** How far a line keeps away from the cells: half of the gap between two of them. */
export const CLEAR = 9;
/** How far beside a line its name stands. */
const BESIDE = 8;
/** Where the two reports run between the edge of the host and its first guest. */
const ASIDE = 6;
/** How far a line keeps away from a row that arrows come down to: their heads stay free. */
const ABOVE = 11;

/** A way is null when the cells do not stand as this plan expects them: no line is better than one through other cells.
 *  @type {Record<string, (at: (key: string) => Rect) => Way | null>} */
const WAYS = {
  visit: (at) => down(at("@site"), at("db/nginx"), [at("pc"), at("db")]),
  talk: (at) => down(at("@slack"), at("worker/ax-server"), [at("pc"), at("worker")]),
  projects: (at) => down(at("@github"), at("worker/ax-a06"), [at("pc"), at("worker")]),
  news: (at) => {
    // between the title of the database's machine and its first row, and into the side of the bot
    const from = at("db/postgresql"), to = at("worker/ax-server"), db = at("db"), worker = at("worker"), y = from.y - ABOVE;
    const x = (right(db) + worker.x) / 2, into = midY(to);
    if (to.x - worker.x > 4 * CLEAR || into < y) return null;
    return { points: [[midX(from), from.y], [midX(from), y], [x, y], [x, into], [to.x, into]], pads: [[right(db), y], [worker.x, into]], label: [x, y - BESIDE], anchor: "middle" };
  },
  ask: (at) => toLeft(at("db/nginx"), at("db/ssc-postgrest")),
  query: (at) => toLeft(at("db/ssc-postgrest"), at("db/postgresql")),
  license: (at) => {
    const from = at("laptop/tcad-license"), pc = at("pc"), x = midX(from);
    return { points: [[x, from.y], [x, bottom(pc)]], pads: [[x, at("laptop").y], [x, bottom(pc)]], label: [x + BESIDE, (at("laptop").y + bottom(pc)) / 2] };
  },
  copy: (at) => {
    const from = at("db/ssc-db-backup"), to = at("pc/ssc-backup-pull"), db = at("db");
    const under = bottom(from) + CLEAR, beside = right(from) + CLEAR, above = (bottom(db) + to.y) / 2;
    if (to.y - bottom(db) > 4 * CLEAR) return null;
    return {
      points: [[midX(from), bottom(from)], [midX(from), under], [beside, under], [beside, above], [midX(to), above], [midX(to), to.y]],
      pads: [[beside, bottom(db)]], label: [beside - BESIDE, above], anchor: "end",
    };
  },
  "copy-worker": (at) => {
    // out of the cell on the edge of its machine, down between the two guests, and to the same place from the other side
    const from = at("worker/ssc-worker-backup"), to = at("pc/ssc-backup-pull"), db = at("db"), worker = at("worker");
    const x = (right(db) + worker.x) / 2, above = (bottom(db) + to.y) / 2, y = midY(from);
    if (from.x - worker.x > 4 * CLEAR || to.y - bottom(db) > 4 * CLEAR) return null;
    return { points: [[from.x, y], [x, y], [x, above], [midX(to), above], [midX(to), to.y]], pads: [[worker.x, y]], label: [x - BESIDE, above], anchor: "end" };
  },
  second: (at) => {
    const from = at("pc/ssc-backup-pull"), to = at("laptop/ssc-backup-pull"), pc = at("pc"), laptop = at("laptop");
    const straight = down(from, to, [], [pc, laptop]);
    if (bottom(pc) - bottom(from) < 4 * CLEAR) return straight;
    // more rows of the PC stand under it: down between two columns, and back over the edge of the laptop
    const under = bottom(from) + CLEAR, beside = right(from) + CLEAR, over = (bottom(pc) + laptop.y) / 2;
    return {
      points: [[midX(from), bottom(from)], [midX(from), under], [beside, under], [beside, over], [midX(to), over], [midX(to), to.y]],
      pads: [[beside, bottom(pc)], [midX(to), laptop.y]], label: [midX(to) - BESIDE, over], anchor: "end",
    };
  },
  "report-worker": (at) => {
    const from = at("worker"), to = at("db/postgresql"), db = at("db"), y = bottom(to) + CLEAR;
    if (y > bottom(from)) return null;
    return { points: [[from.x, y], [midX(to), y], [midX(to), bottom(to)]], pads: [[from.x, y], [right(db), y]], label: [(from.x + right(db)) / 2, y - BESIDE], anchor: "middle" };
  },
  "report-pc": (at) => {
    // two reports go up beside each other, and the inner one turns first
    const to = at("db/postgresql"), db = at("db"), x = db.x - ASIDE, y = midY(to) + ASIDE;
    return { points: [[x, bottom(db) + CLEAR * 2], [x, y], [to.x, y]], pads: [[x, bottom(db) + CLEAR * 2], [db.x, y]], label: null };
  },
  "report-laptop": (at) => {
    const from = at("laptop"), to = at("db/postgresql"), pc = at("pc"), db = at("db"), x = pc.x + ASIDE, y = midY(to) - ASIDE;
    return { points: [[x, from.y], [x, y], [to.x, y]], pads: [[x, from.y], [x, bottom(pc)], [db.x, y]], label: [x + BESIDE, (from.y + bottom(pc)) / 2] };
  },
};

/** @param {Rect} from @param {Rect} to @param {Rect[]} into @param {[Rect, Rect] | []} between @returns {Way} */
function down(from, to, into, between = []) {
  const x = midX(from), [upper, lower] = between;
  const gap = upper && lower ? [bottom(upper), lower.y] : [bottom(from), into[0].y];
  /** @type {Point[]} */
  const turn = x > to.x && x < right(to) ? [[x, to.y]] : [[x, to.y - CLEAR], [midX(to), to.y - CLEAR], [midX(to), to.y]];
  return { points: [[x, bottom(from)], ...turn], pads: [...into.map((r) => /** @type {Point} */ ([x, r.y])), ...(upper && lower ? /** @type {Point[]} */ ([[x, gap[0]], [x, gap[1]]]) : [])], label: [x + BESIDE, (gap[0] + gap[1]) / 2] };
}

/** To the next cell on the left. @param {Rect} from @param {Rect} to @returns {Way | null} */
function toLeft(from, to) {
  const isNext = Math.abs(midY(from) - midY(to)) < 1 && from.x > right(to) && from.x - right(to) < 3 * CLEAR;
  return isNext ? { points: [[from.x, midY(from)], [right(to), midY(from)]], pads: [], label: null } : null;
}

/** The way of a line between the measured parts, or null while one of them is not on the screen. @param {string} id @param {Map<string, Rect>} rects @returns {Way | null} */
export function wayOf(id, rects) {
  let isMissing = false;
  const way = WAYS[id]?.((key) => {
    const rect = rects.get(key);
    if (!rect) isMissing = true;
    return rect ?? { x: 0, y: 0, w: 0, h: 0 };
  });
  return way && !isMissing ? way : null;
}
