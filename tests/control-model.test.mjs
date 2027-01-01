// node --test tests/control-model.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlCopy } from "../lib/control-copy.ts";
import { fill } from "../lib/reserve-copy.ts";
import {
  ageOf, applySteps, base64url, compareLink, compareRecorded, countStates, dayOf, fittingActions, isAwaited, isOpenApply, isOpenRequest, isPlanOfNow, isUsedPlan, lastRequest, listed,
  machineState, pem, programState, readPlan, reasonOf, sortPrograms, showControlLink, versionState, waitingJobs, withApply, withRequest,
} from "../lib/control-model.mjs";

test("only superadmins see a link to the control module", () => {
  for (const role of [null, undefined, "member", "admin", "owner", "operator", "superadmin-old"]) {
    assert.equal(showControlLink(role), false);
  }
  assert.equal(showControlLink("superadmin"), true);
  assert.equal(controlCopy.ko.title, "컨트롤 모듈");
});

const machine = (more = {}) => ({ seen_at: "2026-12-29T07:39:50Z", silent: false, silent_seconds: 10, programs: [], ...more });
const program = (name, status) => ({ name, status });

test("a machine that never reported is waiting, and a silent one is silent whatever its programs last said", () => {
  assert.equal(machineState(machine({ seen_at: null, silent: false, silent_seconds: null })), "waiting");
  assert.equal(machineState(machine({ silent: true, silent_seconds: 181, programs: [program("a", "ok")] })), "silent");
  assert.equal(machineState(machine({ silent_seconds: 180, programs: [program("a", "failed")] })), "reporting");
});

test("only states that a program has are counted, faults first", () => {
  const programs = [program("a", "ok"), program("b", "failed"), program("c", "ok")];
  assert.deepEqual(countStates(programs), [["failed", 1], ["ok", 2]]);
  assert.deepEqual(countStates([...programs, program("d", "stopped")]), [["failed", 1], ["stopped", 1], ["ok", 2]]);
  assert.deepEqual(countStates([]), []);
});

test("a state that the page does not know is unknown, and never counted as normal", () => {
  assert.equal(programState(program("a", "ok")), "ok");
  assert.equal(programState(program("a", "unknown")), "unknown");
  assert.equal(programState(program("a", "paused")), "unknown");
  assert.deepEqual(countStates([program("a", "ok"), program("b", "unknown"), program("c", "paused")]), [["unknown", 2], ["ok", 1]]);
});

test("faults come first, then what could not be read, then stopped programs, and the machine's own order stays inside each", () => {
  const programs = [program("a", "ok"), program("b", "stopped"), program("c", "failed"), program("d", "ok"), program("e", "failed"), program("f", "paused"), program("g", "unknown")];
  assert.deepEqual(sortPrograms(programs).map((p) => p.name), ["c", "e", "f", "g", "b", "a", "d"]);
  assert.deepEqual(programs.map((p) => p.name), ["a", "b", "c", "d", "e", "f", "g"], "the answer itself is not changed");
});

test("a program that tells its waiting jobs shows them, and the longest wait only while one waits", () => {
  assert.equal(waitingJobs({}), null);
  assert.equal(waitingJobs({ numbers: { other: 3 } }), null, "a number that the page does not know is not shown");
  assert.deepEqual(waitingJobs({ numbers: { waiting: 0, oldest_wait_seconds: 0 } }), { waiting: 0, oldestMs: null });
  assert.deepEqual(waitingJobs({ numbers: { waiting: 3, oldest_wait_seconds: 72 } }), { waiting: 3, oldestMs: 72_000 });
  assert.deepEqual(waitingJobs({ numbers: { waiting: 3 } }), { waiting: 3, oldestMs: null });
});

