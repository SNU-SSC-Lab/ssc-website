// Member tier rules mirrored from ssc-db SPEC-0001 (UX only; PostgreSQL ssc._change_members and ssc._require_owner
// enforce every rule on the server). Order is strictly ascending: member < owner < admin < superadmin.

/** @typedef {"member" | "owner" | "admin" | "superadmin"} Role */

/** @type {readonly Role[]} */
export const ROLES = Object.freeze(["member", "owner", "admin", "superadmin"]);

/** @param {unknown} value @returns {value is Role} */
export function isRole(value) {
  return typeof value === "string" && ROLES.includes(/** @type {Role} */ (value));
}

/** @param {string} role @returns {number} */
export function roleRank(role) {
  return ROLES.indexOf(/** @type {Role} */ (role));
}

/** Whether a role has organizer rights on the portal and reservation screen (owner and above). */
/** @param {string} role @returns {boolean} */
export function isOwnerOrAbove(role) {
  return roleRank(role) >= roleRank("owner");
}

/**
 * Whether an actor of `actorRole` may edit a member of `targetRole` (SPEC-0001):
 * superadmin may edit anyone; owner/admin may edit strictly lower tiers only.
 * @param {string} actorRole
 * @param {string} targetRole
 * @returns {boolean}
 */
export function canEditMember(actorRole, targetRole) {
  if (!isRole(actorRole) || !isRole(targetRole)) return false;
  if (actorRole === "superadmin") return true;
  const actor = roleRank(actorRole);
  return actor >= roleRank("owner") && roleRank(targetRole) < actor;
}

/**
 * Roles an actor of `actorRole` may assign when editing a member (SPEC-0001):
 * superadmin may assign all four; below superadmin, only tiers strictly lower than `actorRole`.
 * @param {string} actorRole
 * @returns {Role[]}
 */
export function assignableRoles(actorRole) {
  if (!isRole(actorRole)) return [];
  if (actorRole === "superadmin") return [...ROLES];
  const actor = roleRank(actorRole);
  return actor >= roleRank("owner") ? [...ROLES.slice(0, actor)] : [];
}
