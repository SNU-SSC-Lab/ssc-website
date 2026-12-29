// node --test tests/reserve-model.test.mjs
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  amountsFor, bundlesFor, ceilSlot, dateToKst, dayStatus, daySlots, earliestStarts, firstShortage, holdersAt, isStale, kstToDate,
  nextFit, ownOverlap, phaseOf, runningBlockers, scheduleBounds, scheduleRows, slotTimes, startFit, waitingAt,
} from "../lib/reserve-model.mjs";

const resources = [
  { name: "swb", capacity: 1, per_reservation: 1 },
  { name: "sdevice", capacity: 1, per_reservation: 1 },
  { name: "sprocess", capacity: 1, per_reservation: 1 },
  { name: "svisual", capacity: 1, per_reservation: 1 },
  { name: "sparallel", capacity: 1, per_reservation: 1 },
  { name: "sde", capacity: 3, per_reservation: 1 },
  { name: "ram_gib", capacity: 36, per_reservation: 36 },
];

const dbBundles = [
  { name: "all", amounts: { swb: 1, sdevice: 1, sprocess: 1, svisual: 1, sparallel: 1, sde: 1, ram_gib: 16 } },
  { name: "edit", amounts: { sde: 1, ram_gib: 8 } },
];

describe("Korea time", () => {
  test("KST wall time converts to the UTC instant and back", () => {
    const d = kstToDate("2026-12-29", "09:00");
    assert.equal(d.toISOString(), "2026-12-29T00:00:00.000Z");
    assert.deepEqual(dateToKst(d), { day: "2026-12-29", time: "09:00", weekday: 2 });
  });
  test("a KST time before 09:00 falls on the previous UTC day", () => {
    assert.equal(kstToDate("2027-01-01", "03:30").toISOString(), "2026-12-31T18:30:00.000Z");
  });
  test("malformed parts give null", () => {
    assert.equal(kstToDate("2026-12-29", "9:00"), null);
    assert.equal(kstToDate("", "09:00"), null);
  });
  test("slots are 48 half hours and ceilSlot rounds up", () => {
    assert.equal(slotTimes().length, 48);
    assert.equal(ceilSlot(new Date("2026-12-28T05:01:00Z")).toISOString(), "2026-12-28T05:30:00.000Z");
    assert.equal(ceilSlot(new Date("2026-12-28T05:30:00Z")).toISOString(), "2026-12-28T05:30:00.000Z");
  });
});

describe("the time that the page asks for", () => {
  test("starts at midnight of yesterday in Korea", () => {
    assert.equal(scheduleBounds(new Date("2026-12-28T16:00:00Z")).from.toISOString(), "2026-12-27T15:00:00.000Z");
  });
  test("has no end that a reservation could lie behind", () => {
    assert.ok(scheduleBounds(new Date("2026-12-28T16:00:00Z")).to >= new Date("9000-01-01T00:00:00Z"));
  });
});

describe("DB-driven bundles", () => {
  test("uses DB bundles directly, orders seats by resources, and clamps RAM to per_reservation", () => {
    const small = resources.map((r) => r.name === "ram_gib" ? { ...r, per_reservation: 10 } : r);
    const result = bundlesFor(dbBundles, small);
    assert.deepEqual(result.map((b) => [b.key, b.ram]), [["all", 10], ["edit", 8]]);
    assert.deepEqual(result[0].seats, ["swb", "sdevice", "sprocess", "svisual", "sparallel", "sde"]);
    assert.deepEqual(result[1].seats, ["sde"]);
  });
  test("a bundle whose seat is missing from resources is hidden", () => {
    assert.deepEqual(bundlesFor(dbBundles, resources.filter((r) => r.name !== "swb")).map((b) => b.key), ["edit"]);
  });
  test("amountsFor preserves exact DB bundle seats including sde in all", () => {
    const all = bundlesFor(dbBundles, resources)[0];
    assert.deepEqual(amountsFor(all, 20), { swb: 1, sdevice: 1, sprocess: 1, svisual: 1, sparallel: 1, sde: 1, ram_gib: 20 });
  });
});