test("a machine is the same as recorded only when it looked lately and every commit is equal", () => {
  const now = "2026-12-30T03:10:00Z", A = "a".repeat(40), B = "b".repeat(40);
  const config = (more = {}) => ({ looked_at: "2026-12-30T03:08:00Z", recorded: { worker: A, control: B }, changes: [], ...more });
  const change = { module: "worker", count: 1, subjects: ["x"], notes: [] };
  assert.equal(compareRecorded({ commits: {} }, now), null, "a database or an agent that does not tell it");
  assert.equal(compareRecorded({ commits: {}, config: null }, now), null);
  assert.deepEqual(compareRecorded({ commits: { worker: A, control: B }, config: config() }, now), { state: "same", modules: [] });
  const recorded = { list: A, later: B, control: B, worker: A };
  assert.deepEqual(compareRecorded({ commits: { worker: B, list: B }, config: config({ recorded, changes: [change] }) }, now), { state: "differs", modules: [
    { module: "worker", from: B, to: A, change }, { module: "control", from: null, to: B, change: null },
    { module: "list", from: B, to: A, change: null }, { module: "later", from: null, to: B, change: null },
  ] }, "in the order of the screen, and what the page does not know comes last");
  for (const more of [{ looked_at: "2026-12-30T02:55:00Z" }, { looked_at: "2099-01-01T00:00:00Z" }, { looked_at: null }, { recorded: {} }]) {
    assert.equal(compareRecorded({ commits: { worker: A, control: B }, config: config(more) }, now)?.state, "unread");
  }
  assert.equal(compareRecorded({ commits: { worker: A, control: B }, config: config({ looked_at: "2026-12-30T03:12:00Z" }) }, now)?.state, "same", "a clock that runs a little ahead");
  assert.deepEqual(compareRecorded({ commits: {}, config: config({ recorded: { constructor: A } }) }, now)?.modules, [{ module: "constructor", from: null, to: A, change: null }]);
  assert.equal(listed({}, "constructor"), null);
});

test("the link to GitHub is made of known names and commits only", () => {
  const A = "a".repeat(40), B = "b".repeat(40);
  assert.equal(compareLink({ module: "worker", from: A, to: B }), `https://github.com/SNU-SSC-Lab/ssc-worker/compare/${A}...${B}`);
  assert.equal(compareLink({ module: "db", from: null, to: B }), `https://github.com/SNU-SSC-Lab/ssc-db/commit/${B}`);
  for (const item of [{ module: "list", from: A, to: B }, { module: "constructor", from: A, to: B }, { module: "worker", from: A, to: "main/../.." }]) {
    assert.equal(compareLink(item), null);
  }
});

test("a plan is read from the text that gets signed, and anything else offers nothing to sign", () => {
  const A = "a".repeat(40), B = "b".repeat(40);
  const plan = { v: 1, id: "0".repeat(32), machine: "worker", made_at: "2026-12-30T03:03:00Z", infra: A, db: A, from: { worker: A }, to: { worker: B } };
  const read = (more) => readPlan(JSON.stringify({ ...plan, ...more }), "worker");
  assert.deepEqual(read(), { id: plan.id, madeAt: Date.parse(plan.made_at), modules: [{ module: "worker", from: A, to: B }] });
  assert.deepEqual(read({ from: {} })?.modules, [{ module: "worker", from: null, to: B }]);
  for (const more of [{ v: 2 }, { machine: "db" }, { to: {} }, { to: [B] }, { to: { worker: 3 } }, { from: null }, { id: 7 }]) assert.equal(read(more), null, JSON.stringify(more));
  for (const text of [undefined, null, "", "x", "null", "[]", "3"]) assert.equal(readPlan(text, "worker"), null);
});

test("only a plan of now may be signed: an old one is refused, and one with a date ahead would open the machine later", () => {
  const now = Date.parse("2026-12-30T03:03:00Z"), isOfNow = (minutes) => isPlanOfNow({ madeAt: now + minutes * 60_000 }, now);
  assert.deepEqual([-7 * 1440, -31, -29, 0, 4, 6, 7 * 1440, NaN].map(isOfNow), [false, false, true, true, true, false, false, false]);
});

test("a timer that waits for its first run since the reboot is no riddle, and any other unknown state is one", () => {
  const timer = { name: "backup", kind: "timer", status: "unknown", reason: "completion-unconfirmed", next_at: "2026-12-30T18:00:00Z" };
  assert.equal(programState(timer), "idle");
  assert.equal(programState({ ...timer, next_at: null }), "unknown");
  assert.equal(programState({ ...timer, reason: "systemctl-timeout" }), "unknown");
  assert.equal(programState({ ...timer, status: "failed" }), "failed");
  assert.equal(programState({ ...timer, last_ok_at: "2026-12-29T18:00:00Z" }), "unknown", "it runs now, or its last run has no end");
  assert.deepEqual(fittingActions({ ...timer, kind: "service", actions: ["restart", "stop"] }), []);
  assert.deepEqual(countStates([timer, program("a", "ok")]), [["ok", 1], ["idle", 1]]);
});

