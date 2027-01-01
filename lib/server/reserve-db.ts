import "server-only";
import { byteaHex, rpc, type Role } from "@/lib/server/db";

// Reservation functions (ssc-db migration 0003, SPEC-0002). Every call goes to POST /rpc/web_* or
// POST /rpc/op_* via the shared PostgREST client in lib/server/db.ts; a missing, expired, or
// unauthorized session raises DbAuthError (code === "42501"), which callers turn into a sign-in
// redirect. Local development runs against a real disposable DB via ssc-db's dev/run.sh.

export type Amounts = Record<string, number>;

export type Resource = { name: string; capacity: number; per_reservation: number };

export type Bundle = { name: string; amounts: Amounts };

export type Seat = {
  resource: string;
  holder: "me" | "other";
  holder_name: string | null;
  linux_account: string | null;
  idle_minutes: number;
  can_stop?: boolean;
};

export type MachineState = {
  sampled_at: string;
  cpu_percent: number;
  ram_used_gib: number;
  ram_total_gib: number;
  seats: Seat[];
} | null;

export type Reservation = {
  id: string;
  starts_at: string;
  ends_at: string;
  bundle: string;
  amounts: Amounts;
  mine: boolean;
  name: string | null;
  can_take_over: boolean;
  takeover_closes_at: string | null;
};

export type MyReservation = {
  id: string;
  machine: string;
  starts_at: string;
  ends_at: string;
  bundle: string;
  amounts: Amounts;
};

export type Machine = {
  id: string;
  name: string;
  open: boolean;
  closed_reason: string | null;
  resources: Resource[];
  bundles: Bundle[];
  state: MachineState;
  reservations: Reservation[];
};

export type MachinesAnswer = {
  result: string;
  now: string;
  my_waiting: number;
  my_waiting_max: number;
  /** The most days of one reservation. A database from before this limit sends none. */
  max_days?: number;
  my_reservations: MyReservation[];
  machines: Machine[];
};

/** Every jsonb answer has `result`; the other keys depend on it (short → resource/at/missing, asked → closes_at …). */
export type ActionAnswer = { result: string; [key: string]: unknown };

/**
 * Whether a member sees operator reservation controls on the screen (UX only; PostgreSQL `ssc.op_*`
 * enforces authorization on every call and rejects others with 42501).
 */
export function isReserveOperator(role: Role): boolean {
  return role === "owner" || role === "admin" || role === "superadmin";
}

/** Calls POST /rpc/<fn> with named JSON parameters through lib/server/db.ts. */
async function call<T = ActionAnswer>(fn: string, params: Record<string, unknown>): Promise<T> {
  return rpc<T>(fn, params);
}

export async function webMachines(hash: Buffer, from: Date, to: Date): Promise<MachinesAnswer> {
  return call<MachinesAnswer>("web_machines", {
    p_token_hash: byteaHex(hash),
    p_from: from.toISOString(),
    p_to: to.toISOString(),
  });
}

export async function webReserve(
  hash: Buffer,
  id: string,
  machine: string,
  startsAt: Date,
  endsAt: Date,
  amounts: Amounts,
): Promise<ActionAnswer> {
  return call("web_reserve", {
    p_token_hash: byteaHex(hash),
    p_id: id,
    p_machine: machine,
    p_starts_at: startsAt.toISOString(),
    p_ends_at: endsAt.toISOString(),
    p_amounts: amounts,
  });
}

export async function webChangeEnd(hash: Buffer, id: string, endsAt: Date): Promise<ActionAnswer> {
  return call("web_change_end", {
    p_token_hash: byteaHex(hash),
    p_id: id,
    p_ends_at: endsAt.toISOString(),
  });
}

export async function webCancel(hash: Buffer, id: string): Promise<ActionAnswer> {
  return call("web_cancel", {
    p_token_hash: byteaHex(hash),
    p_id: id,
  });
}

export async function webTakeOver(
  hash: Buffer,
  target: string,
  id: string,
  endsAt: Date,
  amounts: Amounts,
): Promise<ActionAnswer> {
  return call("web_take_over", {
    p_token_hash: byteaHex(hash),
    p_target: target,
    p_id: id,
    p_ends_at: endsAt.toISOString(),
    p_amounts: amounts,
  });
}

export async function opCancel(hash: Buffer, id: string, reason: string): Promise<ActionAnswer> {
  return call("op_cancel", {
    p_token_hash: byteaHex(hash),
    p_id: id,
    p_reason: reason,
  });
}

export async function opStopCalculation(
  hash: Buffer,
  machine: string,
  account: string,
  reason: string,
): Promise<ActionAnswer> {
  return call("op_stop_calculation", {
    p_token_hash: byteaHex(hash),
    p_machine: machine,
    p_account: account,
    p_reason: reason,
  });
}
