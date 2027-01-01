import assert from "node:assert/strict";
import { test } from "node:test";
import { sendInParts } from "../lib/paper-upload.mjs";

/** A place for a file of `parts` parts. `trouble(part, time)` can answer in the place of the database. */
function place({ parts = 3, received = [], trouble = () => null, begin = () => null }) {
  const there = new Set(received), sent = [], shares = [], starts = [];
  let times = 0;
  return {
    sent, shares, starts,
    run: () => sendInParts({
      start: async () => { starts.push(1); return begin(starts.length) ?? { result: "ok", part_bytes: 2, parts, received: [...there] }; },
      sendPart: async (part) => {
        sent.push(part);
        const odd = trouble(part, ++times);
        if (odd) { if (odd === "wrong_content") there.clear(); return { result: odd }; }
        there.add(part);
        return { result: there.size === parts ? "saved" : "ok", received: [...there] };
      },
      onProgress: (share) => shares.push(share), wait: async () => {},
    }),
  };
}

test("every part goes once, and the share grows to one", async () => {
  const at = place({});
  assert.deepEqual(await at.run(), { result: "saved", received: [1, 2, 3] });
  assert.deepEqual(at.sent, [1, 2, 3]);
  assert.deepEqual(at.shares, [0, 1 / 3, 2 / 3, 1]);
});

test("a file that lies there already is not sent", async () => {
  const at = place({ begin: () => ({ result: "unchanged" }) });
  assert.deepEqual(await at.run(), { result: "saved" });
  assert.deepEqual(at.sent, []);
});

test("an upload goes on where it stopped", async () => {
  const at = place({ parts: 4, received: [1, 3] });
  assert.equal((await at.run()).result, "saved");
  assert.deepEqual(at.sent, [2, 4]);
  assert.equal(at.shares[0], 1 / 2);
});

test("a part without an answer is sent again, and after three times the member decides", async () => {
  const once = place({ trouble: (part, time) => (time === 2 ? "unreachable" : null) });
  assert.equal((await once.run()).result, "saved");
  assert.deepEqual(once.sent, [1, 2, 2, 3]);
  const dead = place({ trouble: () => "unreachable" });
  assert.equal((await dead.run()).result, "unreachable");
  assert.deepEqual(dead.sent, [1, 1, 1]);
});

test("a mixed-up file starts anew, but not for ever", async () => {
  const once = place({ parts: 2, trouble: (part, time) => (time === 2 ? "wrong_content" : null) });
  assert.equal((await once.run()).result, "saved");
  assert.deepEqual(once.sent, [1, 2, 1, 2]);
  const never = place({ parts: 1, trouble: () => "wrong_content" });
  assert.equal((await never.run()).result, "wrong_content");
  assert.equal(never.starts.length, 3);
});

test("a refusal is the answer", async () => {
  for (const result of ["too_large", "storage_full", "withdrawn", "signed_out"]) {
    const at = place({ begin: () => ({ result, limit: 5 }) });
    assert.deepEqual(await at.run(), { result, limit: 5 });
    assert.equal(at.starts.length, 1);
  }
  for (const result of ["wrong_type", "has_metadata", "not_found"]) {
    const at = place({ parts: 1, trouble: () => result });
    assert.equal((await at.run()).result, result);
    assert.equal(at.sent.length, 1);
  }
});