test("the steps of an apply stand in the order in which the machine does them", () => {
  const is = (id, state, step) => applySteps(id, { state, step }).map((s) => `${s.step} ${s.is}`);
  assert.deepEqual(is("worker", "pending", null), ["sent now", "check next", "install next"]);
  assert.deepEqual(is("worker", "taken", null), ["sent past", "check now", "install next"]);
  assert.deepEqual(is("worker", "taken", "install"), ["sent past", "check past", "install now"]);
  assert.deepEqual(is("worker", "taken", "back"), ["sent past", "check past", "install broken", "back now"]);
  assert.deepEqual(is("db", "taken", "backup"), ["sent past", "check past", "backup now", "install next"]);
  assert.deepEqual(is("later", "taken", "melt"), ["sent past", "melt now"]);
  for (const id of ["worker", "db"]) for (const { step } of applySteps(id, { state: "taken", step: "back" })) for (const copy of Object.values(controlCopy)) assert.ok(copy.apply.steps[step], step);
});

test("a version waits only on a machine that reports, and an apply that is open goes first", () => {
  const A = "a".repeat(40), B = "b".repeat(40), now = "2026-12-30T03:10:00Z";
  const due = machine({ commits: { worker: A }, config: { looked_at: "2026-12-30T03:08:00Z", recorded: { worker: B }, changes: [] }, apply: null });
  assert.equal(versionState(due, now), "due");
  assert.equal(versionState({ ...due, apply: { state: "taken" } }, now), "running");
  assert.equal(versionState({ ...due, apply: { state: "failed" } }, now), "due");
  assert.equal(versionState({ ...due, commits: { worker: B } }, now), null);
  const plan = JSON.stringify({ v: 1, id: "f".repeat(32), machine: "worker", made_at: "2026-12-30T03:07:00Z", from: { worker: A }, to: { worker: B } });
  const after = (state, plan_id = "f".repeat(32)) => ({ ...due, id: "worker", config: { ...due.config, plan }, apply: { state, plan_id } });
  assert.equal(versionState(after("done"), now), "settling", "the machine has not looked at itself since");
  assert.equal(versionState(after("done", "0".repeat(32)), now), "due", "another plan is a new version");
  // while the apply ran the machine had made another plan for the same version
  const ended = (finished_at) => ({ ...after("done", "0".repeat(32)), apply: { state: "done", plan_id: "0".repeat(32), finished_at } });
  assert.equal(versionState(ended("2026-12-30T03:09:00Z"), now), "settling", "installed after the last look");
  assert.equal(isAwaited(ended("2026-12-30T03:09:00Z")), true, "so the page asks often until it knows");
  assert.equal(versionState(ended("2026-12-30T03:07:00Z"), now), "due", "the look after it still sees a difference");
  assert.equal(isAwaited(ended("2026-12-30T03:07:00Z")), false);
  assert.equal(versionState(after("failed"), now), "due");
  assert.equal(isUsedPlan(after("failed")), true);
  assert.equal(isUsedPlan({ ...after("failed"), apply: null }), false);
  assert.equal(isUsedPlan({ ...after("failed"), config: { ...due.config, plan: null } }), false);
  assert.equal(versionState({ ...due, silent: true }, now), null);
  assert.equal(versionState({ ...due, config: null }, now), null);
});

test("an open apply makes the page ask often", () => {
  const idle = { seen_at: "2026-12-30T03:00:00Z", silent: false, programs: [] };
  assert.equal(isAwaited(idle), false);
  for (const state of ["pending", "taken"]) assert.equal(isAwaited({ ...idle, apply: { state } }), true);
  for (const state of ["done", "failed", "refused", "expired", "unanswered"]) assert.equal(isOpenApply({ state }), false);
});

