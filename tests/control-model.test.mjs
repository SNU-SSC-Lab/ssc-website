// node --test tests/control-model.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlCopy } from "../lib/control-copy.ts";
import { fill } from "../lib/reserve-copy.ts";
import {
  ageOf, countStates, dayOf, fittingActions, isAwaited, isOpenRequest, lastRequest, machineState, offersActions, programState,
  reasonOf, sortPrograms, showControlLink, withRequest,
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
  assert.equal(offersActions([old]), false);
  assert.equal(isAwaited(old), false);
  assert.equal(lastRequest(old.programs[0], "2026-12-29T07:40:00Z"), null);
  assert.equal(offersActions([old, machine({ programs: [{ name: "a", actions: [], request: null }] })]), false);
  assert.equal(offersActions([old, machine({ programs: [{ name: "a", actions: ["run"], request: null }] })]), true);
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
