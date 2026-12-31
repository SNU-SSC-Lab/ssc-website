"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { safeLocale } from "@/lib/auth/oidc.mjs";
import { readDay, readLockerInput } from "@/lib/equipment-model.mjs";
import { readRecordId } from "@/lib/records-model.mjs";
import { DbAuthError } from "@/lib/server/db";
import { equipmentWrite, type EquipmentResult } from "@/lib/server/equipment-db";
import { sessionHash } from "@/lib/server/session";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const CONDITIONS = ["available", "broken", "lost", "retired"];
const ENDINGS = ["cancel", "return", "lost"];

/** The DB function of a form and its arguments, or null when the input has no such shape. The DB decides everything else. */
function readForm(kind: string, values: Record<string, unknown>): [name: string, args: Record<string, unknown>] | null {
  const text = (name: string) => String(values?.[name] ?? "");
  const answer = (name: string) => (text(name) === "true" ? true : text(name) === "false" ? false : null);
  const p_id = UUID.test(text("id")) ? text("id") : null;
  const p_item = readRecordId(text("item"));
  const p_starts_on = readDay(text("starts_on")), p_ends_on = readDay(text("ends_on"));
  const p_has_cable = answer("has_cable");

  switch (kind) {
    case "reserve":
      return p_id && p_item && p_starts_on && p_ends_on ? ["web_equipment_reserve", { p_id, p_item, p_starts_on, p_ends_on }] : null;
    case "assign": {
      const p_member_id = readRecordId(text("member"));
      return p_id && p_item && p_starts_on && p_ends_on && p_member_id
        ? ["op_equipment_reserve", { p_id, p_member_id, p_item, p_starts_on, p_ends_on, p_reason: text("reason") }] : null;
    }
    case "pickup":
      return p_id ? ["web_equipment_pickup", { p_id }] : null;
    case "cancel":
      return p_id ? ["web_equipment_cancel", { p_id }] : null;
    case "extend":
      return p_id && p_ends_on ? ["web_equipment_extend", { p_id, p_ends_on }] : null;
    case "return": {
      const p_usable = answer("usable");
      return p_id && p_has_cable !== null && p_usable !== null
        ? ["web_equipment_return", { p_id, p_has_cable, p_usable, p_note: text("note") }] : null;
    }
    case "update":
      return p_item && p_has_cable !== null && CONDITIONS.includes(text("condition")) ? ["op_equipment_update_item", {
        p_item, p_condition: text("condition"), p_has_cable, p_note: text("note"), p_asset_code: text("asset_code"),
        p_updated_at: text("updated_at"),
      }] : null;
    case "resolve":
      return p_id && ENDINGS.includes(text("action"))
        ? ["op_equipment_resolve", { p_id, p_action: text("action"), p_has_cable, p_reason: text("reason") }] : null;
    case "locker": {
      const locker = readLockerInput(text("location"), text("passcode"));
      return locker && ["op_equipment_set_locker", { p_locker: "main", p_location: locker.location, p_passcode: locker.passcode }];
    }
    default:
      return null;
  }
}

export async function equipmentAction(rawLocale: string, kind: string, values: Record<string, unknown>): Promise<EquipmentResult> {
  const locale = safeLocale(rawLocale);
  const hash = await sessionHash();
  if (!hash) redirect(`/${locale}/server`);
  const request = readForm(kind, values);
  if (!request) return { result: "invalid" };
  let answer: EquipmentResult;
  try {
    answer = await equipmentWrite(hash, ...request);
  } catch (error) {
    if (error instanceof DbAuthError) redirect(`/${locale}/server`);
    console.error("equipment request failed");                             // never the error itself: it can hold what was typed for the locker
    // Without an answer the page stays as it is, with the request that may be sent again.
    return { result: (error as { code?: string | null }).code ? "db_error" : "unreachable" };
  }
  refresh();                                                               // after a refusal too: the page may be older than the DB
  return answer;
}