describe("availability and own-overlap preview", () => {
  const booked = [
    { id: "a", starts_at: "2026-12-30T05:00:00Z", ends_at: "2026-12-30T09:00:00Z", amounts: { swb: 1, ram_gib: 16 }, mine: false },
    { id: "b", starts_at: "2026-12-30T07:00:00Z", ends_at: "2026-12-30T08:00:00Z", amounts: { sde: 1, ram_gib: 16 }, mine: true },
  ];
  const at = (s) => new Date(s);
  test("a free window fits", () => {
    assert.equal(firstShortage(resources, booked, { swb: 1 }, at("2026-12-30T09:00:00Z"), at("2026-12-30T10:00:00Z")), null);
  });
  test("a single seat is short from the moment the other reservation starts", () => {
    assert.deepEqual(firstShortage(resources, booked, { swb: 1 }, at("2026-12-30T03:00:00Z"), at("2026-12-30T06:00:00Z")),
      { resource: "swb", at: at("2026-12-30T05:00:00Z"), missing: 1 });
  });
  test("memory is short only where the overlapping sum passes capacity", () => {
    assert.deepEqual(firstShortage(resources, booked, { ram_gib: 8 }, at("2026-12-30T04:00:00Z"), at("2026-12-30T10:00:00Z")),
      { resource: "ram_gib", at: at("2026-12-30T07:00:00Z"), missing: 4 });
  });
  test("an empty or reversed window has nothing to check", () => {
    assert.equal(firstShortage(resources, booked, { swb: 1 }, at("2026-12-30T06:00:00Z"), at("2026-12-30T06:00:00Z")), null);
  });
  test("ownOverlap finds only the member's own overlapping reservations", () => {
    assert.equal(ownOverlap(booked, at("2026-12-30T05:30:00Z"), at("2026-12-30T06:30:00Z")), null);
    assert.equal(ownOverlap(booked, at("2026-12-30T07:30:00Z"), at("2026-12-30T09:30:00Z"))?.id, "b");
    assert.equal(ownOverlap(booked, at("2026-12-30T07:30:00Z"), at("2026-12-30T09:30:00Z"), "b"), null);
  });
});

describe("schedule rows", () => {
  test("overlapping reservations on a multi-seat resource get separate lanes", () => {
    const rows = scheduleRows(resources.filter((r) => r.name === "sde"), [
      { id: "x", starts_at: "2026-12-30T00:00:00Z", ends_at: "2026-12-30T12:00:00Z", amounts: { sde: 1 } },
      { id: "y", starts_at: "2026-12-30T06:00:00Z", ends_at: "2026-12-30T18:00:00Z", amounts: { sde: 1 }, mine: true },
      { id: "z", starts_at: "2026-12-30T12:00:00Z", ends_at: "2026-12-30T20:00:00Z", amounts: { sde: 1 } },
    ], new Date("2026-12-30T00:00:00Z"), new Date("2026-12-31T00:00:00Z"));
    assert.equal(rows[0].lanes, 2);
    assert.deepEqual(rows[0].bars.map((b) => [b.id, b.lane, b.mine]), [["x", 0, false], ["y", 1, true], ["z", 0, false]]);
    assert.equal(rows[0].bars[0].left, 0);
    assert.equal(rows[0].bars[0].width, 0.5);
  });
});

describe("state and phase", () => {
  const now = new Date("2026-12-28T05:20:00Z");
  test("missing or old samples are stale", () => {
    assert.equal(isStale(null, now), true);
    assert.equal(isStale({ sampled_at: "2026-12-28T05:19:41Z" }, now), false);
    assert.equal(isStale({ sampled_at: "2026-12-28T05:14:00Z" }, now), true);
  });
  test("phase follows the clock", () => {
    assert.equal(phaseOf({ starts_at: "2026-12-28T06:00:00Z", ends_at: "2026-12-28T07:00:00Z" }, now), "waiting");
    assert.equal(phaseOf({ starts_at: "2026-12-28T05:00:00Z", ends_at: "2026-12-28T07:00:00Z" }, now), "running");
  });
});

