import assert from "node:assert/strict";
import test from "node:test";
import { namedMembers } from "../lib/member-directory.mjs";

test("everybody with a name is in the directory, also with a name of two letters", () => {
  const entries = [["홍길동", "회장", "President"], ["김솔", "부원", "Member"], ["", "Member", "Member"], ["  "], ["Ari"], ["Li"]];
  assert.deepEqual(namedMembers(entries).map(([name]) => name), ["홍길동", "김솔", "Ari", "Li"]);
});