test("what a passkey gives is written as the machine reads it", () => {
  assert.equal(base64url(new Uint8Array([251, 255, 0, 62]).buffer), "-_8APg");
  const key = new Uint8Array(91).fill(7).buffer;
  const text = pem(key);
  assert.match(text, /^-----BEGIN PUBLIC KEY-----\n([A-Za-z0-9+/=]{1,64}\n)+-----END PUBLIC KEY-----\n$/);
  assert.deepEqual(Buffer.from(text.split("\n").slice(1, -2).join(""), "base64"), Buffer.from(key));
});

test("an age is the largest whole unit that is over", () => {
  const SEC = 1000, MIN = 60 * SEC, HOUR = 60 * MIN, DAY = 24 * HOUR;
  assert.deepEqual(ageOf(0), { n: 0, unit: "seconds" });
  assert.deepEqual(ageOf(59_999), { n: 59, unit: "seconds" });
  assert.deepEqual(ageOf(MIN), { n: 1, unit: "minutes" });
  assert.deepEqual(ageOf(12 * MIN + 59 * SEC), { n: 12, unit: "minutes" });
  assert.deepEqual(ageOf(HOUR), { n: 1, unit: "hours" });
  assert.deepEqual(ageOf(DAY - 1), { n: 23, unit: "hours" });
  assert.deepEqual(ageOf(3 * DAY + HOUR), { n: 3, unit: "days" });
  assert.deepEqual(ageOf(-5 * MIN), { n: 0, unit: "seconds" }, "the clock of a machine may run ahead of the database");
});

test("a time is told by the day in Korea, and with its year when that is another one", () => {
  const now = "2026-12-31T15:10:20Z"; // 00:10 on January 1 in Korea
  assert.deepEqual(dayOf("2026-12-31T15:00:00Z", now), { day: "today", date: "1/1", time: "00:00" });
  assert.deepEqual(dayOf("2026-12-31T14:59:00Z", now), { day: "yesterday", date: "2026/12/31", time: "23:59" });
  assert.deepEqual(dayOf("2027-01-01T18:00:00Z", now), { day: "tomorrow", date: "1/2", time: "03:00" });
  assert.deepEqual(dayOf("2026-12-30T14:59:00Z", now), { day: "other", date: "2026/12/30", time: "23:59" });
  assert.deepEqual(dayOf("2027-01-04T00:00:00Z", now), { day: "other", date: "1/4", time: "09:00" });
});

const EVERY = ["restart", "start", "stop", "run"];
const request = (state, more = {}) => ({ id: 1, action: "restart", state, requested_at: "2026-12-29T07:39:00Z", finished_at: null, ...more });

test("a program offers what fits its state, and only what its machine allows", () => {
  const offered = (kind, status, actions = EVERY) => fittingActions({ kind, status, actions });
  assert.deepEqual(offered("service", "ok"), ["restart", "stop"]);
  assert.deepEqual(offered("service", "stopped"), ["start"]);
  assert.deepEqual(offered("service", "failed"), ["restart"]);
  assert.deepEqual(offered("service", "unknown"), []);
  assert.deepEqual(offered("service", "paused"), [], "a state that this page does not know");
  for (const status of ["ok", "stopped", "failed", "unknown"]) assert.deepEqual(offered("timer", status), ["run"]);
  assert.deepEqual(offered("service", "ok", ["restart"]), ["restart"]);
  assert.deepEqual(offered("service", "stopped", ["restart", "stop"]), []);
  assert.deepEqual(offered("service", "ok", []), []);
});

test("an older database names no actions and no requests, and then nothing can be pressed or waited for", () => {
  const old = machine({ programs: [{ name: "bot", kind: "service", status: "ok" }] });
  assert.deepEqual(fittingActions(old.programs[0]), []);
  assert.equal(isAwaited(old), false);
  assert.equal(lastRequest(old.programs[0], "2026-12-29T07:40:00Z"), null);
});

test("a request is open until the machine ended it or nobody waits for it any more", () => {
  assert.deepEqual(["pending", "taken", "done", "failed", "expired", "unanswered"].filter((state) => isOpenRequest(request(state))), ["pending", "taken"]);
  assert.equal(isOpenRequest(null), false);
});

