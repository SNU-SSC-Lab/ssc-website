"use server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { safeLocale } from "@/lib/auth/oidc.mjs";
import { readDay, readLockerInput } from "@/lib/equipment-model.mjs";
import { DbAuthError } from "@/lib/server/db";
import {
  equipmentWrite,
  type EquipmentResult,
} from "@/lib/server/equipment-db";
import { sessionHash } from "@/lib/server/session";

export type ActionState = { answer: EquipmentResult; at: number } | null;
const field = (data: FormData, name: string) => String(data.get(name) ?? "");
const bool = (data: FormData, name: string) =>
  data.get(name) === "true" ? true : data.get(name) === "false" ? false : null;
const id = (value: string) =>
  /^[1-9]\d{0,14}$/.test(value) ? Number(value) : null;
const uuid = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

/** Input shape only; all eligibility, periods and role checks are performed by the RPC. */
export async function equipmentAction(
  _prev: ActionState,
  data: FormData,
): Promise<ActionState> {
  const locale = safeLocale(field(data, "locale"));
  const hash = await sessionHash();
  if (!hash) redirect(`/${locale}/server`);
  const kind = field(data, "kind"),
    reservation = field(data, "id"),
    item = id(field(data, "item"));
  let name = "",
    args: Record<string, unknown> | null = null;
  if (
    ["reserve", "assign"].includes(kind) &&
    uuid(reservation) &&
    item &&
    readDay(field(data, "starts_on")) &&
    readDay(field(data, "ends_on"))
  ) {
    name = kind === "assign" ? "op_equipment_reserve" : "web_equipment_reserve";
    args = {
      p_id: reservation,
      p_item: item,
      p_starts_on: field(data, "starts_on"),
      p_ends_on: field(data, "ends_on"),
    };
    if (kind === "assign")
      args = {
        ...args,
        p_member_id: id(field(data, "member")),
        p_reason: field(data, "reason"),
      };
  } else if (
    ["pickup", "cancel", "extend", "return"].includes(kind) &&
    uuid(reservation)
  ) {
    name = `web_equipment_${kind}`;
    args = { p_id: reservation };
    if (kind === "extend")
      args = readDay(field(data, "ends_on"))
        ? { ...args, p_ends_on: field(data, "ends_on") }
        : null;
    if (kind === "return")
      args =
        bool(data, "has_cable") !== null && bool(data, "usable") !== null
          ? {
              ...args,
              p_has_cable: bool(data, "has_cable"),
              p_usable: bool(data, "usable"),
              p_note: field(data, "note"),
            }
          : null;
  } else if (
    kind === "update" &&
    item &&
    ["available", "broken", "lost", "retired"].includes(
      field(data, "condition"),
    ) &&
    bool(data, "has_cable") !== null
  ) {
    name = "op_equipment_update_item";
    args = {
      p_item: item,
      p_condition: field(data, "condition"),
      p_has_cable: bool(data, "has_cable"),
      p_note: field(data, "note"),
      p_asset_code: field(data, "asset_code"),
      p_updated_at: field(data, "updated_at"),
    };
  } else if (
    kind === "resolve" &&
    uuid(reservation) &&
    ["cancel", "return", "lost"].includes(field(data, "action"))
  ) {
    name = "op_equipment_resolve";
    args = {
      p_id: reservation,
      p_action: field(data, "action"),
      p_has_cable: bool(data, "has_cable"),
      p_reason: field(data, "reason"),
    };
  } else if (kind === "locker") {
    const input = readLockerInput(
      field(data, "location"),
      field(data, "passcode"),
    );
    if (input) {
      name = "op_equipment_set_locker";
      args = {
        p_locker: "main",
        p_location: input.location,
        p_passcode: input.passcode,
      };
    }
  }
  let answer: EquipmentResult = { result: "invalid" };
  if (args) {
    try {
      answer = await equipmentWrite(hash, name, args);
    } catch (error) {
      if (error instanceof DbAuthError) redirect(`/${locale}/server`);
      // Never log the error object: it can contain a rejected request, including locker input.
      console.error("equipment request failed");
      answer = { result: "unreachable" };
    }
    refresh(); // includes `changed`: keep the DB's newer board state.
  }
  return { answer, at: Date.now() };
}
