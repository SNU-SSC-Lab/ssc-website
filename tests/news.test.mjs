import assert from "node:assert/strict";
import test from "node:test";
import { landing } from "../lib/landing-data.ts";
import { byMonth } from "../lib/news.mjs";
import { toDay } from "../lib/schedule.mjs";

test("news of January stands above the news of the year before, under its own year", () => {
  const months = byMonth(["2026-09-26", "2027-01-02", "2026-11-28", "2026-01-15", "2026-11-06", "2027-01-20"].map((date) => ({ date })));
  assert.deepEqual(months.map(({ year, mm, name }) => `${year} ${mm} ${name}`),
    ["2027 01 JANUARY", "2026 11 NOVEMBER", "2026 09 SEPTEMBER", "2026 01 JANUARY"]);
  assert.deepEqual(months.flatMap(({ items }) => items.map(({ date }) => date)),
    ["2027-01-20", "2027-01-02", "2026-11-28", "2026-11-06", "2026-09-26", "2026-01-15"]);
  assert.deepEqual(byMonth([]), []);
});

test("every notice of the site has a real day, the same one in both languages", () => {
  const days = Object.values(landing).map(({ notices }) => notices.map(({ date }) => { toDay(date); return date; }));
  assert.ok(days[0].length > 0);
  assert.deepEqual(days[0], days[1]);
});