test("a machine is awaited while a request is open, and after its end until the machine tells the new state", () => {
  const awaited = (last, more) => isAwaited(machine({ programs: [{ request: null }, { request: last }], ...more }));
  assert.equal(awaited(null), false);
  assert.equal(awaited(request("pending")), true);
  assert.equal(awaited(request("taken")), true);
  const done = request("done", { finished_at: "2026-12-29T07:39:50.250Z" });
  assert.equal(awaited(done, { seen_at: "2026-12-29T07:39:50Z" }), true);
  assert.equal(awaited(done, { seen_at: "2026-12-29T07:39:51Z" }), false);
  assert.equal(awaited(done, { seen_at: "2026-12-29T07:39:50Z", silent: true }), false, "a silent machine tells nothing");
  assert.equal(awaited(request("pending"), { silent: true }), true, "a request to a silent machine still ends by itself");
  assert.equal(awaited(request("expired")), false);
});

test("a row tells its last request for a day", () => {
  const program = { request: request("done", { finished_at: "2026-12-29T07:39:10Z" }) };
  assert.equal(lastRequest(program, "2026-12-29T07:40:00Z"), program.request);
  assert.equal(lastRequest(program, "2026-12-30T07:38:59Z"), program.request);
  assert.equal(lastRequest(program, "2026-12-30T07:39:01Z"), null);
  assert.equal(lastRequest({ request: null }, "2026-12-29T07:40:00Z"), null);
});

test("an accepted press shows in its own row only", () => {
  const programs = [{ name: "bot", request: null }, { name: "backup", request: null }];
  const data = { now: "2026-12-29T07:40:00Z", machines: [machine({ id: "pc", programs }), machine({ id: "db", programs })] };
  const accepted = request("pending");
  const next = withRequest(data, "pc", "bot", accepted);
  assert.deepEqual(next.machines.map((m) => m.programs.map((p) => p.request)), [[accepted, null], [null, null]]);
  assert.equal(next.now, data.now);
  assert.equal(data.machines[0].programs[0].request, null, "the answer itself is not changed");
});

test("an accepted apply stands on its own machine at once, so the button does not come back before the next refresh", () => {
  const data = { now: "2026-12-30T05:00:00Z", machines: [machine({ id: "db", apply: null }), machine({ id: "worker", apply: { id: 1, state: "done" } })] };
  const next = withApply(data, "worker", { id: 2, state: "pending" });
  assert.deepEqual(next.machines.map(({ apply }) => apply?.state ?? null), [null, "pending"]);
  assert.equal(isOpenApply(next.machines[1].apply), true);
  assert.equal(data.machines[1].apply.state, "done");
});

/** Every text of one language with its path. */
const texts = (value, path = "") => (typeof value === "string" ? [[path, value]]
  : Object.entries(value).flatMap(([key, v]) => texts(v, `${path}.${key}`)));

test("both languages have the same texts with the same holes, and the Korean ones are noun phrases", () => {
  const holes = (copy) => texts(copy).map(([path, text]) => `${path} ${(text.match(/\{\w+\}/g) ?? []).sort().join("")}`);
  assert.deepEqual(holes(controlCopy.ko), holes(controlCopy.en));
  assert.deepEqual(texts(controlCopy.ko).filter(([, text]) => /(?:(?<!필)요|다|네)(?=[.?!\s]*$|[.?!]\s)/.test(text)), []);
});

test("the words of the machines are told plainly, and an unknown one is left as it is", () => {
  const say = (locale, reason) => {
    const known = controlCopy[locale].reasons, found = reasonOf(reason, known);
    return found && fill(known[found.key], found.parts);
  };
  assert.equal(say("ko", "disk-full:82%:/boot"), "디스크 82% 사용 (/boot)");
  assert.equal(say("ko", "disk-full:91%(2)"), "디스크 91% 사용 등 2곳");
  assert.equal(say("ko", "disk-full:91%:/(3)"), "디스크 91% 사용 등 3곳");
  assert.equal(say("ko", "disk-full:91%"), "디스크 91% 사용");
  assert.equal(say("en", "exit-code:1"), "Ended with an error (code 1)");
  assert.equal(say("ko", "reboot-required"), "업데이트 뒤 재부팅 필요");
  for (const word of ["exit-code", "disk-full", "constructor", "something-new", "exit-code:x"]) assert.equal(say("ko", word), null, word);
  assert.deepEqual(Object.keys(controlCopy.ko.reasons), Object.keys(controlCopy.en.reasons));
});
