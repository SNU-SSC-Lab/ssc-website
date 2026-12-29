// node --test tests/reserve-copy.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { reserveCopy } from "../lib/reserve-copy.ts";

/** Every text of one language with its path, such as ["plan.why.mine", "..."]. */
function texts(value, path = "") {
  if (typeof value === "string") return [[path, value]];
  return Object.entries(value).flatMap(([key, v]) => texts(v, path ? `${path}.${key}` : key));
}

test("the Korean texts are in noun form", () => {
  // a sentence that ends as one talks (…요, …니다, 네), but 필요 is a noun
  const talks = /(?:(?<!필)요|니다|네)(?=[.?!\s]*$|[.?!]\s)/;
  assert.deepEqual(texts(reserveCopy.ko).filter(([, text]) => talks.test(text)), []);
});

test("both languages have the same texts with the same holes", () => {
  const holes = (copy) => texts(copy).map(([path, text]) => `${path} ${(text.match(/\{\w+\}/g) ?? []).sort().join("")}`);
  assert.deepEqual(holes(reserveCopy.ko), holes(reserveCopy.en));
});
