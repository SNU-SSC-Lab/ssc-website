// node --test tests/control-map.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlCopy } from "../lib/control-copy.ts";
import { GROUPS, OUTSIDE, endsOf, findPart, happenings, placeOf, readLines, splitPrograms, trace, wayOf } from "../lib/control-map.mjs";

const program = (name, status = "ok", more = {}) => ({ name, label: `L ${name}`, kind: "service", status, ...more });
const machine = (id, programs, more = {}) => ({ id, name: id, seen_at: "2026-12-30T05:00:00Z", silent: false, silent_seconds: 1, programs, ...more });
const club = () => [
  machine("db", [program("postgresql"), program("ssc-postgrest"), program("nginx"), program("tailscaled"), program("ssc-db-backup")]),
  machine("pc", [program("libvirtd"), program("ssc-backup-pull"), program("disk")]),
  machine("laptop", [program("ssc-backup-pull"), program("tcad-license"), program("disk")]),
  machine("worker", [program("ax-server"), program("ax-a06"), program("ssc-worker-backup")]),
];
const ids = (lines) => lines.map(({ id }) => id).sort();
const stateOf = (machines, id) => readLines(machines).find((line) => line.id === id)?.state ?? null;
const withStatus = (machines, id, name, status) => machines.map((m) => (m.id !== id ? m : { ...m, programs: m.programs.map((p) => (p.name === name ? { ...p, status } : p)) }));
const withMachine = (machines, id, more) => machines.map((m) => (m.id === id ? { ...m, ...more } : m));

test("a line is drawn only between ends that a machine reports", () => {
  assert.equal(readLines(club()).length, 13);
  assert.deepEqual(readLines([]), []);
  const withoutLicense = withMachine(club(), "laptop", { programs: [program("ssc-backup-pull")] });
  assert.equal(stateOf(withoutLicense, "license"), null);
  const waiting = withMachine(club(), "worker", { seen_at: null });
  assert.deepEqual(ids(readLines(waiting)).filter((id) => ["talk", "projects", "news", "copy-worker", "report-worker"].includes(id)), []);
});

test("a stopped or failed end cuts a line, and an unknown one leaves it open", () => {
  for (const [status, state] of [["ok", "ok"], ["failed", "cut"], ["stopped", "cut"], ["unknown", "unknown"], ["paused", "unknown"]]) {
    const machines = withStatus(club(), "db", "ssc-postgrest", status);
    assert.deepEqual([stateOf(machines, "ask"), stateOf(machines, "query"), stateOf(machines, "visit")], [state, state, "ok"], status);
  }
});

test("a program that is off for a new version pauses its lines, and one that failed still cuts them", () => {
  const applying = (status, state = "taken", name = "ax-server") => withMachine(withStatus(club(), "worker", name, status), "worker", { apply: { id: 1, state, step: null } });
  assert.equal(stateOf(applying("stopped"), "talk"), "paused");
  assert.equal(stateOf(applying("failed"), "talk"), "cut");
  assert.equal(stateOf(applying("stopped", "pending"), "talk"), "cut");
  assert.equal(stateOf(applying("stopped", "unanswered"), "talk"), "cut");
  assert.equal(stateOf(applying("stopped", "taken", "ssc-worker-backup"), "copy-worker"), "cut");
  assert.equal(stateOf(withStatus(club(), "worker", "ax-server", "stopped"), "talk"), "cut");
});

test("over the line of a timer whose first run since the reboot is ahead nothing has gone yet", () => {
  const rebooted = (more) => club().map((m) => (m.id !== "db" ? m : { ...m, programs: m.programs.map((p) => (p.name === "ssc-db-backup" ? { ...p, status: "unknown", ...more } : p)) }));
  assert.equal(stateOf(rebooted({ reason: "completion-unconfirmed", next_at: "2026-12-30T18:00:00Z" }), "copy"), "idle");
  assert.equal(stateOf(rebooted({ reason: "completion-unconfirmed", next_at: null }), "copy"), "unknown");
  assert.equal(stateOf(rebooted({ reason: "systemctl-timeout", next_at: "2026-12-30T18:00:00Z" }), "copy"), "unknown");
});

test("a silent machine cuts its report. What its programs do is only unknown", () => {
  const machines = withStatus(withMachine(club(), "laptop", { silent: true, silent_seconds: 400 }), "laptop", "tcad-license", "failed");
  assert.equal(stateOf(machines, "report-laptop"), "cut");
  assert.equal(stateOf(machines, "license"), "unknown");
  assert.equal(stateOf(machines, "second"), "unknown");
  assert.equal(stateOf(machines, "report-pc"), "ok");
});

