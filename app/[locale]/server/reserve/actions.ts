"use server";

// Server Actions are POST-only and Next checks Origin against Host. Each one passes the session hash to an ssc.web_*
// function, which checks the session and the owner itself; nothing here decides who may do what.

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { safeLocale } from "@/lib/auth/oidc.mjs";
import { mockMode, webCancel, webChangeEnd, webFreeSeat, webReserve, type ActionAnswer } from "@/lib/server/reserve-db";
import { sessionHash } from "@/lib/server/session";

export type ActionState = { answer: ActionAnswer; at: number } | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NAME = /^[a-z][a-z0-9_-]{0,63}$/;

async function run(formData: FormData, act: (hash: Buffer) => Promise<ActionAnswer>): Promise<ActionState> {
  const locale = safeLocale(String(formData.get("locale") ?? ""));
  const hash = mockMode() ? Buffer.alloc(32) : await sessionHash();
  if (!hash) redirect(`/${locale}/server`);
  let answer: ActionAnswer;
  try {
    answer = await act(hash);
  } catch (error) {
    if ((error as { code?: string }).code === "42501") redirect(`/${locale}/server`);
    console.error("reservation action failed", (error as { code?: string }).code ?? error);
    answer = { result: "unreachable" };
  }
  refresh();
  return { answer, at: Date.now() };
}

/** A time from the form. "now" is any past time: the DB puts its own now in its place, so no other clock decides. */
function date(value: FormDataEntryValue | null): Date | null {
  if (value === "now") return new Date(0);
  const d = new Date(String(value ?? ""));
  return Number.isNaN(d.getTime()) ? null : d;
}

const invalid = (): ActionState => ({ answer: { result: "invalid" }, at: Date.now() });

export async function reserveAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("id") ?? "");
  const machine = String(formData.get("machine") ?? "");
  const startsAt = date(formData.get("starts_at"));
  const endsAt = date(formData.get("ends_at"));
  let amounts: Record<string, number>;
  try {
    const parsed = JSON.parse(String(formData.get("amounts") ?? "{}")) as Record<string, unknown>;
    amounts = Object.fromEntries(Object.entries(parsed).map(([k, v]) => [k, Number(v)]));
  } catch {
    return invalid();
  }
  const amountsOk = Object.entries(amounts).every(([k, v]) => NAME.test(k) && Number.isInteger(v) && v >= 0);
  if (!UUID.test(id) || !NAME.test(machine) || !startsAt || !endsAt || !amountsOk) return invalid();
  return run(formData, (hash) => webReserve(hash, id, machine, startsAt, endsAt, amounts));
}

export async function changeEndAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("id") ?? "");
  const endsAt = date(formData.get("ends_at"));
  if (!UUID.test(id) || !endsAt) return invalid();
  return run(formData, (hash) => webChangeEnd(hash, id, endsAt));
}

export async function cancelAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return invalid();
  return run(formData, (hash) => webCancel(hash, id));
}

export async function freeSeatAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const machine = String(formData.get("machine") ?? "");
  const resource = String(formData.get("resource") ?? "");
  if (!NAME.test(machine) || !NAME.test(resource)) return invalid();
  return run(formData, (hash) => webFreeSeat(hash, machine, resource));
}
