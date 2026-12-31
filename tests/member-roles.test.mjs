import assert from "node:assert/strict";
import { test } from "node:test";
import { ROLES, assignableRoles, canEditMember, endsAtOnce, isOwnerOrAbove, isServerAccount } from "../lib/member-roles.mjs";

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

test("the accounts are those of the club PC", () => {
  for (const account of ["ssc01", "ssc09", "ssc10", "ssc29", "ssc30", "SSC07"]) assert.ok(isServerAccount(account), account);
  for (const account of ["ssc00", "ssc31", "ssc99", "ssc1", "ssc001", "ssc", "xssc01", "ssc01\n", ""]) assert.ok(!isServerAccount(account), account);
});

test("a change that takes the right to reserve or to sign in is told before it is saved", () => {
  const on = { active: true, account: "ssc07" };
  assert.deepEqual(endsAtOnce(on, on), []);
  assert.deepEqual(endsAtOnce(on, { active: true, account: "ssc08" }), []);
  assert.deepEqual(endsAtOnce(on, { active: true, account: "" }), ["reservations"]);
  assert.deepEqual(endsAtOnce(on, { active: false, account: "ssc07" }), ["reservations", "login"]);
  assert.deepEqual(endsAtOnce({ active: true, account: "" }, { active: false, account: "" }), ["login"]);
  // nothing is left to end
  assert.deepEqual(endsAtOnce({ active: false, account: "ssc07" }, { active: false, account: "" }), []);
  assert.deepEqual(endsAtOnce({ active: false, account: "" }, on), []);
});
