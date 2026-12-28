import assert from "node:assert/strict";
import { test } from "node:test";
import { ROLES, assignableRoles, canEditMember, isOwnerOrAbove } from "../lib/member-roles.mjs";

test("member tier controls follow SPEC-0001 for every actor and target", () => {
  for (const [i, actor] of ROLES.entries()) {
    assert.equal(isOwnerOrAbove(actor), i >= 1);
    assert.deepEqual(assignableRoles(actor), i === 3 ? ROLES : i === 0 ? [] : ROLES.slice(0, i));
    for (const [j, target] of ROLES.entries()) {
      assert.equal(canEditMember(actor, target), i === 3 || (i >= 1 && j < i), `${actor} edits ${target}`);
    }
  }
  assert.equal(isOwnerOrAbove("operator"), false);
  assert.equal(canEditMember("superadmin", "unknown"), false);
  assert.deepEqual(assignableRoles("unknown"), []);
});
