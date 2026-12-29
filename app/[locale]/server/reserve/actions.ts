"use server";

// Server Actions are POST-only and Next checks Origin against Host. Each one passes the session hash to an
// ssc.web_* or ssc.op_* function, which checks the session, role, and ownership itself; nothing here decides
// who may do what.

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { safeLocale } from "@/lib/auth/oidc.mjs";
import { DbAuthError } from "@/lib/server/db";
import {
  opCancel, opStopCalculation, webCancel, webChangeEnd, webReserve, webTakeOver, type ActionAnswer,
} from "@/lib/server/reserve-db";
import { sessionHash } from "@/lib/server/session";

export type ActionState = { answer: ActionAnswer; at: number } | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NAME = /^[a-z][a-z0-9_-]{0,63}$/;
const ACCOUNT = /^[a-z_][a-z0-9_-]{0,63}$/;

async function run(formData: FormData, act: (hash: Buffer) => Promise<ActionAnswer>): Promise<ActionState> {
  const locale = safeLocale(String(formData.get("locale") ?? ""));
  const hash = await sessionHash();
  if (!hash) redirect(`/${locale}/server`);
  let answer: ActionAnswer;
  try {
    answer = await act(hash);
  } catch (error) {
    if (error instanceof DbAuthError || (error as { code?: string }).code === "42501") {
      redirect(`/${locale}/server`);
    }
    console.error("reservation action failed", (error as { code?: string }).code ?? error);
    return { answer: { result: "unreachable" }, at: Date.now() }; // no refresh: the choice stays, and the same request can go again
  }
  refresh();
  return { answer, at: Date.now() };
}

/** A time from the form. "now" is any past time: the DB puts its own now in its place, so no other clock decides. */
function date(value: FormDataEntryValue | null, { allowNow = true } = {}): Date | null {
  if (allowNow && value === "now") return new Date(0);
  const d = new Date(String(value ?? ""));
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseAmounts(raw: FormDataEntryValue | null): Record<string, number> | null {
  try {
    const parsed = JSON.parse(String(raw ?? "{}")) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const amounts = Object.fromEntries(Object.entries(parsed).map(([k, v]) => [k, Number(v)]));
    const ok = Object.entries(amounts).every(([k, v]) => NAME.test(k) && Number.isInteger(v) && v >= 0);
    return ok ? amounts : null;
  } catch {
    return null;
  }
}

const invalid = (): ActionState => ({ answer: { result: "invalid" }, at: Date.now() });

export async function reserveAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("id") ?? "");
  const machine = String(formData.get("machine") ?? "");
  const startsAt = date(formData.get("starts_at"));
  const endsAt = date(formData.get("ends_at"), { allowNow: false });
  const amounts = parseAmounts(formData.get("amounts"));
  if (!UUID.test(id) || !NAME.test(machine) || !startsAt || !endsAt || !amounts) return invalid();
  return run(formData, (hash) => webReserve(hash, id, machine, startsAt, endsAt, amounts));
}

export async function changeEndAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("id") ?? "");
  const sent = formData.get("ends_at"), endsAt = date(sent);
  if (!UUID.test(id) || !endsAt) return invalid();
  // the DB would end a running reservation at once, and only "now" may ask for that
  if (sent !== "now" && endsAt.getTime() <= Date.now()) return { answer: { result: "bad_time" }, at: Date.now() };
  return run(formData, (hash) => webChangeEnd(hash, id, endsAt));
}

export async function cancelAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return invalid();
  return run(formData, (hash) => webCancel(hash, id));
}

export async function takeOverAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const target = String(formData.get("target") ?? "");
  const id = String(formData.get("id") ?? "");
  const endsAt = date(formData.get("ends_at"), { allowNow: false });
  const amounts = parseAmounts(formData.get("amounts"));
  if (!UUID.test(target) || !UUID.test(id) || !endsAt || !amounts) return invalid();
  return run(formData, (hash) => webTakeOver(hash, target, id, endsAt, amounts));
}

export async function opCancelAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("id") ?? "");
  const reason = String(formData.get("reason") ?? "");
  if (!UUID.test(id)) return invalid();
  return run(formData, (hash) => opCancel(hash, id, reason));
}

export async function opStopCalculationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const machine = String(formData.get("machine") ?? "");
  const account = String(formData.get("account") ?? "");
  const reason = String(formData.get("reason") ?? "");
  if (!NAME.test(machine) || !ACCOUNT.test(account)) return invalid();
  return run(formData, (hash) => opStopCalculation(hash, machine, account, reason));
}
