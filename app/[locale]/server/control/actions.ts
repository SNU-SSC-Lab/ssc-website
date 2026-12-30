"use server";

// Server Actions are POST-only and Next checks Origin against Host. ssc.op_control_request checks the session, the tier,
// the machine's own list and the reason itself; nothing here decides who may do what, and nothing here is logged.

import { notFound } from "next/navigation";
import { requestControl, type RequestAnswer } from "@/lib/server/control-db";

/** "unreachable": the database did not answer, so the request may have been written or not. */
export type PressAnswer = RequestAnswer | { result: "unreachable" } | { result: "error"; code: string };

const text = (value: unknown) => (typeof value === "string" ? value : "");

export async function requestAction(machine: string, program: string, action: string, reason: string): Promise<PressAnswer> {
  const visit = await requestControl(text(machine), text(program), text(action), text(reason));
  if (visit.kind === "hidden") notFound();
  if (visit.kind === "away") return { result: "unreachable" };
  return visit.kind === "ok" ? visit.data : { result: "error", code: visit.code };
}
