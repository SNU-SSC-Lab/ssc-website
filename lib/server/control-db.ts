import "server-only";
import { cache } from "react";
import { DbAuthError, DbUnavailableError, byteaHex, rpc, sessionMember } from "@/lib/server/db";
import { sessionHash } from "@/lib/server/session";

// What the machines of the club report (ssc-db migration 0009, SPEC-0006). op_cockpit answers a superadmin only.

export type Program = {
  name: string;
  label: string;
  kind: "service" | "timer";
  /** "ok", "stopped", "failed" or "unknown", and programState() reads every other one as "unknown". */
  status: string;
  since: string | null;
  last_ok_at: string | null;
  next_at: string | null;
  reason: string | null;
};

export type ControlMachine = {
  id: string;
  name: string;
  seen_at: string | null;
  silent: boolean;
  silent_seconds: number | null;
  programs: Program[];
};

export type Incident = {
  id: number;
  source: "machine" | "bot";
  machine_id: string | null;
  machine_name: string | null;
  kind: "program" | "machine_silent" | "module_error";
  label: string;
  reason: string | null;
  opened_at: string;
  last_seen_at: string;
  occurrences: number;
  resolved_at: string | null;
};

export type ControlAnswer = {
  result: "ok";
  now: string;
  machines: ControlMachine[];
  open_incidents: Incident[];
  recent_resolved: Incident[];
};

export type ControlVisit =
  /** Not a superadmin: the same as a page that does not exist. */
  | { kind: "hidden" }
  /** The database does not answer, so nobody can tell who this visitor is. */
  | { kind: "away" }
  /** A superadmin, but the database does not know the function yet, or the function failed. */
  | { kind: "not_ready"; code: string }
  | { kind: "ok"; data: ControlAnswer };

/** The database decides who sees the screen. One request of a page asks it once. */
export const visitControl = cache(async (): Promise<ControlVisit> => {
  const hash = await sessionHash();
  if (!hash) return { kind: "hidden" };
  try {
    return { kind: "ok", data: await rpc<ControlAnswer>("op_cockpit", { p_token_hash: byteaHex(hash) }) };
  } catch (error) {
    return withoutAnswer(error, hash);
  }
});

async function withoutAnswer(error: unknown, hash: Buffer): Promise<ControlVisit> {
  if (error instanceof DbAuthError) return { kind: "hidden" };
  if (!(error instanceof DbUnavailableError)) throw error;
  if (!error.code) return { kind: "away" };
  try {
    const isSuperadmin = (await sessionMember(hash))?.role === "superadmin";
    return isSuperadmin ? { kind: "not_ready", code: error.code } : { kind: "hidden" };
  } catch (second) {
    if (second instanceof DbAuthError) return { kind: "hidden" };
    if (second instanceof DbUnavailableError) return { kind: "away" };
    throw second;
  }
}
