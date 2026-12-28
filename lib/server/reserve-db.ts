import "server-only";
import { randomUUID } from "node:crypto";
import { firstShortage } from "@/lib/reserve-model.mjs";
import { db, type SessionMember } from "@/lib/server/db";

// Reservation functions (ssc-db migration 0003, SPEC-0002). Every call goes to an ssc.web_* function that checks the
// session itself; a missing or expired session raises SQLSTATE 42501, which callers turn into a sign-in redirect.
// lib/server/db.ts is being changed by the AX side, so this file only imports its connection.
//
// Mock mode (local only): SSC_RESERVE_MOCK=1 outside production answers from an in-memory store shaped like the
// spec's example JSON, so the screen can be built before the DB is reachable. It is never used in production.

export type Amounts = Record<string, number>;

export type Resource = { name: string; capacity: number; per_reservation: number };

export type Seat = {
  resource: string;
  holder: "me" | "other";
  holder_name: string | null;
  idle_minutes: number;
  can_free: boolean;
  why: "my_time" | "idle" | null;
  closes_at: string | null;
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
  amounts: Amounts;
  mine: boolean;
  name: string | null;
};

export type MyReservation = { id: string; machine: string; starts_at: string; ends_at: string; amounts: Amounts };

export type Machine = {
  id: string;
  name: string;
  open: boolean;
  closed_reason: string | null;
  resources: Resource[];
  state: MachineState;
  reservations: Reservation[];
};

export type MachinesAnswer = {
  result: string;
  now: string;
  my_waiting: number;
  my_waiting_max: number;
  my_reservations: MyReservation[];
  machines: Machine[];
};

/** Every jsonb answer has `result`; the other keys depend on it (short → resource/at/missing, closed → reason …). */
export type ActionAnswer = { result: string; [key: string]: unknown };

export function mockMode(): boolean {
  return process.env.SSC_RESERVE_MOCK === "1" && process.env.NODE_ENV !== "production";
}

/** The member the mock pretends is signed in. Synthetic values only. */
export const MOCK_MEMBER: SessionMember = {
  member_id: "0", display_name: "테스트 부원", email: "member@example.com", role: "member", linux_account: "ssc07",
};

/**
 * Calls ssc.<fn>(...) with every argument cast to the function's own type, so Postgres never has to guess from a
 * text parameter. `fn` and `types` are fixed literals in this file, never user input.
 */
async function call(fn: string, types: string[], args: unknown[]): Promise<ActionAnswer> {
  const placeholders = types.map((type, i) => `$${i + 1}::${type}`).join(", ");
  const rows = await db().unsafe(`select ssc.${fn}(${placeholders}) as r`, args as never[]);
  return rows[0].r as ActionAnswer;
}

export async function webMachines(hash: Buffer, from: Date, to: Date): Promise<MachinesAnswer> {
  if (mockMode()) return mock.machines(from, to);
  return (await call("web_machines", ["bytea", "timestamptz", "timestamptz"], [hash, from.toISOString(), to.toISOString()])) as unknown as MachinesAnswer;
}

export async function webReserve(hash: Buffer, id: string, machine: string, startsAt: Date, endsAt: Date,
                                 amounts: Amounts): Promise<ActionAnswer> {
  if (mockMode()) return mock.reserve(id, machine, startsAt, endsAt, amounts);
  return call("web_reserve", ["bytea", "uuid", "text", "timestamptz", "timestamptz", "jsonb"], [hash, id, machine, startsAt.toISOString(), endsAt.toISOString(), JSON.stringify(amounts)]);
}

export async function webChangeEnd(hash: Buffer, id: string, endsAt: Date): Promise<ActionAnswer> {
  if (mockMode()) return mock.changeEnd(id, endsAt);
  return call("web_change_end", ["bytea", "uuid", "timestamptz"], [hash, id, endsAt.toISOString()]);
}

