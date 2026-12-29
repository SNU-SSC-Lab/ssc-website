import assert from "node:assert/strict";
import test from "node:test";
import {
  addDays,
  boardNotes,
  choosePeriod,
  dayCount,
  dayParts,
  daysFrom,
  dayState,
  defaultReturnDay,
  equipmentActions,
  firstChoice,
  memberOptions,
  publicEquipment,
  readLockerInput,
} from "../lib/equipment-model.mjs";

const booking = (starts_on, ends_on, mine = false) => ({ starts_on, ends_on, mine });
const board = (id, reservations = [], refusal = null) => ({ id, refusal, reservations });

test("the suggested return is the seventh day, or the day before the next reservation", () => {
  assert.equal(defaultReturnDay("2026-12-29", []), "2027-01-04");
  assert.equal(defaultReturnDay("2026-12-29", [booking("2027-01-01", "2027-01-02")]), "2026-12-31");
  assert.equal(defaultReturnDay("2026-12-29", [booking("2027-01-04", "2027-01-05"), booking("2026-12-31", "2026-12-31")]), "2026-12-30");
  assert.equal(defaultReturnDay("2026-12-29", [booking("2027-01-05", "2027-01-06"), booking("2026-12-20", "2026-12-28")]), "2027-01-04");
});

test("the first press sets the board and its pickup day, and a later cell of the row the return day", () => {
  const start = { item: 1, starts_on: "2026-12-29", ends_on: "2027-01-04", choosingEnd: false };
  const picked = choosePeriod(start, board(2), "2026-12-30");
  assert.deepEqual(picked, { item: 2, starts_on: "2026-12-30", ends_on: "2027-01-05", choosingEnd: true });
  const ended = choosePeriod(picked, board(2), "2027-01-02");
  assert.deepEqual(ended, { item: 2, starts_on: "2026-12-30", ends_on: "2027-01-02", choosingEnd: false });
  assert.equal(choosePeriod(picked, board(2), "2026-12-30").ends_on, "2026-12-30", "the same cell twice is one day");
  assert.equal(choosePeriod(ended, board(2), "2027-01-03").starts_on, "2027-01-03", "a third press starts again");
  assert.equal(choosePeriod(picked, board(2), "2026-12-29").starts_on, "2026-12-29", "so does an earlier cell");
  assert.equal(choosePeriod(picked, board(3), "2027-01-01").item, 3, "and another board");
});

test("a press beyond somebody's reservation starts again, and a long period is left to the database", () => {
  const taken = board(2, [booking("2027-01-02", "2027-01-03")]);
  const picked = choosePeriod({ item: 1 }, taken, "2026-12-30");
  assert.equal(picked.ends_on, "2027-01-01");
  assert.deepEqual(choosePeriod(picked, taken, "2027-01-06"), { item: 2, starts_on: "2027-01-06", ends_on: "2027-01-12", choosingEnd: true });
  assert.equal(choosePeriod(choosePeriod({ item: 1 }, board(2), "2026-12-30"), board(2), "2027-01-20").ends_on, "2027-01-20");
});

test("the form begins with a board that is free today, if there is one", () => {
  const today = "2026-12-29";
  const taken = board(1, [booking(today, "2026-12-30")]), broken = board(2, [], "unavailable");
  assert.deepEqual(firstChoice([taken, broken, board(3)], today), { item: 3, starts_on: today, ends_on: "2027-01-04", choosingEnd: false });
  assert.equal(firstChoice([broken, taken], today).item, 1);
  assert.equal(firstChoice([broken], today).item, 0, "no board stands for one that cannot be reserved");
});

test("a cell is free, somebody's, mine or blocked, and a board that did not come back is taken today", () => {
  const today = "2026-12-29";
  const one = board(1, [booking("2026-12-30", "2026-12-31"), booking("2027-01-01", "2027-01-01", true)]);
  assert.deepEqual(daysFrom(today, 5).map((day) => dayState(one, day, today)), ["free", "other", "other", "mine", "free"]);
  const late = board(2, [booking("2026-12-20", "2026-12-27"), booking("2026-12-30", "2026-12-30", true)], "item_overdue");
  assert.deepEqual(daysFrom(today, 3).map((day) => dayState(late, day, today)), ["other", "mine", "blocked"]);
  assert.equal(dayState(board(3, [booking("2026-12-20", "2026-12-27"), booking(today, today, true)], "item_overdue"), today, today), "mine");
});

