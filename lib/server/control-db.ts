import "server-only";
import { cache } from "react";
import { DbAuthError, DbUnavailableError, byteaHex, rpc, sessionMember } from "@/lib/server/db";
import { sessionHash } from "@/lib/server/session";

// What the machines of the club report, and what they are asked to do (ssc-db migrations 0009 to 0012, SPEC-0006).
// Its op_ functions answer a superadmin only. A database before 0012 leaves out what is optional here.

export type ControlAction = "restart" | "start" | "stop" | "run";

export type ControlRequest = {
  id: number;
  action: ControlAction;
  /** "expired": no machine took it. "unanswered": a machine took it, and nobody knows how it ended. */
  state: "pending" | "taken" | "done" | "failed" | "expired" | "unanswered";
  reason: string | null;
  message: string | null;
  requested_at: string;
  finished_at: string | null;
  requested_by: string;
};

export type RecentRequest = ControlRequest & { machine_id: string; machine_name: string; program: string; label: string };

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
  /** Counted by the program itself. They open no fault. */
  numbers?: Record<string, number>;
  /** What the list on the machine allows. */
  actions?: ControlAction[];
  /** The last one, also when it is over. */
  request?: ControlRequest | null;
};

/** How the recorded commit of a module differs from the installed one. The subjects are text of whoever wrote the commits. */
export type Change = { module: string; count: number | null; subjects: string[]; notes: string[] };

/** What a machine should have by the recorded commits, as it read them itself. */
export type Config = {
  looked_at: string | null;
  recorded: Record<string, string>;
  changes: Change[];
  /** The exact text to sign. It is there only when the button may be used. */
  plan?: string | null;
};

/** An approved plan and what became of it. "refused": the machine did not accept the approval and changed nothing. */
export type Apply = {
  id: number;
  plan_id: string;
  state: "pending" | "taken" | "done" | "failed" | "refused" | "expired" | "unanswered";
  step: string | null;
  message: string | null;
  requested_at: string;
  finished_at: string | null;
};

/** What the passkey gave, in base64url. The machine checks it; neither this site nor the database can. */
export type Assertion = { credential_id: string; client_data: string; authenticator_data: string; signature: string };

export type ControlMachine = {
  id: string;
  name: string;
  seen_at: string | null;
  silent: boolean;
  silent_seconds: number | null;
  /** What is installed, by module. */
  commits?: Record<string, string>;
  config?: Config | null;
  /** The last one, also when it is over. */
  apply?: Apply | null;
  programs: Program[];
};

export type Incident = {
  id: number;
  source: "machine" | "bot";
  machine_id: string | null;
  machine_name: string | null;
  kind: "program" | "machine_silent" | "module_error" | "apply";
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
  recent_requests?: RecentRequest[];
};

/** A program has one open request at most. The same action again answers "ok" with it, and another action answers "busy" with it. */
export type RequestAnswer =
  | { result: "ok" | "busy"; request: ControlRequest }
  | { result: "not_allowed" | "reason_required" | "silent" };

/** "changed": the machine shows another plan by now. "db_first": the database of the club is behind what the plan needs. */
export type ApplyAnswer =
  | { result: "ok" | "busy"; apply: Apply }
  | { result: "silent" | "changed" | "db_first" };

type Visit<T> =
  /** Not a superadmin: the same as a page that does not exist. */
  | { kind: "hidden" }
  /** The database does not answer, so nobody can tell who this visitor is. */
  | { kind: "away" }
  /** A superadmin, but the database does not know the function yet, or the function failed. */
  | { kind: "not_ready"; code: string }
  | { kind: "ok"; data: T };
export type ControlVisit = Visit<ControlAnswer>;

/** The database decides who sees the screen. One request of a page asks it once. */
export const visitControl = cache(() => visit<ControlAnswer>("op_cockpit"));

/** The database checks who asks before it looks at what is asked, so nobody else learns that there is something to ask. */
export const requestControl = (machine: string, program: string, action: string, reason: string) =>
  visit<RequestAnswer>("op_control_request", { p_machine: machine, p_program: program, p_action: action, p_reason: reason });

export const requestApply = (machine: string, plan: string, assertion: Assertion) =>
  visit<ApplyAnswer>("op_apply_request", { p_machine: machine, p_plan: plan, p_assertion: assertion });

async function visit<T>(fn: string, params: Record<string, unknown> = {}): Promise<Visit<T>> {
  const hash = await sessionHash();
  if (!hash) return { kind: "hidden" };
  try {
    return { kind: "ok", data: await rpc<T>(fn, { p_token_hash: byteaHex(hash), ...params }) };
  } catch (error) {
    return withoutAnswer(error, hash);
  }
}

async function withoutAnswer(error: unknown, hash: Buffer): Promise<Exclude<ControlVisit, { kind: "ok" }>> {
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
