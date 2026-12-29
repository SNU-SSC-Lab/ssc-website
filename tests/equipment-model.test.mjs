import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addDays,
  daysFrom,
  equipmentActions,
  publicEquipment,
  readLockerInput,
} from "../lib/equipment-model.mjs";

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

test("locker NUL bytes are rejected before any database request", () => {
  assert.equal(readLockerInput("x\u0000y", "safe"), null);
  assert.equal(readLockerInput("safe", "x\u0000y"), null);
  assert.deepEqual(readLockerInput(" invented location ", " invented code "), {
    location: " invented location ",
    passcode: " invented code ",
  });
});