test("a report gets through when its machine is not silent, unless the database says that it is down", () => {
  for (const [status, state] of [["failed", "cut"], ["stopped", "cut"], ["unknown", "unknown"]]) {
    for (const from of ["pc", "laptop", "worker"]) assert.equal(stateOf(withStatus(club(), "db", "postgresql", status), `report-${from}`), state, status);
  }
  assert.equal(stateOf(withMachine(club(), "db", { silent: true, silent_seconds: 400 }), "report-pc"), "ok");
});

test("a trace follows the signal through every step, in its order and in its own group", () => {
  const lines = readLines(club());
  assert.deepEqual([...trace(lines, "@site")], [["visit", 0], ["ask", 1], ["query", 2], ["news", 3]]);
  assert.deepEqual(Object.fromEntries(trace(lines, "db/ssc-postgrest")), { visit: 0, ask: 1, query: 2, news: 3 });
  assert.deepEqual(Object.fromEntries(trace(lines, "db/ssc-db-backup")), { copy: 0, second: 1 });
  assert.deepEqual(Object.fromEntries(trace(lines, "worker/ssc-worker-backup")), { "copy-worker": 0, second: 1 });
  assert.equal(trace(lines, "pc/libvirtd").size, 0);
  assert.equal(trace(lines, "pc/disk").size, 0);
  const all = trace(lines, "db/postgresql");
  assert.deepEqual([...all.keys()].sort(), ["ask", "news", "query", "report-laptop", "report-pc", "report-worker", "visit"]);
  assert.ok(all.get("visit") < all.get("ask") && all.get("ask") < all.get("query"));
});

test("a machine has the signals of its programs, without those that stay inside it", () => {
  const { incoming, outgoing } = endsOf(readLines(club()), "db");
  assert.deepEqual(ids(incoming), ["report-laptop", "report-pc", "report-worker", "visit"]);
  assert.deepEqual(ids(outgoing), ["copy", "news"]);
});

test("a fault is shown where it is, also when its program has left the list", () => {
  const machines = club(), incident = (more) => ({ machine_id: "laptop", kind: "program", label: "L disk", ...more });
  assert.equal(placeOf(machines, incident()), "laptop/disk");
  assert.equal(placeOf(machines, incident({ label: "gone" })), "laptop");
  assert.equal(placeOf(machines, incident({ kind: "machine_silent", label: "laptop" })), "laptop");
  assert.equal(placeOf(machines, incident({ kind: "module_error", machine_id: null })), "worker/ax-server");
  assert.equal(placeOf([], incident({ kind: "module_error", machine_id: null })), null);
  assert.equal(placeOf(machines, incident({ machine_id: "gone" })), null);
  assert.equal(findPart(machines, "db/constructor"), null);
});

test("the log tells a fault that ended twice, and the newest comes first", () => {
  const fault = (id, opened_at, resolved_at = null) => ({ id, opened_at, resolved_at });
  const data = {
    machines: [machine("db", [], { apply: { id: 5, requested_at: "2026-12-30T04:00:00Z" } }), machine("pc", [])],
    open_incidents: [fault(1, "2026-12-30T01:00:00Z")], recent_resolved: [fault(2, "2026-12-29T23:00:00+00:00", "2026-12-30T12:00:00+09:00")],
    recent_requests: [{ id: 7, requested_at: "2026-12-30T02:00:00Z" }],
  };
  assert.deepEqual(happenings(data).map(({ id }) => id), ["apply-5", "ended-2", "request-7", "opened-1", "opened-2"]);
  assert.deepEqual(happenings({ machines: [], open_incidents: [], recent_resolved: [] }), []);
});

test("what every machine has goes to the small row, and an unknown program to the others", () => {
  const { own, upkeep } = splitPrograms([program("disk"), program("new-thing"), program("tailscaled")]);
  assert.deepEqual([own.map((p) => p.name), upkeep.map((p) => p.name)], [["new-thing"], ["disk", "tailscaled"]]);
});

/** The cells as they stand on a wide screen. @param {string[]} ofPc the programs of the PC, in the order in which it reports them */
const asDrawn = (ofPc = ["libvirtd", "ssc-backup-pull"]) => {
  const rects = new Map([
    ["@site", [298, 16, 106, 40]], ["@slack", [600, 16, 106, 40]], ["@github", [724, 16, 106, 40]],
    ["pc", [17, 100, 846, 462]], ["db", [34, 161, 386, 290]], ["worker", [460, 161, 386, 290]], ["laptop", [17, 606, 846, 106]],
    ["worker/ax-server", [475, 222, 230, 76]], ["worker/ax-a06", [724, 222, 106, 76]], ["worker/ssc-worker-backup", [475, 316, 106, 64]],
    ["laptop/ssc-backup-pull", [174, 621, 106, 76]], ["laptop/tcad-license", [298, 621, 106, 76]],
  ].map(([key, [x, y, w, h]]) => [key, { x, y, w, h }]));
  const row = (id, names, y) => names.forEach((name, i) => rects.set(`${id}/${name}`, { x: 49 + (i % 3) * 124.5, y: y + Math.floor(i / 3) * 82, w: 106, h: 64 }));
  row("db", ["postgresql", "ssc-postgrest", "nginx", "ssc-db-backup", "ssc-db-files", "ssc-db-certificate"], 222);
  row("pc", ofPc, 481);
  return rects;
};