export async function webCancel(hash: Buffer, id: string): Promise<ActionAnswer> {
  if (mockMode()) return mock.cancel(id);
  return call("web_cancel", ["bytea", "uuid"], [hash, id]);
}

export async function webFreeSeat(hash: Buffer, machine: string, resource: string): Promise<ActionAnswer> {
  if (mockMode()) return mock.freeSeat(machine, resource);
  return call("web_free_seat", ["bytea", "text", "text"], [hash, machine, resource]);
}

// ---------------------------------------------------------------- mock store (dev only)

type Stored = { id: string; machine: string; starts_at: Date; ends_at: Date; amounts: Amounts; mine: boolean; cancelled: boolean };

const mock = (() => {
  const H = 3_600_000;
  const resources: Resource[] = [
    { name: "swb", capacity: 1, per_reservation: 1 },
    { name: "sdevice", capacity: 1, per_reservation: 1 },
    { name: "sprocess", capacity: 1, per_reservation: 1 },
    { name: "svisual", capacity: 1, per_reservation: 1 },
    { name: "sparallel", capacity: 1, per_reservation: 1 },
    { name: "sde", capacity: 3, per_reservation: 1 },
    { name: "ram_gib", capacity: 36, per_reservation: 36 },
  ];
  const hourAt = (offsetHours: number) => new Date(Math.floor(Date.now() / H) * H + offsetHours * H);
  const tcad = { swb: 1, sdevice: 1, sprocess: 1, svisual: 1, sparallel: 1 };
  const store: Stored[] = [
    { id: randomUUID(), machine: "pc", starts_at: hourAt(-2), ends_at: hourAt(3), amounts: { ...tcad, ram_gib: 16 }, mine: false, cancelled: false },
    { id: randomUUID(), machine: "pc", starts_at: hourAt(20), ends_at: hourAt(68), amounts: { ...tcad, ram_gib: 24 }, mine: false, cancelled: false },
    { id: randomUUID(), machine: "pc", starts_at: hourAt(5), ends_at: hourAt(9), amounts: { sde: 1, ram_gib: 8 }, mine: false, cancelled: false },
    { id: randomUUID(), machine: "pc", starts_at: hourAt(26), ends_at: hourAt(30), amounts: { sde: 1, ram_gib: 8 }, mine: true, cancelled: false },
  ];
  const requests = new Map<string, string>();   // p_id → JSON of the request, for unchanged / id_taken
  const freeOrders = new Map<string, Date>();   // resource → closes_at

  const live = () => store.filter((r) => !r.cancelled && r.ends_at.getTime() > Date.now());
  const waiting = () => live().filter((r) => r.mine && r.starts_at.getTime() > Date.now()).length;
  const wire = (r: Stored) => ({ id: r.id, starts_at: r.starts_at.toISOString(), ends_at: r.ends_at.toISOString(), amounts: r.amounts });

  function seats() {
    const now = new Date();
    const mineNow = live().filter((r) => r.mine && r.starts_at <= now);
    const seat = (resource: string, holder: "me" | "other", idle: number): Seat => {
      const order = freeOrders.get(resource);
      const myTime = holder === "other" && mineNow.some((r) => (r.amounts[resource] ?? 0) > 0);
      const why = myTime ? "my_time" : holder === "other" && idle >= 180 ? "idle" : null;
      return { resource, holder, holder_name: null, idle_minutes: idle, why,
               can_free: Boolean(why) && !order, closes_at: order ? order.toISOString() : null };
    };
    return [seat("swb", "other", 214), seat("sde", "other", 12)];
  }

  return {
    machines(from: Date, to: Date): MachinesAnswer {
      const now = new Date();
      if (to < from) return { result: "bad_time" } as MachinesAnswer;
      return {
        result: "ok", now: now.toISOString(), my_waiting: waiting(), my_waiting_max: 2,
        my_reservations: live().filter((r) => r.mine).map((r) => ({ ...wire(r), machine: r.machine })),
        machines: [{
          id: "pc", name: "TCAD PC", open: true, closed_reason: null, resources,
          state: { sampled_at: new Date(now.getTime() - 19_000).toISOString(), cpu_percent: 12, ram_used_gib: 9.1, ram_total_gib: 60, seats: seats() },
          reservations: live().filter((r) => r.starts_at < to && r.ends_at > from)
            .map((r) => ({ ...wire(r), mine: r.mine, name: r.mine ? MOCK_MEMBER.display_name : null })),
        }],
      };
    },

    reserve(id: string, machine: string, startsAt: Date, endsAt: Date, amounts: Amounts): ActionAnswer {
      const key = JSON.stringify([machine, startsAt.toISOString(), endsAt.toISOString(), amounts]);
      if (requests.has(id)) return { result: requests.get(id) === key ? "unchanged" : "id_taken" };
      if (machine !== "pc") return { result: "not_found" };
      const now = new Date();
      const start = startsAt < now ? now : startsAt;
      if (!(endsAt > start)) return { result: "bad_time" };
      const names = Object.keys(amounts).filter((k) => amounts[k] > 0);
      if (names.length === 0) return { result: "out_of_range", resource: null };
      for (const name of names) {
        const res = resources.find((r) => r.name === name);
        if (!res || amounts[name] > res.per_reservation) return { result: "out_of_range", resource: name };
      }
      if (start > now && waiting() >= 2) return { result: "too_many" };
      const short = firstShortage(resources, live().map((r) => ({ ...wire(r) })), amounts, start, endsAt);
      if (short) return { result: "short", resource: short.resource, at: short.at.toISOString(), missing: short.missing };
      store.push({ id, machine, starts_at: start, ends_at: endsAt, amounts, mine: true, cancelled: false });
      requests.set(id, key);
      return { result: "booked" };
    },

    changeEnd(id: string, endsAt: Date): ActionAnswer {
      const r = store.find((x) => x.id === id && x.mine && !x.cancelled);
      if (!r) return { result: "not_found" };
      const now = new Date();
      if (r.ends_at <= now) return { result: "finished" };
      const end = endsAt < now ? now : endsAt;
      if (r.starts_at > now && end <= r.starts_at) return { result: "bad_time" };
      if (end.getTime() === r.ends_at.getTime()) return { result: "unchanged" };
      if (end > r.ends_at) {
        const others = live().filter((x) => x.id !== id).map(wire);
        const short = firstShortage(resources, others, r.amounts, r.ends_at, end);
        if (short) return { result: "short", resource: short.resource, at: short.at.toISOString(), missing: short.missing };
      }
      r.ends_at = end;
      return { result: "changed" };
    },

    cancel(id: string): ActionAnswer {
      const r = store.find((x) => x.id === id && x.mine);
      if (!r) return { result: "not_found" };
      if (r.cancelled) return { result: "unchanged" };
      const now = new Date();
      if (r.ends_at <= now) return { result: "finished" };
      if (r.starts_at <= now) return { result: "started" };
      r.cancelled = true;
      return { result: "cancelled" };
    },

    freeSeat(machine: string, resource: string): ActionAnswer {
      if (machine !== "pc" || !resources.some((r) => r.name === resource)) return { result: "not_found" };
      if (["sdevice", "sprocess", "sparallel", "ram_gib"].includes(resource)) return { result: "not_a_window" };
      const seat = seats().find((s) => s.resource === resource);
      if (!seat) return { result: "free" };
      if (freeOrders.has(resource)) return { result: "already_ordered", closes_at: freeOrders.get(resource)!.toISOString() };
      if (!seat.can_free) return { result: "not_allowed" };
      const closes = new Date(Date.now() + 10 * 60_000);
      freeOrders.set(resource, closes);
      return { result: "ordered", closes_at: closes.toISOString() };
    },
  };
})();