describe("start-time picker", () => {
  const all = { swb: 1, sdevice: 1, sprocess: 1, svisual: 1, sparallel: 1, sde: 1, ram_gib: 16 };
  const edit = { sde: 1, ram_gib: 8 };
  const now = kstToDate("2026-12-29", "13:12");
  // another member runs the whole set until 15:30 today
  const other = { id: "o1", mine: false, amounts: all,
                  starts_at: kstToDate("2026-12-29", "09:00").toISOString(), ends_at: kstToDate("2026-12-29", "15:30").toISOString() };
  const ctx = (extra = {}) => ({ resources, reservations: [other], amounts: all, now, waiting: 0, waitingMax: 2, open: true, ...extra });
  const H = 60;

  test("a start inside someone else's reservation is taken; the next fitting start is when it ends", () => {
    const fit = startFit(ctx(), kstToDate("2026-12-29", "14:00"), 4 * H);
    assert.equal(fit.ok, false);
    assert.equal(fit.reason, "taken");
    assert.equal(nextFit(ctx(), kstToDate("2026-12-29", "14:00"), 4 * H).toISOString(), kstToDate("2026-12-29", "15:30").toISOString());
  });
  test("a taken start says what is short, by how much and from when, and of several the first by name like the DB", () => {
    const fit = startFit(ctx(), kstToDate("2026-12-29", "14:00"), 4 * H);
    assert.deepEqual({ ...fit, at: fit.at.toISOString() }, { ok: false, reason: "taken", resource: "sdevice", missing: 1, at: kstToDate("2026-12-29", "14:00").toISOString() });
    const later = startFit(ctx({ now: kstToDate("2026-12-29", "08:00"), amounts: { sde: 1, ram_gib: 30 } }), kstToDate("2026-12-29", "08:30"), 4 * H);
    assert.deepEqual([later.resource, later.missing, dateToKst(later.at).time], ["ram_gib", 10, "09:00"]);
  });
  test("a reservation stops counting against the limit when it starts, also on a page that stays open", () => {
    const own = ["14:00", "18:00"].map((time) => ({ starts_at: kstToDate("2026-12-29", time).toISOString(), ends_at: kstToDate("2026-12-29", "20:00").toISOString() }));
    assert.equal(waitingAt(own, kstToDate("2026-12-29", "13:59")), 2);
    assert.equal(waitingAt(own, kstToDate("2026-12-29", "14:00")), 1);
    assert.equal(waitingAt(own, kstToDate("2026-12-29", "21:00")), 0);
  });
  test("structure editing fits next to the whole set, so it can start now", () => {
    assert.deepEqual(startFit(ctx({ amounts: edit }), null, 4 * H), { ok: true });
    assert.equal(earliestStarts(ctx({ amounts: edit }), 4 * H)[0], null);
  });
  test("earliest starts skip now when taken and do not overlap one another", () => {
    const starts = earliestStarts(ctx(), 4 * H).map((d) => dateToKst(d).time);
    assert.deepEqual(starts, ["15:30", "19:30", "23:30"]);
  });
  test("a start that crosses midnight and a reservation of several days both fit", () => {
    assert.ok(startFit(ctx(), kstToDate("2026-12-29", "22:00"), 4 * H).ok);
    assert.ok(startFit(ctx(), kstToDate("2026-12-29", "16:00"), 3 * 24 * H).ok);
  });
  test("past starts, the waiting limit, own overlaps and a closed machine are told apart", () => {
    assert.equal(startFit(ctx(), kstToDate("2026-12-29", "12:00"), H).reason, "past");
    assert.equal(startFit(ctx({ waiting: 2 }), kstToDate("2026-12-29", "16:00"), H).reason, "limit");
    assert.ok(startFit(ctx({ waiting: 2, amounts: edit }), null, H).ok, "starting now does not count against the limit");
    const mine = { id: "m1", mine: true, amounts: edit, starts_at: kstToDate("2026-12-29", "18:00").toISOString(),
                   ends_at: kstToDate("2026-12-29", "20:00").toISOString() };
    assert.equal(startFit(ctx({ reservations: [other, mine], amounts: edit }), kstToDate("2026-12-29", "17:00"), 2 * H).reason, "mine");
    assert.equal(startFit(ctx({ open: false }), kstToDate("2026-12-29", "16:00"), H).reason, "closed");
  });
  test("day status: some today, free tomorrow, past yesterday, full when the limit is reached", () => {
    assert.equal(dayStatus(ctx(), "2026-12-29", 4 * H), "some");
    assert.equal(dayStatus(ctx(), "2026-12-30", 4 * H), "free");
    assert.equal(dayStatus(ctx(), "2026-12-28", 4 * H), "past");
    assert.equal(dayStatus(ctx({ waiting: 2 }), "2026-12-30", 4 * H), "full");
    assert.equal(daySlots(ctx(), "2026-12-30", H).length, 48);
  });
});