test("every line, group and place has its words, and a way once its ends are measured", () => {
  const rects = asDrawn(), moved = (key, to) => new Map([...rects, [key, { ...rects.get(key), ...to }]]);
  for (const { id } of readLines(club())) {
    for (const copy of Object.values(controlCopy)) assert.ok(copy.plan.lines[id], id);
    assert.ok(wayOf(id, rects).points.length >= 2, id);
    assert.equal(wayOf(id, new Map()), null);
  }
  for (const copy of Object.values(controlCopy)) {
    for (const group of GROUPS) assert.ok(copy.plan.groups[group]);
    for (const place of OUTSIDE) assert.ok(copy.plan.outside[place]);
  }
  assert.equal(wayOf("no-such-line", rects), null);
  // cells in another order, or in another row: no line at all, because it would run through others
  assert.equal(wayOf("ask", moved("db/nginx", { x: 49, y: 304 })), null);
  assert.equal(wayOf("query", moved("db/postgresql", { x: 298 })), null);
  assert.equal(wayOf("copy-worker", moved("worker/ssc-worker-backup", { x: 599 })), null);
  assert.equal(wayOf("news", moved("worker/ax-server", { x: 599 })), null);
  assert.equal(wayOf("news", moved("db/postgresql", { y: 304 })), null);
});

/** The cells that a way goes through, other than the ones where it begins and ends. */
const crossed = (id, rects) => {
  const { points } = wayOf(id, rects), touches = ([x, y], r) => x >= r.x - 1 && x <= r.x + r.w + 1 && y >= r.y - 1 && y <= r.y + r.h + 1;
  return [...rects].filter(([key, r]) => key.includes("/") && !touches(points[0], r) && !touches(points.at(-1), r)
    && points.slice(1).some((to, i) => Math.max(points[i][0], to[0]) > r.x && Math.min(points[i][0], to[0]) < r.x + r.w && Math.max(points[i][1], to[1]) > r.y && Math.min(points[i][1], to[1]) < r.y + r.h)).map(([key]) => key);
};

test("no way goes through a cell, and the cross of a cut line is not under its name", () => {
  const rects = asDrawn();
  for (const { id } of readLines(club())) {
    assert.deepEqual(crossed(id, rects), [], id);
    const { points, label, anchor } = wayOf(id, rects);
    if (!label) continue;
    const length = (i) => Math.abs(points[i + 1][0] - points[i][0]) + Math.abs(points[i + 1][1] - points[i][1]);
    const at = points.slice(1).reduce((best, _, i) => (length(i) > length(best) ? i : best), 0);
    const cross = [0, 1].map((axis) => (points[at][axis] + points[at + 1][axis]) / 2);
    const left = anchor === "end" ? label[0] - 80 : anchor === "middle" ? label[0] - 40 : label[0];
    assert.ok(Math.abs(cross[1] - label[1]) > 6 || cross[0] + 5 < left || cross[0] - 5 > left + 80, `${id}: the cross at ${cross} is under the name at ${label}`);
  }
});

test("the second copy goes around the rows that stand under it", () => {
  const rects = asDrawn(["libvirtd", "ssc-backup-pull", "ssc-tcad-agent", "ssc-tcad-members", "ssc-search"]);
  for (const key of ["pc", "laptop", "laptop/ssc-backup-pull", "laptop/tcad-license"]) rects.set(key, { ...rects.get(key), ...(key === "pc" ? { h: 462 + 82 } : { y: rects.get(key).y + 82 }) });
  for (const id of ["second", "copy", "copy-worker", "license"]) assert.deepEqual(crossed(id, rects), [], id);
  assert.equal(wayOf("second", asDrawn()).points.length, 2, "with one row it is straight");
});

test("a way keeps clear of the head of an arrow that it passes", () => {
  const rects = asDrawn(), nginx = rects.get("db/nginx");
  assert.ok(wayOf("news", rects).points.every(([, y], i, all) => i === 0 || i === all.length - 1 || y <= nginx.y - 9 || y >= nginx.y));
});

test("the copies are not drawn when the backup of the PC stands in its second row", () => {
  const rects = asDrawn(["libvirtd", "ssc-tcad-agent", "ssc-tcad-members", "ssc-backup-pull"]);
  assert.equal(wayOf("copy", rects), null);
  assert.equal(wayOf("copy-worker", rects), null);
});