test("a row of the table says only what differs from a board that is ready", () => {
  const ready = { has_cable: true, condition: "available", refusal: null };
  assert.deepEqual(boardNotes(ready), []);
  assert.deepEqual(boardNotes({ ...ready, has_cable: false }), ["no_cable"]);
  assert.deepEqual(boardNotes({ has_cable: false, condition: "broken", refusal: "unavailable" }), ["no_cable", "broken"]);
  assert.deepEqual(boardNotes({ ...ready, refusal: "item_overdue" }), ["item_overdue"]);
  assert.deepEqual(boardNotes({ ...ready, refusal: "unavailable" }), ["unavailable"], "its locker has no code yet");
});

test("days are counted with both ends, and named by month, day and weekday", () => {
  assert.equal(dayCount("2026-12-29", "2027-01-04"), 7);
  assert.equal(dayCount("2026-12-29", "2026-12-29"), 1);
  assert.deepEqual(dayParts("2027-01-03"), { m: 1, d: 3, weekday: 0 });
});

test("calendar days stay in Korea's calendar across months and leap days", () => {
  assert.equal(addDays("2028-02-28", 2), "2028-03-01");
  assert.deepEqual(daysFrom("2026-12-31", 2), ["2026-12-31", "2027-01-01"]);
  assert.equal(daysFrom("2026-12-29", 28).at(-1), "2027-01-25");
});

test("controls follow the reservation state and DB refusals, with no local extension rule", () => {
  assert.deepEqual(
    equipmentActions({ status: "reserved", pickup_refusal: null }),
    ["pickup", "cancel"],
  );
  assert.deepEqual(
    equipmentActions({
      status: "reserved",
      pickup_refusal: "previous_not_returned",
    }),
    ["cancel"],
  );
  assert.deepEqual(
    equipmentActions({ status: "reserved", pickup_refusal: "has_overdue" }),
    ["cancel"],
  );
  assert.deepEqual(equipmentActions({ status: "picked_up" }), [
    "extend",
    "return",
  ]);
  assert.deepEqual(equipmentActions({ status: "picked_up" }, "has_overdue"), [
    "return",
  ]);
  assert.deepEqual(equipmentActions({ status: "returned" }), []);
});

test("initial answers have only locker availability, including an eligible reservation before pickup", () => {
  const raw = {
    result: "ok",
    today: "2026-12-29",
    refusal: null,
    items: [],
    my_reservations: [
      {
        id: "a",
        status: "reserved",
        locker: { location: "MADE-UP-ROOM", passcode: "MADE-UP-CODE" },
      },
      { id: "b", status: "picked_up", locker: null },
    ],
  };
  const clean = publicEquipment(raw);
  assert.equal(clean.my_reservations[0].locker_available, true);
  assert.equal(clean.my_reservations[1].locker_available, false);
  assert.equal(JSON.stringify(clean).includes("MADE-UP"), false);
  assert.equal("locker" in clean.my_reservations[0], false);
  assert.equal(raw.my_reservations[0].locker.passcode, "MADE-UP-CODE");
});

test("an owner can tell two members of one name apart, and sees no email without need", () => {
  const member = (member_id, display_name, linux_account, active = true) => ({ member_id, display_name, linux_account, active, email: `${member_id}@example.invalid` });
  const names = (members) => memberOptions(members).map((m) => m.name);
  assert.deepEqual(names([member("1", "A", "ssc01"), member("2", "B", null), member("3", "C", null, false)]), ["A · ssc01", "B"]);
  assert.deepEqual(names([member("1", "A", "ssc01"), member("2", "A", null), member("3", "A", null)]), ["A · ssc01", "A · 2@example.invalid", "A · 3@example.invalid"]);
  assert.deepEqual(names([member("1", "A", null), member("2", "A", null, false)]), ["A"]);
});

test("locker NUL bytes are rejected before any database request", () => {
  assert.equal(readLockerInput("x\u0000y", "safe"), null);
  assert.equal(readLockerInput("safe", "x\u0000y"), null);
  assert.deepEqual(readLockerInput(" invented location ", " invented code "), {
    location: " invented location ",
    passcode: " invented code ",
  });
});