describe("takeover hint", () => {
  const now = kstToDate("2026-12-29", "13:12");
  const run = (id, amounts, can, mine = false) => ({ id, mine, amounts, can_take_over: can,
    starts_at: kstToDate("2026-12-29", "09:00").toISOString(), ends_at: kstToDate("2026-12-29", "15:30").toISOString() });
  test("lists other members' running reservations that hold a needed seat, takeover-able first", () => {
    const list = [run("a", { sde: 1, ram_gib: 8 }, false), run("b", { swb: 1, sde: 1, ram_gib: 16 }, true), run("m", { swb: 1 }, true, true)];
    assert.deepEqual(holdersAt(list, { swb: 1, sde: 1, ram_gib: 16 }, now).map((r) => r.id), ["b", "a"]);
  });
  test("ignores reservations that need nothing in common or are not running", () => {
    const later = { ...run("c", { swb: 1 }, true), starts_at: kstToDate("2026-12-29", "16:00").toISOString() };
    assert.deepEqual(holdersAt([run("a", { sde: 1 }, true), later], { swb: 1 }, now), []);
  });

  const at = (list, amounts, start = null, over = {}) => {
    const ctx = { open: true, waiting: 0, waitingMax: 3, now, amounts, reservations: list,
      resources: [{ name: "swb", capacity: 1 }, { name: "sde", capacity: 1 }, { name: "ram_gib", capacity: 46 }], ...over };
    return runningBlockers(ctx, startFit(ctx, start, 60)).map((r) => r.id);
  };
  test("names the running reservation that holds the resource that is short, and no other", () => {
    const list = [run("sde", { sde: 1, ram_gib: 8 }, true), run("swb", { swb: 1, ram_gib: 8 }, false)];
    assert.deepEqual(at(list, { swb: 1, ram_gib: 8 }), ["swb"]);
  });
  test("names nobody when the time fits, when my own reservation is in the way, or when booking is closed", () => {
    const list = [run("swb", { swb: 1 }, true)];
    assert.deepEqual(at(list, { sde: 1 }), []);
    assert.deepEqual(at([...list, run("m", { sde: 1 }, false, true)], { swb: 1 }), []);
    assert.deepEqual(at(list, { swb: 1 }, null, { open: false }), []);
  });
  test("names nobody when a reservation that has not started yet is in the way", () => {
    const later = { ...run("c", { swb: 1 }, false), starts_at: kstToDate("2026-12-29", "13:30").toISOString() };
    assert.deepEqual(at([later], { swb: 1 }), []);
  });
});
